// Appels à l'API d'administration, session et petits formats.
import { useEffect, useState } from 'preact/hooks';

export class ErreurAppel extends Error {
  constructor(
    message: string,
    readonly statut: number,
    readonly code = '',
  ) {
    super(message);
  }
}

let csrf = '';
let fermee: () => void = () => undefined;
export let compte: { utilisateur: string; role: string; premium: boolean } = { utilisateur: '', role: '', premium: false };
export const surFermeture = (f: () => void) => void (fermee = f);

/** Vercel se met parfois à vérifier les visiteurs trop pressés : recharger la page passe ce contrôle. */
export const verifie = (r: Response | null) => !!r?.headers.get('x-vercel-mitigated');
export const A_RECHARGER = 'Vercel vérifie votre connexion. Rechargez la page, puis recommencez.';

async function brut(methode: string, chemin: string, corps?: unknown): Promise<any> {
  let r: Response;
  try {
    r = await fetch('/api/admin/' + chemin, {
      method: methode,
      headers: { ...(corps === undefined ? {} : { 'Content-Type': 'application/json' }), 'X-CSRF': csrf },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });
  } catch {
    throw new ErreurAppel('Pas de connexion. Vérifiez votre réseau.', 0, 'HORS-LIGNE');
  }
  if (verifie(r)) throw new ErreurAppel(A_RECHARGER, r.status, 'VERCEL');
  const j = await r.json().catch(() => null);
  if (r.ok && j) return j;
  throw new ErreurAppel(j?.header?.error || `Réponse inattendue (${r.status}).`, r.status, j?.code);
}

export async function api(methode: string, chemin: string, corps?: unknown): Promise<any> {
  try {
    return await brut(methode, chemin, corps);
  } catch (e) {
    if (e instanceof ErreurAppel && e.code === 'SBDB-CSRF') {
      await moi();
      return brut(methode, chemin, corps);
    }
    if (e instanceof ErreurAppel && e.statut === 401) fermee();
    throw e;
  }
}
export async function moi() {
  const r = await brut('GET', 'moi');
  csrf = r.csrf;
  compte = { utilisateur: r.utilisateur, role: r.role ?? 'admin', premium: !!r.premium };
}
export async function connexion(identifiant: string, motdepasse: string) {
  const r = await brut('POST', 'connexion', { identifiant, motdepasse });
  csrf = r.csrf;
  compte = { utilisateur: r.utilisateur, role: r.role ?? 'admin', premium: r.role === 'admin' || r.role === 'premium' };
}
export async function inscription(identifiant: string, nom: string, email: string, motdepasse: string) {
  const r = await brut('POST', 'inscription', { identifiant, nom, email, motdepasse });
  csrf = r.csrf;
  compte = { utilisateur: r.utilisateur, role: 'membre', premium: false };
}
export async function envoyerAvatar(fichier: Blob) {
  const r = await fetch('/api/admin/compte/avatar', {
    method: 'POST',
    headers: { 'Content-Type': fichier.type || 'application/octet-stream', 'X-CSRF': csrf },
    body: fichier,
  });
  const j = await r.json().catch(() => null);
  if (r.ok && j) return j;
  throw new ErreurAppel(j?.header?.error || `Réponse inattendue (${r.status}).`, r.status, j?.code);
}
export function poserCsrf(v: string) {
  csrf = v;
}

let charges = 0;
function suivreCharge() {
  charges++;
  const lent = window.setTimeout(() => {
    if (charges > 0) document.documentElement.dataset.charge = 'long';
  }, 280);
  let fini = false;
  return () => {
    if (fini) return;
    fini = true;
    window.clearTimeout(lent);
    charges = Math.max(0, charges - 1);
    if (charges === 0) delete document.documentElement.dataset.charge;
  };
}

/** Charge une adresse et la recharge à la demande. */
export function useApi<T = any>(chemin: string | null) {
  const [etat, poser] = useState<{ chemin: string | null; donnees?: T; erreur?: ErreurAppel }>({ chemin: null });
  const [tour, relancer] = useState(0);
  useEffect(() => {
    if (chemin === null) return;
    let vivant = true;
    const arreter = suivreCharge();
    api('GET', chemin).then(
      (donnees) => vivant && poser({ chemin, donnees }),
      (erreur) => vivant && poser({ chemin, erreur }),
    ).finally(arreter);
    return () => {
      vivant = false;
      arreter();
    };
  }, [chemin, tour]);
  // L'ancien contenu reste à l'écran pendant qu'une nouvelle recherche arrive.
  return {
    donnees: etat.donnees,
    erreur: etat.chemin === chemin ? etat.erreur : undefined,
    charge: chemin !== null && etat.chemin !== chemin,
    recharger: () => relancer((n) => n + 1),
  };
}

const nombre = new Intl.NumberFormat('fr-FR');
export const nb = (n: number) => nombre.format(n);
export const pluriel = (n: number, un: string, des = un + 's') => `${nb(n)} ${n > 1 ? des : un}`;
export function octets(n: number): string {
  const [v, u] = n >= 1e9 ? [n / 1e9, 'Go'] : n >= 1e6 ? [n / 1e6, 'Mo'] : n >= 1e3 ? [n / 1e3, 'ko'] : [n, 'o'];
  return `${v.toLocaleString('fr-FR', { maximumFractionDigits: v < 10 ? 1 : 0 })} ${u}`;
}
const jours = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
export function quand(d: string): string {
  const s = (Date.parse(d) - Date.now()) / 1000;
  if (s > -60) return 'à l’instant';
  if (s > -3600) return jours.format(Math.ceil(s / 60), 'minute');
  if (s > -86400) return jours.format(Math.ceil(s / 3600), 'hour');
  if (s > -7 * 86400) return jours.format(Math.ceil(s / 86400), 'day');
  return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}
export const adresseMedia = (id: number) => `/api2/mediaJeu.php?media=${id}`;
export const adresseMediaSociete = (id: number) => `/api2/mediaSociete.php?media=${id}`;
export const adresseMediaSysteme = (id: number) => `/api2/mediaSysteme.php?media=${id}`;

export const TYPES_SYSTEME: Record<string, string> = {
  logo: 'Logo vectoriel / PNG',
  'logo-mono': 'Logo monochrome',
  'logo-blanc': 'Logo blanc',
  'logo-noir': 'Logo noir',
  wheel: 'Wheel',
  'wheel-fond': 'Fond de wheel',
  'bezel-4-3': 'Bezel 4/3',
  'bezel-16-9': 'Bezel 16/9',
  'bezel-16-10': 'Bezel 16/10',
  'bezel-32-9': 'Bezel 32/9',
  'bezel-yoko': 'Bezel yoko',
  'bezel-tate': 'Bezel tate',
  photo: 'Photo du système',
  controleur: 'Contrôleur',
  support: 'Support',
  'support-vierge': 'Support vierge',
  etiquette: 'Étiquette',
  icone: 'Icône',
  marquee: 'Marquee',
  fanart: 'Fanart',
  wallpaper: 'Fond d’écran',
  'box-face': 'Boîte — face',
  'box-dos': 'Boîte — dos',
  'box-tranche-g': 'Boîte — tranche gauche',
  'box-tranche-d': 'Boîte — tranche droite',
  'box-dessus': 'Boîte — dessus',
  'box-dessous': 'Boîte — dessous',
  'box-3D': 'Boîte 3D',
  video: 'Vidéo en jeu',
  manuel: 'Manuel',
  schema: 'Schéma',
};
export const DUMPS: [string, string][] = [
  ['', 'Tous les dumps'], ['officiel', 'Officiel'], ['pirate', 'Pirate'], ['hack', 'Hack'], ['traduction', 'Traduction'],
  ['proto', 'Proto'], ['beta', 'Bêta'], ['demo', 'Démo'], ['alt', 'Alt'], ['bad', 'Bad'], ['overdump', 'Overdump'],
  ['unl', 'Unlicensed'], ['homebrew', 'Homebrew'], ['inconnu', 'Non classé'],
];
export const LANGUES_FILTRE: [string, string][] = [
  ['', 'Toutes les langues'], ['multi', 'Multilingue'], ['mono', 'Une langue'], ['sans', 'Langue inconnue'],
  ['en', 'Anglais'], ['fr', 'Français'], ['de', 'Allemand'], ['es', 'Espagnol'], ['it', 'Italien'], ['ja', 'Japonais'],
];

export const TYPES: Record<string, string> = {
  'box-2D': 'Boîte',
  'box-3D': 'Boîte en 3D',
  'box-2D-back': 'Dos de la boîte',
  'box-2D-side': 'Tranche de la boîte',
  wheel: 'Logo',
  'wheel-hd': 'Logo HD',
  ss: 'Capture de jeu',
  sstitle: 'Écran titre',
  screenmarquee: 'Bandeau',
  'support-2D': 'Cartouche ou disque',
  fanart: 'Illustration',
  bezel: 'Cadre d’écran',
  'video-normalized': 'Vidéo',
  manuel: 'Manuel',
};
export const REGIONS: Record<string, string> = {
  wor: 'Monde', eu: 'Europe', us: 'États-Unis', jp: 'Japon', fr: 'France', de: 'Allemagne', uk: 'Royaume-Uni', sp: 'Espagne',
  it: 'Italie', au: 'Australie', br: 'Brésil', kr: 'Corée', cn: 'Chine', asi: 'Asie',
};
export const nomRegion = (r: string) => REGIONS[r] ?? r.toUpperCase();
