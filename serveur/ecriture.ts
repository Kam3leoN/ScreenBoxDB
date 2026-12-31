// Écriture des fiches et des médias. Chaque changement laisse une ligne au journal.
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { Bd, Requetes } from './bd.js';
import { conflit, demande, inconnu } from './erreurs.js';
import type { Garde } from './garde.js';
import { type FicheJeu, trouverSysteme } from './lecture.js';
import { classerRom } from './dumps.js';
import {
  cle, codeRegion, type FicheEntrante, Fiche, FORMATS, type Import, type LotRoms, Media, type MediaEntrant, MediaSysteme, reconnaitre, Societe, type Systeme,
  TYPES_SYSTEME, type Validation,
} from './modeles.js';
import { nomsLanceurs } from './catalogue-source.js';
import { svgSur } from './svg.js';
import type { Envoi, Stockage } from './stockage.js';

export type Auteur = 'admin' | 'screenbox';
type EtatMedia = { sha1: string; type: string; region: string; etat: 'present' | 'a_envoyer' } & Partial<Envoi>;

export const lireFiche = async (bd: Requetes, id: number): Promise<FicheJeu | null> =>
  (await bd.q('select fiche($1) as f', [id]))[0]?.f ?? null;

const CHAMPS = ['systeme', 'titre', 'region', 'annee', 'joueurs', 'developpeur', 'editeur', 'genre', 'note', 'source'] as const;

/** Noms des champs qui changent ; vide si la fiche est identique. */
function differences(a: FicheJeu, b: FicheJeu): string[] {
  const simple = CHAMPS.filter((c) => (a[c] ?? '') !== (b[c] ?? '')) as string[];
  const stable = {
    sorties: (f: FicheJeu) => f.sorties.map((s) => [s.region, s.titre, s.annee, s.date ?? '']).sort(),
    textes: (f: FicheJeu) => Object.entries(f.textes).sort(),
    roms: (f: FicheJeu) => f.roms.map((r) => [r.nom, r.taille, r.crc, r.md5, r.sha1]).sort(),
    medias: (f: FicheJeu) => f.medias.map((m) => [m.id, m.type, m.region]).sort(),
  };
  for (const [nom, vue] of Object.entries(stable))
    if (JSON.stringify(vue(a)) !== JSON.stringify(vue(b))) simple.push(nom);
  return simple;
}

export class Ecriture {
  constructor(
    private readonly bd: Bd,
    private readonly stockage: Stockage,
    private readonly garde: Garde,
  ) {}

  private async noter(
    tx: Requetes,
    l: { lot: string; action: string; cible: string; id: string | number; titre: string; auteur: Auteur; resume?: string; avant: unknown },
  ) {
    await tx.q(
      `insert into journal (lot, action, cible, cible_id, titre, resume, auteur, avant)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
      [l.lot, l.action, l.cible, String(l.id), l.titre, l.resume ?? '', l.auteur, l.avant ? JSON.stringify(l.avant) : null],
    );
  }

  private async poser(tx: Requetes, f: Omit<FicheJeu, 'id'> & { id?: number }): Promise<number> {
    const noms = f.roms.map((r) => r.nom.toLowerCase());
    if (noms.length) {
      const [pris] = await tx.q(
        `select r.nom, j.titre from roms r join jeux j on j.id = r.jeu_id
          where r.systeme_id = $1 and r.nom_norm = any($2::text[]) and r.jeu_id <> $3 limit 1`,
        [f.systeme, noms, f.id ?? 0],
      );
      if (pris) throw conflit(`Le fichier « ${pris.nom} » appartient déjà à « ${pris.titre} ».`);
    }
    return (await tx.q('select poser($1::jsonb) as id', [JSON.stringify(f)]))[0]!.id;
  }

  // ------------------------------------------------------------------ jeux

  async enregistrer(entree: FicheEntrante, id: number | null, auteur: Auteur, lot: string = randomUUID()) {
    await this.garde.verifierPlace();
    return this.bd.transaction(async (tx) => {
      const avant = id ? await lireFiche(tx, id) : null;
      if (id && !avant) throw inconnu('Jeu inconnu.');
      const [s] = await tx.q('select id from systemes where id = $1', [entree.systeme]);
      if (!s) throw demande('Système inconnu.');
      const apres = { ...entree, id: id ?? undefined, medias: avant?.medias ?? [] };
      const change = avant ? differences(avant, apres as FicheJeu) : [];
      if (avant && !change.length) return { id: avant.id, change: false };
      const n = await this.poser(tx, apres);
      await this.classerRoms(tx, n);
      await this.noter(tx, {
        lot, action: avant ? 'modifier' : 'creer', cible: 'jeu', id: n, titre: entree.titre, auteur, resume: change.join(', '), avant,
      });
      return { id: n, change: true };
    });
  }

  async supprimerJeux(choix: { ids: number[] } | { tout: true }, auteur: Auteur) {
    const ids = 'ids' in choix ? choix.ids : null;
    const lot = randomUUID();
    return this.bd.transaction(async (tx) => {
      await tx.q(
        `insert into journal (lot, action, cible, cible_id, titre, auteur, avant)
         select $1, 'supprimer', 'jeu', id::text, titre, $2, fiche(id) from jeux
          where $3::integer[] is null or id = any($3) order by id`,
        [lot, auteur, ids],
      );
      const partis = await tx.q('delete from jeux where $1::integer[] is null or id = any($1) returning id', [ids]);
      return { supprimes: partis.length, lot };
    });
  }

  /** Fiche validée par ScreenBox : créée ou complétée ; redemander la même chose ne change rien. */
  async valider(v: z.infer<typeof Validation>) {
    await this.garde.verifierPlace();
    const lot = randomUUID();
    const r = await this.bd.transaction(async (tx) => {
      const systeme = await trouverSysteme(tx, v.systeme);
      if (!systeme) throw demande('Système inconnu.');
      await tx.q('select pg_advisory_xact_lock(hashtext($1))', [systeme]);
      const [l] = await tx.q(
        `select jeu_id from (
           select jeu_id, 1 as rang from roms where systeme_id = $1 and nom_norm = lower($2)
           union all select jeu_id, 2 from roms where systeme_id = $1 and (sha1 = $3 or md5 = $4 or crc = $5)
           union all select id, 3 from jeux where systeme_id = $1 and titre_norm = normaliser($6) and titre_norm <> ''
         ) x order by rang, jeu_id limit 1`,
        [systeme, v.romnom, v.sha1, v.md5, v.crc, v.titre],
      );
      const avant = l ? await lireFiche(tx, l.jeu_id) : null;
      const rom = avant?.roms.find((x) => x.nom.toLowerCase() === v.romnom.toLowerCase());
      const apres = {
        id: avant?.id,
        systeme,
        titre: v.titre,
        region: v.region,
        annee: v.annee ?? avant?.annee ?? null,
        joueurs: v.joueurs || avant?.joueurs || '',
        developpeur: v.developpeur || avant?.developpeur || '',
        editeur: v.editeur || avant?.editeur || '',
        genre: v.genre || avant?.genre || '',
        note: v.note ?? avant?.note ?? null,
        source: v.source || avant?.source || '',
        sorties: [
          ...(avant?.sorties ?? []).filter((s) => s.region !== v.region),
          {
            region: v.region,
            titre: v.titre,
            annee: v.annee ?? avant?.sorties.find((s) => s.region === v.region)?.annee ?? null,
            date: avant?.sorties.find((s) => s.region === v.region)?.date ?? '',
          },
        ],
        textes: { ...avant?.textes, ...v.textes },
        roms: [
          ...(avant?.roms ?? []).filter((x) => x !== rom),
          {
            nom: v.romnom,
            taille: v.taille ?? rom?.taille ?? null,
            crc: v.crc ?? rom?.crc ?? null,
            md5: v.md5 ?? rom?.md5 ?? null,
            sha1: v.sha1 ?? rom?.sha1 ?? null,
          },
        ],
        medias: avant?.medias ?? [],
      };
      const change = avant ? differences(avant, apres as FicheJeu) : ['création'];
      let id = avant?.id ?? 0;
      if (change.length) {
        id = await this.poser(tx, apres);
        await this.noter(tx, {
          lot, action: avant ? 'modifier' : 'creer', cible: 'jeu', id, titre: v.titre, auteur: 'screenbox',
          resume: avant ? change.join(', ') : '', avant,
        });
      }
      return { id, cree: !avant, change: change.length > 0 };
    });
    const medias = v.medias.map((m) => ({ ...m, region: m.region ? codeRegion(m.region) : v.region }));
    return { jeu: r.id, cree: r.cree, change: r.change, medias: await this.preparer(r.id, medias, 'screenbox', true) };
  }

  // ------------------------------------------------------------------ médias

  /** Déclare des médias et rend une adresse d'envoi pour chaque fichier que le stockage n'a pas. */
  async preparer(jeu: number, liste: (MediaEntrant & { region?: unknown })[], auteur: Auteur, remplacer: boolean) {
    if (!liste.length) return [];
    const demandes = [
      ...new Map(liste.map((m) => [`${m.type} ${codeRegion(m.region)} ${m.sha1}`, { ...m, region: codeRegion(m.region) }])).values(),
    ];
    const connus = await this.bd.q('select sha1 from objets where sha1 = any($1::text[])', [demandes.map((m) => m.sha1)]);
    const deja = new Set(connus.map((o) => o.sha1));
    const neufs = new Map(demandes.filter((m) => !deja.has(m.sha1)).map((m) => [m.sha1, m.taille]));
    await this.garde.verifierPlace([...neufs.values()].reduce((a, b) => a + b, 0));

    const objets = await this.bd.transaction(async (tx) => {
      const avant = await lireFiche(tx, jeu);
      if (!avant) throw inconnu('Jeu inconnu.');
      const etats = new Map<string, { cle: string; mime: string; taille: number; pret: boolean }>();
      let ajoute = false;
      for (const m of demandes) {
        const [o] = await tx.q(
          `insert into objets as o (sha1, cle, format, mime, taille) values ($1, $2, $3, $4, $5)
           on conflict (sha1) do update set
             cle = case when o.pret then o.cle else excluded.cle end,
             format = case when o.pret then o.format else excluded.format end,
             mime = case when o.pret then o.mime else excluded.mime end,
             taille = case when o.pret then o.taille else excluded.taille end,
             cree = case when o.pret then o.cree else now() end
           returning cle, mime, taille, pret, format`,
          [m.sha1, `${m.sha1.slice(0, 2)}/${m.sha1}.${m.format}`, m.format, FORMATS[m.format], m.taille],
        );
        if (o!.pret && o!.format !== m.format) throw demande(`Ce fichier est déjà connu au format ${o!.format}.`);
        etats.set(m.sha1, o as any);
        const [neuf] = await tx.q(
          `insert into medias (jeu_id, type, region, sha1) values ($1, $2, $3, $4) on conflict do nothing returning id`,
          [jeu, m.type, m.region, m.sha1],
        );
        if (o!.pret && neuf) {
          ajoute = true;
          if (remplacer) await this.remplacer(tx, jeu, m.type, m.region, m.sha1);
        }
      }
      if (ajoute) {
        await tx.q('update jeux set maj = now() where id = $1', [jeu]);
        await this.noter(tx, {
          lot: randomUUID(), action: 'modifier', cible: 'jeu', id: jeu, titre: avant.titre, auteur, resume: 'medias', avant,
        });
      }
      return etats;
    });
    return Promise.all(
      demandes.map(async (m): Promise<EtatMedia> => {
        const o = objets.get(m.sha1)!;
        const base = { sha1: m.sha1, type: m.type, region: m.region };
        if (o.pret) return { ...base, etat: 'present' };
        return { ...base, etat: 'a_envoyer', ...(await this.stockage.signer({ ...o, sha1: m.sha1 })) };
      }),
    );
  }

  private remplacer(tx: Requetes, jeu: number, type: string, region: string, sha1: string) {
    return tx.q(
      `delete from medias m using objets o where o.sha1 = m.sha1 and o.pret
         and m.jeu_id = $1 and m.type = $2 and m.region = $3 and m.sha1 <> $4`,
      [jeu, type, region, sha1],
    );
  }

  /** Vérifie les fichiers reçus (présence, taille, contenu), puis les rend visibles. */
  async terminer(jeu: number, choix: string[] | undefined, auteur: Auteur, remplacer: boolean) {
    const lignes = await this.bd.q(
      `select m.id, m.type, m.region, m.sha1, o.cle, o.format, o.taille, o.pret from medias m join objets o using (sha1)
        where m.jeu_id = $1 and ($2::text[] is null or m.sha1 = any($2)) order by m.id`,
      [jeu, choix ?? null],
    );
    const attente = [...new Map(lignes.filter((l) => !l.pret).map((l) => [l.sha1, l])).values()].slice(0, 40);
    const verdicts = new Map<string, { etat: 'present' | 'manquant' | 'refuse'; erreur?: string }>();
    await Promise.all(
      attente.map(async (l) => {
        const taille = await this.stockage.taille(l.cle);
        if (taille === null) return verdicts.set(l.sha1, { etat: 'manquant', erreur: 'Fichier non reçu.' });
        let erreur = taille !== l.taille ? 'Taille différente de celle annoncée.' : '';
        if (!erreur) {
          const vrai = reconnaitre(await this.stockage.debut(l.cle, Math.min(256, taille)), l.format === 'ai' ? 'x.ai' : '');
          if (vrai !== l.format) erreur = `Le contenu n’est pas du ${l.format}.`;
        }
        return verdicts.set(l.sha1, erreur ? { etat: 'refuse', erreur } : { etat: 'present' });
      }),
    );
    const bons = [...verdicts].filter(([, v]) => v.etat === 'present').map(([s]) => s);
    const refuses = [...verdicts].filter(([, v]) => v.etat === 'refuse').map(([s]) => s);
    if (bons.length || refuses.length)
      await this.bd.transaction(async (tx) => {
        if (refuses.length) {
          await tx.q('delete from medias where sha1 = any($1::text[])', [refuses]);
          await tx.q('delete from objets where sha1 = any($1::text[]) and not pret', [refuses]);
        }
        if (!bons.length) return;
        const avant = await lireFiche(tx, jeu);
        if (!avant) throw inconnu('Jeu inconnu.');
        await tx.q('update objets set pret = true where sha1 = any($1::text[])', [bons]);
        for (const l of lignes)
          if (remplacer && bons.includes(l.sha1)) await this.remplacer(tx, jeu, l.type, l.region, l.sha1);
        await tx.q('update jeux set maj = now() where id = $1', [jeu]);
        await this.noter(tx, {
          lot: randomUUID(), action: 'modifier', cible: 'jeu', id: jeu, titre: avant.titre, auteur, resume: 'medias', avant,
        });
      });
    if (refuses.length) await this.stockage.supprimer(attente.filter((l) => refuses.includes(l.sha1)).map((l) => l.cle));
    return lignes.map((l) => ({
      id: l.id as number,
      sha1: l.sha1 as string,
      type: l.type as string,
      region: l.region as string,
      ...(l.pret ? { etat: 'present' as const } : (verdicts.get(l.sha1) ?? { etat: 'manquant' as const })),
    }));
  }

  async changerMedia(id: number, change: { type?: string; region?: string } | null, auteur: Auteur) {
    return this.bd.transaction(async (tx) => {
      const [m] = await tx.q('select m.jeu_id, o.format from medias m join objets o using (sha1) where m.id = $1', [id]);
      const avant = m && (await lireFiche(tx, m.jeu_id));
      if (!m || !avant) throw inconnu('Média inconnu.');
      if (change) {
        if (change.type) {
          const essai = Media.safeParse({ type: change.type, sha1: '0'.repeat(40), format: m.format, taille: 1 });
          if (!essai.success) throw demande('Ce type n’accepte pas ce format.');
        }
        await tx.q('update medias set type = coalesce($2, type), region = coalesce($3, region) where id = $1', [
          id, change.type ?? null, change.region ?? null,
        ]);
      } else await tx.q('delete from medias where id = $1', [id]);
      await tx.q('update jeux set maj = now() where id = $1', [m.jeu_id]);
      await this.noter(tx, {
        lot: randomUUID(), action: 'modifier', cible: 'jeu', id: m.jeu_id, titre: avant.titre, auteur, resume: 'medias', avant,
      });
      return { jeu: m.jeu_id as number };
    });
  }

  /** Efface du bucket les fichiers sans fiche depuis `jours` jours, et les envois jamais finis. */
  async viderCorbeille(jours: number) {
    let octets = 0;
    let fichiers = 0;
    for (let tour = 0; tour < 20; tour++) {
      const n = await this.bd.transaction(async (tx) => {
        await tx.q(
          `delete from medias where sha1 in (select sha1 from objets where not pret and cree < now() - interval '1 day')`,
        );
        await tx.q(
          `delete from medias_societes where sha1 in (select sha1 from objets where not pret and cree < now() - interval '1 day')`,
        );
        await tx.q(
          `delete from medias_systemes where sha1 in (select sha1 from objets where not pret and cree < now() - interval '1 day')`,
        );
        await tx.q(
          `delete from medias_genres where sha1 in (select sha1 from objets where not pret and cree < now() - interval '1 day')`,
        );
        const partis = await tx.q(
          `delete from objets where sha1 in (
             select sha1 from objets where orphelin <= now() - make_interval(days => $1) and (pret or cree < now() - interval '1 day' or $1 = 0)
             limit 500 for update skip locked) returning cle, taille`,
          [jours],
        );
        if (partis.length) await this.stockage.supprimer(partis.map((o) => o.cle));
        octets += partis.reduce((a, o) => a + Number(o.taille), 0);
        fichiers += partis.length;
        return partis.length;
      });
      if (n < 500) break;
    }
    return { fichiers, octets };
  }

  /** Petit entretien, fait quand l'administrateur ouvre le tableau de bord. */
  async menage() {
    await this.bd.q(`delete from journal where date < now() - interval '180 days'`);
    await this.bd.q(`delete from essais where debut < now() - interval '1 day'`);
    return this.viderCorbeille(30);
  }

  // ------------------------------------------------------------------ systèmes

  async enregistrerSysteme(s: z.infer<typeof Systeme>, nouveau: boolean, auteur: Auteur, lot: string = randomUUID(), tx0?: Requetes) {
    const faire = async (tx: Requetes) => {
      const avant = (await tx.q('select fiche_systeme($1) as f', [s.id]))[0]?.f ?? null;
      if (nouveau && avant) throw conflit('Cet identifiant est déjà pris.');
      const lanceurs = (s.lanceurs ?? avant?.lanceurs ?? {}) as Record<string, string[]>;
      const alias = [...new Set([...s.alias, ...nomsLanceurs(lanceurs)])];
      const cles = [...new Set([s.id, s.nom, `${s.fabricant} ${s.nom}`, ...alias].map(cle).filter(Boolean))];
      const apres = { ...s, alias, cles, lanceurs, ss_id: avant?.ss_id ?? null };
      if (avant && ['nom', 'fabricant', 'categorie', 'annee', 'ordre', 'alias', 'cles'].every((k) => JSON.stringify(avant[k]) === JSON.stringify((apres as any)[k])))
        return { id: s.id, change: false };
      await tx.q(
        `insert into systemes (id, nom, fabricant, fabricant_id, categorie, annee, ordre, alias, cles, lanceurs)
         values ($1, $2, $3, assurer_fabricant($3), $4, $5, $6, $7::text[], $8::text[], $9::jsonb)
         on conflict (id) do update set nom = excluded.nom, fabricant = excluded.fabricant, fabricant_id = excluded.fabricant_id,
           categorie = excluded.categorie, annee = excluded.annee, ordre = excluded.ordre, alias = excluded.alias,
           cles = excluded.cles, lanceurs = excluded.lanceurs, maj = now()`,
        [s.id, s.nom, s.fabricant, s.categorie, s.annee, s.ordre, alias, cles, JSON.stringify(lanceurs)],
      );
      await this.noter(tx, { lot, action: avant ? 'modifier' : 'creer', cible: 'systeme', id: s.id, titre: s.nom, auteur, avant });
      return { id: s.id, change: true };
    };
    return tx0 ? faire(tx0) : this.bd.transaction(faire);
  }

  async supprimerSysteme(id: string, auteur: Auteur) {
    const lot = randomUUID();
    return this.bd.transaction(async (tx) => {
      const avant = (await tx.q('select fiche_systeme($1) as f', [id]))[0]?.f;
      if (!avant) throw inconnu('Système inconnu.');
      const jeux = await tx.q(
        `insert into journal (lot, action, cible, cible_id, titre, auteur, avant)
         select $1, 'supprimer', 'jeu', j.id::text, j.titre, $2, fiche(j.id) from jeux j where j.systeme_id = $3 returning id`,
        [lot, auteur, id],
      );
      await this.noter(tx, { lot, action: 'supprimer', cible: 'systeme', id, titre: avant.nom, auteur, avant });
      await tx.q('delete from systemes where id = $1', [id]);
      return { supprimes: jeux.length, lot };
    });
  }

  // ------------------------------------------------------------------ journal et import

  async annuler(lot: string, auteur: Auteur) {
    await this.garde.verifierPlace();
    return this.bd.transaction(async (tx) => {
      const [r] = await tx.q(
        `select annuler(coalesce(array(select id from journal where lot = $1 and not annule), '{}'), $2, $3) as n`,
        [lot, randomUUID(), auteur],
      );
      if (!r!.n) throw inconnu('Rien à annuler ici.');
      return { annules: r!.n as number };
    });
  }

  async importer(i: z.infer<typeof Import>, auteur: Auteur, lot: string) {
    await this.garde.verifierPlace();
    const bilan = { systemes: 0, crees: 0, modifies: 0, inchanges: 0, erreurs: [] as string[], medias: [] as unknown[] };
    for (const s of i.systemes) if ((await this.enregistrerSysteme(s, false, auteur, lot)).change) bilan.systemes++;
    for (const f of i.fiches) {
      try {
        const [l] = await this.bd.q(
          `select jeu_id from (
             select jeu_id, 1 as rang from roms where systeme_id = $1 and nom_norm = any($2::text[])
             union all select id, 2 from jeux where systeme_id = $1 and titre_norm = normaliser($3)
           ) x order by rang, jeu_id limit 1`,
          [f.systeme, f.roms.map((r) => r.nom.toLowerCase()), f.titre],
        );
        const { medias, ...fiche } = f;
        const r = await this.enregistrer(fiche, l?.jeu_id ?? null, auteur, lot);
        if (!l) bilan.crees++;
        else if (r.change) bilan.modifies++;
        else bilan.inchanges++;
        const liste = medias.map((m) => Media.safeParse(m)).flatMap((m) => (m.success ? [m.data] : []));
        const envois = await this.preparer(r.id, liste, auteur, false);
        bilan.medias.push(...envois.filter((e) => e.etat === 'a_envoyer').map((e) => ({ jeu: r.id, ...e })));
      } catch (e) {
        if ((e as any)?.statut === 429 || (e as any)?.statut === undefined) throw e;
        bilan.erreurs.push(`${f.titre} : ${(e as Error).message}`);
      }
    }
    return bilan;
  }

  // ------------------------------------------------------------------ fabricants, développeurs, éditeurs

  async enregistrerSociete(genre: GenreSociete, s: z.infer<typeof Societe>, id: number | null, auteur: Auteur) {
    const t = TABLES[genre];
    return this.bd.transaction(async (tx) => {
      const avant = id ? await ficheAvant(tx, genre, id) : null;
      if (id && !avant) throw inconnu('Fiche inconnue.');
      const [pris] = await tx.q(`select id from ${t.table} where nom_norm = normaliser($1) and id <> $2`, [s.nom, id ?? 0]);
      if (pris) throw conflit('Ce nom est déjà pris.');
      if (avant && avant.nom === s.nom && avant.pays === s.pays && avant.annee === s.annee && avant.site === s.site && avant.notes === s.notes)
        return { id, change: false };
      const n = id ?? (await tx.q(
        `insert into ${t.table} (nom, pays, annee, site, notes) values ($1, $2, $3, $4, $5) returning id`,
        [s.nom, s.pays, s.annee, s.site, s.notes],
      ))[0]!.id as number;
      if (id)
        await tx.q(`update ${t.table} set nom = $2, pays = $3, annee = $4, site = $5, notes = $6, maj = now() where id = $1`,
          [id, s.nom, s.pays, s.annee, s.site, s.notes]);
      if (avant && avant.nom !== s.nom) await this.renommerLiens(tx, genre, id!, s.nom);
      await this.noter(tx, {
        lot: randomUUID(), action: avant ? 'modifier' : 'creer', cible: genre, id: n, titre: s.nom, auteur, avant,
      });
      return { id: n, change: true };
    });
  }

  async supprimerSociete(genre: GenreSociete, id: number, auteur: Auteur) {
    const t = TABLES[genre];
    return this.bd.transaction(async (tx) => {
      const avant = await ficheAvant(tx, genre, id);
      if (!avant) throw inconnu('Fiche inconnue.');
      await this.noter(tx, { lot: randomUUID(), action: 'supprimer', cible: genre, id, titre: avant.nom, auteur, avant });
      await tx.q('delete from medias_societes where genre = $1 and societe_id = $2', [genre, id]);
      await tx.q(`delete from ${t.table} where id = $1`, [id]);
      return { ok: true };
    });
  }

  /** Empreintes seulement : crée ou complète une fiche par fichier. Aucun octet de ROM n’est reçu. */
  async importerRoms(entree: z.infer<typeof LotRoms>, auteur: Auteur) {
    await this.garde.verifierPlace();
    const systeme = await trouverSysteme(this.bd, entree.systeme);
    if (!systeme) throw demande('Système inconnu.');
    const lot = randomUUID();
    let crees = 0, ignores = 0;
    for (const f of entree.fichiers) {
      if (!f.crc && !f.md5 && !f.sha1) {
        ignores++;
        continue;
      }
      const [deja] = await this.bd.q(
        `select id from roms where systeme_id = $1 and (
           nom_norm = lower($2)
           or ($3::text is not null and sha1 = $3)
           or ($4::text is not null and md5 = $4)
           or ($5::text is not null and crc = $5 and (taille is null or taille = $6))
         ) limit 1`,
        [systeme, f.nom, f.sha1, f.md5, f.crc, f.taille],
      );
      if (deja) {
        ignores++;
        continue;
      }
      const titre = f.nom.replace(/\.[^.\\/]+$/, '').trim() || f.nom;
      const region = codeRegion((/\(([^)]+)\)/.exec(f.nom) ?? [])[1] ?? '');
      const rom = { nom: f.nom, taille: f.taille, crc: f.crc, md5: f.md5, sha1: f.sha1 };
      const [jeu] = await this.bd.q(
        'select id from jeux where systeme_id = $1 and titre_norm = normaliser($2) order by id limit 1',
        [systeme, titre],
      );
      try {
        if (jeu) {
          const avant = await lireFiche(this.bd, jeu.id);
          if (!avant) throw inconnu('Jeu inconnu.');
          await this.enregistrer(
            Fiche.parse({
              systeme: avant.systeme, titre: avant.titre, region: avant.region, annee: avant.annee, joueurs: avant.joueurs,
              developpeur: avant.developpeur, editeur: avant.editeur, genre: avant.genre, note: avant.note, source: avant.source,
              sorties: avant.sorties, textes: avant.textes,
              roms: [...avant.roms.map((r) => ({ nom: r.nom, taille: r.taille, crc: r.crc, md5: r.md5, sha1: r.sha1 })), rom],
            }),
            avant.id, auteur, lot,
          );
        } else {
          await this.enregistrer(
            Fiche.parse({ systeme, titre, region, source: 'import', roms: [rom] }),
            null, auteur, lot,
          );
        }
        crees++;
      } catch (e) {
        if ((e as { statut?: number }).statut === 409) ignores++;
        else throw e;
      }
    }
    return { crees, ignores, lot };
  }

  private async classerRoms(tx: Requetes, jeu: number) {
    const roms = await tx.q('select id, nom from roms where jeu_id = $1', [jeu]);
    for (const r of roms) {
      const c = classerRom(r.nom);
      await tx.q('update roms set dump = $2, langues = $3 where id = $1', [r.id, c.dump, c.langues]);
    }
  }

  /** Déclare des médias de système. SVG / AI seulement si `premium` est vrai. */
  async preparerSysteme(systeme: string, liste: z.infer<typeof MediaSysteme>[], premium: boolean) {
    if (!liste.length) return [];
    const [s] = await this.bd.q('select id from systemes where id = $1', [systeme]);
    if (!s) throw inconnu('Système inconnu.');
    const demandes = [
      ...new Map(liste.map((m) => [`${m.type} ${codeRegion(m.region)} ${m.variante} ${m.sha1}`, { ...m, region: codeRegion(m.region) }])).values(),
    ];
    for (const m of demandes) {
      if ((m.format === 'svg' || m.format === 'ai') && !premium) throw demande('Les fichiers SVG et AI sont réservés aux membres premium et à l’admin.');
    }
    const connus = await this.bd.q('select sha1 from objets where sha1 = any($1::text[])', [demandes.map((m) => m.sha1)]);
    const deja = new Set(connus.map((o) => o.sha1));
    const neufs = new Map(demandes.filter((m) => !deja.has(m.sha1)).map((m) => [m.sha1, m.taille]));
    await this.garde.verifierPlace([...neufs.values()].reduce((a, b) => a + b, 0));
    const objets = await this.bd.transaction(async (tx) => {
      const etats = new Map<string, { cle: string; mime: string; taille: number; pret: boolean }>();
      for (const m of demandes) {
        const [o] = await tx.q(
          `insert into objets as o (sha1, cle, format, mime, taille) values ($1, $2, $3, $4, $5)
           on conflict (sha1) do update set
             cle = case when o.pret then o.cle else excluded.cle end,
             format = case when o.pret then o.format else excluded.format end,
             mime = case when o.pret then o.mime else excluded.mime end,
             taille = case when o.pret then o.taille else excluded.taille end,
             cree = case when o.pret then o.cree else now() end
           returning cle, mime, taille, pret, format`,
          [m.sha1, `${m.sha1.slice(0, 2)}/${m.sha1}.${m.format}`, m.format, FORMATS[m.format], m.taille],
        );
        if (o!.pret && o!.format !== m.format) throw demande(`Ce fichier est déjà connu au format ${o!.format}.`);
        etats.set(m.sha1, o as any);
        await tx.q(
          `insert into medias_systemes (systeme_id, type, region, variante, sha1) values ($1, $2, $3, $4, $5) on conflict do nothing`,
          [systeme, m.type, m.region, m.variante, m.sha1],
        );
      }
      return etats;
    });
    return Promise.all(
      demandes.map(async (m) => {
        const o = objets.get(m.sha1)!;
        const base = { sha1: m.sha1, type: m.type, region: m.region, variante: m.variante };
        if (o.pret) return { ...base, etat: 'present' as const };
        return { ...base, etat: 'a_envoyer' as const, ...(await this.stockage.signer({ ...o, sha1: m.sha1 })) };
      }),
    );
  }

  async terminerSysteme(systeme: string, choix: string[] | undefined) {
    const lignes = await this.bd.q(
      `select m.id, m.type, m.region, m.variante, m.sha1, o.cle, o.format, o.taille, o.pret
         from medias_systemes m join objets o using (sha1)
        where m.systeme_id = $1 and ($2::text[] is null or m.sha1 = any($2)) order by m.id`,
      [systeme, choix ?? null],
    );
    const attente = [...new Map(lignes.filter((l) => !l.pret).map((l) => [l.sha1, l])).values()].slice(0, 40);
    const verdicts = new Map<string, { etat: 'present' | 'manquant' | 'refuse'; erreur?: string }>();
    await Promise.all(
      attente.map(async (l) => {
        const taille = await this.stockage.taille(l.cle);
        if (taille === null) return verdicts.set(l.sha1, { etat: 'manquant', erreur: 'Fichier non reçu.' });
        let erreur = taille !== l.taille ? 'Taille différente de celle annoncée.' : '';
        if (!erreur) {
          const debut = await this.stockage.debut(l.cle, Math.min(l.format === 'svg' ? taille : 256, taille));
          const vrai = reconnaitre(debut, l.format === 'ai' ? 'x.ai' : '');
          if (vrai !== l.format) erreur = `Le contenu n’est pas du ${l.format}.`;
          else if (l.format === 'svg' && !svgSur(debut)) erreur = 'SVG refusé : script ou contenu actif.';
        }
        return verdicts.set(l.sha1, erreur ? { etat: 'refuse', erreur } : { etat: 'present' });
      }),
    );
    const bons = [...verdicts].filter(([, v]) => v.etat === 'present').map(([s]) => s);
    const refuses = [...verdicts].filter(([, v]) => v.etat === 'refuse').map(([s]) => s);
    if (bons.length || refuses.length)
      await this.bd.transaction(async (tx) => {
        if (refuses.length) {
          await tx.q('delete from medias_systemes where sha1 = any($1::text[])', [refuses]);
          await tx.q('delete from objets where sha1 = any($1::text[]) and not pret', [refuses]);
        }
        if (bons.length) await tx.q('update objets set pret = true where sha1 = any($1::text[])', [bons]);
      });
    if (refuses.length) await this.stockage.supprimer(attente.filter((l) => refuses.includes(l.sha1)).map((l) => l.cle));
    return lignes.map((l) => ({
      id: l.id as number,
      sha1: l.sha1 as string,
      type: l.type as string,
      region: l.region as string,
      ...(l.pret ? { etat: 'present' as const } : (verdicts.get(l.sha1) ?? { etat: 'manquant' as const })),
    }));
  }

  async supprimerMediaSysteme(id: number) {
    const [m] = await this.bd.q('delete from medias_systemes where id = $1 returning id', [id]);
    if (!m) throw inconnu('Média inconnu.');
    return { ok: true };
  }

  typesSysteme = TYPES_SYSTEME;

  private async renommerLiens(tx: Requetes, genre: GenreSociete, id: number, nom: string) {
    if (genre === 'fabricants') await tx.q('update systemes set fabricant = $2, maj = now() where fabricant_id = $1', [id, nom]);
    if (genre === 'developpeurs') await tx.q('update jeux set developpeur = $2, maj = now() where developpeur_id = $1', [id, nom]);
    if (genre === 'editeurs') await tx.q('update jeux set editeur = $2, maj = now() where editeur_id = $1', [id, nom]);
  }
}

const TABLES = {
  fabricants: { table: 'fabricants' },
  developpeurs: { table: 'developpeurs' },
  editeurs: { table: 'editeurs' },
  compagnies: { table: 'compagnies' },
} as const;
type GenreSociete = keyof typeof TABLES;

const ficheAvant = (tx: Requetes, genre: GenreSociete, id: number) =>
  genre === 'compagnies'
    ? tx.q('select fiche_compagnie($1) as f', [id]).then((r) => r[0]?.f ?? null)
    : tx.q('select fiche_societe($1, $2) as f', [genre, id]).then((r) => r[0]?.f ?? null);
