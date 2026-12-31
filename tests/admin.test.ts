import { beforeEach, describe, expect, it } from 'vitest';
import { ADRESSE, type Banc, banc, fiche, MOT, png, sha1, SNES } from './outils.js';

let b: Banc;
beforeEach(async () => {
  await b?.fermer();
  b = await banc();
  await b.connecter();
  await b.admin('POST', 'systemes', SNES);
});
const creer = async (plus = {}) => (await b.admin('POST', 'jeux', fiche(plus))).corps.id as number;
const lire = async (id: number) => (await b.admin('GET', `jeux/${id}`)).corps.fiche;
const media = (o: Uint8Array, plus = {}) => ({ type: 'box-2D', sha1: sha1(o), format: 'png', taille: o.length, ...plus });

describe('accès', () => {
  it('ferme tout sans connexion', async () => {
    for (const [m, c] of [
      ['GET', 'moi'], ['GET', 'tableau'], ['GET', 'jeux'], ['POST', 'jeux'], ['PUT', 'jeux/1'], ['DELETE', 'jeux/1'],
      ['POST', 'jeux/supprimer'], ['POST', 'valider'], ['POST', 'import'], ['GET', 'export'], ['GET', 'journal'],
      ['DELETE', 'medias/1'], ['POST', 'corbeille/vider'], ['GET', 'membres'],
      ['GET', 'compte'], ['GET', 'liste-noire'], ['GET', 'compte/listes'], ['GET', 'avatar/1'],
      ['GET', 'fabricants'], ['POST', 'fabricants'], ['GET', 'developpeurs'], ['GET', 'editeurs'],
      ['GET', 'fabricants/1'], ['GET', 'developpeurs/1'], ['GET', 'compagnies'], ['GET', 'roms'], ['POST', 'roms/lot'],
    ] as const) {
      const r = await b.appeler('/api/admin/' + c, { method: m, body: m === 'GET' ? undefined : '{}' });
      expect(r.status, `${m} ${c}`).toBe(401);
    }
  });
  it('pose un cookie strict et signé', async () => {
    const c = (await b.connecter()).headers.get('set-cookie')!;
    for (const x of ['__Host-', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) expect(c).toContain(x);
    const faux = b.session().cookie.replace(/.$/, (l) => (l === 'A' ? 'B' : 'A'));
    expect((await b.admin('GET', 'moi', undefined, { cookie: faux })).statut).toBe(401);
    b.horloge.t += 15 * 24 * 3600 * 1000;
    expect((await b.admin('GET', 'moi')).statut).toBe(401);
  });
  it('bloque après cinq essais', async () => {
    const essai = (motdepasse: string) =>
      b.appeler('/api/admin/connexion', {
        method: 'POST', headers: { origin: ADRESSE, 'content-type': 'application/json' },
        body: JSON.stringify({ identifiant: 'Kam3leoN', motdepasse }),
      });
    for (let i = 0; i < 5; i++) expect((await essai('faux')).status).toBe(401);
    expect((await essai(MOT)).status).toBe(429);
  });
  it('refuse un autre site ou une session sans jeton CSRF', async () => {
    const id = await creer();
    expect((await b.admin('DELETE', `jeux/${id}`, undefined, { origin: 'https://pirate.test' })).statut).toBe(403);
    expect((await b.admin('DELETE', `jeux/${id}`, undefined, { 'x-csrf': 'faux' })).statut).toBe(403);
    expect((await b.admin('DELETE', `jeux/${id}`, undefined, { origin: '' })).statut).toBe(403);
    expect(await lire(id)).toBeTruthy();
  });
  it('limite le jeton à l’envoi de fiches', async () => {
    expect((await b.jeton('valider', {}, 'faux')).statut).toBe(401);
    expect((await b.jeton('jeux/supprimer', { tout: true, confirmation: 'TOUT SUPPRIMER' })).statut).toBe(403);
    const r = await b.appeler('/api/admin/moi', { headers: { authorization: 'Bearer ' + b.config.jeton } });
    expect(await r.json()).toMatchObject({ utilisateur: 'ScreenBox' });
  });
});

describe('fiches', () => {
  it('crée, lit, modifie et supprime', async () => {
    const id = await creer();
    expect(await lire(id)).toMatchObject({ titre: 'Pépé Turbo : l’Évasion', note: 16, roms: [{ crc: 'aabbccdd' }] });
    expect((await b.admin('PUT', `jeux/${id}`, fiche({ titre: 'Pépé', textes: { fr: 'Court.' }, roms: [] }))).statut).toBe(200);
    expect(await lire(id)).toMatchObject({ titre: 'Pépé', textes: { fr: 'Court.' }, roms: [] });
    expect((await b.admin('PUT', `jeux/${id}`, fiche({ titre: 'Pépé', textes: { fr: 'Court.' }, roms: [] }))).corps.change).toBe(false);
    expect((await b.admin('DELETE', `jeux/${id}`)).corps.supprimes).toBe(1);
    expect((await b.admin('GET', `jeux/${id}`)).statut).toBe(404);
    expect(b.purges).toContain('fiches');
  });
  it('vérifie les entrées', async () => {
    for (const [mauvais, mot] of [
      [{ titre: '' }, 'titre'], [{ note: 25 }, 'note'], [{ annee: 1200 }, 'annee'], [{ roms: [{ nom: 'a', crc: 'xyz' }] }, 'crc'],
      [{ systeme: 'A B' }, 'systeme'], [{ joueurs: 'beaucoup' }, 'joueurs'], [{ systeme: 'absent' }, 'Système inconnu'],
    ] as const) {
      const r = await b.admin('POST', 'jeux', fiche(mauvais));
      expect(r.statut, mot).toBe(400);
      expect(r.corps.header.error).toContain(mot);
    }
    await creer();
    expect((await b.admin('POST', 'jeux', fiche({ titre: 'Autre' }))).statut).toBe(409);
  });
  it('supprime plusieurs fiches, ou toutes avec confirmation', async () => {
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push(await creer({ titre: `Jeu ${i}`, roms: [] }));
    expect((await b.admin('POST', 'jeux/supprimer', { ids: ids.slice(0, 2) })).corps.supprimes).toBe(2);
    expect((await b.admin('POST', 'jeux/supprimer', { tout: true })).statut).toBe(400);
    const r = await b.admin('POST', 'jeux/supprimer', { tout: true, confirmation: 'TOUT SUPPRIMER' });
    expect(r.corps.supprimes).toBe(2);
    expect((await b.admin('GET', 'jeux')).corps.total).toBe(0);
    expect((await b.admin('POST', 'journal/annuler', { lot: r.corps.lot })).corps.annules).toBe(2);
    expect((await b.admin('GET', 'jeux')).corps.total).toBe(2);
  });
  it('filtre, trie et pagine', async () => {
    for (let i = 0; i < 55; i++) await creer({ titre: `Jeu ${String(i).padStart(2, '0')}`, annee: 1980 + (i % 9), roms: [], textes: i ? { fr: 'x' } : {} });
    const l = async (q: string) => (await b.admin('GET', 'jeux?' + q)).corps;
    expect(await l('page=2')).toMatchObject({ total: 55, pages: 2, page: 2 });
    expect((await l('tri=titre&sens=desc')).jeux[0].titre).toBe('Jeu 54');
    expect((await l('manque=texte')).total).toBe(1);
    expect((await l('manque=box-2D')).total).toBe(55);
    expect((await l('recherche=jeu%2007')).jeux[0].titre).toBe('Jeu 07');
    expect((await l('systeme=absent')).total).toBe(0);
  });
  it('compte les ROM par système et garde le filtre si le nom change', async () => {
    await creer();
    const snes = (await b.admin('GET', 'systemes')).corps.systemes.find((s: any) => s.id === 'super-nes');
    expect(snes).toMatchObject({ id: 'super-nes', jeux: 1, roms: 1 });
    expect((await b.admin('GET', 'roms?systeme=super-nes')).corps).toMatchObject({ total: 1 });
    expect((await b.admin('GET', 'roms?systeme=super-nes')).corps.roms[0].nom).toBe('Pepe Turbo (Europe).sfc');
    expect((await b.admin('PUT', 'systemes/super-nes', { ...SNES, nom: 'Super Nintendo' })).statut).toBe(200);
    const apres = (await b.admin('GET', 'systemes')).corps.systemes.find((s: any) => s.id === 'super-nes');
    expect(apres).toMatchObject({ id: 'super-nes', nom: 'Super Nintendo', jeux: 1, roms: 1 });
    expect((await b.admin('GET', 'roms?systeme=super-nes')).corps.total).toBe(1);
    expect((await b.admin('GET', 'roms?systeme=Super Nintendo')).corps.total).toBe(0);
  });
  it('liste le développeur et l’éditeur de chaque jeu', async () => {
    await creer({ titre: 'Associe', developpeur: 'Studio Inventé', editeur: 'Maison Test', joueurs: '1-2', note: 16, genre: 'Plateforme', roms: [] });
    const jeu = (await b.admin('GET', 'jeux?recherche=associe')).corps.jeux[0];
    expect(jeu).toMatchObject({ titre: 'Associe', developpeur: 'Studio Inventé', editeur: 'Maison Test', joueurs: '1-2', genre: 'Plateforme' });
    expect(Number(jeu.note)).toBe(16);
  });
  it('enregistre la date complète d’une sortie', async () => {
    const id = await creer({
      titre: 'Datee',
      roms: [],
      sorties: [{ region: 'us', titre: 'Dated', annee: 1998, date: '28/09/1998' }],
    });
    expect((await lire(id)).sorties).toEqual(expect.arrayContaining([
      expect.objectContaining({ region: 'us', annee: 1998, date: '28/09/1998' }),
    ]));
    expect((await b.admin('POST', 'jeux', fiche({ titre: 'Date fausse', roms: [], sorties: [{ region: 'us', titre: 'X', date: 'hier' }] }))).statut).toBe(400);
  });
});

describe('journal', () => {
  it('revient en arrière, puis annule l’annulation', async () => {
    const id = await creer();
    await b.admin('PUT', `jeux/${id}`, fiche({ titre: 'Raté', roms: [], textes: {} }));
    const { lots } = (await b.admin('GET', 'journal')).corps;
    expect(lots[0]).toMatchObject({ action: 'modifier', titres: ['Raté'], auteur: 'admin' });
    await b.admin('POST', 'journal/annuler', { lot: lots[0].lot });
    expect(await lire(id)).toMatchObject({ titre: 'Pépé Turbo : l’Évasion', textes: { fr: 'Un pépé très rapide.' }, roms: [{ taille: 524288 }] });
    const [retour] = (await b.admin('GET', 'journal')).corps.lots;
    await b.admin('POST', 'journal/annuler', { lot: retour.lot });
    expect((await lire(id)).titre).toBe('Raté');
    expect((await b.admin('POST', 'journal/annuler', { lot: retour.lot })).statut).toBe(404);
  });
  it('rend un système supprimé avec ses jeux et leurs médias', async () => {
    const id = await creer();
    const o = png('a');
    const p = await b.admin('POST', `jeux/${id}/medias`, { medias: [media(o)] });
    b.bucket.envoyer(p.corps.medias[0].url, o);
    await b.admin('POST', 'medias/fin', { jeu: id });
    const { lot, supprimes } = (await b.admin('DELETE', 'systemes/super-nes')).corps;
    expect(supprimes).toBe(1);
    expect((await b.lire('/api2/manifest')).corps.response.medias).toEqual([]);
    await b.admin('POST', 'journal/annuler', { lot });
    expect((await lire(id)).medias).toHaveLength(1);
  });
});

describe('médias', () => {
  const envoyer = async (id: number, o: Uint8Array, plus = {}) => {
    const p = await b.admin('POST', `jeux/${id}/medias`, { medias: [media(o, plus)] });
    if (p.corps.medias?.[0]?.url) b.bucket.envoyer(p.corps.medias[0].url, o);
    return (await b.admin('POST', 'medias/fin', { jeu: id })).corps.medias?.at(-1);
  };
  it('refuse un contenu qui ment sur son format', async () => {
    const id = await creer();
    const html = new TextEncoder().encode('<script>alert(1)</script>');
    expect(await envoyer(id, html)).toMatchObject({ etat: 'refuse' });
    expect((await lire(id)).medias).toEqual([]);
    expect(b.bucket.fichiers.size).toBe(0);
    for (const m of [{ format: 'svg' }, { type: 'nawak' }, { type: 'constructor' }, { type: 'manuel' }, { taille: 50e6 }, { sha1: '../x' }])
      expect((await b.admin('POST', `jeux/${id}/medias`, { medias: [media(png('x'), m)] })).statut).toBe(400);
  });
  it('n’affiche rien avant la fin de l’envoi', async () => {
    const id = await creer();
    await b.admin('POST', `jeux/${id}/medias`, { medias: [media(png('x'))] });
    expect((await lire(id)).medias).toEqual([]);
    expect((await b.admin('POST', 'medias/fin', { jeu: id })).corps.medias[0].etat).toBe('manquant');
  });
  it('partage un fichier commun, puis vide la corbeille', async () => {
    const [a, c] = [await creer(), await creer({ titre: 'Autre', roms: [] })];
    const m1 = await envoyer(a, png('commun'));
    await envoyer(c, png('commun'));
    expect(b.bucket.fichiers.size).toBe(1);
    await b.admin('DELETE', `medias/${m1.id}`);
    expect((await b.admin('POST', 'corbeille/vider')).corps.fichiers).toBe(0);
    await b.admin('DELETE', `jeux/${c}`);
    expect((await b.admin('POST', 'corbeille/vider')).corps.fichiers).toBe(1);
    expect(b.bucket.fichiers.size).toBe(0);
    expect(b.purges).toContain(`media-${m1.id}`);
  });
  it('change de type sans changer d’adresse', async () => {
    const id = await creer();
    const m1 = await envoyer(id, png('b'));
    expect((await b.admin('PUT', `medias/${m1.id}`, { type: 'fanart', region: 'Japan' })).statut).toBe(200);
    expect((await lire(id)).medias[0]).toMatchObject({ id: m1.id, type: 'fanart', region: 'jp' });
    expect((await b.admin('PUT', `medias/${m1.id}`, { type: 'manuel' })).statut).toBe(400);
  });
});

describe('valider (ScreenBox)', () => {
  const corps = (o?: Uint8Array, plus = {}) => ({
    systeme: 'snes', romnom: 'Pepe Turbo (USA).sfc', taille: 1024, crc: '01020304', titre: 'Pépé Turbo', region: 'USA', annee: 1995,
    joueurs: 2, developpeur: 'Studio Inventé', editeur: '', genre: 'Plateforme', note: 15.5, textes: { fr: 'Bonjour', en: '' },
    source: 'ScreenBox', medias: o ? [media(o)] : [], ...plus,
  });
  it('crée, envoie, termine, et reste identique si on recommence', async () => {
    const o = png('usa');
    const r = await b.jeton('valider', corps(o));
    expect(r.corps).toMatchObject({ ok: true, cree: true, medias: [{ etat: 'a_envoyer', methode: 'PUT', region: 'us' }] });
    expect((await b.jeton('valider/fin', { jeu: r.corps.jeu })).corps).toMatchObject({ ok: false, medias: [{ etat: 'manquant' }] });
    b.bucket.envoyer(r.corps.medias[0].url, o);
    expect((await b.jeton('valider/fin', { jeu: r.corps.jeu, medias: [sha1(o)] })).corps.ok).toBe(true);

    const avant = await lire(r.corps.jeu);
    const lignes = (await b.bd.q('select count(*)::int as n from journal'))[0]!.n;
    const encore = await b.jeton('valider', corps(o));
    expect(encore.corps).toEqual({ ok: true, jeu: r.corps.jeu, cree: false, change: false, medias: [{ sha1: sha1(o), type: 'box-2D', region: 'us', etat: 'present' }] });
    await b.jeton('valider/fin', { jeu: r.corps.jeu });
    expect(await lire(r.corps.jeu)).toEqual(avant);
    expect((await b.bd.q('select count(*)::int as n from journal'))[0]!.n).toBe(lignes);
    expect((await b.lire('/api2/jeuInfos.php?systeme=snes&romnom=Pepe%20Turbo%20(USA).sfc')).corps.response.jeu.joueurs.text).toBe('1-2');
  });
  it('réunit les régions d’un même jeu et remplace l’image de la même région', async () => {
    const [a, c] = [png('v1'), png('v2')];
    const poser = async (o: Uint8Array, plus = {}) => {
      const r = await b.jeton('valider', corps(o, plus));
      if (r.corps.medias[0].url) b.bucket.envoyer(r.corps.medias[0].url, o);
      await b.jeton('valider/fin', { jeu: r.corps.jeu });
      return r.corps.jeu;
    };
    const id = await poser(a);
    expect(await poser(c)).toBe(id);
    expect((await lire(id)).medias.map((x: any) => x.sha1)).toEqual([sha1(c)]);
    expect(await poser(a, { romnom: 'Pepe Turbo (Japan).sfc', crc: null, region: 'Japan', annee: 1993 })).toBe(id);
    const f = await lire(id);
    expect(f.roms).toHaveLength(2);
    expect(f.medias).toHaveLength(2);
    expect(f.sorties.map((s: any) => [s.region, s.annee])).toEqual([['jp', 1993], ['us', 1995]]);
  });
  it('refuse un système inconnu', async () => {
    expect((await b.jeton('valider', corps(undefined, { systeme: 'nawak' }))).statut).toBe(400);
  });
});

describe('import et export', () => {
  it('fait un aller-retour complet', async () => {
    await creer();
    await creer({ titre: 'Deux', roms: [{ nom: 'deux.sfc' }] });
    const e = (await b.admin('GET', 'export')).corps;
    expect(e).toMatchObject({ format: 'screenbox-db/1', suivant: null, systemes: [{ id: 'super-nes' }] });
    const c = await banc();
    await c.connecter();
    expect((await c.admin('POST', 'import', e)).corps).toMatchObject({ systemes: 1, crees: 2, erreurs: [] });
    expect((await c.admin('POST', 'import', e)).corps).toMatchObject({ systemes: 0, crees: 0, modifies: 0, inchanges: 2 });
    const net = (f: any) => ({ ...f, id: 0, maj: 0, cree: 0, roms: f.roms.map((r: any) => ({ ...r, id: 0 })) });
    expect((await c.admin('GET', 'export')).corps.fiches.map(net)).toEqual(e.fiches.map(net));
    await c.fermer();
  });
});

describe('sociétés', () => {
  it('relie fabricant, développeur et éditeur dès qu’un nom est saisi', async () => {
    const f = await b.admin('GET', 'fabricants');
    expect(f.corps.fabricants.some((x: any) => x.nom === 'Nintendo' && x.nombre === 1)).toBe(true);
    const id = await creer();
    const jeu = await lire(id);
    expect(jeu.developpeur_id).toBeGreaterThan(0);
    expect(jeu.editeur_id).toBeGreaterThan(0);
    const d = (await b.admin('GET', 'developpeurs')).corps.developpeurs.find((x: any) => x.nom === 'Studio Inventé');
    expect(d.nombre).toBeGreaterThan(0);
    expect((await b.admin('PUT', `developpeurs/${d.id}`, { nom: 'Studio Renommé', pays: 'France', annee: 1990, site: '', notes: '' })).statut).toBe(200);
    expect((await lire(id)).developpeur).toBe('Studio Renommé');
    const liste = await b.lire('/api2/developpeursListe.php');
    expect(liste.corps.response.developpeurs.some((x: any) => x.nom === 'Studio Renommé')).toBe(true);
    const systemes = await b.lire('/api2/systemesListe.php');
    expect(systemes.corps.response.systemes.find((s: any) => s.id === 'super-nes').fabricant_id).toMatch(/^\d+$/);
  });
});

describe('injection', () => {
  const poison = `x'; drop table jeux; --`;
  it('ne laisse rien passer dans SQL', async () => {
    const id = await creer({ titre: poison, genre: `"><img src=x onerror=alert(1)>`, roms: [{ nom: poison }] });
    for (const c of [
      `/api2/jeuRecherche.php?recherche=${encodeURIComponent(poison)}`, `/api2/jeuRecherche.php?recherche=%25_%5C%00a`,
      `/api2/jeuInfos.php?systeme=snes&romnom=${encodeURIComponent(poison)}`, `/api2/jeuInfos.php?crc=${encodeURIComponent("' or 1=1")}&romnom=a&systeme=snes`,
      `/api2/export?curseur=${encodeURIComponent('0 or 1=1')}`, `/api2/mediaJeu.php?media=1%20or%201=1`,
    ])
      expect((await b.appeler(c)).status, c).toBeLessThan(500);
    for (const q of ['tri=titre;drop table jeux', 'sens=desc;--', `manque=${encodeURIComponent(poison)}`, 'page=1e99', `recherche=${encodeURIComponent("' or ''='")}`])
      expect((await b.admin('GET', 'jeux?' + q)).statut, q).toBe(200);
    expect((await lire(id)).titre).toBe(poison);
  });
});
