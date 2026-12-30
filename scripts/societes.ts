// Catalogue des compagnies : liste, fiches (pays, année, site, notes) et médias.
//   npm run societes
//   npm run societes -- --sans-logos
//   npm run societes -- --logos-catalogue
//   npm run societes -- --prudent --catalogue
//   npm run societes -- --tout --prudent     liste + fiches + tous les médias + rôles
//   npm run societes:roles
// Relancer reprend où ça s’est arrêté. Ne journalise aucun secret. Hôtes autorisés seulement.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import sharp from 'sharp';
import { ouvrirPg } from '../serveur/bd.js';
import { FORMATS, reconnaitre } from '../serveur/modeles.js';
import { svgSur } from '../serveur/svg.js';
import {
  ALPHAS, aliasCompagnie, choisirCompagnie, creerSource, lireCatalogueCompagnies, lireDernierePage, lireFicheCompagnie,
  lireListeCompagnies, LOGO_MAX, sansSociete, type TypeMediaSociete, UA_CATALOGUE, urlAutorisee, urlFicheCompagnie,
  urlLogoCompagnie, urlsMediaCompagnie,
} from '../serveur/catalogue-source.js';
import { env } from './env.js';

const source = creerSource(env.SOURCE_CATALOGUE);
const GENRES = ['fabricants', 'developpeurs', 'editeurs'] as const;
const TOUT = process.argv.includes('--tout');
const PRUDENT = process.argv.includes('--prudent');
const FORCER = process.argv.includes('--forcer');
/** Sans --prudent : 0,4 s (comme les genres). --prudent : 2,5 s. Ralentit tout seul après un 429. */
let attente = PRUDENT ? 2500 : 400;
const LOGOS = !process.argv.includes('--sans-logos');
const LOGOS_CATALOGUE = process.argv.includes('--logos-catalogue') || TOUT;
const ROLES = process.argv.includes('--roles');
const FICHES = TOUT || process.argv.includes('--fiches');
const CATALOGUE_SEUL = process.argv.includes('--catalogue') && !TOUT;
const ETAT = new URL('../.scrape-compagnies.json', import.meta.url);
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ENTETES = { 'User-Agent': UA_CATALOGUE, Accept: '*/*', Referer: `${source.origine}/` };

function duree(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return '…';
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return `${h} h ${String(m).padStart(2, '0')} min`;
  if (m) return `${m} min ${String(s % 60).padStart(2, '0')} s`;
  return `${s} s`;
}

/** Une ligne qui se met à jour ; tous les 10 passages, on la fige pour l’historique. */
function progression(fait: number, total: number, debut: number, extra: string) {
  const pct = total ? ((100 * fait) / total).toFixed(1) : '0.0';
  const elapsed = Date.now() - debut;
  const reste = fait > 0 ? (elapsed / fait) * (total - fait) : 0;
  const ligne = `[${String(fait).padStart(String(total).length)}/${total}  ${pct.padStart(5)} %]  ${extra}  · ${duree(elapsed)} · reste ~${duree(reste)}`;
  process.stdout.write(`\r${ligne.slice(0, 118).padEnd(118)}`);
  if (fait === 1 || fait === total || fait % 10 === 0) process.stdout.write('\n');
}

type TypeMediaPose = Exclude<TypeMediaSociete, 'background-mini'>;
const TYPES_FICHE: TypeMediaPose[] = ['logo', 'logo-mono', 'logo-svg', 'logo-mono-svg', 'background'];
const MAX: Record<TypeMediaPose, number> = {
  logo: LOGO_MAX, 'logo-mono': LOGO_MAX, 'logo-svg': 2 * 1024 ** 2, 'logo-mono-svg': 2 * 1024 ** 2, background: 9 * 1024 ** 2,
};
const ACCEPTES: Record<TypeMediaPose, string[]> = {
  logo: ['png', 'jpg', 'webp', 'gif'], 'logo-mono': ['png', 'jpg', 'webp', 'gif'],
  'logo-svg': ['svg'], 'logo-mono-svg': ['svg'], background: ['jpg', 'png', 'webp'],
};

type Reprise = { etape: 'liste' | 'fiches' | 'roles' | 'fin'; alpha?: string; page?: number; ss_id?: number };
function lireReprise(): Reprise | null {
  if (!existsSync(ETAT)) return null;
  try {
    const j = JSON.parse(readFileSync(ETAT, 'utf8')) as Reprise & { alpha?: string; page?: number };
    if (j?.etape) return j;
    if (j?.alpha) return { etape: 'liste', alpha: j.alpha, page: j.page ?? 0 };
    return null;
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

async function html(url: string, init?: RequestInit): Promise<string> {
  for (let essai = 0; essai < 4; essai++) {
    const r = await prendre(url, init);
    if (r.status === 403) throw new Error('Le catalogue distant a refusé l’accès (403). Arrêt pour ne pas aggraver.');
    if (r.status === 429 || r.status >= 500) {
      attente = Math.min(Math.round(attente * 1.5) || 400, 2500);
      console.error(`Catalogue distant ${r.status}, pause ${attente} ms puis nouvel essai.`);
      await pause((PRUDENT ? 30_000 : 8_000) * (essai + 1));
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

async function ranger(genre: string, societe: number, type: string, octets: Uint8Array, format: string) {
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
    `insert into objets (sha1, cle, format, mime, taille, pret, orphelin)
     values ($1, $2, $3, $4, $5, true, null)
     on conflict (sha1) do update set pret = true, orphelin = null`,
    [sha1, cle, format, mime, octets.length],
  );
  await bd.q(
    `insert into medias_societes (genre, societe_id, type, sha1) values ($1, $2, $3, $4)
     on conflict (genre, societe_id, type) do update set sha1 = excluded.sha1`,
    [genre, societe, type, sha1],
  );
}

const present = async (genre: string, societe: number, type: string) =>
  (await bd.q(
    `select 1 from medias_societes m join objets o using (sha1)
      where m.genre = $1 and m.societe_id = $2 and m.type = $3 and o.pret`,
    [genre, societe, type],
  )).length > 0;

async function poserLogo(genre: string, societe: number, type: 'logo' | 'logo-mono', idCatalogue: number, media: string) {
  if (!FORCER && (await present(genre, societe, type))) return false;
  const r = await prendre(urlLogoCompagnie(source, idCatalogue, media === 'logo' ? 'wheel' : 'logo-monochrome'));
  if (!r.ok) return false;
  if (/text\/html/i.test(r.headers.get('content-type') ?? '')) return false;
  const buf = new Uint8Array(await r.arrayBuffer());
  if (!buf.length || buf.length > LOGO_MAX) return false;
  const format = reconnaitre(buf);
  if (!format || !['png', 'jpg', 'webp', 'gif'].includes(format)) return false;
  await ranger(genre, societe, type, buf, format);
  return true;
}

async function poserMedia(genre: string, societe: number, type: TypeMediaPose, idCatalogue: number): Promise<boolean> {
  if (!FORCER && (await present(genre, societe, type)) && (type !== 'background' || (await present(genre, societe, 'background-mini'))))
    return false;
  for (const url of urlsMediaCompagnie(source, idCatalogue, type)) {
    const r = await prendre(url);
    if (r.status === 403) throw new Error('Le catalogue distant a refusé l’accès (403). Arrêt pour ne pas aggraver.');
    if (!r.ok || /text\/html/i.test(r.headers.get('content-type') ?? '')) continue;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.length || buf.length > MAX[type]) continue;
    const format = reconnaitre(buf);
    if (!format || !ACCEPTES[type].includes(format)) continue;
    if (format === 'svg' && !svgSur(buf)) continue;
    await ranger(genre, societe, type, buf, format);
    if (type === 'background') {
      const mini = new Uint8Array(await sharp(buf).resize(640, 360, { fit: 'cover' }).webp({ quality: 72 }).toBuffer());
      await ranger(genre, societe, 'background-mini', mini, 'webp');
    }
    return true;
  }
  return false;
}

function siteAutorise(brut: string): string {
  const t = brut.trim();
  if (!t) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    if (source.hotes.has(u.hostname)) return '';
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    u.protocol = 'https:';
    return u.href.slice(0, 300);
  } catch {
    return '';
  }
}

async function upsertCompagnie(c: { id: number; nom: string; jeux_edites: number | null; jeux_developpes: number | null; hacks: number | null; logo: boolean; logo_mono: boolean }) {
  const [row] = await bd.q(
    `insert into compagnies (nom, ss_id, ss_nom, jeux_edites, jeux_developpes, hacks, logo, logo_mono, scrape)
     values ($1, $2, $1, $3, $4, $5, $6, $7, now())
     on conflict (nom_norm) do update set ss_id = excluded.ss_id, ss_nom = excluded.ss_nom,
       jeux_edites = excluded.jeux_edites, jeux_developpes = excluded.jeux_developpes, hacks = excluded.hacks,
       logo = excluded.logo or compagnies.logo, logo_mono = excluded.logo_mono or compagnies.logo_mono, scrape = now(), maj = now()
     returning id`,
    [c.nom, c.id, c.jeux_edites, c.jeux_developpes, c.hacks, c.logo, c.logo_mono],
  );
  return row!.id as number;
}

async function appliquerFiche(idLocal: number, fiche: NonNullable<ReturnType<typeof lireFicheCompagnie>>) {
  await bd.q(
    `update compagnies set
       pays = case when $2 <> '' then $2 else pays end,
       annee = coalesce($3, annee),
       site = case when $4 <> '' then $4 else site end,
       notes = case when $5 <> '' then $5 else notes end,
       logo = logo or $6, logo_mono = logo_mono or $7, scrape = now(), maj = now()
     where id = $1`,
    [idLocal, fiche.pays, fiche.annee, siteAutorise(fiche.site), fiche.notes, fiche.logo, fiche.logo_mono],
  );
}

const bilan = { pages: 0, catalogue: 0, fiches: 0, vus: 0, relies: 0, ignores: 0, logos: 0, erreurs: 0 };
try {
  const reprise = !ROLES ? lireReprise() : null;
  const sauteListe = reprise?.etape === 'liste';
  let saute = sauteListe;

  if (!ROLES && reprise?.etape !== 'fiches' && reprise?.etape !== 'roles' && reprise?.etape !== 'fin') {
    for (const alpha of ALPHAS) {
      if (saute && reprise && alpha !== reprise.alpha) continue;
      await pause(attente);
      const premiere = await html(`${source.origine}/companies.php?alpha=${alpha}&numpage=0`);
      const derniere = lireDernierePage(premiere, 'companies');
      const pages: { n: number; html: string }[] = [{ n: 0, html: premiere }];
      for (let n = 1; n <= derniere; n++) {
        await pause(attente);
        pages.push({ n, html: await html(`${source.origine}/companies.php?alpha=${alpha}&numpage=${n}`) });
      }
      for (const { n, html: page } of pages) {
        if (saute && reprise && alpha === reprise.alpha && n <= (reprise.page ?? -1)) continue;
        saute = false;
        bilan.pages++;
        for (const c of lireCatalogueCompagnies(page)) {
          try {
            const id = await upsertCompagnie(c);
            bilan.catalogue++;
            if (LOGOS && LOGOS_CATALOGUE && !FICHES && c.logo) {
              await pause(attente);
              if (await poserLogo('compagnies', id, 'logo', c.id, 'wheel')) bilan.logos++;
            }
            if (LOGOS && LOGOS_CATALOGUE && !FICHES && c.logo_mono) {
              await pause(attente);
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
            if (/403|Hôte refusé|Redirection/.test((e as Error).message)) throw e;
            bilan.erreurs++;
            console.error(`catalogue ${c.id} ${c.nom} : ${(e as Error).message}`);
          }
        }
        ecrireReprise({ etape: 'liste', alpha, page: n });
      }
      console.log(`alpha ${alpha} : ${pages.length} page(s), catalogue ${bilan.catalogue}`);
    }
    ecrireReprise({ etape: FICHES ? 'fiches' : (CATALOGUE_SEUL ? 'fin' : 'roles') });
  }

  if (FICHES && !ROLES && reprise?.etape !== 'roles' && reprise?.etape !== 'fin') {
    const deja = lireReprise();
    const apres = deja?.etape === 'fiches' ? (deja.ss_id ?? 0) : 0;
    const rows = await bd.q(
      `select id, nom, ss_id, logo, logo_mono from compagnies where ss_id is not null and ss_id > $1 order by ss_id`,
      [apres],
    );
    const avecMedias = rows.filter((c) => c.logo || c.logo_mono).length;
    console.log(`fiches : ${rows.length} compagnies à parcourir${apres ? ` (après ${apres})` : ''} · ${avecMedias} avec médias annoncés · ${attente} ms.`);
    const debutFiches = Date.now();
    let vues = 0;
    for (const c of rows) {
      try {
        vues++;
        // Pas de page HTML s'il n'y a ni logo ni mono : les fiches publiques n'ont pas pays/année, et ça évite 40k appels vides.
        if (!c.logo && !c.logo_mono) {
          ecrireReprise({ etape: 'fiches', ss_id: c.ss_id as number });
          if (vues === 1 || vues === rows.length || vues % 50 === 0)
            progression(vues, rows.length, debutFiches, `ss ${c.ss_id} ${c.nom}  (sans média, sauté)`);
          continue;
        }
        progression(vues, rows.length, debutFiches, `ss ${c.ss_id} ${c.nom}  (lecture)`);
        await pause(attente);
        const fiche = lireFicheCompagnie(await html(urlFicheCompagnie(source, c.ss_id as number)), c.ss_id as number);
        if (!fiche) {
          bilan.erreurs++;
          process.stdout.write('\n');
          console.error(`fiche ${c.ss_id} ${c.nom} : page illisible`);
          ecrireReprise({ etape: 'fiches', ss_id: c.ss_id as number });
          continue;
        }
        await appliquerFiche(c.id as number, fiche);
        bilan.fiches++;
        if (LOGOS) {
          const types = TYPES_FICHE.filter((type) => fiche.medias[type]);
          let i = 0;
          for (const type of types) {
            if (!FORCER && (await present('compagnies', c.id as number, type)) && (type !== 'background' || (await present('compagnies', c.id as number, 'background-mini'))))
              continue;
            i++;
            progression(vues, rows.length, debutFiches, `ss ${c.ss_id} ${c.nom}  média ${i}/${types.length} ${type}`);
            await pause(attente);
            if (await poserMedia('compagnies', c.id as number, type, fiche.id)) bilan.logos++;
          }
        }
        ecrireReprise({ etape: 'fiches', ss_id: c.ss_id as number });
        progression(vues, rows.length, debutFiches, `ss ${c.ss_id} ${c.nom}  · ${bilan.logos} médias · ${bilan.erreurs} err.`);
      } catch (e) {
        if (/403|Hôte refusé|Redirection/.test((e as Error).message)) throw e;
        bilan.erreurs++;
        process.stdout.write('\n');
        console.error(`fiche ${c.ss_id} ${c.nom} : ${(e as Error).message}`);
        ecrireReprise({ etape: 'fiches', ss_id: c.ss_id as number });
      }
    }
    process.stdout.write('\n');
    ecrireReprise({ etape: CATALOGUE_SEUL ? 'fin' : 'roles' });
  }

  if (ROLES || (!(CATALOGUE_SEUL && !ROLES) && lireReprise()?.etape !== 'fin')) for (const genre of GENRES) {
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
            await pause(attente);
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
        let fiche: ReturnType<typeof lireFicheCompagnie> = null;
        if (!local) {
          await pause(attente);
          fiche = lireFicheCompagnie(await html(urlFicheCompagnie(source, choix.id)), choix.id);
        }
        try {
          await bd.q(
            `update ${genre} set ss_id = $2, ss_nom = $3, jeux_edites = $4, jeux_developpes = $5, hacks = $6, scrape = now(), maj = now()
              where id = $1`,
            [f.id, choix.id, fiche?.nom || local?.nom || choix.nom, choix.jeux_edites, choix.jeux_developpes, choix.hacks],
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
        if (LOGOS && local) {
          const copies = await bd.q(
            `select type, sha1 from medias_societes where genre = 'compagnies' and societe_id = $1`,
            [local.id],
          );
          for (const m of copies) {
            if (await present(genre, f.id as number, m.type as string)) continue;
            await bd.q(
              `insert into medias_societes (genre, societe_id, type, sha1) values ($1, $2, $3, $4)
               on conflict (genre, societe_id, type) do update set sha1 = excluded.sha1`,
              [genre, f.id, m.type, m.sha1],
            );
            bilan.logos++;
          }
        } else if (LOGOS && fiche) {
          for (const type of TYPES_FICHE) {
            if (!fiche.medias[type]) continue;
            await pause(attente);
            if (await poserMedia(genre, f.id as number, type, choix.id)) bilan.logos++;
          }
        }
        console.log(`${genre} #${f.id} ${f.nom} → ${choix.id} ${choix.nom}`);
      } catch (e) {
        if (/403|Hôte refusé|Redirection/.test((e as Error).message)) throw e;
        bilan.erreurs++;
        console.error(`${genre} #${f.id} : ${(e as Error).message}`);
      }
    }
  }
  if (!ROLES && !CATALOGUE_SEUL) ecrireReprise({ etape: 'fin' });
  console.log(JSON.stringify(bilan));
} finally {
  await bd.fermer();
}
