// Lit les noms Recalbox / RetroPie / LaunchBox / Hyperspin / TheGamesDB
// et les pose sur les systèmes ScreenBox déjà en base. Relancer met à jour.
// Hôtes autorisés seulement. Aucun secret journalisé.
import { ouvrirPg } from '../serveur/bd.js';
import { cle } from '../serveur/modeles.js';
import {
  ALPHAS, creerSource, lireDernierePage, lireListeSystemes, nomsLanceurs, type SystemeCatalogue, UA_CATALOGUE, urlAutorisee,
} from '../serveur/catalogue-source.js';
import { env } from './env.js';

const source = creerSource(env.SOURCE_CATALOGUE);

const RYTHME = 2200;
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function prendre(url: string, suite = 0): Promise<Response> {
  if (suite > 3) throw new Error('Trop de redirections.');
  const cible = new URL(url);
  if (!urlAutorisee(source, cible)) throw new Error('Hôte refusé.');
  const r = await fetch(cible, {
    redirect: 'manual',
    headers: { 'User-Agent': UA_CATALOGUE, Accept: 'text/html', 'Accept-Language': 'fr' },
  });
  if (r.status >= 300 && r.status < 400) {
    const loc = r.headers.get('location');
    if (!loc) throw new Error('Redirection sans adresse.');
    const next = new URL(loc, cible);
    if (!urlAutorisee(source, next)) throw new Error('Redirection hors liste.');
    return prendre(next.href, suite + 1);
  }
  return r;
}

async function html(url: string): Promise<string> {
  for (let essai = 0; essai < 4; essai++) {
    const r = await prendre(url);
    if (r.status === 403) throw new Error('Le catalogue distant a refusé l’accès (403). Arrêt pour ne pas aggraver.');
    if (r.status === 429 || r.status >= 500) {
      await pause(15_000 * (essai + 1));
      continue;
    }
    if (!r.ok) throw new Error(`Le catalogue distant a répondu ${r.status}.`);
    const t = await r.text();
    if (t.length > 3_000_000) throw new Error('Page trop grosse.');
    return t;
  }
  throw new Error('Le catalogue distant reste indisponible.');
}

type Local = { id: string; nom: string; fabricant: string; alias: string[]; cles: string[] };

const GENERIQUES = new Set(
  ['arcade', 'mame', 'fba', 'fbalibretro', 'fbneo', 'mess', 'fbalpha', 'hbmame', 'dice'].map(cle),
);
const DERIVE = /hack|classic|supercharger|mario world/i;

function scores(local: Local, distant: SystemeCatalogue): number {
  if (DERIVE.test(distant.nom) && !DERIVE.test(local.id) && !DERIVE.test(local.nom)) return 0;
  const locaux = new Set([local.id, local.nom, `${local.fabricant} ${local.nom}`, ...local.alias].map(cle).filter(Boolean));
  const distants = [distant.nom, distant.compagnie + ' ' + distant.nom, ...nomsLanceurs(distant.lanceurs)]
    .map(cle)
    .filter((c) => c && !GENERIQUES.has(c));
  let n = 0;
  for (const c of distants) if (locaux.has(c)) n++;
  if (locaux.has(cle(distant.nom))) n += 5;
  if (cle(local.nom) === cle(distant.nom) || cle(local.id) === cle(distant.nom)) n += 4;
  return n;
}

function choisir(locaux: Local[], distant: SystemeCatalogue): Local | null {
  const notes = locaux.map((l) => ({ l, n: scores(l, distant) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  if (!notes.length) return null;
  if (notes.length > 1 && notes[0]!.n === notes[1]!.n) return null;
  return notes[0]!.l;
}

const bd = ouvrirPg(env.DATABASE_URL!);
const bilan = { pages: 0, vus: 0, relies: 0, ignores: 0, collisions: 0 };
try {
  const vus = new Map<number, SystemeCatalogue>();
  for (const alpha of ALPHAS) {
    await pause(RYTHME);
    const premiere = await html(`${source.origine}/systemesinfos.php?alpha=${alpha}&numpage=0`);
    const derniere = lireDernierePage(premiere, 'systemesinfos');
    const pages = [premiere];
    for (let n = 1; n <= derniere; n++) {
      await pause(RYTHME);
      pages.push(await html(`${source.origine}/systemesinfos.php?alpha=${alpha}&numpage=${n}`));
    }
    for (const page of pages) {
      bilan.pages++;
      for (const s of lireListeSystemes(page)) vus.set(s.id, s);
    }
    console.log(`alpha ${alpha} : ${pages.length} page(s), ${vus.size} système(s)`);
  }

  const locaux = (await bd.q('select id, nom, fabricant, alias, cles from systemes order by ordre, id')) as Local[];
  const pris = new Map<string, number>();
  const reservations = new Map<string, string[]>();
  for (const local of locaux) {
    for (const c of [local.id, ...local.cles].map(cle).filter(Boolean)) {
      if (!reservations.has(c)) reservations.set(c, []);
      reservations.get(c)!.push(local.id);
    }
  }

  const candidats = [...vus.values()]
    .map((distant) => ({ distant, local: choisir(locaux, distant), n: 0 }))
    .map((c) => ({ ...c, n: c.local ? scores(c.local, c.distant) : 0 }))
    .sort((a, b) => b.n - a.n);

  for (const { distant, local } of candidats) {
    bilan.vus++;
    if (!local) {
      bilan.ignores++;
      continue;
    }
    if (pris.has(local.id) && pris.get(local.id) !== distant.id) {
      bilan.collisions++;
      console.log(`${local.id} : déjà relié, ignore ${distant.id} ${distant.nom}`);
      continue;
    }
    pris.set(local.id, distant.id);
    const lanceurs = distant.lanceurs;
    const ajouts: string[] = [];
    for (const nom of [distant.nom, ...nomsLanceurs(lanceurs)]) {
      const c = cle(nom);
      if (!c || GENERIQUES.has(c)) continue;
      const occupants = reservations.get(c) ?? [];
      if (occupants.length && occupants.some((id) => id !== local.id)) continue;
      ajouts.push(nom);
      if (!reservations.has(c)) reservations.set(c, [local.id]);
    }
    const alias = [...new Set([...(local.alias ?? []), ...ajouts])];
    const cles = [...new Set([local.id, local.nom, `${local.fabricant} ${local.nom}`, ...alias].map(cle).filter(Boolean))];
    await bd.q(
      `update systemes set ss_id = $2, lanceurs = $3::jsonb, alias = $4::text[], cles = $5::text[], maj = now() where id = $1`,
      [local.id, distant.id, JSON.stringify(lanceurs), alias, cles],
    );
    local.alias = alias;
    local.cles = cles;
    bilan.relies++;
    console.log(`${local.id} ← ${distant.id} ${distant.nom}`);
  }
  console.log(JSON.stringify(bilan));
} finally {
  await bd.fermer();
}
