import { beforeEach, describe, expect, it } from 'vitest';
import { ADRESSE, type Banc, banc, png, sha1, SNES } from './outils.js';

let b: Banc;
beforeEach(async () => {
  await b?.fermer();
  b = await banc();
  await b.connecter();
  await b.admin('POST', 'systemes', SNES);
});

async function inscrire(identifiant: string, email: string) {
  const cree = await b.appeler('/api/admin/inscription', {
    method: 'POST',
    headers: { origin: ADRESSE, 'content-type': 'application/json' },
    body: JSON.stringify({ identifiant, nom: identifiant, email, motdepasse: 'motdepasse-' + identifiant }),
  });
  const corps = (await cree.json()) as any;
  return { statut: cree.status, cookie: cree.headers.get('set-cookie')?.split(';')[0] ?? '', csrf: corps.csrf as string, corps };
}

describe('profil, listes et liste noire', () => {
  it('met à jour le profil, l’avatar, un favori et un souhait', async () => {
    const lea = await inscrire('lea', 'lea@exemple.test');
    expect(lea.statut).toBe(201);
    const jeu = (await b.admin('POST', 'jeux', {
      systeme: 'super-nes', titre: 'Pépé Turbo', roms: [{ nom: 'pepe.sfc', crc: 'aabbccdd' }],
    })).corps.id as number;
    const maj = await b.appeler('/api/admin/compte', {
      method: 'PUT',
      headers: { cookie: lea.cookie, 'x-csrf': lea.csrf, origin: ADRESSE, 'content-type': 'application/json' },
      body: JSON.stringify({ bio: 'Collectionneuse', presence: 'dnd' }),
    });
    expect(maj.status).toBe(200);
    expect(((await maj.json()) as any).presence).toBe('dnd');
    const image = png('avatar-lea');
    const avatar = await b.appeler('/api/admin/compte/avatar', {
      method: 'POST',
      headers: { cookie: lea.cookie, 'x-csrf': lea.csrf, origin: ADRESSE, 'content-type': 'image/png' },
      body: image,
    });
    expect(avatar.status).toBe(200);
    const vu = await b.appeler('/api/admin/avatar/' + ((await (await b.appeler('/api/admin/compte', { headers: { cookie: lea.cookie } })).json()) as any).id, {
      headers: { cookie: lea.cookie },
    });
    expect(vu.status).toBe(200);
    expect(vu.headers.get('content-type')).toBe('image/png');
    expect((await b.appeler('/api/admin/compte/listes', {
      method: 'POST',
      headers: { cookie: lea.cookie, 'x-csrf': lea.csrf, origin: ADRESSE, 'content-type': 'application/json' },
      body: JSON.stringify({ jeu, genre: 'favori' }),
    })).status).toBe(201);
    expect((await b.appeler('/api/admin/compte/listes', {
      method: 'POST',
      headers: { cookie: lea.cookie, 'x-csrf': lea.csrf, origin: ADRESSE, 'content-type': 'application/json' },
      body: JSON.stringify({ jeu, genre: 'souhait' }),
    })).status).toBe(201);
    const listes = await b.appeler('/api/admin/compte/listes', { headers: { cookie: lea.cookie } });
    const corps = (await listes.json()) as any;
    expect(corps.favoris).toHaveLength(1);
    expect(corps.souhaits).toHaveLength(1);
    expect((await b.appeler('/api/admin/compte/jeux?q=pepe', { headers: { cookie: lea.cookie } })).status).toBe(200);
    expect(sha1(image)).toHaveLength(40);
    expect((await b.appeler('/api/admin/compte/listes/' + jeu + '/favori', {
      method: 'DELETE',
      headers: { cookie: lea.cookie, 'x-csrf': lea.csrf, origin: ADRESSE },
    })).status).toBe(200);
    const apres = (await (await b.appeler('/api/admin/compte/listes', { headers: { cookie: lea.cookie } })).json()) as any;
    expect(apres.favoris).toHaveLength(0);
  });
  it('bloque e-mail, pseudo et réinscription, sans exposer l’IP', async () => {
    const max = await inscrire('max', 'max@exemple.test');
    expect(max.statut).toBe(201);
    expect((await b.admin('POST', 'liste-noire', { email: 'max@exemple.test', motif: 'mail' })).statut).toBe(201);
    const loginMax = await b.appeler('/api/admin/connexion', {
      method: 'POST', headers: { origin: ADRESSE, 'content-type': 'application/json' },
      body: JSON.stringify({ identifiant: 'max', motdepasse: 'motdepasse-max' }),
    });
    expect(loginMax.status).toBe(403);
    const lea = await inscrire('lea', 'lea@exemple.test');
    const id = ((await (await b.appeler('/api/admin/compte', { headers: { cookie: lea.cookie } })).json()) as any).id;
    expect((await b.admin('POST', 'liste-noire', { membre: id, motif: 'abus' })).statut).toBe(201);
    const encore = await inscrire('lea2', 'lea@exemple.test');
    expect(encore.statut).toBe(403);
    const autre = await inscrire('lea', 'autre@exemple.test');
    expect(autre.statut).toBe(403);
    const login = await b.appeler('/api/admin/connexion', {
      method: 'POST', headers: { origin: ADRESSE, 'content-type': 'application/json' },
      body: JSON.stringify({ identifiant: 'lea', motdepasse: 'motdepasse-lea' }),
    });
    expect(login.status).toBe(401);
    const liste = await b.admin('GET', 'liste-noire');
    expect(liste.statut).toBe(200);
    expect(JSON.stringify(liste.corps)).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
    expect((await b.appeler('/api/admin/liste-noire', { headers: { cookie: max.cookie } })).status).toBe(403);
  });
  it('refuse un SVG déguisé et une recherche hostile', async () => {
    const lea = await inscrire('lea', 'lea@exemple.test');
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const r = await b.appeler('/api/admin/compte/avatar', {
      method: 'POST',
      headers: { cookie: lea.cookie, 'x-csrf': lea.csrf, origin: ADRESSE, 'content-type': 'image/svg+xml' },
      body: svg,
    });
    expect(r.status).toBe(400);
    const q = await b.appeler(`/api/admin/compte/jeux?q=${encodeURIComponent("%' or 1=1")}`, { headers: { cookie: lea.cookie } });
    expect(q.status).toBe(200);
    expect((await b.appeler('/api/admin/compte/listes')).status).toBe(401);
  });
});
