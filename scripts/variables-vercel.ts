// Copie les variables utiles vers Vercel (production), par l'entrée standard. Rien n'est affiché.
import { spawnSync } from 'node:child_process';
import { env } from './env.js';

// Le mot de passe en clair reste sur ce PC : le serveur n'en connaît que l'empreinte.
const NOMS = [
  'DATABASE_URL', 'AWS_ENDPOINT_URL_S3', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'S3_BUCKET',
  'PUBLIC_URL', 'ADMIN_USER', 'ADMIN_PASSWORD_HASH', 'ADMIN_API_TOKEN', 'SESSION_SECRET',
];
for (const nom of NOMS) {
  const valeur = env[nom];
  if (!valeur) throw new Error(`${nom} manque dans .env.local.`);
  const r = spawnSync('vercel', ['env', 'add', nom, 'production', '--force', nom === 'PUBLIC_URL' ? '--no-sensitive' : '--sensitive'], {
    input: valeur, shell: process.platform === 'win32', encoding: 'utf8',
  });
  console.log(r.status === 0 ? `posée : ${nom}` : `échec : ${nom} (code ${r.status})`);
  if (r.status !== 0) process.exitCode = 1;
}
