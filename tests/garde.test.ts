import { afterEach, describe, expect, it } from 'vitest';
import { LIMITES, lireConfig } from '../serveur/config.js';
import { type Banc, banc as creerBanc, fiche, png, sha1, SNES } from './outils.js';

// Une base embarquée par cas : chacune est libérée à la fin du cas.
const ouverts: Banc[] = [];
const banc = async (...a: Parameters<typeof creerBanc>) => {
  const b = await creerBanc(...a);
  ouverts.push(b);
  return b;
};
afterEach(async () => {
  for (const b of ouverts.splice(0)) await b.fermer();
});

const MESSAGE = 'Limite gratuite du mois atteinte. Réessayez le mois prochain.';

describe('garde-fou', () => {
  it('se place à 80 % des limites gratuites', () => {
    const c = lireConfig({ PUBLIC_URL: 'https://a', ADMIN_PASSWORD_HASH: 'h', ADMIN_API_TOKEN: 't', SESSION_SECRET: 's' });
    expect(c.plafonds).toEqual({ octets: 4e9, demandes: 800_000, calcul: 80, base: 8e8, stockage: 4e9 });
    expect(lireConfig({ PUBLIC_URL: 'a', ADMIN_PASSWORD_HASH: 'h', ADMIN_API_TOKEN: 't', SESSION_SECRET: 's', PLAFOND_PART: '9' }).plafonds.octets).toBeLessThan(LIMITES.octets);
  });

  it('répond 429 SBDB-LIMITE une fois le plafond atteint, puis repart le mois suivant', async () => {
    const b = await banc({ plafonds: { ...LIMITES, demandes: 3 } });
    for (let i = 0; i < 3; i++) expect((await b.lire('/api2/systemesListe.php')).statut).toBe(200);
    const r = await b.lire('/api2/systemesListe.php');
    expect(r.statut).toBe(429);
    expect(r.corps).toMatchObject({ header: { success: 'false', error: MESSAGE }, code: 'SBDB-LIMITE' });
    expect(r.entetes.get('cache-control')).toBe('no-store');
    // L'état reste lisible, et l'administrateur garde la main.
    expect((await b.lire('/api2/ssinfraInfos.php')).corps.response.ouvert).toBe(false);
    await b.connecter();
    expect((await b.admin('GET', 'tableau')).corps.etat).toMatchObject({ ouvert: false, plafonds: { demandes: 3 } });
    b.horloge.t += 32 * 24 * 3600 * 1000;
    expect((await b.lire('/api2/systemesListe.php')).statut).toBe(200);
  });

  it('compte les octets des médias avant de les sortir', async () => {
    const b = await banc();
    await b.connecter();
    await b.admin('POST', 'systemes', SNES);
    const id = (await b.admin('POST', 'jeux', fiche())).corps.id;
    const o = png('gros');
    const p = await b.admin('POST', `jeux/${id}/medias`, { medias: [{ type: 'ss', sha1: sha1(o), format: 'png', taille: o.length }] });
    b.bucket.envoyer(p.corps.medias[0].url, o);
    const m = (await b.admin('POST', 'medias/fin', { jeu: id })).corps.medias[0].id;
    b.config.plafonds.octets = (await b.app.garde.usage()).octets + 50;
    expect((await b.appeler(`/api2/mediaJeu.php?media=${m}`)).status).toBe(429);
    expect(b.bucket.lectures).toBe(0);
  });

  it('refuse tout ajout quand la base ou le stockage est plein, mais laisse supprimer', async () => {
    const b = await banc();
    await b.connecter();
    await b.admin('POST', 'systemes', SNES);
    const id = (await b.admin('POST', 'jeux', fiche())).corps.id;
    b.config.plafonds.stockage = 100;
    const medias = [{ type: 'ss', sha1: sha1(png('a')), format: 'png', taille: 101 }];
    expect(await b.admin('POST', `jeux/${id}/medias`, { medias })).toMatchObject({ statut: 429, corps: { code: 'SBDB-LIMITE' } });
    b.config.plafonds.base = 1;
    expect((await b.admin('POST', 'jeux', fiche({ titre: 'B', roms: [] }))).corps.code).toBe('SBDB-LIMITE');
    expect((await b.jeton('valider', { systeme: 'snes', romnom: 'b.sfc', titre: 'B' })).corps.code).toBe('SBDB-LIMITE');
    expect((await b.admin('DELETE', `jeux/${id}`)).statut).toBe(200);
  });

  it('n’écrit qu’une ligne pour une rafale, et retrouve le total après un redémarrage', async () => {
    const b = await banc();
    await Promise.all(Array.from({ length: 40 }, () => b.lire('/api2/systemesListe.php')));
    expect(await b.bd.q('select * from usage')).toEqual([]);
    await b.app.garde.vider();
    const [u] = await b.bd.q('select demandes, octets, calcul_s from usage');
    expect(u).toMatchObject({ demandes: 40, calcul_s: 300 });
    expect(u!.octets).toBeGreaterThan(1000);
  });

  it('limite chaque adresse IP', async () => {
    const b = await banc({ parMinute: 5 });
    const voir = (ip: string) => b.appeler('/api2/systemesListe.php', { headers: { 'x-real-ip': ip } });
    for (let i = 0; i < 5; i++) expect((await voir('1.1.1.1')).status).toBe(200);
    const r = await voir('1.1.1.1');
    expect(r.status).toBe(429);
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(((await r.json()) as any).code).toBe('SBDB-RYTHME');
    expect((await voir('2.2.2.2')).status).toBe(200);
    b.horloge.t += 61_000;
    expect((await voir('1.1.1.1')).status).toBe(200);
  });

  it('répond 503 SBDB-REPOS quand la base est suspendue, sans détail technique', async () => {
    const b = await banc();
    for (const e of [
      Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:5432'), { code: 'ECONNREFUSED' }),
      new Error('Your project has exceeded the data transfer quota.'),
      new Error('Connection terminated unexpectedly'),
      Object.assign(new Error('x'), { code: '57P01' }),
    ]) {
      b.panne(e);
      const r = await b.lire('/api2/systemesListe.php');
      expect(r).toMatchObject({ statut: 503, corps: { code: 'SBDB-REPOS', header: { success: 'false' } } });
      expect(JSON.stringify(r.corps)).not.toMatch(/10\.0|quota/);
    }
    b.panne(null);
    expect((await b.lire('/api2/systemesListe.php')).statut).toBe(200);
  });
});
