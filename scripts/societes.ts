// Catalogue des compagnies, puis enrichissement des fiches déjà reliées.
//   npm run societes
//   npm run societes -- --sans-logos
//   npm run societes -- --logos-catalogue
//   npm run societes -- --prudent --catalogue
//   npm run societes:roles
// Relancer reprend où ça s’est arrêté. Ne journalise aucun secret. Hôtes autorisés seulement.
// Les logos du catalogue entier sont optionnels : des dizaines de milliers d’appels.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { ouvrirPg } from '../serveur/bd.js';
import { FORMATS, reconnaitre } from '../serveur/modeles.js';
import {
  ALPHAS, aliasCompagnie, choisirCompagnie, creerSource, lireCatalogueCompagnies, lireDernierePage, lireFicheCompagnie, lireListeCompagnies,
  LOGO_MAX, sansSociete, UA_CATALOGUE, urlAutorisee, urlLogoCompagnie,
} from '../serveur/catalogue-source.js';
import { env } from './env.js';

const source = creerSource(env.SOURCE_CATALOGUE);
const GENRES = ['fabricants', 'developpeurs', 'editeurs'] as const;
const PRUDENT = process.argv.includes('--prudent');
const RYTHME = PRUDENT ? 2500 : 1100;
const LOGOS = !process.argv.includes('--sans-logos');
const LOGOS_CATALOGUE = process.argv.includes('--logos-catalogue');
const ROLES = process.argv.includes('--roles');
const CATALOGUE_SEUL = process.argv.includes('--catalogue');
const ETAT = new URL('../.scrape-compagnies.json', import.meta.url);
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

type Reprise = { alpha: string; page: number };
function lireReprise(): Reprise | null {
  if (!existsSync(ETAT)) return null;
  try {
    const j = JSON.parse(readFileSync(ETAT, 'utf8')) as Reprise;
    return j?.alpha ? j : null;
  } catch {
    return null;
  }
}
function ecrireReprise(alpha: string, page: number) {
  writeFileSync(ETAT, JSON.stringify({ alpha, page }));
}

async function prendre(url: string, init: RequestInit = {}, suite = 0): Promise<Response> {
  if (suite > 3) throw new Error('Trop de redirections.');
  const cible = new URL(url);
  if (!urlAutorisee(source, cible)) throw new Error('Hôte refusé.');
  const r = await fetch(cible, {
    ...init,
    redirect: 'manual',
    headers: { 'User-Agent': UA_CATALOGUE, Accept: '*/*', ...(init.headers ?? {}) },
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

async function html(url: string, init?: RequestInit): Promise<string> {
  for (let essai = 0; essai < 4; essai++) {
    const r = await prendre(url, init);
    if (r.status === 403) throw new Error('Le catalogue distant a refusé l’accès (403). Arrêt pour ne pas aggraver.');
    if (r.status === 429 || r.status >= 500) {
      console.error(`Catalogue distant ${r.status}, pause avant nouvel essai.`);
      await pause((PRUDENT ? 30_000 : 10_000) * (essai + 1));
      continue;
    }
    if (!r.ok) throw new Error(`Le catalogue distant a répondu ${r.status}.`);
    const t = await r.text();
    if (t.length > 2_000_000) throw new Error('Page trop grosse.');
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

async function poserLogo(genre: string, societe: number, type: 'logo' | 'logo-mono', idCatalogue: number, media: string) {
  const [deja] = await bd.q(
    `select 1 from medias_societes m join objets o using (sha1)
      where m.genre = $1 and m.societe_id = $2 and m.type = $3 and o.pret`,
    [genre, societe, type],
  );
  if (deja) return false;
  const r = await prendre(urlLogoCompagnie(source, idCatalogue, media === 'logo' ? 'wheel' : 'logo-monochrome'));
  if (!r.ok) return false;
  const buf = new Uint8Array(await r.arrayBuffer());
  if (!buf.length || buf.length > LOGO_MAX) return false;
  const format = reconnaitre(buf);
  if (!format || !['png', 'jpg', 'webp', 'gif'].includes(format)) return false;
  const sha1 = createHash('sha1').update(buf).digest('hex');
  const cle = `${sha1.slice(0, 2)}/${sha1}.${format}`;
  const mime = FORMATS[format]!;
  try {
    await s3.send(new HeadObjectCommand({ Bucket, Key: cle }));
  } catch (e: unknown) {
    if ((e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode !== 404) throw e;
    await s3.send(new PutObjectCommand({ Bucket, Key: cle, Body: buf, ContentType: mime, ContentLength: buf.length }));
  }
  await bd.q(
    `insert into objets (sha1, cle, format, mime, taille, pret, orphelin)
     values ($1, $2, $3, $4, $5, true, null)
     on conflict (sha1) do update set pret = true, orphelin = null`,
    [sha1, cle, format, mime, buf.length],
  );
  await bd.q(
    `insert into medias_societes (genre, societe_id, type, sha1) values ($1, $2, $3, $4)
     on conflict (genre, societe_id, type) do update set sha1 = excluded.sha1`,
    [genre, societe, type, sha1],
  );
  return true;
}

async function upsertCompagnie(c: { id: number; nom: string; jeux_edites: number | null; jeux_developpes: number | null; hacks: number | null; logo: boolean; logo_mono: boolean }) {
  const [row] = await bd.q(
    `insert into compagnies (nom, ss_id, ss_nom, jeux_edites, jeux_developpes, hacks, logo, logo_mono, scrape)
     values ($1, $2, $1, $3, $4, $5, $6, $7, now())
     on conflict (nom_norm) do update set ss_id = excluded.ss_id, ss_nom = excluded.ss_nom,
       jeux_edites = excluded.jeux_edites, jeux_developpes = excluded.jeux_developpes, hacks = excluded.hacks,
       logo = excluded.logo, logo_mono = excluded.logo_mono, scrape = now(), maj = now()
     returning id`,
    [c.nom, c.id, c.jeux_edites, c.jeux_developpes, c.hacks, c.logo, c.logo_mono],
  );
  return row!.id as number;
}

const bilan = { pages: 0, catalogue: 0, vus: 0, relies: 0, ignores: 0, logos: 0, erreurs: 0 };
try {
  const reprise = !ROLES ? lireReprise() : null;
  let saute = !!reprise;
  if (!ROLES) for (const alpha of ALPHAS) {
    if (saute && reprise && alpha !== reprise.alpha) continue;
    await pause(RYTHME);
    const premiere = await html(`${source.origine}/companies.php?alpha=${alpha}&numpage=0`);
    const derniere = lireDernierePage(premiere, 'companies');
    const pages: { n: number; html: string }[] = [{ n: 0, html: premiere }];
    for (let n = 1; n <= derniere; n++) {
      await pause(RYTHME);
      pages.push({ n, html: await html(`${source.origine}/companies.php?alpha=${alpha}&numpage=${n}`) });
    }
    for (const { n, html: page } of pages) {
      if (saute && reprise && alpha === reprise.alpha && n <= reprise.page) continue;
      saute = false;
      bilan.pages++;
      for (const c of lireCatalogueCompagnies(page)) {
        try {
          const id = await upsertCompagnie(c);
          bilan.catalogue++;
          if (LOGOS && LOGOS_CATALOGUE && c.logo) {
            await pause(RYTHME);
            if (await poserLogo('compagnies', id, 'logo', c.id, 'wheel')) bilan.logos++;
          }
          if (LOGOS && LOGOS_CATALOGUE && c.logo_mono) {
            await pause(RYTHME);
            if (await poserLogo('compagnies', id, 'logo-mono', c.id, 'logo-monochrome')) bilan.logos++;
          }
        } catch (e) {
          if ((e as { code?: string }).code === '23505') {
            const [autre] = await bd.q('select id, nom from compagnies where ss_id = $1', [c.id]);
            if (autre) {
              await bd.q(
                `update compagnies set ss_nom = $2, jeux_edites = $3, jeux_developpes = $4, hacks = $5,
                   logo = $6, logo_mono = $7, scrape = now(), maj = now() where id = $1`,
                [autre.id, c.nom, c.jeux_edites, c.jeux_developpes, c.hacks, c.logo, c.logo_mono],
              );
              bilan.catalogue++;
              continue;
            }
          }
          bilan.erreurs++;
          console.error(`catalogue ${c.id} ${c.nom} : ${(e as Error).message}`);
        }
      }
      ecrireReprise(alpha, n);
    }
    console.log(`alpha ${alpha} : ${pages.length} page(s), catalogue ${bilan.catalogue}`);
  }

  if (!(CATALOGUE_SEUL && !ROLES)) for (const genre of GENRES) {
    const fiches = await bd.q(`select id, nom from ${genre} order by nom_norm, id`);
    for (const f of fiches) {
      bilan.vus++;
      try {
        if (sansSociete(f.nom)) {
          await bd.q(
            `update ${genre} set ss_id = null, ss_nom = '', jeux_edites = null, jeux_developpes = null, hacks = null, scrape = null, maj = now()
              where id = $1 and ss_id is not null`,
            [f.id],
          );
          bilan.ignores++;
          console.log(`${genre} #${f.id} ${f.nom} : catégorie ScreenBox, pas une compagnie du catalogue`);
          continue;
        }
        const cles = [f.nom, ...aliasCompagnie(f.nom)];
        let local: { id: number; nom: string; ss_id: number | null; jeux_edites: number | null; jeux_developpes: number | null; hacks: number | null; logo: boolean; logo_mono: boolean } | undefined;
        for (const nom of cles) {
          const [hit] = await bd.q(
            `select id, nom, ss_id, jeux_edites, jeux_developpes, hacks, logo, logo_mono from compagnies
              where nom_norm = normaliser($1) or replace(nom_norm, ' ', '') = $2 or ss_nom = $1 limit 1`,
            [nom, nom.replace(/\s+/g, '')],
          );
          if (hit) {
            local = {
              id: hit.id as number,
              nom: hit.nom as string,
              ss_id: hit.ss_id as number | null,
              jeux_edites: hit.jeux_edites as number | null,
              jeux_developpes: hit.jeux_developpes as number | null,
              hacks: hit.hacks as number | null,
              logo: !!hit.logo,
              logo_mono: !!hit.logo_mono,
            };
            break;
          }
        }
        let choix = local?.ss_id
          ? { id: local.ss_id as number, nom: local.nom as string, jeux_edites: local.jeux_edites, jeux_developpes: local.jeux_developpes, hacks: local.hacks }
          : null;
        if (!choix) {
          for (const nom of cles) {
            await pause(RYTHME);
            const page = await html(`${source.origine}/companies.php?numpage=0&action=newrecherchecompagnie`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({ recherchecompagnie: nom }).toString(),
            });
            choix = choisirCompagnie(f.nom, lireListeCompagnies(page));
            if (choix) break;
          }
        }
        if (!choix) {
          bilan.ignores++;
          console.log(`${genre} #${f.id} ${f.nom} : pas de correspondance exacte`);
          continue;
        }
        let fiche = local
          ? { nom: local.nom as string, logo: !!local.logo, logo_mono: !!local.logo_mono }
          : null;
        if (!fiche) {
          await pause(RYTHME);
          fiche = lireFicheCompagnie(await html(`${source.origine}/companieinfos.php?companyid=${choix.id}`), choix.id);
        }
        try {
          await bd.q(
            `update ${genre} set ss_id = $2, ss_nom = $3, jeux_edites = $4, jeux_developpes = $5, hacks = $6, scrape = now(), maj = now()
              where id = $1`,
            [f.id, choix.id, fiche?.nom || choix.nom, choix.jeux_edites, choix.jeux_developpes, choix.hacks],
          );
        } catch (e) {
          if ((e as { code?: string }).code === '23505') {
            bilan.ignores++;
            console.log(`${genre} #${f.id} ${f.nom} : identifiant déjà relié à une autre fiche`);
            continue;
          }
          throw e;
        }
        bilan.relies++;
        if (LOGOS && fiche?.logo) {
          await pause(RYTHME);
          if (await poserLogo(genre, f.id, 'logo', choix.id, 'wheel')) bilan.logos++;
        }
        if (LOGOS && fiche?.logo_mono) {
          await pause(RYTHME);
          if (await poserLogo(genre, f.id, 'logo-mono', choix.id, 'logo-monochrome')) bilan.logos++;
        }
        console.log(`${genre} #${f.id} ${f.nom} → ${choix.id} ${choix.nom}`);
      } catch (e) {
        bilan.erreurs++;
        console.error(`${genre} #${f.id} : ${(e as Error).message}`);
      }
    }
  }
  console.log(JSON.stringify(bilan));
} finally {
  await bd.fermer();
}
