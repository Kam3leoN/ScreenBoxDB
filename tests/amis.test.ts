import { beforeEach, describe, expect, it } from 'vitest';
import { ADRESSE, type Banc, banc, SNES } from './outils.js';

let b: Banc;
beforeEach(async () => {
  await b?.fermer();
  b = await banc();
  await b.connecter();
  await b.admin('POST', 'systemes', SNES);
});

async function membre(identifiant: string, mot: string) {
  const cree = await b.appeler('/api/admin/inscription', {
    method: 'POST', headers: { origin: ADRESSE, 'content-type': 'application/json' },
    body: JSON.stringify({ identifiant, nom: identifiant, email: `${identifiant}@exemple.test`, motdepasse: mot }),
  });
  expect(cree.status).toBe(201);
  const cookie = cree.headers.get('set-cookie')!.split(';')[0]!;
  const csrf = ((await cree.json()) as any).csrf;
  const appel = async (methode: string, chemin: string, corps?: unknown) => {
    const r = await b.appeler('/api/admin/' + chemin, {
      method: methode,
      headers: { cookie, 'x-csrf': csrf, origin: ADRESSE, ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });
    return { statut: r.status, corps: (await r.json()) as any };
  };
  return { cookie, csrf, appel };
}

describe('amitiés', () => {
  it('demande, accepte, liste et retire', async () => {
    const lea = await membre('lea', 'motdepasse-lea');
    const max = await membre('max', 'motdepasse-max');
    expect((await lea.appel('POST', 'amis', { identifiant: 'max' })).statut).toBe(201);
    expect((await max.appel('GET', 'amis')).corps.recues.map((m: any) => m.identifiant)).toContain('lea');
    const leaId = (await lea.appel('GET', 'compte')).corps.id;
    expect((await max.appel('POST', `amis/${leaId}/accepter`)).statut).toBe(200);
    expect((await lea.appel('GET', 'amis')).corps.amis.map((m: any) => m.identifiant)).toContain('max');
    expect((await max.appel('GET', 'amis')).corps.amis.map((m: any) => m.identifiant)).toContain('lea');
    const maxId = (await max.appel('GET', 'compte')).corps.id;
    expect((await lea.appel('DELETE', `amis/${maxId}`)).statut).toBe(200);
    expect((await lea.appel('GET', 'amis')).corps.amis).toHaveLength(0);
  });
  it('refuse l’auto-ajout, une recherche hostile et un anonyme', async () => {
    const lea = await membre('lea', 'motdepasse-lea');
    expect((await lea.appel('POST', 'amis', { identifiant: 'lea' })).statut).toBe(400);
    expect((await lea.appel('GET', `amis/cherche?q=${encodeURIComponent("%' or 1=1")}`)).statut).toBe(200);
    expect((await b.appeler('/api/admin/amis')).status).toBe(401);
    expect((await lea.appel('GET', 'membres')).statut).toBe(403);
  });
});

describe('noms de lanceurs', () => {
  it('retrouve un système par le nom LaunchBox', async () => {
    await b.pg.query(
      `update systemes set lanceurs = $1::jsonb, alias = alias || $2::text[], cles = cles || $3::text[] where id = 'super-nes'`,
      [JSON.stringify({ launchbox: ['Super Nintendo Entertainment System'], recalbox: ['snes'] }), ['Super Nintendo Entertainment System'], ['supernintendoentertainmentsystem']],
    );
    await b.admin('POST', 'jeux', {
      systeme: 'super-nes', titre: 'Pépé Turbo', roms: [{ nom: 'pepe.sfc', crc: 'aabbccdd' }],
    });
    const r = await b.lire('/api2/jeuRecherche.php?systeme=Super%20Nintendo%20Entertainment%20System&recherche=pepe');
    expect(r.corps.response.jeux[0].systeme.id).toBe('super-nes');
    const liste = await b.lire('/api2/systemesListe.php');
    const s = liste.corps.response.systemes.find((x: any) => x.id === 'super-nes');
    expect(s.noms.nom_launchbox).toBe('Super Nintendo Entertainment System');
    expect(s.noms.noms_commun).toContain('snes');
  });
});
