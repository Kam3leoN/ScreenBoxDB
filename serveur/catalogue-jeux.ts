// Lecture bornée des listes et fiches de jeux / ROM du catalogue externe. Aucune évaluation, aucun secret.
import { decode, type Source } from './catalogue-source.js';
import { classerRom } from './dumps.js';
import { codeRegion, TYPES } from './modeles.js';

export const ALPHAS_JEUX = ['0', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] as const;

export interface JeuListe {
  id: number;
  nom: string;
}

export interface RomListe {
  id: number;
  nom: string;
  jeu: string;
  taille: number | null;
  crc: string | null;
  md5: string | null;
  sha1: string | null;
  type: string;
}

export interface SortieJeu {
  region: string;
  titre: string;
  annee: number | null;
  date: string;
}

export interface MediaJeu {
  type: string;
  region: string;
}

export interface FicheJeuCatalogue {
  id: number;
  titre: string;
  editeur: string;
  developpeur: string;
  joueurs: string;
  note: number | null;
  genre: string;
  annee: number | null;
  region: string;
  sorties: SortieJeu[];
  textes: Record<string, string>;
}

const LANGUE_DRAPEAU: Record<string, string> = {
  en: 'en', us: 'en', uk: 'en', gb: 'en',
  fr: 'fr', de: 'de', es: 'es', sp: 'sp', it: 'it', pt: 'pt',
  jp: 'ja', ja: 'ja', kr: 'ko', ko: 'ko', zh: 'zh', cn: 'zh',
  nl: 'nl', ru: 'ru', sv: 'sv', pl: 'pl',
};

const TYPES_JEU = new Map(Object.keys(TYPES).map((t) => [t.toLowerCase(), t]));
/** Médias retenus pour une fiche jeu. */
export const MEDIAS_VOULUS = new Set(['wheel', 'sstitle', 'ss', 'box-2D', 'video-normalized']);

const texte = (html: string) =>
  decode(html.replace(/<br\s*\/?>/gi, '\n').replace(/&nbsp;/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

const hex = (s: string, n: number) => {
  const t = s.trim().toLowerCase();
  return new RegExp(`^[0-9a-f]{${n}}$`).test(t) ? t : null;
};

/** Taille affichée (« 64 Ko », « 1 Mo ») → octets. */
export function tailleCatalogue(brut: string): number | null {
  const m = /(\d+(?:[.,]\d+)?)\s*(o|octets?|ko|mo|go|kb|mb|gb)?/i.exec(brut.replace(/\s+/g, ' ').trim());
  if (!m) return null;
  const n = Number((m[1] ?? '').replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return null;
  const u = (m[2] ?? 'o').toLowerCase();
  const mul = u === 'ko' || u === 'kb' ? 1024 : u === 'mo' || u === 'mb' ? 1024 ** 2 : u === 'go' || u === 'gb' ? 1024 ** 3 : 1;
  return Math.round(n * mul);
}

function hashesDans(bloc: string): { crc: string | null; md5: string | null; sha1: string | null } {
  const titres = [...bloc.matchAll(/TITLE="([0-9A-Fa-f]{8}|[0-9A-Fa-f]{32}|[0-9A-Fa-f]{40})"/g)].map((m) => m[1]!.toLowerCase());
  const plats = texte(bloc).split(/\s+/).map((s) => s.toLowerCase());
  const tous = [...titres, ...plats];
  return {
    crc: tous.map((s) => hex(s, 8)).find(Boolean) ?? null,
    md5: tous.map((s) => hex(s, 32)).find(Boolean) ?? null,
    sha1: tous.map((s) => hex(s, 40)).find(Boolean) ?? null,
  };
}

function tailleDans(bloc: string): number | null {
  const m = /<font class="csssize">([^<]*)<\/font>\s*<font class="csssizeunit">([^<]*)<\/font>/i.exec(bloc);
  if (m) return tailleCatalogue(`${m[1] ?? ''} ${texte(m[2] ?? '')}`);
  const t = /(\d+(?:[.,]\d+)?)\s*(Ko|Mo|Go|o)\b/i.exec(texte(bloc));
  return t ? tailleCatalogue(`${t[1]} ${t[2]}`) : null;
}

/** Liste `gamesinfos.php` d’une plateforme. */
export function lireListeJeux(html: string): JeuListe[] {
  const out: JeuListe[] = [];
  const vus = new Set<number>();
  for (const m of html.matchAll(/gameinfos\.php\?plateforme=\d+&(?:amp;)?gameid=(\d{1,9})"[^>]*>[\s\S]{0,240}?gamechangenameint\1">([^<]+)/gi)) {
    const id = Number(m[1]);
    const nom = decode(m[2] ?? '').trim();
    if (!id || !nom || vus.has(id)) continue;
    vus.add(id);
    out.push({ id, nom });
  }
  return out;
}

/** Liste `romsinfos.php` d’une plateforme : nom, jeu associé, taille, empreintes. */
export function lireListeRoms(html: string): RomListe[] {
  const out: RomListe[] = [];
  for (const bloc of html.split(/<tr class="csstabletr(?:notgame)?">/i).slice(1)) {
    const id = Number(/rominfos\.php\?romid=(\d{1,9})/.exec(bloc)?.[1]);
    const nom = decode(/<font class="csstablefontbig">([^<]+)<\/font>/.exec(bloc)?.[1] ?? '').trim();
    if (!id || !nom) continue;
    const apres = bloc.slice(bloc.indexOf(nom) + nom.length);
    const jeu = texte(/<\/table>\s*([^<]+?)\s*<\/td>/i.exec(apres)?.[1] ?? '').trim();
    const hashes = hashesDans(bloc);
    const type = (/romstype\/[a-z0-9]+\.png"[^>]*TITLE="([^"]+)"/i.exec(bloc)?.[1] ?? 'rom').toLowerCase();
    out.push({ id, nom, jeu, taille: tailleDans(bloc), type, ...hashes });
  }
  return out;
}

/** Onglet ROM d’une fiche `gameinfos.php`. */
export function lireRomsFiche(html: string): RomListe[] {
  const out: RomListe[] = [];
  const re = /<a href="rominfos\.php\?romid=(\d{1,9})">([^<]+)<\/a>/gi;
  const hits = [...html.matchAll(re)];
  for (let i = 0; i < hits.length; i++) {
    const m = hits[i]!;
    const id = Number(m[1]);
    const nom = decode(m[2] ?? '').trim();
    if (!id || !nom) continue;
    const debut = m.index ?? 0;
    const fin = hits[i + 1]?.index ?? html.length;
    const bloc = html.slice(debut, fin);
    const hashes = hashesDans(bloc);
    const type = (/romstype\/[a-z0-9]+\.png"[^>]*TITLE="([^"]+)"/i.exec(bloc)?.[1] ?? 'rom').toLowerCase();
    out.push({ id, nom, jeu: '', taille: tailleDans(bloc), type, ...hashes });
  }
  return out;
}

function zone(html: string, ancre: string): string {
  const i = html.indexOf(`name="${ancre}"`);
  if (i < 0) return '';
  const suivant = html.slice(i + ancre.length + 8).search(/<a name="mediazone/i);
  return suivant >= 0 ? html.slice(i, i + ancre.length + 8 + suivant) : html.slice(i, i + 12_000);
}

function societeZone(html: string, ancre: string): string {
  const bloc = zone(html, ancre);
  return decode(/TITLE="([^"]+)"/.exec(bloc)?.[1] ?? '').trim().slice(0, 200);
}

function nomsRegion(html: string): SortieJeu[] {
  const i = html.search(/Nom du jeu \(par R(?:é|e)gion\)/i);
  const bloc = i >= 0 ? html.slice(i, i + 20_000) : zone(html, 'mediazonename');
  const out: SortieJeu[] = [];
  for (const tr of bloc.split(/<tr>/i).slice(1)) {
    const drapeau = /flags\/([a-z]{2,3})\.png/i.exec(tr)?.[1];
    if (!drapeau) continue;
    const cellules = [...tr.matchAll(/<td class="cssadmintabletdwhite"[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => texte(c[1] ?? ''));
    const titre = (cellules.find((c, i) => i > 0 && c && !/^(asie|japon|usa|europe|france|allemagne|espagne|italie|portugal|royaume-uni|monde|world|japan|germany|spain|italy|brazil|korea|china)$/i.test(c)) ?? '').slice(0, 300);
    if (!titre) continue;
    out.push({ region: codeRegion(drapeau === 'sp' ? 'spain' : drapeau), titre, annee: null, date: '' });
  }
  return out;
}

function datesSortie(html: string): { region: string; annee: number | null; date: string }[] {
  const bloc = zone(html, 'mediazonedatessortie');
  const out: { region: string; annee: number | null; date: string }[] = [];
  for (const tr of bloc.split(/<tr>/i).slice(1)) {
    const drapeau = /flags\/([a-z]{2,3})\.png/i.exec(tr)?.[1];
    const date = /(\d{1,2}\/\d{1,2}\/(\d{4})|\d{4})/.exec(texte(tr));
    if (!drapeau || !date) continue;
    const annee = Number(date[2] ?? date[1]);
    out.push({
      region: codeRegion(drapeau === 'sp' ? 'spain' : drapeau),
      annee: annee >= 1950 && annee <= 2100 ? annee : null,
      date: date[1] ?? '',
    });
  }
  return out;
}

function synopsis(html: string): Record<string, string> {
  const bloc = zone(html, 'mediazonedescription') || html;
  const out: Record<string, string> = {};
  for (const tr of bloc.split(/<tr>/i).slice(1)) {
    const drapeau = /flags\/([a-z]{2,3})\.png/i.exec(tr)?.[1]?.toLowerCase();
    if (!drapeau) continue;
    const langue = LANGUE_DRAPEAU[drapeau] === 'sp' ? 'es' : LANGUE_DRAPEAU[drapeau];
    if (!langue) continue;
    const cellules = [...tr.matchAll(/<td class="cssadmintabletdwhite"[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => texte(c[1] ?? ''));
    const corps = cellules.filter((c) => c.length > 40).sort((a, b) => b.length - a.length)[0] ?? '';
    if (corps) out[langue] = corps.slice(0, 20_000);
  }
  return out;
}

function genreFiche(html: string): string {
  const bloc = zone(html, 'mediazonegenres');
  const noms = [...bloc.matchAll(/recherchegenre=\d+">([^<]+)</gi)].map((m) => decode(m[1] ?? '').trim()).filter(Boolean);
  return (noms.find((n) => !/^\d/.test(n) && !/^[A-Z]{2,}:/.test(n)) ?? noms[0] ?? '').slice(0, 200);
}

function noteFiche(html: string): number | null {
  const bloc = zone(html, 'mediazonescore');
  const m = /(\d+(?:[.,]\d+)?)\s*\/\s*20/.exec(texte(bloc));
  if (!m) return null;
  const n = Number((m[1] ?? '').replace(',', '.'));
  return n >= 0 && n <= 20 ? Math.round(n * 10) / 10 : null;
}

function joueursFiche(html: string): string {
  const m = /recherchegenre=\d+">(\d{1,2}(?:\s*-\s*\d{1,2})?\+?)</.exec(html);
  return (m?.[1] ?? '').replace(/\s+/g, '');
}

/** Fiche `gameinfos.php` (onglet informations). */
export function lireFicheJeu(html: string, id: number): FicheJeuCatalogue | null {
  if (!new RegExp(`gameid=${id}\\b`).test(html) && !html.includes(`gamechangenameint${id}`)) {
    const titreOg = /<meta property="og:title" content="([^"]+?) :/.exec(html)?.[1];
    if (!titreOg && !/Nom du jeu \(interne/i.test(html)) return null;
  }
  const interne =
    texte(/Nom du jeu \(interne[\s\S]{0,800}?cssadmintabletdwhite"[^>]*style="text-align: left">([^<]+)/i.exec(html)?.[1] ?? '') ||
    decode(/<div class="cssbigtitle">\s*([^<]+)/.exec(html)?.[1] ?? '').trim() ||
    decode(/<meta property="og:title" content="([^"]+?) :/.exec(html)?.[1] ?? '').trim();
  if (!interne) return null;
  const noms = nomsRegion(html);
  const dates = datesSortie(html);
  const sorties: SortieJeu[] = [];
  const vus = new Set<string>();
  for (const n of noms) {
    const d = dates.find((x) => x.region === n.region);
    sorties.push({ ...n, annee: d?.annee ?? null, date: d?.date ?? '' });
    vus.add(n.region);
  }
  for (const d of dates) {
    if (vus.has(d.region)) continue;
    sorties.push({ region: d.region, titre: '', annee: d.annee, date: d.date });
  }
  const titreFr = noms.find((n) => n.region === 'fr')?.titre;
  const annees = dates.map((d) => d.annee).filter((n): n is number => n != null);
  return {
    id,
    titre: (titreFr || interne).slice(0, 300),
    editeur: societeZone(html, 'mediazoneediteur'),
    developpeur: societeZone(html, 'mediazonedeveloppeur'),
    joueurs: joueursFiche(html),
    note: noteFiche(html),
    genre: genreFiche(html),
    annee: annees.length ? Math.min(...annees) : null,
    region: sorties[0]?.region ?? 'wor',
    sorties,
    textes: synopsis(html),
  };
}

/** Médias annoncés sur l’onglet médias (types connus de ScreenBox seulement). */
export function lireMediasJeu(html: string): MediaJeu[] {
  const out: MediaJeu[] = [];
  const vus = new Set<string>();
  const poser = (type: string, region: string) => {
    const t = TYPES_JEU.get(type.toLowerCase());
    if (!t || !MEDIAS_VOULUS.has(t)) return;
    const r = region ? codeRegion(region === 'sp' ? 'spain' : region) : 'wor';
    const cle = `${t} ${r}`;
    if (vus.has(cle)) return;
    vus.add(cle);
    out.push({ type: t, region: r });
  };
  for (const m of html.matchAll(/<img[^>]*\sid="([a-z0-9-]+)-([a-z]{0,3})"[^>]*media=([a-z0-9-]+)/gi)) {
    poser(m[3] ?? m[1] ?? '', m[2] ?? '');
  }
  for (const m of html.matchAll(/media=([a-z0-9-]+)[^"'>\s]*?(?:&|&amp;)region=([a-z]{0,3})/gi)) {
    poser(m[1] ?? '', m[2] ?? '');
  }
  if (/icon32x32-pdf\.png/i.test(html) || /media=manuel/i.test(html)) {
    const regions = [...html.matchAll(/mediazonemanuel[\s\S]{0,20000}?flags\/([a-z]{2,3})\.png/gi)];
    if (regions.length) for (const r of regions) poser('manuel', r[1] ?? '');
    else poser('manuel', 'wor');
  }
  if (/video-normalized\.mp4/i.test(html) || /media=video-normalized/i.test(html)) poser('video-normalized', 'wor');
  return out;
}

export function romAcceptable(rom: RomListe): boolean {
  return !!rom.nom && rom.nom.length <= 400;
}

export function urlsMediaJeu(source: Source, plateforme: number, jeu: number, media: MediaJeu): string[] {
  const region = media.region === 'wor' ? '' : media.region;
  const r = media.region;
  if (media.type === 'video-normalized') {
    return [
      `${source.origine}/video.php?gameid=${jeu}&media=video-normalized`,
      `${source.mediasJeux}/${plateforme}/${jeu}/video-normalized.mp4`,
      `${source.mediasJeux}/${plateforme}/${jeu}/video.mp4`,
    ];
  }
  if (media.type === 'manuel') {
    return [
      `${source.origine}/image.php?gameid=${jeu}&media=manuel&region=${region}`,
      `${source.mediasJeux}/${plateforme}/${jeu}/manuel(${r}).pdf`,
      `${source.mediasJeux}/${plateforme}/${jeu}/manuel.pdf`,
    ];
  }
  const hd = media.type === 'wheel-hd' ? '&hd=1' : '';
  return [
    `${source.origine}/image.php?gameid=${jeu}&media=${media.type}&region=${region}${hd}`,
    `${source.mediasJeux}/${plateforme}/${jeu}/${media.type}(${r}).png`,
    `${source.mediasJeux}/${plateforme}/${jeu}/${media.type}(${r}).jpg`,
    `${source.mediasJeux}/${plateforme}/${jeu}/${media.type}.png`,
  ];
}

export const urlListeJeux = (source: Source, plateforme: number, alpha: string, page: number) =>
  `${source.origine}/gamesinfos.php?plateforme=${plateforme}&alpha=${alpha}&numpage=${page}`;
export const urlListeRoms = (source: Source, plateforme: number, alpha: string, page: number) =>
  `${source.origine}/romsinfos.php?plateforme=${plateforme}&alpha=${alpha}&numpage=${page}`;
export const urlFicheJeu = (source: Source, plateforme: number, jeu: number) =>
  `${source.origine}/gameinfos.php?plateforme=${plateforme}&gameid=${jeu}`;
export const urlOngletJeu = (source: Source, jeu: number, zone: 'gameinfosmedias' | 'gameinfosroms') =>
  `${source.origine}/gameinfos.php?gameid=${jeu}&action=onglet&zone=${zone}`;

export { classerRom };
