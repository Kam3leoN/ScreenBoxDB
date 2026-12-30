import { beforeEach, describe, expect, it } from 'vitest';
import { ADRESSE, type Banc, banc, MOT, png, sha1, SNES } from './outils.js';

let b: Banc;
beforeEach(async () => {
  await b?.fermer();
  b = await banc();
  await b.connecter();
  await b.admin('POST', 'systemes', SNES);
});

const svg = (s: string) => new TextEncoder().encode(s);

describe('compte et membres', () => {
  it('change le mot de passe et ferme l’ancienne session', async () => {
    const avant = b.session();
    const r = await b.admin('POST', 'compte/motdepasse', { actuel: MOT, nouveau: 'nouveau-mot-de-passe' });
    expect(r.statut).toBe(200);
    expect((await b.admin('GET', 'moi', undefined, { cookie: avant.cookie })).statut).toBe(401);
    const login = await b.appeler('/api/admin/connexion', {
      method: 'POST', headers: { origin: ADRESSE, 'content-type': 'application/json' },
      body: JSON.stringify({ identifiant: 'Kam3leoN', motdepasse: 'nouveau-mot-de-passe' }),
    });
    expect(login.status).toBe(200);
  });
  it('laisse un visiteur s’inscrire, puis lire le catalogue', async () => {
    const cree = await b.appeler('/api/admin/inscription', {
      method: 'POST', headers: { origin: ADRESSE, 'content-type': 'application/json' },
      body: JSON.stringify({ identifiant: 'lea', nom: 'Léa', email: 'lea@exemple.test', motdepasse: 'motdepasse-lea', role: 'admin' }),
    });
    expect(cree.status).toBe(201);
    const corps = (await cree.json()) as any;
    expect(corps.role).toBe('membre');
    const cookie = cree.headers.get('set-cookie')!.split(';')[0]!;
    const jeux = await b.appeler('/api/admin/jeux', { headers: { cookie, 'x-csrf': corps.csrf, origin: ADRESSE } });
    expect(jeux.status).toBe(200);
    const journal = await b.appeler('/api/admin/journal', { headers: { cookie } });
    expect(journal.status).toBe(403);
    const tableau = await b.appeler('/api/admin/tableau', { headers: { cookie } });
    expect(tableau.status).toBe(403);
    const genres = await b.appeler('/api/admin/genres', { headers: { cookie } });
    expect(genres.status).toBe(200);
    const compte = await b.appeler('/api/admin/compte', { headers: { cookie } });
    expect(compte.status).toBe(200);
    expect(((await compte.json()) as any).role).toBe('membre');
  });
  it('refuse un identifiant déjà pris et un rôle choisi par le membre', async () => {
    const premier = await b.appeler('/api/admin/inscription', {
      method: 'POST', headers: { origin: ADRESSE, 'content-type': 'application/json' },
      body: JSON.stringify({ identifiant: 'lea', nom: 'Léa', email: 'lea@exemple.test', motdepasse: 'motdepasse-lea' }),
    });
    expect(premier.status).toBe(201);
    const encore = await b.appeler('/api/admin/inscription', {
      method: 'POST', headers: { origin: ADRESSE, 'content-type': 'application/json' },
      body: JSON.stringify({ identifiant: 'Lea', nom: 'Léa', email: 'lea2@exemple.test', motdepasse: 'motdepasse-lea' }),
    });
    expect(encore.status).toBe(409);
    const cookie = premier.headers.get('set-cookie')!.split(';')[0]!;
    const csrf = ((await premier.json()) as any).csrf;
    const id = ((await (await b.appeler('/api/admin/compte', { headers: { cookie } })).json()) as any).id;
    const soi = await b.appeler('/api/admin/membres/' + id, {
      method: 'PUT',
      headers: { cookie, 'x-csrf': csrf, origin: ADRESSE, 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'premium' }),
    });
    expect(soi.status).toBe(403);
    expect((await b.admin('POST', 'membres', { identifiant: 'max', nom: 'Max', motdepasse: 'motdepasse-max', role: 'premium' })).statut).toBe(404);
    expect((await b.admin('PUT', 'membres/' + id, { role: 'premium' })).statut).toBe(200);
    const compte = await b.appeler('/api/admin/compte', { headers: { cookie } });
    expect(((await compte.json()) as any).role).toBe('premium');
  });
  it('refuse une inscription venue d’un autre site', async () => {
    const r = await b.appeler('/api/admin/inscription', {
      method: 'POST', headers: { origin: 'https://ailleurs.test', 'content-type': 'application/json' },
      body: JSON.stringify({ identifiant: 'lea', nom: 'Léa', email: 'lea@exemple.test', motdepasse: 'motdepasse-lea' }),
    });
    expect(r.status).toBe(403);
  });
});

describe('médias système', () => {
  it('accepte un PNG et un SVG admin, refuse un SVG piégé', async () => {
    const o = png('logo-snes');
    const prep = await b.admin('POST', 'systemes/super-nes/medias', {
      medias: [{ type: 'logo', region: 'wor', variante: '', sha1: sha1(o), format: 'png', taille: o.length }],
    });
    expect(prep.statut).toBe(200);
    b.bucket.envoyer(prep.corps.medias[0].url, o);
    const fin = await b.admin('POST', 'systemes/super-nes/medias/fin', { medias: [sha1(o)] });
    expect(fin.corps.medias[0].etat).toBe('present');
    const fiche = await b.admin('GET', 'systemes/super-nes');
    expect(fiche.corps.fiche.medias).toHaveLength(1);
    const id = fiche.corps.fiche.medias[0].id;
    expect((await b.appeler(`/api2/mediaSysteme.php?media=${id}`)).status).toBe(200);

    const bon = svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>');
    const p2 = await b.admin('POST', 'systemes/super-nes/medias', {
      medias: [{ type: 'logo-mono', sha1: sha1(bon), format: 'svg', taille: bon.length }],
    });
    b.bucket.envoyer(p2.corps.medias[0].url, bon);
    expect((await b.admin('POST', 'systemes/super-nes/medias/fin', { medias: [sha1(bon)] })).corps.medias[0].etat).toBe('present');

    const piege = svg('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const p3 = await b.admin('POST', 'systemes/super-nes/medias', {
      medias: [{ type: 'logo-blanc', sha1: sha1(piege), format: 'svg', taille: piege.length }],
    });
    b.bucket.envoyer(p3.corps.medias[0].url, piege);
    expect((await b.admin('POST', 'systemes/super-nes/medias/fin', { medias: [sha1(piege)] })).corps.medias[0].etat).toBe('refuse');
  });
  it('filtre les dumps et les langues', async () => {
    await b.admin('POST', 'jeux', {
      systeme: 'super-nes', titre: 'Jeu langues', roms: [{ nom: 'Jeu (En,Fr) [!].sfc', crc: 'aabbccdd' }],
    });
    await b.admin('POST', 'jeux', {
      systeme: 'super-nes', titre: 'Jeu pirate', roms: [{ nom: 'Pirate (Pirate).sfc', crc: '11223344' }],
    });
    const multi = await b.admin('GET', 'jeux?langue=multi');
    expect(multi.corps.jeux.map((j: any) => j.titre)).toContain('Jeu langues');
    const pirate = await b.admin('GET', 'roms?dump=pirate');
    expect(pirate.corps.roms.some((r: any) => r.nom.includes('Pirate'))).toBe(true);
  });
});
