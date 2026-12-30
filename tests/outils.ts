// Banc d'essai : vrai Postgres embarqué (PGlite), bucket en mémoire, horloge réglable.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { creerApp } from '../serveur/app.js';
import type { Bd } from '../serveur/bd.js';
import { type Config, LIMITES } from '../serveur/config.js';
import { hacherMotDePasse } from '../serveur/securite.js';
import type { Stockage } from '../serveur/stockage.js';

export const ADRESSE = 'https://essai.test';
export const MOT = 'mot-de-passe-d-essai';
export const JETON = 'jeton-d-essai-0123456789';

export class Bucket implements Stockage {
  fichiers = new Map<string, Uint8Array>();
  signes = new Map<string, { cle: string; taille: number; sha1: string }>();
  lectures = 0;
  async signer(o: { cle: string; mime: string; taille: number; sha1: string }) {
    const url = `https://bucket.test/${o.cle}?signature=${this.signes.size}`;
    this.signes.set(url, o);
    return { url, methode: 'PUT' as const, entetes: { 'Content-Type': o.mime } };
  }
  /** Comme Neon : refuse un contenu qui n'a pas la somme signée. */
  envoyer(url: string, corps: Uint8Array) {
    const o = this.signes.get(url)!;
    if (corps.length !== o.taille || createHash('sha1').update(corps).digest('hex') !== o.sha1) return 400;
    this.fichiers.set(o.cle, corps);
    return 200;
  }
  async ecrire(cle: string, corps: Uint8Array) {
    this.fichiers.set(cle, corps);
  }
  async taille(cle: string) {
    return this.fichiers.get(cle)?.length ?? null;
  }
  async debut(cle: string, n: number) {
    return this.fichiers.get(cle)!.slice(0, n);
  }
  async lire(cle: string, plage?: string) {
    this.lectures++;
    let f = this.fichiers.get(cle)!;
    const m = plage && /bytes=(\d+)-(\d*)/.exec(plage);
    const total = f.length;
    if (m) f = f.slice(Number(m[1]), m[2] ? Number(m[2]) + 1 : undefined);
    return {
      corps: new Blob([f as any]).stream() as ReadableStream<Uint8Array>,
      taille: f.length,
      plage: m ? `bytes ${m[1]}-${Number(m[1]) + f.length - 1}/${total}` : undefined,
    };
  }
  async supprimer(cles: string[]) {
    for (const c of cles) this.fichiers.delete(c);
  }
}

export const png = (graine: string) =>
  new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(graine.padEnd(80, '.'))]));
export const sha1 = (o: Uint8Array) => createHash('sha1').update(o).digest('hex');

let hache: Promise<string> | undefined;

export async function banc(options: Partial<Config> = {}) {
  const pg = await PGlite.create({
    extensions: { pg_trgm, unaccent },
    parsers: { 20: Number },
  });
  const dossier = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dossier).sort()) await pg.exec(readFileSync(new URL(f, dossier), 'utf8'));
  let panne: Error | null = null;
  const bd: Bd = {
    async q(sql, params) {
      if (panne) throw panne;
      return (await pg.query(sql, params as any[])).rows as any;
    },
    async transaction(f) {
      if (panne) throw panne;
      return pg.transaction((tx) => f({ q: async (sql, params) => (await tx.query(sql, params as any[])).rows as any })) as any;
    },
  };
  const bucket = new Bucket();
  const purges: string[] = [];
  const horloge = { t: Date.now() };
  const config: Config = {
    adresse: ADRESSE,
    utilisateur: 'Kam3leoN',
    hache: await (hache ??= hacherMotDePasse(MOT)),
    jeton: JETON,
    secret: 'secret-d-essai-secret-d-essai-secret-d-essai',
    plafonds: { ...LIMITES },
    parMinute: 10_000,
    ...options,
  };
  const app = creerApp({
    config, bd, stockage: bucket, maintenant: () => horloge.t, delaiUsage: 1e8,
    purger: async (e) => void purges.push(...e),
  });
  const appeler = async (chemin: string, init: RequestInit = {}) => app.traiter(new Request(ADRESSE + chemin, init));

  let cookie = '';
  let csrf = '';
  async function connecter() {
    const r = await appeler('/api/admin/connexion', {
      method: 'POST',
      headers: { origin: ADRESSE, 'content-type': 'application/json' },
      body: JSON.stringify({ identifiant: 'Kam3leoN', motdepasse: MOT }),
    });
    cookie = r.headers.get('set-cookie')!.split(';')[0]!;
    csrf = ((await r.json()) as any).csrf;
    return r;
  }
  return {
    app, pg, bd, bucket, purges, horloge, config, appeler, connecter,
    /** Libère la base embarquée (environ 200 Mo chacune) : à appeler quand un test en crée une par cas. */
    fermer: () => pg.close(),
    panne: (e: Error | null) => void (panne = e),
    session: () => ({ cookie, csrf }),
    async lire(chemin: string) {
      const r = await appeler(chemin);
      return { statut: r.status, entetes: r.headers, corps: (await r.json()) as any };
    },
    async admin(methode: string, chemin: string, corps?: unknown, entetes: Record<string, string> = {}) {
      const r = await appeler('/api/admin/' + chemin, {
        method: methode,
        headers: { cookie, 'x-csrf': csrf, origin: ADRESSE, ...(corps === undefined ? {} : { 'content-type': 'application/json' }), ...entetes },
        body: corps === undefined ? undefined : JSON.stringify(corps),
      });
      return { statut: r.status, entetes: r.headers, corps: (await r.json()) as any };
    },
    async jeton(chemin: string, corps: unknown, jeton = JETON) {
      const r = await appeler('/api/admin/' + chemin, {
        method: 'POST',
        headers: { authorization: `Bearer ${jeton}`, 'content-type': 'application/json' },
        body: JSON.stringify(corps),
      });
      return { statut: r.status, corps: (await r.json()) as any };
    },
  };
}
export type Banc = Awaited<ReturnType<typeof banc>>;

export const SNES = {
  id: 'super-nes', nom: 'Super NES', fabricant: 'Nintendo', categorie: 'console', annee: 1992, ordre: 10,
  alias: ['snes', 'Super Nintendo'],
};
export const fiche = (plus: Record<string, unknown> = {}) => ({
  systeme: 'super-nes', titre: 'Pépé Turbo : l’Évasion', region: 'eu', annee: 1994, joueurs: '1-2', developpeur: 'Studio Inventé',
  editeur: 'Éditions Fictives', genre: 'Plateforme', note: 16, textes: { fr: 'Un pépé très rapide.', en: 'A very fast grandpa.' },
  roms: [{ nom: 'Pepe Turbo (Europe).sfc', taille: 524288, crc: 'AABBCCDD' }],
  sorties: [{ region: 'us', titre: 'Grandpa Turbo', annee: 1995 }],
  ...plus,
});
