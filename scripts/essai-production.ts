// Essai de bout en bout sur l'adresse publique, avec un jeu inventé, puis nettoyage complet.
import { createHash, randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { ouvrirPg } from '../serveur/bd.js';
import { lireScreenScraper } from '../tests/client.js';
import { env } from './env.js';

const URL_ = env.PUBLIC_URL!;
const marque = randomBytes(3).toString('hex');
const titre = `Zorblax Essai ${marque}`;
const romnom = `${titre} (Europe).sfc`;
let rates = 0;
const voir = (nom: string, ok: unknown, detail: unknown = '') => {
  if (!ok) rates++;
  console.log(`${ok ? 'ok  ' : 'RATÉ'} ${nom}${detail === '' ? '' : ` (${detail})`}`);
};
const lire = async (chemin: string, init?: RequestInit) => {
  const t = performance.now();
  const r = await fetch(URL_ + chemin, init);
  if (r.headers.get('x-vercel-mitigated')) throw new Error('Vercel a mis cette adresse IP en pause (trop de demandes rapprochées). Essai arrêté.');
  const texte = await r.text();
  let j: any = null;
  try { j = JSON.parse(texte); } catch { /* pas du JSON */ }
  return { s: r.status, j, texte, h: r.headers, ms: Math.round(performance.now() - t) };
};
const jeton = (chemin: string, corps: unknown) =>
  lire('/api/admin/' + chemin, { method: 'POST', headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
const sha1 = (o: Uint8Array) => createHash('sha1').update(o).digest('hex');
const recherche = (q = titre) => `/api2/jeuRecherche.php?output=json&systeme=super-nintendo&recherche=${encodeURIComponent(q)}`;

const bd = ouvrirPg(env.DATABASE_URL!);
let jeu = 0;
let cookie = '';
let csrf = '';
const admin = (methode: string, chemin: string, corps?: unknown) =>
  lire('/api/admin/' + chemin, {
    method: methode, headers: { cookie, 'X-CSRF': csrf, Origin: URL_, 'Content-Type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps),
  });
try {
  // Accès
  for (const [m, c] of [['GET', 'jeux'], ['GET', 'tableau'], ['GET', 'export'], ['POST', 'valider'], ['POST', 'jeux/supprimer'], ['DELETE', 'jeux/1']] as const)
    voir(`401 sans connexion : ${m} ${c}`, (await lire('/api/admin/' + c, { method: m })).s === 401);
  voir('401 avec un faux jeton', (await lire('/api/admin/valider', { method: 'POST', headers: { Authorization: 'Bearer faux' } })).s === 401);
  voir('recherche vide : 404', (await lire(recherche())).s === 404);

  // Envoi façon ScreenBox
  const image = new Uint8Array(await sharp({ create: { width: 640, height: 900, channels: 3, background: '#7a3cff' } }).png().toBuffer());
  const video = new Uint8Array(randomBytes(11 * 1024 ** 2));
  video.set([0, 0, 0, 24, ...Buffer.from('ftypisom')]);
  const fiche = {
    systeme: 'super-nintendo', romnom, taille: 524288, crc: '0BADF00D', titre, region: 'Europe', annee: 1994, joueurs: 2, developpeur: 'Studio Inventé',
    editeur: 'Éditions Fictives', genre: 'Plateforme', note: 15.5, textes: { fr: 'Un jeu qui n’existe pas.', en: 'A game that does not exist.' }, source: 'essai',
    medias: [
      { type: 'box-2D', sha1: sha1(image), format: 'png', taille: image.length },
      { type: 'video-normalized', sha1: sha1(video), format: 'mp4', taille: video.length },
    ],
  };
  const v = await jeton('valider', fiche);
  jeu = v.j?.jeu ?? 0;
  voir('valider crée la fiche', v.s === 200 && v.j.cree && v.j.medias.every((m: any) => m.etat === 'a_envoyer'), `${v.s} ${v.j?.header?.error ?? ''}`);
  const mauvais = await fetch(v.j.medias[0].url, { method: 'PUT', headers: v.j.medias[0].entetes, body: new Uint8Array(image.length) });
  voir('le stockage refuse un autre contenu', mauvais.status >= 400, mauvais.status);
  voir('fin sans fichier : manquant', (await jeton('valider/fin', { jeu })).j.ok === false);
  for (const [i, o] of [image, video].entries()) {
    const m = v.j.medias[i];
    const r = await fetch(m.url, { method: m.methode, headers: m.entetes, body: o });
    voir(`envoi présigné ${m.type}`, r.status === 200, r.status);
  }
  const f = await jeton('valider/fin', { jeu, medias: fiche.medias.map((m) => m.sha1) });
  voir('fin : médias présents', f.j?.ok === true, f.s);
  const encore = await jeton('valider', fiche);
  voir('renvoyer la même fiche ne change rien', encore.j.jeu === jeu && !encore.j.cree && !encore.j.change && encore.j.medias.every((m: any) => m.etat === 'present'));
  voir('le jeton ne peut pas supprimer', (await jeton('jeux/supprimer', { ids: [jeu] })).s === 403);

  // Lecture
  const r = await lire(recherche());
  const [c] = lireScreenScraper(r.j, 'fr', 'Europe');
  voir('jeuRecherche, paramètres exacts de ScreenBox', r.s === 200 && c?.titre === titre && c.annee === 1994 && c.joueurs === 2 && c.note === 78 && c.genre === 'Plateforme' && c.developpeur === 'Studio Inventé' && c.description.startsWith('Un jeu') && c.boite && c.video, `${r.ms} ms`);
  await new Promise((ok) => setTimeout(ok, 1500));
  await lire(recherche());
  const r2 = await lire(recherche());
  voir('recherche servie par le CDN ensuite', r2.h.get('x-vercel-cache') === 'HIT', `${r2.h.get('x-vercel-cache')}, ${r2.ms} ms`);
  voir('faute de frappe tolérée', (await lire(recherche(`Zorblaks Esai ${marque}`))).s === 200);
  voir('jeuInfos par nom', (await lire(`/api2/jeuInfos.php?systeme=snes&romnom=${encodeURIComponent(romnom)}`)).j?.response?.jeu.id === String(jeu));
  voir('jeuInfos par crc', (await lire('/api2/jeuInfos.php?crc=0badf00d')).j?.response?.jeu.id === String(jeu));
  const url = c!.boite;
  const m1 = await fetch(url);
  voir('image relue à l’identique', sha1(new Uint8Array(await m1.arrayBuffer())) === sha1(image), m1.headers.get('cache-control'));
  const m2 = await fetch(url);
  await m2.arrayBuffer();
  voir('image servie par le CDN ensuite', m2.headers.get('x-vercel-cache') === 'HIT', m2.headers.get('x-vercel-cache'));
  const v1 = await fetch(c!.video);
  voir('vidéo de 11 Mo relue à l’identique', sha1(new Uint8Array(await v1.arrayBuffer())) === sha1(video), v1.status);
  const v2 = await fetch(c!.video, { headers: { Range: 'bytes=100-199' } });
  voir('lecture par morceaux', v2.status === 206 && (await v2.arrayBuffer()).byteLength === 100, v2.headers.get('content-range'));
  voir('export JSON', (await lire(`/api2/export?format=json&limite=1000&essai=${marque}`)).texte.includes(titre));
  voir('export CSV', (await lire(`/api2/export?format=csv&limite=1000&essai=${marque}`)).texte.includes(titre));
  voir('manifeste', (await lire(`/api2/manifest?essai=${marque}`)).j.response.medias.filter((m: any) => m.jeu === String(jeu)).length === 2);
  voir('systemesListe : 249', (await lire('/api2/systemesListe.php')).j.response.systemes.length === 249);
  const inj = await lire(`/api2/jeuRecherche.php?recherche=${encodeURIComponent("'; drop table jeux; --")}`);
  voir('injection sans effet', inj.s === 404 || inj.s === 200, inj.s);

  // Administration
  const co = await fetch(URL_ + '/api/admin/connexion', { method: 'POST', headers: { Origin: URL_, 'Content-Type': 'application/json' }, body: JSON.stringify({ identifiant: 'Kam3leoN', motdepasse: env.ADMIN_PASSWORD }) });
  const pose = co.headers.get('set-cookie') ?? '';
  cookie = pose.split(';')[0]!;
  csrf = ((await co.json()) as any).csrf;
  voir('connexion, cookie strict', co.status === 200 && /HttpOnly; Secure; SameSite=Strict/.test(pose), co.status);
  const lu = (await admin('GET', `jeux/${jeu}`)).j.fiche;
  const { id, cree, maj, medias, ...forme } = lu;
  voir('modifier', (await admin('PUT', `jeux/${jeu}`, { ...forme, genre: 'Puzzle' })).j.change === true);
  const debut = Date.now();
  let genre = '';
  while (genre !== 'Puzzle' && Date.now() - debut < 15_000) {
    genre = (await lire(recherche())).j?.response?.jeux[0].genres[0].noms[0].text;
    if (genre !== 'Puzzle') await new Promise((ok) => setTimeout(ok, 250));
  }
  voir('modification visible (cache purgé)', genre === 'Puzzle', `${Date.now() - debut} ms`);
  voir('sans jeton CSRF : 403', (await lire(`/api/admin/jeux/${jeu}`, { method: 'DELETE', headers: { cookie, Origin: URL_ } })).s === 403);
  const lot = (await admin('GET', 'journal')).j.lots[0].lot;
  await admin('POST', 'journal/annuler', { lot });
  voir('retour en arrière', (await admin('GET', `jeux/${jeu}`)).j.fiche.genre === 'Plateforme');
  voir('export d’administration', (await admin('GET', 'export')).j.fiches.some((x: any) => x.id === jeu));
  voir('suppression', (await admin('DELETE', `jeux/${jeu}`)).j.supprimes === 1);
  // La purge du CDN met un court instant à se propager.
  for (const [nom, adresse] of [['fiche', URL_ + recherche()], ['image', url]] as const) {
    const t = Date.now();
    let statut = 200;
    while (statut !== 404 && Date.now() - t < 15_000) {
      const x = await fetch(adresse);
      if (x.headers.get('x-vercel-mitigated')) throw new Error('Vercel a mis cette adresse IP en pause (trop de demandes rapprochées). Essai arrêté.');
      await x.arrayBuffer();
      statut = x.status;
      if (statut !== 404) await new Promise((ok) => setTimeout(ok, 250));
    }
    voir(`${nom} introuvable après suppression`, statut === 404, `${Date.now() - t} ms`);
  }
  const vide = await admin('POST', 'corbeille/vider', {});
  voir('fichiers effacés du bucket', vide.j.fichiers >= 2, `${vide.j.fichiers} fichiers`);
  const e = await lire('/api2/ssinfraInfos.php');
  console.log('consommation', JSON.stringify(e.j.response.usage), 'plafonds', JSON.stringify(e.j.response.plafonds));
} finally {
  if (jeu) {
    await bd.q('delete from jeux where id = $1', [jeu]);
    await bd.q(`delete from journal where cible = 'jeu' and cible_id = $1`, [String(jeu)]);
  }
  const [reste] = await bd.q(`select (select count(*) from jeux) as jeux, (select count(*) from medias) as medias, (select count(*) from objets) as objets, (select count(*) from journal where cible = 'jeu') as journal`);
  console.log('reste', JSON.stringify(reste));
  await bd.fermer();
}
console.log(rates ? `${rates} essai(s) raté(s)` : 'tout est passé');
process.exitCode = rates ? 1 : 0;
