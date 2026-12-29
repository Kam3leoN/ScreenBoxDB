// Réglages lus dans l'environnement, et plafonds du garde-fou.
export const Mo = 1024 ** 2;
export const Go = 1024 ** 3;

/** Limites gratuites publiées par Neon et Vercel (décembre 2026). */
export const LIMITES = {
  octets: 5e9, // sortie Neon du mois, base et stockage réunis
  demandes: 1_000_000, // appels de fonction Vercel par mois
  calcul: 100, // heures de calcul Neon (CU-h) par mois
  base: 1e9,
  stockage: 5e9,
};
export type Plafonds = typeof LIMITES;

const nombre = (v: string | undefined, defaut: number) => {
  const n = Number(v);
  return v && Number.isFinite(n) && n >= 0 ? n : defaut;
};

export interface Config {
  adresse: string;
  utilisateur: string;
  hache: string;
  jeton: string;
  secret: string;
  plafonds: Plafonds;
  parMinute: number;
}

export function lireConfig(env: Record<string, string | undefined>): Config {
  const exiger = (k: string) => {
    const v = env[k];
    if (!v) throw new Error(`Variable ${k} absente.`);
    return v;
  };
  const part = Math.min(nombre(env.PLAFOND_PART, 0.8), 0.95);
  return {
    adresse: exiger('PUBLIC_URL').replace(/\/+$/, ''),
    utilisateur: env.ADMIN_USER || 'Kam3leoN',
    hache: exiger('ADMIN_PASSWORD_HASH'),
    jeton: exiger('ADMIN_API_TOKEN'),
    secret: exiger('SESSION_SECRET'),
    parMinute: nombre(env.PAR_MINUTE, 300),
    plafonds: Object.fromEntries(Object.entries(LIMITES).map(([k, v]) => [k, Math.floor(v * part)])) as Plafonds,
  };
}
