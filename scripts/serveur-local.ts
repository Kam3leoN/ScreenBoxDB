// Démonstration locale : systèmes ScreenBox, aucun jeu inventé. http://localhost:5291
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { creerApp } from '../serveur/app.js';
import { banc, MOT } from '../tests/outils.js';
import { lireSystemes } from './systemes-screenbox.js';

const PORT = 5291;
const ici = `http://localhost:${PORT}`;
const b = await banc({ adresse: ici });
const signer = b.bucket.signer.bind(b.bucket);
b.bucket.signer = async (o) => {
  const e = await signer(o);
  const url = e.url.replace('https://bucket.test', ici + '/__bucket');
  b.bucket.signes.set(url, o);
  return { ...e, url };
};
await b.connecter();
await b.admin('POST', 'import', { systemes: lireSystemes().systemes });
const app = creerApp({ config: b.config, bd: b.bd, stockage: b.bucket });

const MIMES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
createServer(async (q, s) => {
  const morceaux: Buffer[] = [];
  for await (const m of q) morceaux.push(m as Buffer);
  const corps = Buffer.concat(morceaux);
  const url = new URL(q.url!, `http://${q.headers.host}`);
  if (url.pathname.startsWith('/__bucket/')) {
    s.writeHead(b.bucket.envoyer(ici + q.url, new Uint8Array(corps))).end();
  } else if (url.pathname.startsWith('/api')) {
    const r = await app.traiter(new Request(url, { method: q.method, headers: q.headers as Record<string, string>, body: corps.length ? corps : undefined }));
    s.writeHead(r.status, Object.fromEntries(r.headers));
    s.end(Buffer.from(await r.arrayBuffer()));
  } else {
    let f = join('dist', normalize(url.pathname));
    if (url.pathname === '/' || !existsSync(f)) f = 'dist/index.html';
    s.writeHead(200, { 'Content-Type': MIMES[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
  }
}).listen(PORT, () => console.log(`${ici} (Kam3leoN / ${MOT})`));
