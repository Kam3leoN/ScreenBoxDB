// Dessine les icônes PNG (web et Android) à partir du SVG.
import { mkdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';

const svg = readFileSync('web/public/icones/icone.svg', 'utf8');
const plein = svg.replace(' rx="128"', '');
const fond = '#ffb59a';
for (const t of [192, 512]) await sharp(Buffer.from(svg), { density: 200 }).resize(t).png().toFile(`web/public/icones/icone-${t}.png`);
const masque = await sharp(Buffer.from(plein), { density: 200 }).resize(400).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: fond } })
  .composite([{ input: masque, gravity: 'center' }])
  .png()
  .toFile('web/public/icones/icone-masque-512.png');
for (const [d, t] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]] as const) {
  mkdirSync(`android/app/src/main/res/mipmap-${d}`, { recursive: true });
  await sharp(Buffer.from(svg), { density: 200 }).resize(t).png().toFile(`android/app/src/main/res/mipmap-${d}/ic_launcher.png`);
}
