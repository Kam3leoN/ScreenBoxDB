// Prépare .env.local sans jamais rien afficher de secret. Les valeurs déjà présentes sont gardées.
import { execFileSync } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { hacherMotDePasse } from '../serveur/securite.js';

const FICHIER = '.env.local';
const PROJET = 'damp-mouse-10895462';
const lire = (f: string): Record<string, string> =>
  existsSync(f) ? (parseEnv(readFileSync(f, 'utf8')) as Record<string, string>) : {};

const env = lire(FICHIER);
const s3 = lire(process.env.SBDB_S3_ENV ?? join(homedir(), 'Downloads', 'credentials_neonScreenBoxDB.env'));

if (!env.DATABASE_URL)
  env.DATABASE_URL = execFileSync(
    'neon',
    ['connection-string', 'production', '--project-id', PROJET, '--pooled', '--ssl', 'verify-full'],
    { encoding: 'utf8', shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'ignore'] },
  ).trim();
if (!/^postgres(ql)?:\/\/.+-pooler\./.test(env.DATABASE_URL)) throw new Error('Chaîne de connexion poolée introuvable.');

for (const k of ['AWS_ENDPOINT_URL_S3', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION']) {
  env[k] ||= s3[k] ?? '';
  if (!env[k]) throw new Error(`${k} manque.`);
}
env.S3_BUCKET ||= 'medias';
env.PUBLIC_URL ||= 'https://screenbox-db.vercel.app';
env.ADMIN_USER ||= 'Kam3leoN';

if (!env.ADMIN_PASSWORD) {
  const lettres = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  env.ADMIN_PASSWORD = Array.from({ length: 5 }, () =>
    Array.from({ length: 5 }, () => lettres[randomInt(lettres.length)]).join(''),
  ).join('-');
  delete env.ADMIN_PASSWORD_HASH;
}
env.ADMIN_PASSWORD_HASH ||= await hacherMotDePasse(env.ADMIN_PASSWORD);
env.ADMIN_API_TOKEN ||= 'sbdb_' + randomBytes(32).toString('base64url');
env.SESSION_SECRET ||= randomBytes(48).toString('base64url');

writeFileSync(
  FICHIER,
  '# Secrets de ScreenBox DB : jamais dans git.\n' +
    Object.entries(env)
      .map(([k, v]) => `${k}='${v}'`)
      .join('\n') +
    '\n',
);
console.log(`${FICHIER} prêt : ${Object.keys(env).join(', ')}`);
