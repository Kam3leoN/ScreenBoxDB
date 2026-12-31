// Lecture bornée des pages du catalogue externe (compagnies, systèmes, genres). Aucune évaluation, aucun secret.
import { cle } from './modeles.js';

/**
 * Site du catalogue externe. Son adresse n'est écrite que dans .env.local (SOURCE_CATALOGUE) : seuls les scripts
 * d'import la lisent, la fonction en ligne n'en a pas besoin.
 */
export interface Source {
  /** Pages du catalogue, sans barre finale. */
  origine: string;
  /** Fichiers des genres. */
  medias: string;
  /** Fichiers des compagnies. */
  mediasCompagnies: string;
  /** Fichiers des jeux (dossier système / jeu). */
  mediasJeux: string;
  /** Seuls hôtes joignables, redirections comprises. */
  hotes: ReadonlySet<string>;
}

export function creerSource(adresse: string | undefined): Source {
  if (!adresse) throw new Error('SOURCE_CATALOGUE manque dans .env.local : adresse https du catalogue externe.');
  const u = new URL(adresse);
  if (u.protocol !== 'https:') throw new Error('SOURCE_CATALOGUE doit être une adresse https.');
  const nu = u.hostname.replace(/^www\./, '');
  return {
    origine: u.origin,
    medias: `https://${nu}/medias/groups`,
    mediasCompagnies: `https://${nu}/medias/company`,
    mediasJeux: `https://${nu}/medias`,
    hotes: new Set([u.hostname, nu, `www.${nu}`, `api.${nu}`]),
  };
}

export const UA_CATALOGUE = 'ScreenBoxDB/1.0 (company catalog)';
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

export const ALPHAS = ['0', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] as const;

/** Types rangés en base pour une société (logos, fonds). */
export type TypeMediaSociete = 'logo' | 'logo-mono' | 'logo-svg' | 'logo-mono-svg' | 'background' | 'background-mini';

/** Noms de médias du catalogue → type ScreenBox. Les noms absents sont ignorés. */
export const MEDIA_COMPAGNIE: Record<string, Exclude<TypeMediaSociete, 'background-mini'>> = {
  wheel: 'logo',
  'wheel-hd': 'logo',
  logo: 'logo',
  'logo-monochrome': 'logo-mono',
  'logo-monochrome-vectoriel': 'logo-mono-svg',
  'logo-monochrome-svg': 'logo-mono-svg',
  'wheel-vectoriel': 'logo-svg',
  'wheel-svg': 'logo-svg',
  'logo-vectoriel': 'logo-svg',
  'logo-svg': 'logo-svg',
  photo: 'background',
  screenshot: 'background',
  background: 'background',
};

export interface CompagnieFiche {
  id: number;
  nom: string;
  pays: string;
  annee: number | null;
  site: string;
  notes: string;
  logo: boolean;
  logo_mono: boolean;
  medias: Partial<Record<Exclude<TypeMediaSociete, 'background-mini'>, boolean>>;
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

/** Dernier numéro de page (0 = une seule page) pour companies.php, romsinfos.php, gamesinfos.php ou systemesinfos.php. */
export function lireDernierePage(html: string, page: 'companies' | 'romsinfos' | 'gamesinfos' | 'systemesinfos'): number {
  const re = new RegExp(`${page}\\.php\\?(?:[^"'\\s]*&)?numpage=(\\d+)`, 'g');
  let max = 0;
  for (const m of html.matchAll(re)) max = Math.max(max, Number(m[1]));
  return max;
}

function texteCellule(html: string): string {
  return decode(html.replace(/<br\s*\/?>/gi, '\n').replace(/&nbsp;/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function champFiche(html: string, etiquette: RegExp): string {
  const fins = [
    new RegExp(`(${etiquette.source})\\s*:\\s*</(?:b|strong|font|span)>\\s*</td>\\s*<td[^>]*>\\s*([\\s\\S]*?)</td>`, 'i'),
    new RegExp(`(${etiquette.source})\\s*:\\s*</td>\\s*<td[^>]*>\\s*([\\s\\S]*?)</td>`, 'i'),
  ];
  for (const re of fins) {
    const m = html.match(re);
    if (m?.[2]) return texteCellule(m[2]);
  }
  return '';
}

function anneeFiche(html: string): number | null {
  const brut = champFiche(html, /Ann(?:ée|ee)(?:\s+de\s+cr(?:é|e)ation)?|Date\s+de\s+cr(?:é|e)ation|Year/i);
  const y = /(\d{4})/.exec(brut)?.[1];
  const n = y ? Number(y) : NaN;
  return n >= 1800 && n <= 2100 ? n : null;
}

function siteFiche(html: string): string {
  const brut = champFiche(html, /Site(?:\s+officiel)?|Website|URL/i);
  const href = /https?:\/\/[^\s"'<>]+/i.exec(brut)?.[0] ?? brut;
  return href.replace(/\s+/g, '').slice(0, 300);
}

export function mediasFicheCompagnie(html: string, id: number): CompagnieFiche['medias'] {
  const out: CompagnieFiche['medias'] = {};
  const poser = (nom: string) => {
    const t = MEDIA_COMPAGNIE[nom.toLowerCase()];
    if (t) out[t] = true;
  };
  for (const m of html.matchAll(/media=([a-z0-9-]+)/gi)) poser(m[1]!);
  for (const m of html.matchAll(new RegExp(`/company/${id}/([a-z0-9-]+)(?:\\.(?:png|jpe?g|webp|svg|gif))?`, 'gi'))) poser(m[1]!);
  return out;
}

export function lireFicheCompagnie(html: string, id: number): CompagnieFiche | null {
  if (!new RegExp(`companyid=${id}\\b`).test(html) && !html.includes(`company/${id}/`)) return null;
  const titre = /<meta property="og:title" content="([^"]+?) :/.exec(html)?.[1] ?? /<div class="cssnavigationcolonne">([^<]+)</.exec(html)?.[1];
  const nom = decode(titre ?? '').trim();
  if (!nom) return null;
  const medias = mediasFicheCompagnie(html, id);
  return {
    id,
    nom,
    pays: champFiche(html, /Pays|Country/i).slice(0, 80),
    annee: anneeFiche(html),
    site: siteFiche(html),
    notes: champFiche(html, /Description|Notes|Pr(?:é|e)sentation|Commentaire/i).slice(0, 2000),
    logo: !!medias.logo,
    logo_mono: !!medias['logo-mono'],
    medias,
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

export const LANCEURS = ['recalbox', 'retropie', 'launchbox', 'hyperspin', 'thegamesdb'] as const;
export type Lanceur = (typeof LANCEURS)[number];

const LIBELLES_LANCEURS: Record<Lanceur, RegExp> = {
  recalbox: /Nom Recalbox\s*:\s*<b>([^<]*)<\/b>/i,
  retropie: /Nom Retropie\s*:\s*<b>([^<]*)<\/b>/i,
  launchbox: /Nom Launchbox\s*:\s*<b>([^<]*)<\/b>/i,
  hyperspin: /Nom Hyperspin\s*:\s*<b>([^<]*)<\/b>/i,
  thegamesdb: /Nom TheGamesDB\s*:\s*<b>([^<]*)<\/b>/i,
};

export interface SystemeCatalogue {
  id: number;
  nom: string;
  compagnie: string;
  lanceurs: Partial<Record<Lanceur, string[]>>;
}

/** Liste `systemesinfos.php` : identifiant, nom et noms de dossiers des lanceurs. */
export function lireListeSystemes(html: string): SystemeCatalogue[] {
  const out: SystemeCatalogue[] = [];
  for (const bloc of html.split(/<tr\s+class="csstabletr"/i).slice(1)) {
    const id = Number(/systemeinfos\.php\?plateforme=(\d{1,9})/.exec(bloc)?.[1]);
    const nom = decode(/<font class="fontbig">([^<]+)<\/font>/.exec(bloc)?.[1] ?? '').trim();
    if (!id || !nom) continue;
    const compagnie = decode((bloc.match(/<td[^>]*>([^<]*)<br>/i)?.[1] ?? '').replace(/<[^>]+>/g, '')).trim();
    const lanceurs: Partial<Record<Lanceur, string[]>> = {};
    for (const lanceur of LANCEURS) {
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
export function urlLogoCompagnie(source: Source, id: number, media: 'wheel' | 'logo-monochrome'): string {
  return `${source.origine}/image.php?companyid=${id}&media=${media}&region=&num=&version=&maxwidth=565&maxheight=200`;
}

export const urlFicheCompagnie = (source: Source, id: number) => `${source.origine}/companieinfos.php?companyid=${id}`;

const CATALOGUE_VERS_FICHIER: Record<Exclude<TypeMediaSociete, 'background-mini'>, string[]> = {
  logo: ['wheel-hd', 'wheel', 'logo'],
  'logo-mono': ['logo-monochrome'],
  'logo-svg': ['wheel-svg', 'wheel-vectoriel', 'logo-svg', 'logo-vectoriel'],
  'logo-mono-svg': ['logo-monochrome-svg', 'logo-monochrome-vectoriel'],
  background: ['photo', 'background', 'screenshot'],
};

/** Adresses possibles d’un média de compagnie, image.php puis fichier direct. */
export function urlsMediaCompagnie(source: Source, id: number, type: Exclude<TypeMediaSociete, 'background-mini'>): string[] {
  const noms = CATALOGUE_VERS_FICHIER[type] ?? [];
  const out: string[] = [];
  for (const media of noms) {
    const max = type === 'background' ? '1920&maxheight=1080' : '565&maxheight=200';
    out.push(`${source.origine}/image.php?companyid=${id}&media=${media}&region=&num=&version=&maxwidth=${max}`);
  }
  for (const media of noms) {
    const base = `${source.mediasCompagnies}/${id}/${media}`;
    if (type === 'logo-svg' || type === 'logo-mono-svg') out.push(`${base}.svg`);
    else if (type === 'background') out.push(`${base}.jpg`, `${base}.png`, `${base}.webp`);
    else out.push(`${base}.png`);
  }
  return out;
}

export function urlAutorisee(source: Source, u: URL): boolean {
  return u.protocol === 'https:' && source.hotes.has(u.hostname);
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

// ------------------------------------------------------------------ genres (groupes.php)

export const urlGroupes = (source: Source) => `${source.origine}/groupes.php?alpha=0&numpage=0`;
export type TypeMediaGroupe = 'pictoliste' | 'logo-monochrome' | 'logo-monochrome-svg' | 'logo' | 'logo-svg' | 'background';

export interface GroupeCatalogue {
  id: number;
  principal: boolean;
  /** Genre principal qui précède ce sous-genre dans la liste. */
  parent: number | null;
  /** Nom court (code de classement : 0100, 0201…), parfois vide. */
  code: string;
  ordre: number;
  noms: Record<string, string>;
  /** Jeux recensés pour ce genre dans le catalogue. */
  jeux_recenses: number | null;
  /** Médias annoncés par la liste (vrai = présent ; l'adresse exacte se vérifie ensuite). */
  medias: Partial<Record<TypeMediaGroupe, boolean>>;
}

/**
 * Lit la liste des genres (groupes.php) : une ligne par genre, le principal en gras,
 * ses sous-genres juste après, marqués par icon-children.png. Texte seulement, rien n'est évalué.
 */
export function lireGroupes(html: string): GroupeCatalogue[] {
  const out: GroupeCatalogue[] = [];
  let parent: number | null = null;
  for (const bloc of html.split(/<tr\s+class="csstabletr"\s*>/i).slice(1)) {
    const lien = /<a\s+href="groupe\.php\?groupid=(\d{1,9})"\s*>\s*<b>\s*<font[^>]*>([^<]*)<\/font>/i.exec(bloc);
    if (!lien) continue;
    const id = Number(lien[1]);
    const nom = decode(lien[2] ?? '').trim();
    if (!id || !nom) continue;
    const enfant = /icon-children\.png/i.test(bloc.slice(0, lien.index));
    if (!enfant) parent = id;
    const apres = bloc.slice(lien.index + lien[0].length);
    const code = /<td[^>]*>\s*([0-9A-Za-z]{0,8})\s*(?:<br\s*\/?>)?\s*<\/td>/i.exec(apres)?.[1] ?? '';
    const noms: Record<string, string> = { fr: nom };
    for (const t of apres.matchAll(/flags\/([a-z]{2})\.png[^>]*>\s*<\/td>\s*<td[^>]*>([^<]*)<\/td>/gi)) {
      const texte = decode(t[2] ?? '').trim();
      if (texte && t[1] !== 'fr') noms[t[1]!.toLowerCase()] = texte;
    }
    const compte = /recherchegenre=\d+[^>]*>\s*<b>\s*(\d{1,9})\s*<\/b>/i.exec(apres)?.[1];
    const a = (re: RegExp) => re.test(apres);
    out.push({
      id,
      principal: !enfant,
      parent: enfant ? parent : null,
      code,
      ordre: out.length,
      noms,
      jeux_recenses: compte ? Number(compte) : null,
      medias: {
        pictoliste: a(new RegExp(`groups/${id}/pictoliste\\.png|media=pictoliste`, 'i')),
        'logo-monochrome': a(/media=logo-monochrome(?:&|&amp;|")/i) || a(new RegExp(`groups/${id}/logo-monochrome\\.png`, 'i')),
        'logo-monochrome-svg': a(new RegExp(`groups/${id}/logo-monochrome-svg\\.svg`, 'i')),
        logo: a(/media=logo(?:&|&amp;|")/i) || a(new RegExp(`groups/${id}/logo\\.png`, 'i')),
        'logo-svg': a(new RegExp(`groups/${id}/logo-svg\\.svg`, 'i')),
        background: a(/media=background/i) || a(new RegExp(`groups/${id}/background\\.(?:jpg|png)`, 'i')),
      },
    });
  }
  return out;
}

/** Adresse d'un média de genre dont le format est connu. */
export const urlMediaGroupe = (source: Source, id: number, type: TypeMediaGroupe, format: string) => `${source.medias}/${id}/${type}.${format}`;

/** Adresses directes possibles d'un média de genre, la plus courante d'abord. */
export function urlsMediaGroupe(source: Source, id: number, type: TypeMediaGroupe): string[] {
  const base = `${source.medias}/${id}/${type}`;
  if (type === 'logo-monochrome-svg' || type === 'logo-svg') return [`${base}.svg`];
  if (type === 'background') return [`${base}.jpg`, `${base}.png`, `${base}.webp`];
  return [`${base}.png`];
}
