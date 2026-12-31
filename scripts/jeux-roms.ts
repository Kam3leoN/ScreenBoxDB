// Jeux et ROM d’une plateforme : listes, fiches, empreintes et médias.
//   gamesRoms.bat
//   npm run jeux-roms -- --plateforme 9
//   npm run jeux-roms -- --plateforme 9 --prudent
//   npm run jeux-roms -- --plateforme 9 --sans-medias
//   npm run jeux-roms -- --plateforme 9 --locaux     seulement les jeux déjà en base
// Relancer reprend où ça s’est arrêté. Aucun fichier ROM / ISO / BIOS n’est téléchargé.
// Hôtes autorisés seulement. Aucun secret journalisé.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { ouvrirPg } from '../serveur/bd.js';
import { creerSource, lireDernierePage, UA_CATALOGUE, urlAutorisee } from '../serveur/catalogue-source.js';
import {
  ALPHAS_JEUX, lireFicheJeu, lireListeJeux, lireListeRoms, lireMediasJeu, lireRomsFiche, romAcceptable,
  urlFicheJeu, urlListeJeux, urlListeRoms, urlOngletJeu, urlsMediaJeu, type FicheJeuCatalogue, type MediaJeu, type RomListe,
} from '../serveur/catalogue-jeux.js';
import { classerRom } from '../serveur/dumps.js';
import { FORMATS, reconnaitre, TYPES } from '../serveur/modeles.js';
import { env } from './env.js';
import { sauteListe, type RepriseJeuxRoms } from './jeux-roms-reprise.js';
import { ecrireProgression, finProgression, tailleLisible } from './progression.js';

const arg = (nom: string) => {
  const i = process.argv.indexOf(nom);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const PLATEFORME = Number(arg('--plateforme') ?? '');
if (!Number.isInteger(PLATEFORME) || PLATEFORME < 1 || PLATEFORME > 1_000_000) {
  console.error('Indiquez --plateforme <id> (identifiant du système dans le catalogue).');
  process.exit(1);
}

const source = creerSource(env.SOURCE_CATALOGUE);
const PRUDENT = process.argv.includes('--prudent');
const FORCER = process.argv.includes('--forcer');
const MEDIAS = !process.argv.includes('--sans-medias');
const LOCAUX = process.argv.includes('--locaux');
let attente = PRUDENT ? 2500 : 400;
const ETAT = new URL(`../.scrape-jeux-${PLATEFORME}.json`, import.meta.url);
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ENTETES = { 'User-Agent': UA_CATALOGUE, Accept: '*/*', Referer: `${source.origine}/` };

function progression(fait: number, total: number, debut: number, extra: string, figer = false) {
  ecrireProgression(fait, total, debut, extra, figer);
}

type SuiviMedia = { fait: number; total: number; debut: number; prefixe: string };
let suiviMedia: SuiviMedia | null = null;

type Reprise = RepriseJeuxRoms;
function lireReprise(): Reprise | null {
  if (!existsSync(ETAT)) return null;
  try {
    const j = JSON.parse(readFileSync(ETAT, 'utf8')) as Reprise;
    return j?.etape ? j : null;
  } catch {
    return null;
  }
}
function ecrireReprise(r: Reprise) {
  writeFileSync(ETAT, JSON.stringify(r));
}

async function prendre(url: string, init: RequestInit = {}, suite = 0): Promise<Response> {
  if (suite > 3) throw new Error('Trop de redirections.');
  const cible = new URL(url);
  if (!urlAutorisee(source, cible)) throw new Error('Hôte refusé.');
  const r = await fetch(cible, {
    ...init,
    redirect: 'manual',
    headers: { ...ENTETES, ...(init.headers ?? {}) },
  });
  if (r.status >= 300 && r.status < 400) {
    const loc = r.headers.get('location');
    if (!loc) throw new Error('Redirection sans adresse.');
    const next = new URL(loc, cible);
    if (!urlAutorisee(source, next)) throw new Error('Redirection hors liste.');
    return prendre(next.href, init, suite + 1);
  }
  return r;
}

async function html(url: string): Promise<string> {
  for (let essai = 0; essai < 4; essai++) {
    const r = await prendre(url);
    if (r.status === 403) throw new Error('Le catalogue distant a refusé l’accès (403). Arrêt pour ne pas aggraver.');
    if (r.status === 429 || r.status >= 500) {
      attente = Math.min(Math.round(attente * 1.5) || 400, 2500);
      console.error(`Catalogue distant ${r.status}, pause ${attente} ms puis nouvel essai.`);
      await pause((PRUDENT ? 30_000 : 8_000) * (essai + 1));
      continue;
    }
    if (!r.ok) throw new Error(`Le catalogue distant a répondu ${r.status}.`);
    const t = await r.text();
    if (t.length > 4_000_000) throw new Error('Page trop grosse.');
    return t;
  }
  throw new Error('Le catalogue distant reste indisponible.');
}

const bd = ouvrirPg(env.DATABASE_URL!);
const Bucket = env.S3_BUCKET || 'medias';
const s3 = new S3Client({
  endpoint: env.AWS_ENDPOINT_URL_S3,
  region: env.AWS_REGION,
  forcePathStyle: true,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
  credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID ?? '', secretAccessKey: env.AWS_SECRET_ACCESS_KEY ?? '' },
});

async function ranger(jeu: number, type: string, region: string, octets: Uint8Array, format: string) {
  const sha1 = createHash('sha1').update(octets).digest('hex');
  const cle = `${sha1.slice(0, 2)}/${sha1}.${format}`;
  try {
    await s3.send(new HeadObjectCommand({ Bucket, Key: cle }));
  } catch (e: unknown) {
    if ((e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode !== 404) throw e;
    await s3.send(new PutObjectCommand({ Bucket, Key: cle, Body: octets, ContentType: FORMATS[format]!, ContentLength: octets.length }));
  }
  await bd.q(
    `insert into objets (sha1, cle, format, mime, taille, pret, orphelin)
     values ($1, $2, $3, $4, $5, true, null)
     on conflict (sha1) do update set pret = true, orphelin = null`,
    [sha1, cle, format, FORMATS[format], octets.length],
  );
  await bd.q(
    `insert into medias (jeu_id, type, region, sha1) values ($1, $2, $3, $4)
     on conflict do nothing`,
    [jeu, type, region, sha1],
  );
}

const mediaPresent = async (jeu: number, type: string, region: string) =>
  (await bd.q(
    `select 1 from medias m join objets o using (sha1)
      where m.jeu_id = $1 and m.type = $2 and m.region = $3 and o.pret`,
    [jeu, type, region],
  )).length > 0;

async function poserMedia(jeu: number, plateforme: number, ficheId: number, media: MediaJeu): Promise<boolean> {
  if (!FORCER && (await mediaPresent(jeu, media.type, media.region))) return false;
  const spec = TYPES[media.type];
  if (!spec) return false;
  const urls = urlsMediaJeu(source, plateforme, ficheId, media);
  let essai = 0;
  for (const url of urls) {
    essai++;
    if (suiviMedia) {
      progression(
        suiviMedia.fait,
        suiviMedia.total,
        suiviMedia.debut,
        `${suiviMedia.prefixe} ${media.type} ${media.region}  essai ${essai}/${urls.length}`,
      );
    }
    const r = await prendre(url);
    if (r.status === 403) throw new Error('Le catalogue distant a refusé l’accès (403). Arrêt pour ne pas aggraver.');
    if (!r.ok || /text\/html/i.test(r.headers.get('content-type') ?? '')) continue;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.length || buf.length > spec.max) continue;
    const format = reconnaitre(buf);
    if (!format || !spec.formats.includes(format)) continue;
    if (suiviMedia) {
      progression(
        suiviMedia.fait,
        suiviMedia.total,
        suiviMedia.debut,
        `${suiviMedia.prefixe} ${media.type} ${media.region}  ${tailleLisible(buf.length)}`,
      );
    }
    await ranger(jeu, media.type, media.region, buf, format);
    return true;
  }
  return false;
}

async function trouverJeu(systeme: string, roms: RomListe[], titre: string): Promise<number | null> {
  for (const r of roms) {
    if (r.sha1) {
      const [hit] = await bd.q('select jeu_id from roms where systeme_id = $1 and sha1 = $2 limit 1', [systeme, r.sha1]);
      if (hit) return hit.jeu_id as number;
    }
    if (r.md5) {
      const [hit] = await bd.q('select jeu_id from roms where systeme_id = $1 and md5 = $2 limit 1', [systeme, r.md5]);
      if (hit) return hit.jeu_id as number;
    }
    if (r.crc) {
      const [hit] = await bd.q(
        'select jeu_id from roms where systeme_id = $1 and crc = $2 and (taille is null or $3::bigint is null or taille = $3) limit 1',
        [systeme, r.crc, r.taille],
      );
      if (hit) return hit.jeu_id as number;
    }
    const [parNom] = await bd.q('select jeu_id from roms where systeme_id = $1 and nom_norm = lower($2) limit 1', [systeme, r.nom]);
    if (parNom) return parNom.jeu_id as number;
  }
  if (titre) {
    const [hit] = await bd.q(
      `select j.id from jeux j
        where j.systeme_id = $1 and (
          j.titre_norm = normaliser($2)
          or exists (select 1 from sorties s where s.jeu_id = j.id and s.titre_norm = normaliser($2))
        )
        order by j.id limit 1`,
      [systeme, titre],
    );
    if (hit) return hit.id as number;
  }
  return null;
}

function memeEmpreinte(a: { sha1?: string | null; md5?: string | null; crc?: string | null }, b: RomListe) {
  if (b.sha1 && a.sha1) return a.sha1 === b.sha1;
  if (b.md5 && a.md5) return a.md5 === b.md5;
  if (b.crc && a.crc) return a.crc === b.crc;
  return false;
}

async function fusionnerRom(systeme: string, jeu: number, rom: RomListe) {
  let nom = rom.nom;
  for (let essai = 0; essai < 2; essai++) {
    const [deja] = await bd.q(
      'select id, jeu_id, sha1, md5, crc from roms where systeme_id = $1 and nom_norm = lower($2)',
      [systeme, nom],
    );
    const classe = classerRom(nom);
    if (deja) {
      if (deja.jeu_id !== jeu && !memeEmpreinte(deja, rom)) {
        nom = `${rom.nom} [${rom.id}]`.slice(0, 400);
        continue;
      }
      if (deja.jeu_id !== jeu) return false;
      await bd.q(
        `update roms set
           taille = coalesce($2, taille), crc = coalesce($3, crc), md5 = coalesce($4, md5), sha1 = coalesce($5, sha1),
           dump = $6, langues = $7
         where id = $1`,
        [deja.id, rom.taille, rom.crc, rom.md5, rom.sha1, classe.dump, classe.langues],
      );
      return true;
    }
    await bd.q(
      `insert into roms (jeu_id, systeme_id, nom, taille, crc, md5, sha1, dump, langues)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [jeu, systeme, nom, rom.taille, rom.crc, rom.md5, rom.sha1, classe.dump, classe.langues],
    );
    return true;
  }
  return false;
}

async function creerJeuRom(systeme: string, rom: RomListe) {
  const brut = rom.jeu.replace(/^\[bios\]\s*/i, '').trim();
  const titre = (!brut || /^#?nongame$/i.test(brut) ? rom.nom.replace(/\.[^.]+$/, '') : brut).slice(0, 300) || rom.nom;
  const existant = await trouverJeu(systeme, [rom], titre);
  if (existant) return existant;
  const [cree] = await bd.q(
    `insert into jeux (systeme_id, titre, region, source) values ($1, $2, 'wor', 'catalogue') returning id`,
    [systeme, titre],
  );
  return cree!.id as number;
}

let sortiesDate: boolean | null = null;
async function ecrireSortie(jeu: number, s: { region: string; titre: string; annee: number | null; date: string }) {
  if (sortiesDate === null) {
    sortiesDate = (await bd.q(
      `select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'sorties' and column_name = 'date'`,
    )).length > 0;
  }
  if (sortiesDate) {
    await bd.q(
      `insert into sorties (jeu_id, region, titre, annee, date) values ($1, $2, $3, $4, $5)
       on conflict (jeu_id, region) do update set titre = excluded.titre,
         annee = coalesce(excluded.annee, sorties.annee),
         date = case when excluded.date <> '' then excluded.date else sorties.date end`,
      [jeu, s.region, s.titre, s.annee, s.date],
    );
    return;
  }
  await bd.q(
    `insert into sorties (jeu_id, region, titre, annee) values ($1, $2, $3, $4)
     on conflict (jeu_id, region) do update set titre = excluded.titre, annee = coalesce(excluded.annee, sorties.annee)`,
    [jeu, s.region, s.titre, s.annee],
  );
}

async function appliquerFiche(systeme: string, jeu: number | null, fiche: FicheJeuCatalogue, roms: RomListe[]) {
  const lot = randomUUID();
  if (jeu) {
    const [avant] = await bd.q('select fiche($1) as f', [jeu]);
    await bd.q(
      `update jeux set
         titre = $2, region = $3, annee = coalesce($4, annee), joueurs = case when $5 <> '' then $5 else joueurs end,
         developpeur = case when $6 <> '' then $6 else developpeur end,
         editeur = case when $7 <> '' then $7 else editeur end,
         genre = case when $8 <> '' then $8 else genre end,
         note = coalesce($9, note),
         developpeur_id = case when $6 <> '' then assurer_developpeur($6) else developpeur_id end,
         editeur_id = case when $7 <> '' then assurer_editeur($7) else editeur_id end,
         maj = now()
       where id = $1`,
      [jeu, fiche.titre, fiche.region, fiche.annee, fiche.joueurs, fiche.developpeur, fiche.editeur, fiche.genre, fiche.note],
    );
    await bd.q(
      `insert into journal (lot, action, cible, cible_id, titre, resume, auteur, avant)
       values ($1, 'modifier', 'jeu', $2, $3, 'catalogue', 'admin', $4::jsonb)`,
      [lot, String(jeu), fiche.titre, JSON.stringify(avant?.f ?? null)],
    );
  } else {
    const [cree] = await bd.q(
      `insert into jeux (systeme_id, titre, region, annee, joueurs, developpeur, editeur, genre, note, source,
                         developpeur_id, editeur_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'catalogue', assurer_developpeur($6), assurer_editeur($7))
       returning id`,
      [systeme, fiche.titre, fiche.region, fiche.annee, fiche.joueurs, fiche.developpeur, fiche.editeur, fiche.genre, fiche.note],
    );
    jeu = cree!.id as number;
    await bd.q(
      `insert into journal (lot, action, cible, cible_id, titre, resume, auteur, avant)
       values ($1, 'creer', 'jeu', $2, $3, 'catalogue', 'admin', null)`,
      [lot, String(jeu), fiche.titre],
    );
  }
  for (const s of fiche.sorties) await ecrireSortie(jeu, s);
  for (const [langue, texte] of Object.entries(fiche.textes)) {
    await bd.q(
      `insert into textes (jeu_id, langue, texte) values ($1, $2, $3)
       on conflict (jeu_id, langue) do update set texte = excluded.texte`,
      [jeu, langue, texte],
    );
  }
  let nRoms = 0;
  for (const rom of roms.filter(romAcceptable)) {
    if (await fusionnerRom(systeme, jeu, rom)) nRoms++;
  }
  return { jeu, nRoms };
}

async function traiterPageListe(kind: 'jeux' | 'roms', page: string, reste: boolean) {
  let n = 0;
  if (kind === 'roms') {
    for (const rom of lireListeRoms(page).filter(romAcceptable)) {
      n++;
      const [local] = await bd.q(
        `select id, jeu_id from roms where systeme_id = $1 and (
           nom_norm = lower($2)
           or ($3::text is not null and sha1 = $3)
           or ($4::text is not null and md5 = $4)
           or ($5::text is not null and crc = $5 and (taille is null or taille = $6))
         ) limit 1`,
        [systemeId, rom.nom, rom.sha1, rom.md5, rom.crc, rom.taille],
      );
      if (local) await fusionnerRom(systemeId, local.jeu_id as number, rom);
      else {
        const jeu = (rom.jeu ? await trouverJeu(systemeId, [rom], rom.jeu) : null)
          ?? await trouverJeu(systemeId, [rom], rom.nom.replace(/\.[^.]+$/, ''));
        if (jeu) await fusionnerRom(systemeId, jeu, rom);
        else if (reste && !LOCAUX) await fusionnerRom(systemeId, await creerJeuRom(systemeId, rom), rom);
      }
    }
  } else {
    for (const j of lireListeJeux(page)) {
      jeuxVus.set(j.id, j.nom);
      n++;
    }
  }
  return n;
}

async function pagesListe(
  kind: 'jeux' | 'roms',
  reprise: Reprise | null,
  saute: boolean,
  reste = false,
): Promise<{ saute: boolean }> {
  const etape = reste ? 'reste' : kind === 'roms' ? 'roms' : 'jeux';
  const nomPhase = reste ? 'reste' : kind;
  let skip = saute && sauteListe(reprise, etape);
  const debut = Date.now();
  let pagesFaites = 0;
  let pagesTotal = 0;
  let vues = 0;
  for (const alpha of ALPHAS_JEUX) {
    if (skip && reprise && alpha !== reprise.alpha) continue;
    progression(pagesFaites, Math.max(pagesTotal, 1), debut, `${nomPhase} alpha ${alpha}  (téléchargement page 1)`, true);
    await pause(attente);
    const url0 = kind === 'roms' ? urlListeRoms(source, PLATEFORME, alpha, 0) : urlListeJeux(source, PLATEFORME, alpha, 0);
    const premiere = await html(url0);
    const derniere = lireDernierePage(premiere, kind === 'roms' ? 'romsinfos' : 'gamesinfos');
    const pagesAlpha = derniere + 1;
    pagesTotal += pagesAlpha;
    for (let n = 0; n <= derniere; n++) {
      if (skip && reprise && alpha === reprise.alpha && n <= (reprise.page ?? -1)) {
        pagesFaites++;
        continue;
      }
      skip = false;
      let page = premiere;
      if (n > 0) {
        progression(
          pagesFaites + 1,
          pagesTotal,
          debut,
          `${nomPhase} alpha ${alpha}  page ${n + 1}/${pagesAlpha}  (téléchargement)`,
          true,
        );
        await pause(attente);
        const url = kind === 'roms' ? urlListeRoms(source, PLATEFORME, alpha, n) : urlListeJeux(source, PLATEFORME, alpha, n);
        page = await html(url);
      } else {
        progression(
          pagesFaites + 1,
          pagesTotal,
          debut,
          `${nomPhase} alpha ${alpha}  page 1/${pagesAlpha}  (téléchargement)`,
          true,
        );
      }
      pagesFaites++;
      const nPage = await traiterPageListe(kind, page, reste);
      vues += nPage;
      const unite = kind === 'roms' ? 'ROM' : 'jeux';
      progression(
        pagesFaites,
        pagesTotal,
        debut,
        `${nomPhase} alpha ${alpha}  page ${n + 1}/${pagesAlpha}  · ${nPage} ${unite} · ${vues} vues`,
        true,
      );
      ecrireReprise({ etape, alpha, page: n });
    }
  }
  finProgression();
  console.log(`${nomPhase} : ${pagesFaites} page(s), ${vues} ${kind === 'roms' ? 'ROM' : 'jeux'}.`);
  return { saute: skip };
}

const bilan = { roms: 0, jeux: 0, fiches: 0, medias: 0, ignores: 0, erreurs: 0 };
let systemeId = '';
const jeuxVus = new Map<number, string>();

try {
  const [systeme] = await bd.q('select id, nom from systemes where ss_id = $1', [PLATEFORME]);
  if (!systeme) {
    console.error(`Aucun système local n’est relié à l’identifiant ${PLATEFORME}. Lancez d’abord npm run lanceurs.`);
    process.exit(1);
  }
  systemeId = systeme.id as string;
  console.log(`Plateforme ${PLATEFORME} → ${systeme.id} (${systeme.nom}). Relancer reprend où ça s’est arrêté.`);
  console.log('Les fichiers restent hors base : seules les empreintes, métadonnées et médias sont enregistrés.');

  const reprise = FORCER ? null : lireReprise();
  if (reprise?.etape === 'fin') {
    console.log('Cette plateforme est déjà terminée. Relancer avec --forcer pour tout reprendre.');
  } else {
    if (!reprise || reprise.etape === 'roms') {
      console.log('Listes ROM…');
      await pagesListe('roms', reprise?.etape === 'roms' ? reprise : null, sauteListe(reprise, 'roms'));
      ecrireReprise({ etape: 'jeux' });
    }
    if (!reprise || reprise.etape === 'roms' || reprise.etape === 'jeux') {
      const deja = lireReprise();
      console.log('Listes jeux…');
      await pagesListe('jeux', deja?.etape === 'jeux' ? deja : null, sauteListe(deja, 'jeux'));
      ecrireReprise({ etape: 'fiches' });
    } else if (reprise.etape === 'fiches' || reprise.etape === 'reste') {
      const deja = lireReprise();
      console.log('Listes jeux…');
      await pagesListe('jeux', null, false);
      if (deja) ecrireReprise(deja);
    }

    const liste = [...jeuxVus.entries()].sort((a, b) => a[0] - b[0]);
    const sauteFiches = lireReprise()?.etape === 'reste';
    const apres = lireReprise()?.etape === 'fiches' ? (lireReprise()?.jeu ?? 0) : 0;
    const aFaire = sauteFiches ? [] : liste.filter(([id]) => id > apres);
    console.log(`Fiches : ${aFaire.length} jeux à parcourir${apres ? ` (après ${apres})` : ''} · ${attente} ms.`);
    const debut = Date.now();
    let vus = 0;
    for (const [id, nomListe] of aFaire) {
      vus++;
      try {
        progression(vus, aFaire.length, debut, `jeu ${id} ${nomListe}  (lecture)`);
        await pause(attente);
        const fiche = lireFicheJeu(await html(urlFicheJeu(source, PLATEFORME, id)), id);
        if (!fiche) {
          bilan.erreurs++;
          finProgression();
          console.error(`fiche ${id} ${nomListe} : page illisible`);
          ecrireReprise({ etape: 'fiches', jeu: id });
          continue;
        }
        progression(vus, aFaire.length, debut, `jeu ${id} ${fiche.titre}  (onglet ROM)`);
        await pause(attente);
        const roms = lireRomsFiche(await html(urlOngletJeu(source, id, 'gameinfosroms'))).filter(romAcceptable);
        let medias: MediaJeu[] = [];
        if (MEDIAS) {
          progression(vus, aFaire.length, debut, `jeu ${id} ${fiche.titre}  (onglet médias)`);
          await pause(attente);
          medias = lireMediasJeu(await html(urlOngletJeu(source, id, 'gameinfosmedias')));
        }
        let jeu = await trouverJeu(systemeId, roms, fiche.titre);
        if (!jeu) jeu = await trouverJeu(systemeId, roms, nomListe);
        if (!jeu && LOCAUX) {
          bilan.ignores++;
          ecrireReprise({ etape: 'fiches', jeu: id });
          progression(vus, aFaire.length, debut, `jeu ${id} ${fiche.titre}  (absent en local, sauté)`);
          continue;
        }
        const pose = await appliquerFiche(systemeId, jeu, fiche, roms);
        bilan.fiches++;
        bilan.roms += pose.nRoms;
        if (MEDIAS) {
          let i = 0;
          for (const media of medias) {
            i++;
            const prefixe = `jeu ${id} ${fiche.titre}  média ${i}/${medias.length}`;
            suiviMedia = { fait: vus, total: aFaire.length, debut, prefixe };
            progression(vus, aFaire.length, debut, `${prefixe} ${media.type} ${media.region}`);
            await pause(attente);
            if (await poserMedia(pose.jeu, PLATEFORME, id, media)) bilan.medias++;
            suiviMedia = null;
          }
        }
        ecrireReprise({ etape: 'fiches', jeu: id });
        progression(vus, aFaire.length, debut, `jeu ${id} ${fiche.titre}  · ${bilan.medias} médias · ${bilan.erreurs} err.`);
      } catch (e) {
        suiviMedia = null;
        if (/403|Hôte refusé|Redirection/.test((e as Error).message)) throw e;
        bilan.erreurs++;
        finProgression();
        console.error(`fiche ${id} ${nomListe} : ${(e as Error).message}`);
        ecrireReprise({ etape: 'fiches', jeu: id });
      }
    }
    finProgression();
    const repriseReste = lireReprise();
    ecrireReprise(repriseReste?.etape === 'reste' ? repriseReste : { etape: 'reste' });
    console.log('Rattachement des ROM encore absentes…');
    await pagesListe('roms', repriseReste?.etape === 'reste' ? repriseReste : null, sauteListe(repriseReste, 'reste'), true);
    ecrireReprise({ etape: 'fin' });
    bilan.jeux = jeuxVus.size;
    const [compte] = await bd.q(
      `select (select count(*)::int from jeux where systeme_id = $1) as jeux,
              (select count(*)::int from roms where systeme_id = $1) as roms`,
      [systemeId],
    );
    console.log(JSON.stringify({ ...bilan, enBase: compte }));
  }
} finally {
  await bd.fermer();
}
