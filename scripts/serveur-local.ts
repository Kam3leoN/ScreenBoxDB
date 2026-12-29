// Démonstration locale : jeux inventés, images dessinées, rien en ligne. http://localhost:5291
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import sharp from 'sharp';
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

const NOMS = [
  'Pépé Turbo', 'Tournoi des Escargots', 'La Tour de Verre', 'Capitaine Bigorneau', 'Néon Vallée', 'Les Gardiens du Phare : le Très Long Voyage de Minuit',
  'Moto Cactus', 'Le Dernier Wagon', 'Bulles et Boulons', 'Robo Jardin', 'Orage sur Pluton', 'Fromage Quest', 'Karaté Pingouin', 'Sous-marin 9',
];
const SYSTEMES = ['snes', 'megadrive', 'gb', 'psx', 'n64'];
const image = async (t: string, l: number, h: number, teinte: number) =>
  new Uint8Array(await sharp(Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${l}" height="${h}"><rect width="100%" height="100%" fill="hsl(${teinte} 55% 32%)"/><circle cx="${l * 0.7}" cy="${h * 0.65}" r="${l * 0.45}" fill="hsl(${teinte + 40} 75% 62%)"/><text x="50%" y="22%" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="${l / 11}" fill="#fff">${t.slice(0, 18)}</text></svg>`,
  )).png().toBuffer());
for (let i = 0; i < 64; i++) {
  const titre = NOMS[i % NOMS.length]! + (i >= NOMS.length ? ` ${Math.floor(i / NOMS.length) + 1}` : '');
  const types = i % 5 === 4 ? [] : i ? ['box-2D'] : ['box-2D', 'wheel', 'ss', 'fanart'];
  const dessins = await Promise.all(types.map(async (type) => ({ type, o: await image(titre, type === 'box-2D' ? 300 : 400, type === 'box-2D' ? 420 : 240, i * 47 + type.length * 20) })));
  const r = await b.jeton('valider', {
    systeme: SYSTEMES[i % 5], romnom: `${titre} (Europe).zip`, taille: 524288 + i, crc: (0xabc00000 + i).toString(16), titre, region: 'Europe', annee: 1988 + (i % 12),
    joueurs: 1 + (i % 4), developpeur: 'Studio Inventé', editeur: 'Éditions Fictives', genre: ['Plateforme', 'Course', 'Aventure'][i % 3], note: 8 + (i % 12),
    textes: i % 7 === 6 ? {} : { fr: `${titre} : un jeu imaginé pour la démonstration. Traversez douze mondes et retrouvez la carte perdue.`, en: 'A made-up game for this demo.' },
    source: 'ScreenBox', medias: dessins.map(({ type, o }) => ({ type, sha1: createHash('sha1').update(o).digest('hex'), format: 'png', taille: o.length })),
  });
  r.corps.medias.forEach((m: any, n: number) => m.url && b.bucket.envoyer(m.url, dessins[n]!.o));
  await b.jeton('valider/fin', { jeu: r.corps.jeu });
}
await b.bd.q(`insert into usage values (to_char(now(), 'YYYY-MM'), 412000, 3300000000, 90000, 12, now()) on conflict (mois) do update set demandes = 412000, octets = 3300000000, calcul_s = 90000`);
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
