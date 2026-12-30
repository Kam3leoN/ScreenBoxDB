// Lecture bornée des pages du catalogue des compagnies. Aucune évaluation, aucun secret.
import { cle } from './modeles.js';

export const HOTES_SS = new Set(['www.screenscraper.fr', 'screenscraper.fr', 'api.screenscraper.fr']);
export const ORIGINE_PAGES = 'https://www.screenscraper.fr';
export const UA_SS = 'ScreenBoxDB/1.0 (company catalog)';
export const LOGO_MAX = 2 * 1024 ** 2;

/** Catégories ScreenBox qui ne sont pas des sociétés. */
export const SANS_SOCIETE = new Set(
  ['ports', 'portsports', 'arcade', 'pinball', 'fantasyconsole', 'miscsystem', 'various', 'mess', 'laserdisc'].map(cle),
);

const ALIAS: Record<string, string[]> = {
  acorncomputers: ['acorn'],
  '3docompany': ['the3docompany', '3do'],
  epochco: ['epoch'],
  'magnavoxphilips': ['magnavox', 'philips'],
  apfelectronicsinc: ['apf', 'apfelectronics'],
};

export interface CompagnieListe {
  id: number;
  nom: string;
  jeux_edites: number | null;
  jeux_developpes: number | null;
  hacks: number | null;
}

export interface CompagnieCatalogue extends CompagnieListe {
  logo: boolean;
  logo_mono: boolean;
}

export const ALPHAS_SS = ['0', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] as const;

export interface CompagnieFiche {
  id: number;
  nom: string;
  logo: boolean;
  logo_mono: boolean;
}

const entier = (s: string) => (/^\d{1,7}$/.test(s) ? Number(s) : null);

/** Résultats d’une page companies.php (liste ou recherche). */
export function lireListeCompagnies(html: string): CompagnieListe[] {
  const out: CompagnieListe[] = [];
  const re =
    /companieinfos\.php\?companyid=(\d{1,9})"><b><font class="fontsemibig">([^<]*)<\/font><\/b><\/a>[\s\S]*?<td class="csstabletd"\s+nowrap><center>(\d*)<\/center><\/td>\s*<td class="csstabletd"\s+nowrap><center>(\d*)<\/center><\/td>\s*<td class="csstabletd"\s+nowrap><center>(\d*)<\/center><\/td>/gi;
  for (const m of html.matchAll(re)) {
    const id = Number(m[1]);
    const nom = decode(m[2] ?? '').trim();
    if (!id || !nom) continue;
    out.push({
      id,
      nom,
      jeux_edites: entier(m[3] ?? ''),
      jeux_developpes: entier(m[4] ?? ''),
      hacks: entier(m[5] ?? ''),
    });
  }
  return out;
}

/** Même liste, avec la présence des logos raster déjà visibles sur la page. */
export function lireCatalogueCompagnies(html: string): CompagnieCatalogue[] {
  const base = lireListeCompagnies(html);
  return base.map((c, i) => {
    const debut = html.indexOf(`companyid=${c.id}`);
    const suivant = base[i + 1] ? html.indexOf(`companyid=${base[i + 1]!.id}`, debut + 1) : html.length;
    const bloc = debut >= 0 ? html.slice(debut, suivant > debut ? suivant : html.length) : '';
    return {
      ...c,
      logo: bloc.includes('media=wheel') || bloc.includes(`/company/${c.id}/wheel`),
      logo_mono: bloc.includes('media=logo-monochrome') || bloc.includes(`/company/${c.id}/logo-monochrome`),
    };
  });
}

/** Dernier numéro de page (0 = une seule page) pour companies.php ou romsinfos.php. */
export function lireDernierePage(html: string, page: 'companies' | 'romsinfos' | 'systemesinfos'): number {
  const re = new RegExp(`${page}\\.php\\?(?:[^"'\\s]*&)?numpage=(\\d+)`, 'g');
  let max = 0;
  for (const m of html.matchAll(re)) max = Math.max(max, Number(m[1]));
  return max;
}

export function lireFicheCompagnie(html: string, id: number): CompagnieFiche | null {
  if (!new RegExp(`companyid=${id}\\b`).test(html) && !html.includes(`company/${id}/`)) return null;
  const titre = /<meta property="og:title" content="([^"]+?) :/.exec(html)?.[1] ?? /<div class="cssnavigationcolonne">([^<]+)</.exec(html)?.[1];
  const nom = decode(titre ?? '').trim();
  if (!nom) return null;
  return {
    id,
    nom,
    logo: html.includes(`media=wheel`) || html.includes(`/company/${id}/wheel`),
    logo_mono: html.includes(`media=logo-monochrome`) || html.includes(`/company/${id}/logo-monochrome`),
  };
}

export function choisirCompagnie(nom: string, liste: CompagnieListe[]): CompagnieListe | null {
  const voulu = cle(nom);
  if (!voulu || SANS_SOCIETE.has(voulu)) return null;
  const exact = liste.find((c) => cle(c.nom) === voulu);
  if (exact) return exact;
  for (const a of ALIAS[voulu] ?? []) {
    const hit = liste.find((c) => cle(c.nom) === a);
    if (hit) return hit;
  }
  return null;
}

/** Alias prudents déjà normalisés (`cle`), pour retrouver une fiche du catalogue. */
export function aliasCompagnie(nom: string): string[] {
  return ALIAS[cle(nom)] ?? [];
}

export function sansSociete(nom: string): boolean {
  return SANS_SOCIETE.has(cle(nom));
}

export const LANCEURS_SS = ['recalbox', 'retropie', 'launchbox', 'hyperspin', 'thegamesdb'] as const;
export type LanceurSS = (typeof LANCEURS_SS)[number];

const LIBELLES_LANCEURS: Record<LanceurSS, RegExp> = {
  recalbox: /Nom Recalbox\s*:\s*<b>([^<]*)<\/b>/i,
  retropie: /Nom Retropie\s*:\s*<b>([^<]*)<\/b>/i,
  launchbox: /Nom Launchbox\s*:\s*<b>([^<]*)<\/b>/i,
  hyperspin: /Nom Hyperspin\s*:\s*<b>([^<]*)<\/b>/i,
  thegamesdb: /Nom TheGamesDB\s*:\s*<b>([^<]*)<\/b>/i,
};

export interface SystemeSS {
  id: number;
  nom: string;
  compagnie: string;
  lanceurs: Partial<Record<LanceurSS, string[]>>;
}

/** Liste `systemesinfos.php` : identifiant, nom et noms de dossiers des lanceurs. */
export function lireListeSystemes(html: string): SystemeSS[] {
  const out: SystemeSS[] = [];
  for (const bloc of html.split(/<tr\s+class="csstabletr"/i).slice(1)) {
    const id = Number(/systemeinfos\.php\?plateforme=(\d{1,9})/.exec(bloc)?.[1]);
    const nom = decode(/<font class="fontbig">([^<]+)<\/font>/.exec(bloc)?.[1] ?? '').trim();
    if (!id || !nom) continue;
    const compagnie = decode((bloc.match(/<td[^>]*>([^<]*)<br>/i)?.[1] ?? '').replace(/<[^>]+>/g, '')).trim();
    const lanceurs: Partial<Record<LanceurSS, string[]>> = {};
    for (const lanceur of LANCEURS_SS) {
      const brut = LIBELLES_LANCEURS[lanceur].exec(bloc)?.[1] ?? '';
      const noms = brut.split(',').map((n) => decode(n).trim()).filter(Boolean);
      if (noms.length) lanceurs[lanceur] = [...new Set(noms)];
    }
    out.push({ id, nom, compagnie, lanceurs });
  }
  return out;
}

export function nomsLanceurs(lanceurs: Partial<Record<string, string[]>> | null | undefined): string[] {
  if (!lanceurs) return [];
  return [...new Set(Object.values(lanceurs).flat().map((n) => (n ?? '').trim()).filter(Boolean))];
}

/** `image.php` sans ces paramètres renvoie un corps vide. */
export function urlLogoCompagnie(id: number, media: 'wheel' | 'logo-monochrome'): string {
  return `${ORIGINE_PAGES}/image.php?companyid=${id}&media=${media}&region=&num=&version=&maxwidth=565&maxheight=200`;
}

export function urlAutorisee(u: URL): boolean {
  return u.protocol === 'https:' && HOTES_SS.has(u.hostname);
}

export function decode(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d{1,7});/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}
