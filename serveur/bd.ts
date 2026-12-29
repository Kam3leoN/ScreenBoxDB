// Accès à Postgres : requêtes toujours paramétrées.
import { attachDatabasePool } from '@vercel/functions';
import pg from 'pg';

export type Ligne = Record<string, any>;
export interface Requetes {
  q<T extends Ligne = Ligne>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface Bd extends Requetes {
  transaction<T>(f: (tx: Requetes) => Promise<T>): Promise<T>;
}

export function ouvrirPg(adresse: string): Bd & { fermer(): Promise<void> } {
  const pool = new pg.Pool({
    connectionString: adresse,
    max: 5,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 10_000,
    query_timeout: 25_000,
    types: {
      getTypeParser: ((oid: number, format: any) =>
        oid === 20 ? Number : pg.types.getTypeParser(oid, format)) as typeof pg.types.getTypeParser,
    },
  });
  // Une connexion au repos coupée par Neon ne doit pas arrêter la fonction.
  pool.on('error', () => undefined);
  attachDatabasePool(pool);
  return {
    q: async (sql, params) => (await pool.query(sql, params as any[])).rows as any,
    async transaction(f) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const r = await f({ q: async (sql, params) => (await c.query(sql, params as any[])).rows as any });
        await c.query('commit');
        c.release();
        return r;
      } catch (e) {
        await c.query('rollback').then(
          () => c.release(),
          () => c.release(true),
        );
        throw e;
      }
    },
    fermer: () => pool.end(),
  };
}
