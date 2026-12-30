// Captures de l'admin en 1440 et 390 px, sur la démonstration locale. Signale débordements et erreurs.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { MOT } from '../tests/outils.js';

const BASE = 'http://localhost:5291';
mkdirSync('docs/captures', { recursive: true });
const nav = await chromium.launch({ channel: 'chrome' });
let defauts = 0;
for (const largeur of [1440, 390, 360]) {
  const page = await nav.newPage({ viewport: { width: largeur, height: largeur > 1000 ? 900 : 844 }, hasTouch: largeur < 1000, isMobile: largeur < 1000, deviceScaleFactor: largeur < 1000 ? 2 : 1 });
  page.on('pageerror', (e) => (defauts++, console.log('erreur', largeur, e.message)));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && (defauts++, console.log('console', largeur, m.text())));
  const prendre = async (nom: string, entiere = false) => {
    await page.waitForTimeout(500);
    const large = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (large > 0) defauts++, console.log(`déborde de ${large} px : ${nom} en ${largeur}`);
    if (largeur >= 390) await page.screenshot({ path: `docs/captures/${nom}-${largeur}.png`, fullPage: entiere && largeur > 1000 });
  };
  const aller = async (h: string) => {
    await page.evaluate((x) => void (location.hash = x), h);
    await page.waitForLoadState('networkidle');
  };
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await prendre('connexion');
  await page.getByLabel('Mot de passe', { exact: true }).fill(MOT);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.getByRole('heading', { name: 'Consommation' }).waitFor();
  await prendre('accueil', true);
  await aller('#/jeux');
  await prendre('jeux');
  for (const n of [0, 1]) await page.locator('k3-list-item .coche-ligne k3-checkbox').nth(n).click();
  await prendre('jeux-selection');
  await aller('#/jeux/1');
  await page.locator('.galerie img').first().waitFor();
  await prendre('fiche', true);
  await page.getByLabel('Genre').fill('Course de pépés');
  await prendre('fiche-modifiee');
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.locator('.galerie button').first().click();
  await prendre('media');
  await page.keyboard.press('Escape');
  await aller('#/systemes');
  await prendre('systemes');
  await page.locator('.grille-cartes .lien-carte').first().click();
  await page.waitForLoadState('networkidle');
  await prendre('systeme');
  await aller('#/genres');
  await prendre('genres');
  await aller('#/genres/10');
  await prendre('genre', true);
  await aller('#/journal');
  await prendre('journal');
  await aller('#/donnees');
  await prendre('donnees', true);
  await page.getByRole('button', { name: 'Tout supprimer' }).click();
  await prendre('confirmation');
  await page.close();
}
await nav.close();
console.log(defauts ? `${defauts} défaut(s)` : 'aucun défaut signalé');
