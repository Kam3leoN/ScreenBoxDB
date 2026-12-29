import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { DOSSIER, lireSystemes } from '../scripts/systemes-screenbox.js';
import { lireScreenScraper, reconnaitreSysteme } from './client.js';
import { type Banc, banc, fiche, png, sha1, SNES } from './outils.js';

let b: Banc;
let id: number;
beforeAll(async () => {
  b = await banc();
  await b.connecter();
  await b.admin('POST', 'systemes', SNES);
  await b.admin('POST', 'systemes', { ...SNES, id: 'mega-drive', nom: 'Mega Drive', alias: ['megadrive'] });
  id = (await b.admin('POST', 'jeux', fiche())).corps.id;
  await b.admin('POST', 'jeux', fiche({ titre: 'Tournoi des Escargots', roms: [{ nom: 'Escargots.sfc' }], sorties: [] }));
  await b.admin('POST', 'jeux', fiche({ systeme: 'mega-drive', titre: 'Pépé Turbo 2', roms: [{ nom: 'pepe2.md' }], sorties: [] }));
});
const infos = (q: string) => b.lire('/api2/jeuInfos.php?' + q);

describe('jeuInfos', () => {
  it('trouve par nom de fichier, alias de système, casse et extension différentes', async () => {
    for (const q of [
      'systeme=super-nes&romnom=Pepe%20Turbo%20(Europe).sfc',
      'systeme=snes&romnom=pepe%20turbo%20(europe).zip&romtaille=1',
      'systemeid=Super%20Nintendo&romnom=PEPE%20TURBO%20(EUROPE).SFC',
      'crc=aabbccdd',
      `gameid=${id}`,
    ])
      expect((await infos(q)).corps.response?.jeu.id, q).toBe(String(id));
  });

  it('rend la forme de ScreenScraper', async () => {
    const { corps, entetes } = await infos(`gameid=${id}`);
    expect(corps.header).toEqual({ APIversion: '2.0', success: 'true', error: '' });
    expect(corps.response.jeu).toMatchObject({
      noms: [{ region: 'eu', text: 'Pépé Turbo : l’Évasion' }, { region: 'us', text: 'Grandpa Turbo' }],
      systeme: { id: 'super-nes', text: 'Super NES' }, editeur: { text: 'Éditions Fictives' }, joueurs: { text: '1-2' },
      note: { text: '16' }, synopsis: [{ langue: 'fr' }, { langue: 'en' }],
      dates: [{ region: 'eu', text: '1994' }, { region: 'us', text: '1995' }],
      genres: [{ noms: [{ langue: 'fr', text: 'Plateforme' }] }],
      roms: [{ romfilename: 'Pepe Turbo (Europe).sfc', romcrc: 'aabbccdd' }],
    });
    expect(entetes.get('cache-control')).toMatch(/s-maxage=\d+, stale-while-revalidate/);
    expect(entetes.get('access-control-allow-origin')).toBe('*');
  });

  it('est comprise par le lecteur de ScreenBox', async () => {
    const image = png('boite');
    const p = await b.admin('POST', `jeux/${id}/medias`, {
      medias: [{ type: 'box-2D', region: 'eu', sha1: sha1(image), format: 'png', taille: image.length }],
    });
    expect(b.bucket.envoyer(p.corps.medias[0].url, image)).toBe(200);
    await b.admin('POST', 'medias/fin', { jeu: id });
    const { corps } = await infos(`gameid=${id}`);
    const [us] = lireScreenScraper(corps, 'en-US', 'USA');
    expect(us).toMatchObject({ titre: 'Grandpa Turbo', annee: 1995, description: 'A very fast grandpa.', joueurs: 2, note: 80 });
    const [eu] = lireScreenScraper(corps, 'fr', 'Europe');
    expect(eu).toMatchObject({ titre: 'Pépé Turbo : l’Évasion', genre: 'Plateforme', developpeur: 'Studio Inventé' });
    expect(eu!.boite).toMatch(/^https:\/\/essai\.test\/api2\/mediaJeu\.php\?media=\d+$/);
  });

  it('dit clairement ce qui manque', async () => {
    expect(await infos('systeme=snes&romnom=inconnu.sfc')).toMatchObject({
      statut: 404, corps: { header: { success: 'false', error: 'Jeu inconnu de ScreenBox DB.' }, code: 'SBDB-INCONNU' },
    });
    expect((await infos('systeme=nawak&romnom=a')).statut).toBe(404);
    expect((await infos('')).statut).toBe(400);
    expect((await infos('gameid=1e9')).statut).toBe(400);
    expect((await b.lire('/api2/nawak.php')).statut).toBe(404);
  });
});

describe('jeuRecherche', () => {
  const noms = async (q: string) =>
    (await b.lire('/api2/jeuRecherche.php?' + q)).corps.response.jeux.map((j: any) => j.noms[0].text);
  it('ignore accents, casse et ponctuation', async () => {
    expect(await noms('systeme=snes&recherche=pepe%20EVASION')).toEqual(['Pépé Turbo : l’Évasion']);
    expect(await noms('recherche=pépé')).toHaveLength(2);
    expect(await noms('systeme=snes&recherche=grandpa')).toEqual(['Pépé Turbo : l’Évasion']);
  });
  it('tolère une faute de frappe et répond 404 si rien ne convient', async () => {
    expect(await noms('recherche=tournois%20des%20escargot')).toContain('Tournoi des Escargots');
    expect(await b.lire('/api2/jeuRecherche.php?recherche=zzzzqqq')).toMatchObject({ statut: 404, corps: { header: { success: 'false' }, code: 'SBDB-INCONNU' } });
  });
  it('répond à la demande exacte de ScreenBox, comprise par son lecteur', async () => {
    const { statut, corps } = await b.lire('/api2/jeuRecherche.php?output=json&systeme=super-nintendo&recherche=P%C3%A9p%C3%A9%20Turbo');
    expect(statut).toBe(200);
    expect(lireScreenScraper(corps, 'fr', 'Europe')[0]).toMatchObject({
      titre: 'Pépé Turbo : l’Évasion', systeme: 'Super NES', developpeur: 'Studio Inventé', annee: 1994, genre: 'Plateforme', joueurs: 2, note: 80,
      description: 'Un pépé très rapide.',
    });
  });
  it('s’arrête à 30 jeux', async () => {
    await b.bd.q(`insert into jeux (systeme_id, titre) select 'super-nes', 'Répétition ' || n from generate_series(1, 45) n`);
    expect(await noms('recherche=repetition')).toHaveLength(30);
    await b.bd.q(`delete from jeux where titre like 'Répétition%'`);
  });
});

describe('listes et export', () => {
  it('pagine l’export par curseur, sans doublon', async () => {
    const vus: string[] = [];
    let curseur = '';
    do {
      const { corps } = await b.lire(`/api2/export?format=json&limite=2&curseur=${curseur}`);
      vus.push(...corps.response.jeux.map((j: any) => j.id));
      curseur = corps.response.suivant;
    } while (curseur);
    expect(vus).toHaveLength(3);
    expect(new Set(vus).size).toBe(3);
  });
  it('exporte un CSV sans formule', async () => {
    const r = await b.admin('POST', 'jeux', fiche({ titre: '=1+1', roms: [], sorties: [] }));
    const t = await (await b.appeler('/api2/export?format=csv')).text();
    expect(t).toContain(`"'=1+1"`);
    expect(t.split('\r\n')[0]).toContain('id;systeme;titre');
    await b.admin('DELETE', `jeux/${r.corps.id}`);
  });
  it('liste tous les médias avec leur adresse', async () => {
    const { corps } = await b.lire('/api2/manifest');
    expect(corps.response.total.nombre).toBe(1);
    expect(corps.response.medias[0].fichier).toMatch(/^super-nes\/Pépé Turbo l’Évasion \[\d+\]\/box-2D-eu-\d+\.png$/);
  });
  it('sert le média depuis le bucket, une fois pour toutes', async () => {
    const [m] = (await b.lire('/api2/manifest')).corps.response.medias;
    const chemin = m.url.replace('https://essai.test', '');
    const r = await b.appeler(chemin);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(png('boite'));
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(r.headers.get('cache-control')).toBe('public, max-age=31536000, s-maxage=31536000, immutable');
    expect((await b.appeler(chemin, { headers: { 'if-none-match': r.headers.get('etag')! } })).status).toBe(304);
    expect((await b.appeler('/api2/mediaJeu.php?media=999999')).status).toBe(404);
  });
  it('donne l’état et les plafonds', async () => {
    const { corps } = await b.lire('/api2/ssinfraInfos.php');
    expect(corps.response).toMatchObject({ ouvert: true, ajouts: true });
    expect(corps.response.usage.demandes).toBeGreaterThan(5);
    expect(corps.response.usage.base).toBeGreaterThan(1e6);
  });
  it('refuse d’écrire par l’adresse publique', async () => {
    expect((await b.appeler('/api2/jeuInfos.php', { method: 'POST' })).status).toBe(405);
    expect((await b.appeler('/api2/jeuInfos.php', { method: 'OPTIONS' })).status).toBe(204);
  });
});

describe.skipIf(!existsSync(DOSSIER))('systèmes de ScreenBox', () => {
  it('chacun se retrouve lui-même, comme le fait le client', async () => {
    const c = await banc();
    await c.connecter();
    const { bruts, systemes } = lireSystemes();
    const r = await c.admin('POST', 'import', { systemes });
    expect(r.corps.systemes).toBe(systemes.length);
    const { corps } = await c.lire('/api2/systemesListe.php');
    expect(corps.response.systemes).toHaveLength(bruts.length);
    for (const s of bruts) expect(reconnaitreSysteme(corps, s), s.id).toBe(s.id);
    const id = 'super-nintendo-entertainment-system';
    await c.admin('POST', 'jeux', fiche({ systeme: id }));
    for (const s of [id, 'super-nintendo', 'snes'])
      expect((await c.lire(`/api2/jeuRecherche.php?output=json&systeme=${s}&recherche=pepe`)).corps.response.jeux[0].systeme.id, s).toBe(id);
  });
});
