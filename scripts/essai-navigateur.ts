// Essai de l'admin en ligne dans Chrome : connexion, création, envoi de médias, ZIP, hors ligne, suppression.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { ouvrirPg } from '../serveur/bd.js';
import { ouvrirS3 } from '../serveur/stockage.js';
import { env } from './env.js';

const adresse = env.PUBLIC_URL!;
const titre = `Zorblax Navigateur ${randomBytes(3).toString('hex')}`;
let rates = 0;
const voir = (nom: string, ok: unknown, detail: unknown = '') => {
  if (!ok) rates++;
  console.log(`${ok ? 'ok  ' : 'RATÉ'} ${nom}${detail === '' ? '' : ` (${detail})`}`);
};
const nav = await chromium.launch({ channel: 'chrome' });
const contexte = await nav.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await contexte.newPage();
page.setDefaultTimeout(20_000);
const plaintes: string[] = [];
page.on('pageerror', (e) => plaintes.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/401|ERR_INTERNET_DISCONNECTED/.test(m.text()) && plaintes.push(m.text()));
await page.addInitScript(() => void delete (window as any).showDirectoryPicker);
const aller = (h: string) => page.evaluate((x) => void (location.hash = x), h);
try {
  await page.goto(adresse, { waitUntil: 'networkidle' });
  await page.getByLabel('Mot de passe', { exact: true }).fill('mauvais mot de passe');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  voir('mauvais mot de passe refusé', await page.getByText('incorrect').first().waitFor().then(() => true, () => false));
  await page.getByLabel('Mot de passe', { exact: true }).fill(env.ADMIN_PASSWORD!);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.getByRole('heading', { name: 'Consommation' }).waitFor();
  voir('connexion', true);
  voir('cookie invisible des scripts', !(await page.evaluate(() => document.cookie)).includes('sbdb'));

  await aller('#/jeux/nouveau');
  await page.getByLabel('Titre', { exact: true }).fill(titre);
  await page.getByLabel('Système', { exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.waitForURL(/#\/jeux\/\d+/);
  voir('création d’une fiche', true);
  const png = await sharp({ create: { width: 600, height: 840, channels: 3, background: '#1f9d7a' } }).png().toBuffer();
  await page.locator('input[type=file][multiple]').setInputFiles({ name: 'boite.png', mimeType: 'image/png', buffer: png });
  const vue = page.locator('.galerie img').first();
  await vue.waitFor();
  await page.waitForFunction(() => (document.querySelector('.galerie img') as HTMLImageElement | null)?.naturalWidth);
  voir('image envoyée depuis le navigateur puis affichée', true, `${await vue.evaluate((i) => (i as HTMLImageElement).naturalWidth)} px`);
  await page.locator('input[type=file][multiple]').setInputFiles({ name: 'faux.png', mimeType: 'image/png', buffer: Buffer.from('<script>alert(1)</script>') });
  voir('faux PNG refusé', await page.getByText('n’est pas accepté').first().waitFor().then(() => true, () => false));

  await aller('#/donnees');
  await page.getByRole('button', { name: 'Tout télécharger' }).click();
  const attente = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger', exact: true }).click();
  const zip = join(tmpdir(), 'sbdb-essai.zip');
  await (await attente).saveAs(zip);
  const z = readFileSync(zip);
  voir('« Tout télécharger » : ZIP avec fiches et média', z.includes(titre) && z.includes(png), `${z.length} octets`);

  voir('service worker actif', await page.evaluate(async () => !!(await navigator.serviceWorker.ready).active));
  const m = await page.evaluate(async () => {
    const j = await (await fetch((document.querySelector('link[rel=manifest]') as HTMLLinkElement).href)).json();
    return `${j.display}, icônes ${j.icons.map((i: any) => i.sizes).join('/')}`;
  });
  voir('manifeste PWA', /standalone|fullscreen/.test(m) && m.includes('512'), m);
  await page.reload({ waitUntil: 'networkidle' });
  await contexte.setOffline(true);
  await page.reload().catch(() => undefined);
  await page.waitForTimeout(1500);
  voir('hors ligne : page propre', (await page.locator('body').innerText()).trim().length > 10, (await page.locator('body').innerText()).trim().replace(/\s+/g, ' ').slice(0, 90));
  await contexte.setOffline(false);
  await page.reload({ waitUntil: 'networkidle' });

  await aller('#/jeux');
  await page.getByText(titre).first().click();
  await page.getByRole('button', { name: 'Supprimer ce jeu' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
  await page.waitForURL(/#\/jeux$/);
  voir('suppression', true);
  await page.getByRole('button', { name: 'Quitter' }).first().click();
  voir('déconnexion', await page.getByRole('button', { name: 'Se connecter' }).waitFor().then(() => true, () => false));
} catch (e) {
  voir('parcours interrompu', false, (e as Error).message.split('\n')[0]);
  await page.screenshot({ path: join(tmpdir(), 'sbdb-echec.png') });
} finally {
  await nav.close();
  const bd = ouvrirPg(env.DATABASE_URL!);
  await bd.q('delete from jeux where titre = $1', [titre]);
  await bd.q(`delete from journal where cible = 'jeu' and titre = $1`, [titre]);
  // Seulement les fichiers sans fiche, et seulement si la base ne contient aucun vrai jeu.
  const [n] = await bd.q('select count(*)::int as n from jeux');
  if (!n!.n) {
    const partis = await bd.q('delete from objets where sha1 not in (select sha1 from medias) returning cle');
    if (partis.length) await ouvrirS3(env).supprimer(partis.map((o) => o.cle));
  }
  console.log('reste', JSON.stringify((await bd.q(`select (select count(*) from jeux) as jeux, (select count(*) from objets) as objets, (select count(*) from journal where cible = 'jeu') as journal`))[0]));
  await bd.fermer();
}
voir('aucune erreur dans la console', !plaintes.length, plaintes.join(' | ').slice(0, 500));
console.log(rates ? `${rates} essai(s) raté(s)` : 'tout est passé');
process.exitCode = rates ? 1 : 0;
