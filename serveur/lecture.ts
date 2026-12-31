// Lecture publique, au format api2.
import type { Requetes } from './bd.js';
import { demande, inconnu } from './erreurs.js';
import { cle } from './modeles.js';

export interface MediaFiche {
  id: number;
  type: string;
  region: string;
  sha1: string;
  format: string;
  taille: number;
}
export interface RomFiche {
  id?: number;
  nom: string;
  taille: number | null;
  crc: string | null;
  md5: string | null;
  sha1: string | null;
}
export interface FicheJeu {
  id: number;
  systeme: string;
  titre: string;
  region: string;
  annee: number | null;
  joueurs: string;
  developpeur: string;
  developpeur_id?: number | null;
  editeur: string;
  editeur_id?: number | null;
  genre: string;
  note: number | null;
  source: string;
  sorties: { region: string; titre: string; annee: number | null; date?: string }[];
  textes: Record<string, string>;
  roms: RomFiche[];
  medias: MediaFiche[];
}

export const enTete = { APIversion: '2.0', success: 'true', error: '' };
export const adresseMedia = (adresse: string, id: number) => `${adresse}/api2/mediaJeu.php?media=${id}`;

export function publier(f: FicheJeu, nomSysteme: string, adresse: string) {
  const parRegion = new Map<string, { titre: string; annee: number | null; date: string }>([
    [f.region, { titre: f.titre, annee: f.annee, date: '' }],
  ]);
  for (const s of f.sorties) {
    const deja = parRegion.get(s.region);
    parRegion.set(s.region, {
      titre: s.titre || deja?.titre || '',
      annee: s.annee ?? deja?.annee ?? null,
      date: s.date || deja?.date || '',
    });
  }
  const langues = Object.keys(f.textes).sort((a, b) => rang(a) - rang(b));
  return {
    id: String(f.id),
    noms: [...parRegion].filter(([, s]) => s.titre).map(([region, s]) => ({ region, text: s.titre })),
    systeme: { id: f.systeme, text: nomSysteme },
    editeur: { id: f.editeur_id ? String(f.editeur_id) : '', text: f.editeur },
    developpeur: { id: f.developpeur_id ? String(f.developpeur_id) : '', text: f.developpeur },
    joueurs: { text: f.joueurs },
    note: { text: f.note === null ? '' : String(f.note) },
    synopsis: langues.map((langue) => ({ langue, text: f.textes[langue] })),
    dates: [...parRegion].filter(([, s]) => s.date || s.annee).map(([region, s]) => ({ region, text: s.date || String(s.annee) })),
    genres: f.genre ? [{ noms: [{ langue: 'fr', text: f.genre }] }] : [],
    medias: f.medias.map((m) => ({
      type: m.type,
      region: m.region,
      format: m.format,
      url: adresseMedia(adresse, m.id),
      size: String(m.taille),
      sha1: m.sha1,
    })),
    roms: f.roms.map((r) => ({
      id: String(r.id ?? ''),
      romfilename: r.nom,
      romsize: r.taille === null ? '' : String(r.taille),
      romcrc: r.crc ?? '',
      rommd5: r.md5 ?? '',
      romsha1: r.sha1 ?? '',
    })),
  };
}
const rang = (l: string) => (l === 'fr' ? 0 : l === 'en' ? 1 : 2);

/** Identifiant ScreenBox, ou n'importe quel nom de dossier connu (« snes »). */
export async function trouverSysteme(bd: Requetes, valeur: string): Promise<string | null> {
  const c = cle(valeur);
  if (!c) return null;
  const [l] = await bd.q(
    `select id from systemes where id = $1 or cles @> array[$2]::text[]
      order by (id = $1) desc, (cles[1] = $2) desc, ordre, id limit 1`,
    [valeur.trim().toLowerCase(), c],
  );
  return l?.id ?? null;
}

const parametre = (p: URLSearchParams, ...noms: string[]) => {
  for (const n of noms) {
    const v = p.get(n)?.replace(/\u0000/g, '').trim();
    if (v) return v.slice(0, 400);
  }
  return '';
};

async function systemeDemande(bd: Requetes, p: URLSearchParams): Promise<string | null> {
  const v = parametre(p, 'systeme', 'systemeid');
  if (!v) return null;
  const id = await trouverSysteme(bd, v);
  if (!id) throw inconnu('Système inconnu.');
  return id;
}

export async function jeuInfos(bd: Requetes, p: URLSearchParams, adresse: string) {
  const numero = parametre(p, 'gameid');
  let id: number | undefined;
  if (numero) {
    if (!/^\d{1,9}$/.test(numero)) throw demande('gameid doit être un nombre.');
    id = Number(numero);
  } else {
    const nom = parametre(p, 'romnom').replace(/^.*[\\/]/, '').toLowerCase();
    const hexa = (n: string, l: number) => {
      const v = parametre(p, n).toLowerCase();
      return new RegExp(`^[0-9a-f]{${l}}$`).test(v) ? v : null;
    };
    const [crc, md5, sha1] = [hexa('crc', 8), hexa('md5', 32), hexa('sha1', 40)];
    if (!nom && !crc && !md5 && !sha1) throw demande('Donnez gameid, romnom, crc, md5 ou sha1.');
    const systeme = await systemeDemande(bd, p);
    if (!systeme && !crc && !md5 && !sha1) throw demande('Donnez le système avec romnom.');
    const taille = /^\d{1,15}$/.test(parametre(p, 'romtaille')) ? Number(parametre(p, 'romtaille')) : null;
    const radical = nom.replace(/\.[a-z0-9]{1,5}$/, '');
    // Le contenu d'abord, puis le nom exact, puis le nom sans son extension.
    const [l] = await bd.q(
      `select jeu_id from roms
        where ($1::text is null or systeme_id = $1)
          and (sha1 = $2 or md5 = $3 or crc = $4 or ($1::text is not null and $5 <> '' and (nom_norm = $5 or radical = $6)))
        order by (sha1 is not distinct from $2 and $2::text is not null) desc,
                 (md5 is not distinct from $3 and $3::text is not null) desc,
                 (crc is not distinct from $4 and $4::text is not null) desc,
                 (nom_norm = $5) desc, (taille is not distinct from $7::bigint) desc, id
        limit 1`,
      [systeme, sha1, md5, crc, nom, radical, taille],
    );
    id = l?.jeu_id;
  }
  const [l] = id
    ? await bd.q(
        `select fiche(j.id) as f, s.nom from jeux j join systemes s on s.id = j.systeme_id where j.id = $1`,
        [id],
      )
    : [];
  if (!l) throw inconnu('Jeu inconnu de ScreenBox DB.');
  return { header: enTete, response: { jeu: publier(l.f, l.nom, adresse) } };
}

/** Condition de recherche partagée avec l'admin ; $1 est le texte cherché. */
export const CHERCHE = `(
  j.titre_norm like all (select '%' || m || '%' from unnest(string_to_array(normaliser($1), ' ')) m)
  or j.titre_norm % normaliser($1)
  or j.id in (select o.jeu_id from sorties o
               where o.titre_norm like all (select '%' || m || '%' from unnest(string_to_array(normaliser($1), ' ')) m)))`;
export const PERTINENCE = `(j.titre_norm = normaliser($1)) desc, (j.titre_norm like normaliser($1) || '%') desc,
  similarity(j.titre_norm, normaliser($1)) desc, j.titre_norm, j.id`;

export async function jeuRecherche(bd: Requetes, p: URLSearchParams, adresse: string) {
  const texte = parametre(p, 'recherche').slice(0, 200);
  if (!cle(texte)) throw demande('Donnez le texte à chercher dans recherche.');
  const systeme = await systemeDemande(bd, p);
  const lignes = await bd.q(
    `select fiche(x.id) as f, x.nom from (
       select j.id, s.nom, row_number() over (order by ${PERTINENCE}) as rang
         from jeux j join systemes s on s.id = j.systeme_id
        where normaliser($1) <> '' and ($2::text is null or j.systeme_id = $2) and ${CHERCHE}
        order by rang limit 30) x order by x.rang`,
    [texte, systeme],
  );
  if (!lignes.length) throw inconnu('Aucun jeu trouvé.');
  return { header: enTete, response: { jeux: lignes.map((l) => publier(l.f, l.nom, adresse)) } };
}

const SOCIETES = {
  fabricants: { table: 'fabricants', lien: 'systemes', cle: 'fabricant_id' },
  developpeurs: { table: 'developpeurs', lien: 'jeux', cle: 'developpeur_id' },
  editeurs: { table: 'editeurs', lien: 'jeux', cle: 'editeur_id' },
} as const;
export type GenreSociete = keyof typeof SOCIETES;
export type GenreFiche = GenreSociete | 'compagnies';

export async function societesListe(bd: Requetes, genre: GenreSociete) {
  const s = SOCIETES[genre];
  const lignes = await bd.q(
    `select x.id, x.nom, x.pays, x.annee, x.site, x.ss_id, x.ss_nom, x.jeux_edites, x.jeux_developpes, x.hacks,
            (select count(*) from ${s.lien} l where l.${s.cle} = x.id)::int as nombre
       from ${s.table} x order by x.nom_norm, x.id`,
  );
  return {
    header: enTete,
    response: {
      [genre]: lignes.map((x) => ({
        id: String(x.id), nom: x.nom, pays: x.pays, annee: x.annee === null ? '' : String(x.annee),
        site: x.site, ss_id: x.ss_id ? String(x.ss_id) : '', ss_nom: x.ss_nom,
        jeux_edites: x.jeux_edites === null ? '' : String(x.jeux_edites),
        jeux_developpes: x.jeux_developpes === null ? '' : String(x.jeux_developpes),
        hacks: x.hacks === null ? '' : String(x.hacks),
        [s.lien]: x.nombre,
      })),
    },
  };
}

export async function societeInfos(bd: Requetes, genre: GenreSociete, id: number, adresse: string) {
  const [f] = await bd.q('select fiche_societe($1, $2) as f', [genre, id]);
  if (!f?.f) throw inconnu('Compagnie inconnue.');
  const fiche = f.f as Record<string, unknown> & { medias: { id: number; type: string; sha1: string; format: string; taille: number }[] };
  const { systemes, jeux } = await liensSociete(bd, genre, id);
  return {
    header: enTete,
    response: {
      societe: {
        ...fiche,
        id: String(fiche.id),
        ss_id: fiche.ss_id ? String(fiche.ss_id) : '',
        medias: (fiche.medias ?? []).map((m) => ({
          type: m.type, format: m.format, sha1: m.sha1, size: String(m.taille),
          url: `${adresse}/api2/mediaSociete.php?media=${m.id}`,
        })),
        systemes,
        jeux,
      },
    },
  };
}

export async function liensSociete(bd: Requetes, genre: GenreSociete, id: number) {
  if (genre === 'fabricants') {
    const systemes = await bd.q(
      `select s.id, s.nom, s.categorie, s.annee, (select count(*) from jeux j where j.systeme_id = s.id)::int as jeux
         from systemes s where s.fabricant_id = $1 order by s.ordre, s.nom`,
      [id],
    );
    const jeux = await bd.q(
      `select j.id, j.titre, j.systeme_id as systeme, s.nom as systeme_nom, j.annee
         from jeux j join systemes s on s.id = j.systeme_id
        where s.fabricant_id = $1 order by j.titre_norm, j.id limit 500`,
      [id],
    );
    return { systemes, jeux };
  }
  const cle = genre === 'developpeurs' ? 'developpeur_id' : 'editeur_id';
  const jeux = await bd.q(
    `select j.id, j.titre, j.systeme_id as systeme, s.nom as systeme_nom, j.annee
       from jeux j join systemes s on s.id = j.systeme_id
      where j.${cle} = $1 order by j.titre_norm, j.id limit 500`,
    [id],
  );
  const systemes = await bd.q(
    `select s.id, s.nom, s.categorie, s.annee, count(*)::int as jeux
       from jeux j join systemes s on s.id = j.systeme_id
      where j.${cle} = $1 group by s.id order by s.nom`,
    [id],
  );
  return { systemes, jeux };
}

export async function liensCompagnie(bd: Requetes, id: number) {
  const [c] = await bd.q('select nom_norm, ss_id from compagnies where id = $1', [id]);
  if (!c) return { systemes: [], jeux: [], roles: [] };
  const roles = await bd.q(
    `select 'fabricants' as genre, id, nom from fabricants where nom_norm = $1 or ($2::integer is not null and ss_id = $2)
     union all
     select 'developpeurs', id, nom from developpeurs where nom_norm = $1 or ($2::integer is not null and ss_id = $2)
     union all
     select 'editeurs', id, nom from editeurs where nom_norm = $1 or ($2::integer is not null and ss_id = $2)`,
    [c.nom_norm, c.ss_id],
  );
  const systemes = await bd.q(
    `select s.id, s.nom, s.categorie, s.annee, (select count(*) from jeux j where j.systeme_id = s.id)::int as jeux
       from systemes s join fabricants f on f.id = s.fabricant_id
      where f.nom_norm = $1 or ($2::integer is not null and f.ss_id = $2)
      order by s.ordre, s.nom`,
    [c.nom_norm, c.ss_id],
  );
  const jeux = await bd.q(
    `select j.id, j.titre, j.systeme_id as systeme, s.nom as systeme_nom, j.annee
       from jeux j join systemes s on s.id = j.systeme_id
       left join developpeurs d on d.id = j.developpeur_id
       left join editeurs e on e.id = j.editeur_id
      where d.nom_norm = $1 or e.nom_norm = $1
         or ($2::integer is not null and (d.ss_id = $2 or e.ss_id = $2))
      order by j.titre_norm, j.id limit 500`,
    [c.nom_norm, c.ss_id],
  );
  return { systemes, jeux, roles };
}

export async function systemesListe(bd: Requetes) {
  const lignes = await bd.q('select * from systemes order by ordre, id');
  const ids = new Set(lignes.map((s) => cle(s.id)));
  return {
    header: enTete,
    response: {
      systemes: lignes.map((s) => {
        // Un alias qui est aussi l'identifiant d'une autre console la masquerait chez le client.
        const permis = (n: string) => !ids.has(cle(n)) || cle(n) === cle(s.id);
        const alias = (s.alias as string[]).filter((n) => !n.includes(',') && permis(n));
        const lanceurs = (s.lanceurs ?? {}) as Record<string, string[]>;
        const nomLanceur = (k: string) => (lanceurs[k] ?? []).filter((n) => !n.includes(',') && permis(n)).join(',');
        return {
          id: s.id,
          noms: {
            ...(permis(s.nom) ? { nom_eu: s.nom.replaceAll(',', ' ') } : {}),
            ...(nomLanceur('recalbox') ? { nom_recalbox: nomLanceur('recalbox') } : {}),
            ...(nomLanceur('retropie') ? { nom_retropie: nomLanceur('retropie') } : {}),
            ...(nomLanceur('launchbox') ? { nom_launchbox: nomLanceur('launchbox') } : {}),
            ...(nomLanceur('hyperspin') ? { nom_hyperspin: nomLanceur('hyperspin') } : {}),
            ...(nomLanceur('thegamesdb') ? { nom_thegamesdb: nomLanceur('thegamesdb') } : {}),
            noms_commun: [s.id, ...alias].join(','),
          },
          compagnie: s.fabricant,
          fabricant_id: s.fabricant_id ? String(s.fabricant_id) : '',
          type: s.categorie,
          datedebut: s.annee === null ? '' : String(s.annee),
        };
      }),
    },
  };
}

function pagination(p: URLSearchParams, defaut: number, max: number) {
  const c = p.get('curseur') || '0';
  const l = p.get('limite') || String(defaut);
  if (!/^\d{1,9}$/.test(c) || !/^\d{1,5}$/.test(l)) throw demande('curseur et limite doivent être des nombres.');
  return { curseur: Number(c), limite: Math.min(Math.max(Number(l), 1), max) };
}

export async function exporter(bd: Requetes, p: URLSearchParams, adresse: string) {
  const { curseur, limite } = pagination(p, 500, 1000);
  const lignes = await bd.q(
    `select fiche(j.id) as f, s.nom from (select id, systeme_id from jeux where id > $1 order by id limit $2) j
       join systemes s on s.id = j.systeme_id order by j.id`,
    [curseur, limite],
  );
  const suivant = lignes.length === limite ? String(lignes.at(-1)!.f.id) : null;
  return { fiches: lignes.map((l) => l.f as FicheJeu), jeux: lignes.map((l) => publier(l.f, l.nom, adresse)), suivant };
}

const COLONNES = [
  'id', 'systeme', 'titre', 'region', 'annee', 'joueurs', 'developpeur', 'editeur', 'genre', 'note', 'source',
  'synopsis_fr', 'synopsis_en', 'roms', 'medias',
] as const;
export function csv(fiches: FicheJeu[], adresse: string): string {
  // Un tableur ne doit jamais prendre un titre pour une formule.
  const c = (v: unknown) => {
    const s = String(v ?? '');
    return `"${(/^[=+\-@\t]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`;
  };
  const lignes = fiches.map((f) =>
    [
      f.id, f.systeme, f.titre, f.region, f.annee, f.joueurs, f.developpeur, f.editeur, f.genre, f.note, f.source,
      f.textes.fr, f.textes.en, f.roms.map((r) => r.nom).join(' | '),
      f.medias.map((m) => `${m.type}:${adresseMedia(adresse, m.id)}`).join(' | '),
    ].map(c).join(';'),
  );
  return '\ufeff' + [COLONNES.join(';'), ...lignes].join('\r\n') + '\r\n';
}

const nomFichier = (s: string) =>
  s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '') || 'jeu';

export async function manifeste(bd: Requetes, p: URLSearchParams, adresse: string) {
  const { curseur, limite } = pagination(p, 1000, 2000);
  const lignes = await bd.q(
    `select m.id, m.jeu_id, j.systeme_id, j.titre, m.type, m.region, m.sha1, o.format, o.taille
       from medias m join objets o using (sha1) join jeux j on j.id = m.jeu_id
      where m.id > $1 and o.pret order by m.id limit $2`,
    [curseur, limite],
  );
  const [total] = await bd.q(
    `select count(*)::int as nombre, coalesce(sum(o.taille), 0)::float8 as octets
       from medias m join objets o using (sha1) where o.pret`,
  );
  return {
    header: enTete,
    response: {
      total,
      medias: lignes.map((m) => ({
        id: String(m.id),
        jeu: String(m.jeu_id),
        systeme: m.systeme_id,
        titre: m.titre,
        type: m.type,
        region: m.region,
        format: m.format,
        size: String(m.taille),
        sha1: m.sha1,
        url: adresseMedia(adresse, m.id),
        fichier: `${m.systeme_id}/${nomFichier(m.titre)} [${m.jeu_id}]/${m.type}-${m.region}-${m.id}.${m.format}`,
      })),
      suivant: lignes.length === limite ? String(lignes.at(-1)!.id) : null,
    },
  };
}
