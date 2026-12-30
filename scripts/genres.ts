// Genres : noms traduits, hiérarchie, pictogrammes, logos (PNG et SVG) et fonds d'écran.
//   npm run genres                     genres + médias manquants, depuis donnees/genres.json
//   npm run genres -- --sans-medias    noms et hiérarchie seulement
//   npm run genres -- --source         relit d'abord la liste en ligne (une page) et met le JSON à jour
//   npm run genres -- --forcer         retélécharge aussi les médias déjà présents
//   npm run genres -- --prudent        rythme lent (1,5 s entre deux fichiers)
// Médias et relecture demandent SOURCE_CATALOGUE dans .env.local. Relancer reprend où ça s'est arrêté.
// Hôtes de la source seulement, aucun secret dans le journal.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import sharp from 'sharp';
import { ouvrirPg } from '../serveur/bd.js';
import {
  creerSource, lireGroupes, type Source, type TypeMediaGroupe, UA_CATALOGUE, urlAutorisee, urlGroupes, urlMediaGroupe, urlsMediaGroupe,
} from '../serveur/catalogue-source.js';
import { FORMATS, reconnaitre } from '../serveur/modeles.js';
import { svgSur } from '../serveur/svg.js';
import { env } from './env.js';

const FICHIER = new URL('../donnees/genres.json', import.meta.url);
const RELIRE = process.argv.includes('--source');
const MEDIAS = !process.argv.includes('--sans-medias');
const FORCER = process.argv.includes('--forcer');
const RYTHME = process.argv.includes('--prudent') ? 1500 : 350;
const MAX: Record<TypeMediaGroupe, number> = {
  pictoliste: 1024 ** 2, 'logo-monochrome': 4 * 1024 ** 2, 'logo-monochrome-svg': 2 * 1024 ** 2,
  logo: 4 * 1024 ** 2, 'logo-svg': 2 * 1024 ** 2, background: 9 * 1024 ** 2,
};
const ACCEPTES: Record<TypeMediaGroupe, string[]> = {
  pictoliste: ['png'], 'logo-monochrome': ['png'], 'logo-monochrome-svg': ['svg'],
  logo: ['png'], 'logo-svg': ['svg'], background: ['jpg', 'png', 'webp'],
};
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

interface MediaJson { format: string; taille: number }
interface GenreJson {
  id: number; parent: number | null; principal: boolean; code: string; ordre: number;
  noms: Record<string, string | null>; jeux_recenses: number | null; medias: Partial<Record<TypeMediaGroupe, MediaJson>>;
}
interface Releve { releve: string; note?: string; langues: string[]; types?: Record<string, string>; genres: GenreJson[] }

// L'adresse du catalogue ne sert qu'à relire la liste ou à télécharger les médias.
const source = RELIRE || MEDIAS ? creerSource(env.SOURCE_CATALOGUE) : null;
const site = (): Source => source!;

async function prendre(url: string, init: RequestInit = {}, suite = 0): Promise<Response> {
  if (suite > 3) throw new Error('Trop de redirections.');
  const cible = new URL(url);
  if (!urlAutorisee(site(), cible)) throw new Error('Hôte refusé.');
  const r = await fetch(cible, { ...init, redirect: 'manual', headers: { 'User-Agent': UA_CATALOGUE, Accept: '*/*', ...(init.headers ?? {}) } });
  if (r.status >= 300 && r.status < 400) {
    const loc = r.headers.get('location');
    if (!loc) throw new Error('Redirection sans adresse.');
    const next = new URL(loc, cible);
    if (!urlAutorisee(site(), next)) throw new Error('Redirection hors liste.');
    return prendre(next.href, init, suite + 1);
  }
  return r;
}

/** Réponse utilisable, avec quelques essais espacés ; null si le fichier n'existe pas. */
async function obtenir(url: string, init: RequestInit = {}): Promise<Response | null> {
  for (let essai = 0; essai < 4; essai++) {
    const r = await prendre(url, init);
    if (r.status === 403) throw new Error('Le catalogue distant a refusé l’accès (403). Arrêt pour ne pas aggraver.');
    if (r.status === 404) return null;
    if (r.status === 429 || r.status >= 500) {
      console.error(`Catalogue distant : ${r.status}, pause avant nouvel essai.`);
      await pause(10_000 * (essai + 1));
      continue;
    }
    if (!r.ok) throw new Error(`Le catalogue distant a répondu ${r.status}.`);
    // Une page HTML à la place d'un fichier : le média n'existe pas.
    if (init.method !== 'HEAD' && /text\/html/i.test(r.headers.get('content-type') ?? '') && !url.includes('groupes.php')) return null;
    return r;
  }
  throw new Error('Le catalogue distant reste indisponible.');
}

/** Relit groupes.php et vérifie l'adresse de chaque média annoncé. */
async function relire(ancien: Releve): Promise<Releve> {
  const r = await obtenir(urlGroupes(site()));
  if (!r) throw new Error('Liste des genres introuvable.');
  const html = await r.text();
  if (html.length > 5_000_000) throw new Error('Page trop grosse.');
  const groupes = lireGroupes(html);
  if (groupes.length < 50) throw new Error(`Liste incomplète (${groupes.length} genres) : rien n’est modifié.`);
  const genres: GenreJson[] = [];
  for (const g of groupes) {
    const medias: GenreJson['medias'] = {};
    for (const [type, present] of Object.entries(g.medias) as [TypeMediaGroupe, boolean][]) {
      if (!present) continue;
      for (const url of urlsMediaGroupe(site(), g.id, type)) {
        const h = await obtenir(url, { method: 'HEAD' });
        await pause(120);
        if (!h || /text\/html/i.test(h.headers.get('content-type') ?? '')) continue;
        medias[type] = { format: url.split('.').pop()!, taille: Number(h.headers.get('content-length') ?? 0) };
        break;
      }
    }
    const noms = Object.fromEntries(ancien.langues.map((l) => [l, g.noms[l] ?? null]));
    genres.push({ id: g.id, parent: g.parent, principal: g.principal, code: g.code, ordre: g.ordre, noms, jeux_recenses: g.jeux_recenses, medias });
  }
  // Aucune adresse dans le fichier : seulement les formats et tailles.
  return { releve: new Date().toISOString().slice(0, 10), note: ancien.note, langues: ancien.langues, types: ancien.types, genres };
}

let releve = JSON.parse(readFileSync(FICHIER, 'utf8')) as Releve;
if (RELIRE) {
  releve = await relire(releve);
  writeFileSync(FICHIER, JSON.stringify(releve, null, 1) + '\n');
  console.log(`Liste relue : ${releve.genres.length} genres, ${releve.genres.reduce((n, g) => n + Object.keys(g.medias).length, 0)} médias annoncés.`);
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

/** Range un fichier dans le bucket (s'il n'y est pas) et le relie au genre. */
async function ranger(genre: number, type: string, octets: Uint8Array, format: string) {
  const sha1 = createHash('sha1').update(octets).digest('hex');
  const cle = `${sha1.slice(0, 2)}/${sha1}.${format}`;
  const mime = FORMATS[format]!;
  try {
    await s3.send(new HeadObjectCommand({ Bucket, Key: cle }));
  } catch (e: unknown) {
    if ((e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode !== 404) throw e;
    await s3.send(new PutObjectCommand({ Bucket, Key: cle, Body: octets, ContentType: mime, ContentLength: octets.length }));
  }
  await bd.q(
    `insert into objets (sha1, cle, format, mime, taille, pret, orphelin) values ($1, $2, $3, $4, $5, true, null)
     on conflict (sha1) do update set pret = true, orphelin = null`,
    [sha1, cle, format, mime, octets.length],
  );
  await bd.q(
    `insert into medias_genres (genre_id, type, sha1) values ($1, $2, $3)
     on conflict (genre_id, type) do update set sha1 = excluded.sha1`,
    [genre, type, sha1],
  );
}

const present = async (genre: number, type: string) =>
  (await bd.q(`select 1 from medias_genres m join objets o using (sha1) where m.genre_id = $1 and m.type = $2 and o.pret`, [genre, type])).length > 0;

async function poserMedia(genre: number, type: TypeMediaGroupe, attendu: string): Promise<'ajoute' | 'present' | 'absent' | 'refuse'> {
  if (!FORCER && (await present(genre, type)) && (type !== 'background' || (await present(genre, 'background-mini')))) return 'present';
  const r = await obtenir(urlMediaGroupe(site(), genre, type, attendu));
  if (!r) return 'absent';
  const octets = new Uint8Array(await r.arrayBuffer());
  if (!octets.length || octets.length > MAX[type]) return 'refuse';
  const format = reconnaitre(octets);
  if (!format || !ACCEPTES[type].includes(format)) return 'refuse';
  if (format === 'svg' && !svgSur(octets)) return 'refuse';
  await ranger(genre, type, octets, format);
  // Le fond réduit sert aux grilles : 640 × 360, WebP, une vingtaine de Ko au lieu de 200.
  if (type === 'background') {
    const mini = new Uint8Array(await sharp(octets).resize(640, 360, { fit: 'cover' }).webp({ quality: 72 }).toBuffer());
    await ranger(genre, 'background-mini', mini, 'webp');
  }
  return 'ajoute';
}

const bilan = { genres: 0, ajoutes: 0, presents: 0, absents: 0, refuses: 0, erreurs: 0 };
try {
  // 1. Noms, codes et rangs ; puis les parents, une fois tous les genres posés.
  await bd.transaction(async (tx) => {
    for (const g of releve.genres) {
      const noms = Object.fromEntries(Object.entries(g.noms).filter(([, v]) => v));
      await tx.q(
        `insert into genres (id, principal, code, ordre, nom, noms, jeux_recenses, scrape) values ($1, $2, $3, $4, $5, $6, $7, now())
         on conflict (id) do update set principal = excluded.principal, code = excluded.code, ordre = excluded.ordre,
           nom = excluded.nom, noms = excluded.noms, jeux_recenses = excluded.jeux_recenses, scrape = now(), maj = now()`,
        [g.id, g.principal, g.code, g.ordre, g.noms.fr, JSON.stringify(noms), g.jeux_recenses],
      );
      bilan.genres++;
    }
    for (const g of releve.genres) await tx.q('update genres set parent_id = $2 where id = $1', [g.id, g.parent]);
  });
  console.log(`${bilan.genres} genres à jour.`);

  // 2. Médias : pictogramme, logo PNG, logo vectoriel, fond d'écran.
  if (MEDIAS) {
    const total = releve.genres.reduce((n, g) => n + Object.keys(g.medias).length, 0);
    let vus = 0;
    for (const g of releve.genres) {
      for (const [type, m] of Object.entries(g.medias) as [TypeMediaGroupe, MediaJson][]) {
        vus++;
        try {
          const e = await poserMedia(g.id, type, m.format);
          if (e === 'ajoute') bilan.ajoutes++;
          else if (e === 'present') bilan.presents++;
          else if (e === 'absent') bilan.absents++;
          else bilan.refuses++;
          if (e === 'ajoute') await pause(RYTHME);
        } catch (e) {
          if (/403|Hôte refusé|Redirection/.test((e as Error).message)) throw e;
          bilan.erreurs++;
          console.error(`${g.noms.fr} (${type}) : ${(e as Error).message}`);
        }
        if (vus % 25 === 0) console.log(`${vus} / ${total} médias…`);
      }
    }
  }
} finally {
  await bd.fermer();
  console.log(
    `Bilan : ${bilan.genres} genres, ${bilan.ajoutes} médias ajoutés, ${bilan.presents} déjà là, ` +
      `${bilan.absents} absents, ${bilan.refuses} refusés, ${bilan.erreurs} erreurs.`,
  );
}
