// Formes acceptées en entrée. Tout ce qui arrive passe par ici.
import { z } from 'zod';

const Mo = 1024 ** 2;
export const FORMATS: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  ai: 'application/postscript',
  mp4: 'video/mp4',
  webm: 'video/webm',
  pdf: 'application/pdf',
};
const image = { formats: ['png', 'jpg', 'webp', 'gif'], max: 9 * Mo };
const logoSys = { formats: ['png', 'jpg', 'webp', 'gif', 'svg', 'ai'], max: 9 * Mo };
const photoSys = { formats: ['png', 'jpg', 'webp', 'gif'], max: 12 * Mo };
export const TYPES: Record<string, { formats: string[]; max: number }> = {
  'box-2D': image,
  'box-3D': image,
  'box-2D-back': image,
  'box-2D-side': image,
  wheel: image,
  'wheel-hd': image,
  ss: image,
  sstitle: image,
  screenmarquee: image,
  'support-2D': image,
  manuel: { formats: ['pdf'], max: 60 * Mo },
  'video-normalized': { formats: ['mp4', 'webm'], max: 60 * Mo },
  fanart: image,
  bezel: image,
};

/** Types de médias d’un système. SVG / AI : admin et premium seulement. */
export const TYPES_SYSTEME: Record<string, { formats: string[]; max: number; premium?: boolean }> = {
  logo: logoSys,
  'logo-mono': logoSys,
  'logo-blanc': logoSys,
  'logo-noir': logoSys,
  wheel: photoSys,
  'wheel-fond': photoSys,
  'bezel-4-3': photoSys,
  'bezel-16-9': photoSys,
  'bezel-16-10': photoSys,
  'bezel-32-9': photoSys,
  'bezel-yoko': photoSys,
  'bezel-tate': photoSys,
  photo: photoSys,
  controleur: photoSys,
  support: photoSys,
  'support-vierge': photoSys,
  etiquette: photoSys,
  icone: photoSys,
  marquee: photoSys,
  fanart: photoSys,
  wallpaper: photoSys,
  'box-face': photoSys,
  'box-dos': photoSys,
  'box-tranche-g': photoSys,
  'box-tranche-d': photoSys,
  'box-dessus': photoSys,
  'box-dessous': photoSys,
  'box-3D': photoSys,
  video: { formats: ['mp4', 'webm'], max: 60 * Mo },
  manuel: { formats: ['pdf'], max: 60 * Mo },
  schema: photoSys,
};

/** Lettres et chiffres seulement, comme le fait ScreenBox pour reconnaître une console. */
export const cle = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0080-\uffff]/g, '');

const REGIONS: Record<string, string> = {
  usa: 'us', unitedstates: 'us', northamerica: 'us', america: 'us', japan: 'jp', japon: 'jp', europe: 'eu',
  world: 'wor', monde: 'wor', wr: 'wor', france: 'fr', germany: 'de', allemagne: 'de', spain: 'sp', es: 'sp',
  italy: 'it', uk: 'uk', unitedkingdom: 'uk', australia: 'au', brazil: 'br', korea: 'kr', china: 'cn', asia: 'asi',
  canada: 'ca', netherlands: 'nl', sweden: 'se', taiwan: 'tw',
};
/** « USA, Europe » → « us » ; inconnu ou vide → « wor ». */
export function codeRegion(s: unknown): string {
  const c = cle(String(s ?? '').split(/[,/;]/)[0] ?? '');
  return REGIONS[c] ?? (/^[a-z]{2,3}$/.test(c) ? c : 'wor');
}

const net = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
const texte = (max: number) => z.string().max(max * 2).transform(net).pipe(z.string().max(max));
const libre = (max: number) =>
  z.union([texte(max), z.null()]).optional().transform((v) => v ?? '');
const videNul = (v: unknown) => (v === '' || v === undefined ? null : v);
const entier = (min: number, max: number) =>
  z.preprocess((v) => {
    const n = videNul(v);
    return typeof n === 'string' ? Number(n) : n;
  }, z.number().int().min(min).max(max).nullable());
const annee = z.preprocess((v) => {
  const n = videNul(v);
  const a = typeof n === 'string' ? Number(n.slice(0, 4)) : n;
  return a === 0 || Number.isNaN(a as number) ? null : a;
}, z.number().int().min(1950).max(2100).nullable());
/** Compagnies : Nintendo 1889, etc. — plus large que les jeux. */
const anneeSociete = z.preprocess((v) => {
  const n = videNul(v);
  const a = typeof n === 'string' ? Number(n.slice(0, 4)) : n;
  return a === 0 || Number.isNaN(a as number) ? null : a;
}, z.number().int().min(1000).max(2100).nullable());
const somme = (n: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toLowerCase() || null : (v ?? null)),
    z.string().regex(new RegExp(`^[0-9a-f]{${n}}$`), `somme de ${n} chiffres hexadécimaux attendue`).nullable(),
  );
const region = z.preprocess((v) => codeRegion(v), z.string());
const joueurs = z.preprocess(
  (v) => {
    const s = String(v ?? '').replace(/\s/g, '');
    return /^\d+$/.test(s) ? (Number(s) > 1 ? `1-${Number(s)}` : Number(s) === 1 ? '1' : '') : s;
  },
  z.string().regex(/^(\d{1,3}(-\d{1,3})?\+?)?$/, 'nombre de joueurs attendu, par exemple 1-2'),
);
const note = z.preprocess((v) => {
  const n = videNul(v);
  return typeof n === 'string' ? Number(n.replace(',', '.')) : n;
}, z.number().min(0).max(20).transform((n) => Math.round(n * 10) / 10).nullable());
const langues = z
  .record(z.string().regex(/^[a-z]{2}$/), z.union([texte(20_000), z.null()]))
  .transform((t) => Object.fromEntries(Object.entries(t).filter(([, v]) => v)) as Record<string, string>);

const sha1 = z.string().trim().toLowerCase().regex(/^[0-9a-f]{40}$/, 'SHA-1 attendu');
export const Media = z
  .object({
    type: z.string().refine((t) => Object.hasOwn(TYPES, t), 'type de média inconnu'),
    region: z.unknown().optional(),
    sha1,
    format: z.string().trim().toLowerCase().transform((f) => (f.replace(/^\./, '') === 'jpeg' ? 'jpg' : f.replace(/^\./, ''))),
    taille: z.number().int().positive(),
  })
  .superRefine((m, c) => {
    const t = Object.hasOwn(TYPES, m.type) ? TYPES[m.type] : undefined;
    if (!t) return;
    if (!t.formats.includes(m.format))
      c.addIssue({ code: 'custom', path: ['format'], message: `format accepté : ${t.formats.join(', ')}` });
    if (m.taille > t.max)
      c.addIssue({ code: 'custom', path: ['taille'], message: `${t.max / Mo} Mo au plus` });
  });
export type MediaEntrant = z.infer<typeof Media>;

export const MediaSysteme = z
  .object({
    type: z.string().refine((t) => Object.hasOwn(TYPES_SYSTEME, t), 'type de média inconnu'),
    region: z.unknown().optional(),
    variante: texte(40).optional().default(''),
    sha1,
    format: z.string().trim().toLowerCase().transform((f) => (f.replace(/^\./, '') === 'jpeg' ? 'jpg' : f.replace(/^\./, ''))),
    taille: z.number().int().positive(),
  })
  .superRefine((m, c) => {
    const t = Object.hasOwn(TYPES_SYSTEME, m.type) ? TYPES_SYSTEME[m.type] : undefined;
    if (!t) return;
    if (!t.formats.includes(m.format))
      c.addIssue({ code: 'custom', path: ['format'], message: `format accepté : ${t.formats.join(', ')}` });
    if (m.taille > t.max)
      c.addIssue({ code: 'custom', path: ['taille'], message: `${t.max / Mo} Mo au plus` });
  });

const Rom = z.object({
  nom: texte(400).pipe(z.string().min(1)),
  taille: entier(0, Number.MAX_SAFE_INTEGER).optional().default(null),
  crc: somme(8).optional().default(null),
  md5: somme(32).optional().default(null),
  sha1: somme(40).optional().default(null),
});
const idSysteme = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'identifiant en minuscules, chiffres et tirets');

const champs = {
  region: region.optional().default('wor'),
  annee: annee.optional().default(null),
  joueurs: joueurs.optional().default(''),
  developpeur: libre(200),
  editeur: libre(200),
  genre: libre(200),
  note: note.optional().default(null),
  source: libre(200),
};
export const Fiche = z.object({
  systeme: idSysteme,
  titre: texte(300).pipe(z.string().min(1, 'titre obligatoire')),
  ...champs,
  sorties: z
    .array(z.object({
      region,
      titre: libre(300),
      annee: annee.optional().default(null),
      date: z.string().trim().max(20).regex(/^(\d{1,2}\/\d{1,2}\/\d{4}|\d{4})?$/, 'date attendue, par exemple 28/09/1998').optional().default(''),
    }))
    .max(60)
    .optional()
    .default([]),
  textes: langues.optional().default({}),
  roms: z.array(Rom).max(500).optional().default([]),
});
export type FicheEntrante = z.infer<typeof Fiche>;

export const Validation = z.object({
  systeme: z.string().trim().min(1).max(200),
  romnom: texte(400).pipe(z.string().min(1)),
  taille: Rom.shape.taille,
  crc: Rom.shape.crc,
  md5: Rom.shape.md5,
  sha1: Rom.shape.sha1,
  titre: Fiche.shape.titre,
  ...champs,
  textes: langues.optional().default({}),
  medias: z.array(Media).max(40).optional().default([]),
});

export const FinValidation = z.object({
  jeu: z.coerce.number().int().positive(),
  medias: z.array(sha1).max(40).optional(),
});

export const Societe = z.object({
  nom: texte(200).pipe(z.string().min(1, 'nom obligatoire')),
  pays: libre(80),
  annee: anneeSociete.optional().default(null),
  site: libre(300),
  notes: libre(2000),
});

export const Systeme = z.object({
  id: idSysteme,
  nom: texte(200).pipe(z.string().min(1)),
  fabricant: libre(200),
  categorie: texte(40).optional().default('console'),
  annee: annee.optional().default(null),
  ordre: entier(0, 1_000_000).optional().transform((v) => v ?? 1000),
  alias: z.array(texte(200)).max(100).optional().default([]).transform((a) => [...new Set(a.filter(Boolean))]),
  lanceurs: z
    .record(z.string().regex(/^[a-z]{3,20}$/), z.array(texte(200)).max(40))
    .optional(),
});

export const Suppression = z.union([
  z.object({ ids: z.array(z.number().int().positive()).min(1).max(5000) }),
  z.object({ tout: z.literal(true), confirmation: z.literal('TOUT SUPPRIMER') }),
]);

export const LotRoms = z.object({
  systeme: idSysteme,
  fichiers: z
    .array(
      z.object({
        nom: texte(400).pipe(z.string().min(1)),
        taille: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        crc: somme(8),
        md5: somme(32),
        sha1: somme(40),
      }),
    )
    .min(1)
    .max(80),
});

export const Import = z.object({
  format: z.literal('screenbox-db/1').optional(),
  systemes: z.array(Systeme).max(1000).optional().default([]),
  fiches: z
    .array(Fiche.extend({ medias: z.array(z.unknown()).max(200).optional().default([]) }))
    .max(200)
    .optional()
    .default([]),
});

export const MotDePasse = z.object({
  actuel: z.string().min(1).max(200),
  nouveau: z.string().min(10).max(200),
});
export const Inscription = z.object({
  identifiant: texte(80).pipe(z.string().min(2).regex(/^[A-Za-z0-9._-]+$/, 'identifiant : lettres, chiffres, point, tiret')),
  nom: libre(80),
  email: texte(120).pipe(z.string().email('e-mail invalide').max(120)),
  motdepasse: z.string().min(10).max(200),
});
export const MembreMaj = z.object({
  nom: libre(80).optional(),
  role: z.enum(['admin', 'premium', 'membre']).optional(),
  actif: z.boolean().optional(),
});
export const ProfilMaj = z.object({
  nom: libre(80).optional(),
  bio: libre(280).optional(),
  email: texte(120).pipe(z.string().email('e-mail invalide').max(120)).optional(),
  presence: z.enum(['online', 'idle', 'dnd', 'invisible']).optional(),
});
export const ListeJeu = z.object({
  jeu: z.number().int().positive(),
  genre: z.enum(['favori', 'souhait']),
});
export const ListeNoireAjout = z.object({
  email: texte(120).optional(),
  identifiant: texte(80).optional(),
  motif: libre(200),
  membre: z.number().int().positive().optional(),
});
export const AmiDemande = z.object({
  identifiant: texte(80).pipe(z.string().min(2).regex(/^[A-Za-z0-9._-]+$/, 'identifiant : lettres, chiffres, point, tiret')),
});

/** Reconnaît un fichier à ses premiers octets, sans croire son nom. */
export function reconnaitre(o: Uint8Array, nom = ''): string | null {
  const a = (d: number, s: string) => [...s].every((c, i) => o[d + i] === c.charCodeAt(0));
  if (o[0] === 0x89 && a(1, 'PNG\r\n\x1a\n')) return 'png';
  if (o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return 'jpg';
  if (a(0, 'RIFF') && a(8, 'WEBP')) return 'webp';
  if (a(0, 'GIF87a') || a(0, 'GIF89a')) return 'gif';
  if (a(4, 'ftyp')) return /^(avif|avis|heic|mif1)$/.test(String.fromCharCode(...o.slice(8, 12))) ? null : 'mp4';
  if (o[0] === 0x1a && o[1] === 0x45 && o[2] === 0xdf && o[3] === 0xa3) return 'webm';
  if (a(0, '%PDF-')) return /\.ai$/i.test(nom) ? 'ai' : 'pdf';
  if (a(0, '%!PS')) return 'ai';
  const tete = new TextDecoder('utf-8', { fatal: false }).decode(o.slice(0, 256)).replace(/^\uFEFF/, '').trim();
  if (/^<\?xml[\s>]|^<svg[\s>]/i.test(tete)) return 'svg';
  return null;
}
