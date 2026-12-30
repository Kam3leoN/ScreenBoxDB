export class ErreurApi extends Error {
  constructor(
    readonly statut: number,
    message: string,
    readonly code: string,
    readonly entetes: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const inconnu = (m: string) => new ErreurApi(404, m, 'SBDB-INCONNU');
export const demande = (m: string) => new ErreurApi(400, m, 'SBDB-DEMANDE');
export const conflit = (m: string) => new ErreurApi(409, m, 'SBDB-CONFLIT');
export const limite = (m = 'Limite gratuite du mois atteinte. Réessayez le mois prochain.') =>
  new ErreurApi(429, m, 'SBDB-LIMITE');
export const repos = () =>
  new ErreurApi(503, 'La base se repose. Réessayez dans un moment.', 'SBDB-REPOS', { 'Retry-After': '60' });

/** Ramène toute panne à une réponse propre ; rien de technique ne sort. */
export function traduire(e: unknown): ErreurApi {
  if (e instanceof ErreurApi) return e;
  const x = e as { code?: string; message?: string; name?: string; $metadata?: { httpStatusCode?: number } };
  const code = String(x?.code ?? '');
  const statut = x?.$metadata?.httpStatusCode;
  if (code === 'SB409') return conflit(x.message ?? '');
  if (code === '23503') return conflit('Le système de cette fiche n’existe plus.');
  if (code === '23505') return conflit('Cet élément existe déjà.');
  if (code.startsWith('22')) return demande('Valeur refusée.');
  // Table, colonne ou fonction absente : le code est en ligne avant sa migration.
  if (code === '42P01' || code === '42703' || code === '42883')
    return new ErreurApi(503, 'Base à mettre à jour : appliquez les migrations (npm run migrer).', 'SBDB-MIGRATION');
  // Plus de place : la base refuse d'écrire mais continue de lire.
  if (code === '53100') return limite('Limite gratuite de la base atteinte. Supprimez des fiches.');
  if (
    /^(08|53|57P)/.test(code) ||
    /^(ECONN|ENOTFOUND|ETIMEDOUT|EAI_|EHOST|ENETUNREACH|EPIPE)/.test(code) ||
    statut === 402 ||
    statut === 403 ||
    (statut !== undefined && statut >= 500) ||
    /timeout|terminated|quota|suspended|endpoint|fetch failed|socket/i.test(x?.message ?? '')
  )
    return repos();
  return new ErreurApi(500, 'Erreur interne.', 'SBDB-ERREUR');
}
