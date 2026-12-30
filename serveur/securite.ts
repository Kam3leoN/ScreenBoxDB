// Mot de passe, session signée, jeton porteur et protection CSRF. Aucune dépendance.
import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const N = 2 ** 15;
const R = 8;
const P = 1;

function deriver(motDePasse: string, sel: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((ok, non) =>
    scrypt(motDePasse.normalize('NFKC'), sel, 32, { N: n, r, p, maxmem: 256 * n * r }, (e, cle) =>
      e ? non(e) : ok(cle),
    ),
  );
}

export async function hacherMotDePasse(motDePasse: string): Promise<string> {
  const sel = randomBytes(16);
  const cle = await deriver(motDePasse, sel, N, R, P);
  return ['scrypt', N, R, P, sel.toString('base64url'), cle.toString('base64url')].join(':');
}

export async function verifierMotDePasse(motDePasse: string, hache: string): Promise<boolean> {
  const [algo, n, r, p, sel, attendu] = hache.split(':');
  if (algo !== 'scrypt' || !sel || !attendu) return false;
  const cle = await deriver(motDePasse, Buffer.from(sel, 'base64url'), Number(n), Number(r), Number(p));
  return egal(cle.toString('base64url'), attendu);
}

/** Comparaison à temps constant, quelle que soit la longueur. */
export function egal(a: string, b: string): boolean {
  const h = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(h(a), h(b));
}

export const COOKIE = '__Host-sbdb';
const DUREE = 14 * 24 * 3600;

const signer = (secret: string, texte: string) => createHmac('sha256', secret).update(texte).digest('base64url');

export interface Session {
  id: string;
  csrf: string;
  membre: number;
  gen: number;
}

/** Cookie signé : identifiant de session, membre, génération (mot de passe). */
export class Sessions {
  private readonly secret: string;

  constructor(secret: string, _hache = '') {
    if (secret.length < 32) throw new Error('SESSION_SECRET trop court.');
    this.secret = signer(secret, 'session:membres');
  }

  ouvrir(membre: number, gen: number, maintenant = Date.now()): { cookie: string; session: Session } {
    const id = randomBytes(18).toString('base64url');
    const corps = `${id}.${membre}.${gen}.${Math.floor(maintenant / 1000) + DUREE}`;
    return {
      cookie: `${COOKIE}=${corps}.${signer(this.secret, corps)}; Path=/; Max-Age=${DUREE}; HttpOnly; Secure; SameSite=Strict`,
      session: { id, csrf: signer(this.secret, 'csrf:' + id), membre, gen },
    };
  }

  lire(entete: string | null, maintenant = Date.now()): Session | null {
    const valeur = entete
      ?.split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(COOKIE + '='))
      ?.slice(COOKIE.length + 1);
    const [id, membre, gen, fin, signature] = valeur?.split('.') ?? [];
    if (!id || !membre || !gen || !fin || !signature || !egal(signature, signer(this.secret, `${id}.${membre}.${gen}.${fin}`)))
      return null;
    if (Number(fin) * 1000 < maintenant) return null;
    const n = Number(membre), g = Number(gen);
    if (!Number.isInteger(n) || n < 1 || !Number.isInteger(g) || g < 1) return null;
    return { id, csrf: signer(this.secret, 'csrf:' + id), membre: n, gen: g };
  }

  static fermer = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
}
