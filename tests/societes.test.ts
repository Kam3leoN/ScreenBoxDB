import { beforeAll, describe, expect, it } from 'vitest';
import { type Banc, banc, fiche, png, sha1, SNES } from './outils.js';

let b: Banc;
beforeAll(async () => {
  b = await banc();
  await b.connecter();
  await b.admin('POST', 'systemes', SNES);
  await b.admin('POST', 'jeux', fiche());
});

describe('fiches sociétés', () => {
  it('rend fabricant, systèmes et jeux de la base', async () => {
    const liste = await b.admin('GET', 'fabricants');
    const n = liste.corps.fabricants.find((x: any) => x.nom === 'Nintendo');
    expect(n.id).toBeGreaterThan(0);
    const f = await b.admin('GET', `fabricants/${n.id}`);
    expect(f.statut).toBe(200);
    expect(f.corps.fiche.nom).toBe('Nintendo');
    expect(f.corps.systemes.some((s: any) => s.id === 'super-nes')).toBe(true);
    expect(f.corps.jeux.some((j: any) => j.titre.includes('Pépé'))).toBe(true);
    const pub = await b.lire(`/api2/fabricantInfos.php?id=${n.id}`);
    expect(pub.corps.response.societe.nom).toBe('Nintendo');
    expect(pub.corps.response.societe.systemes.length).toBeGreaterThan(0);
  });
  it('rend développeur et éditeur avec leurs jeux et systèmes', async () => {
    const d = (await b.admin('GET', 'developpeurs')).corps.developpeurs.find((x: any) => x.nom === 'Studio Inventé');
    const e = (await b.admin('GET', 'editeurs')).corps.editeurs.find((x: any) => x.nom === 'Éditions Fictives');
    const fd = await b.lire(`/api2/developpeurInfos.php?id=${d.id}`);
    const fe = await b.lire(`/api2/editeurInfos.php?id=${e.id}`);
    expect(fd.corps.response.societe.jeux[0].titre).toContain('Pépé');
    expect(fe.corps.response.societe.systemes[0].id).toBe('super-nes');
  });
  it('sert le logo d’une société et refuse un média inconnu', async () => {
    const n = (await b.admin('GET', 'fabricants')).corps.fabricants.find((x: any) => x.nom === 'Nintendo');
    const image = png('logo-nintendo');
    const somme = sha1(image);
    await b.bd.q(
      `insert into objets (sha1, cle, format, mime, taille, pret, orphelin) values ($1, $2, 'png', 'image/png', $3, true, null)`,
      [somme, `${somme.slice(0, 2)}/${somme}.png`, image.length],
    );
    b.bucket.fichiers.set(`${somme.slice(0, 2)}/${somme}.png`, image);
    const [m] = await b.bd.q(
      `insert into medias_societes (genre, societe_id, type, sha1) values ('fabricants', $1, 'logo', $2) returning id`,
      [n.id, somme],
    );
    const r = await b.appeler(`/api2/mediaSociete.php?media=${m!.id}`);
    expect(r.status).toBe(200);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(image);
    expect((await b.appeler('/api2/mediaSociete.php?media=999999')).status).toBe(404);
    expect((await b.appeler('/api2/mediaSociete.php?media=1%20or%201=1')).status).toBe(400);
  });
  it('sert le SVG d’une société aux seuls membres premium', async () => {
    const n = (await b.admin('GET', 'fabricants')).corps.fabricants.find((x: any) => x.nom === 'Nintendo');
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><rect width="8" height="8"/></svg>');
    const somme = sha1(svg);
    await b.bd.q(
      `insert into objets (sha1, cle, format, mime, taille, pret, orphelin) values ($1, $2, 'svg', 'image/svg+xml', $3, true, null)`,
      [somme, `${somme.slice(0, 2)}/${somme}.svg`, svg.length],
    );
    b.bucket.fichiers.set(`${somme.slice(0, 2)}/${somme}.svg`, svg);
    const [m] = await b.bd.q(
      `insert into medias_societes (genre, societe_id, type, sha1) values ('fabricants', $1, 'logo-mono-svg', $2) returning id`,
      [n.id, somme],
    );
    expect((await b.appeler(`/api2/mediaSociete.php?media=${m!.id}`)).status).toBe(403);
    const admin = await b.appeler(`/api2/mediaSociete.php?media=${m!.id}`, { headers: { cookie: b.session().cookie } });
    expect(admin.status).toBe(200);
    expect(admin.headers.get('content-security-policy')).toMatch(/default-src 'none'/);
    const liste = await b.admin('GET', 'fabricants');
    const n2 = liste.corps.fabricants.find((x: any) => x.nom === 'Nintendo');
    expect(n2.medias.some((x: any) => x.type === 'logo-mono-svg' && x.id === m!.id)).toBe(true);
  });
  it('accepte un fond d’écran de compagnie', async () => {
    await b.bd.q(
      `insert into compagnies (nom, pays, annee, site, notes, ss_id, ss_nom) values ('Studio Fond', 'Japon', 1990, 'https://studio.test/', 'Notes', 99, 'Studio Fond')`,
    );
    const [c] = await b.bd.q(`select id from compagnies where ss_id = 99`);
    const image = png('fond-studio');
    const somme = sha1(image);
    await b.bd.q(
      `insert into objets (sha1, cle, format, mime, taille, pret, orphelin) values ($1, $2, 'jpg', 'image/jpeg', $3, true, null)`,
      [somme, `${somme.slice(0, 2)}/${somme}.jpg`, image.length],
    );
    b.bucket.fichiers.set(`${somme.slice(0, 2)}/${somme}.jpg`, image);
    await b.bd.q(
      `insert into medias_societes (genre, societe_id, type, sha1) values ('compagnies', $1, 'background', $2)`,
      [c!.id, somme],
    );
    const fiche = await b.admin('GET', `compagnies/${c!.id}`);
    expect(fiche.corps.fiche).toMatchObject({ pays: 'Japon', annee: 1990, site: 'https://studio.test/', notes: 'Notes' });
    expect(fiche.corps.fiche.medias.some((m: any) => m.type === 'background')).toBe(true);
    const liste = await b.admin('GET', 'compagnies?alpha=S');
    const row = liste.corps.compagnies.find((x: any) => x.nom === 'Studio Fond');
    expect(row.medias.some((m: any) => m.type === 'background')).toBe(true);
  });
  it('refuse un identifiant hostile et une fiche inconnue', async () => {
    expect((await b.lire('/api2/fabricantInfos.php?id=1%20or%201=1')).statut).toBe(400);
    expect((await b.lire('/api2/developpeurInfos.php?id=999999')).statut).toBe(404);
    expect((await b.admin('GET', 'fabricants/999999')).statut).toBe(404);
    expect((await b.appeler('/api/admin/fabricants/1')).status).toBe(401);
  });
  it('annule la suppression d’une société', async () => {
    const cree = await b.admin('POST', 'fabricants', { nom: 'Studio Temporaire', pays: '', annee: '', site: '', notes: '' });
    const id = cree.corps.id;
    expect((await b.admin('DELETE', `fabricants/${id}`)).statut).toBe(200);
    const lots = (await b.admin('GET', 'journal')).corps.lots;
    const lot = lots.find((l: any) => l.cible === 'fabricants' && l.cible_id === String(id) && l.action === 'supprimer');
    expect(lot).toBeTruthy();
    expect((await b.admin('POST', 'journal/annuler', { lot: lot.lot })).statut).toBe(200);
    expect((await b.admin('GET', `fabricants/${id}`)).corps.fiche.nom).toBe('Studio Temporaire');
  });
  it('liste le catalogue des compagnies et les fichiers de jeu', async () => {
    await b.bd.q(
      `insert into compagnies (nom, ss_id, ss_nom, jeux_edites, jeux_developpes, hacks, scrape)
       values ('Nintendo', 286, 'Nintendo', 10, 4, 1, now()), ('#Studio', 1, '#Studio', 0, 2, 0, now())`,
    );
    const toutes = await b.admin('GET', 'compagnies?alpha=N');
    expect(toutes.statut).toBe(200);
    expect(toutes.corps.taille).toBe(200);
    expect(toutes.corps.compagnies.length).toBeLessThanOrEqual(200);
    expect(toutes.corps.pages).toBe(Math.max(1, Math.ceil(toutes.corps.total / 200)));
    expect(toutes.corps.compagnies.some((c: any) => c.nom === 'Nintendo' && c.ss_id === 286)).toBe(true);
    expect(toutes.corps.compagnies.some((c: any) => c.nom === '#Studio')).toBe(false);
    const diese = await b.admin('GET', 'compagnies?alpha=0');
    expect(diese.corps.compagnies.some((c: any) => c.nom === '#Studio')).toBe(true);
    const fiche = await b.admin('GET', `compagnies/${toutes.corps.compagnies.find((c: any) => c.nom === 'Nintendo').id}`);
    expect(fiche.corps.fiche.nom).toBe('Nintendo');
    expect(fiche.corps.roles.some((r: any) => r.genre === 'fabricants')).toBe(true);
    const roms = await b.admin('GET', 'roms?recherche=Pepe');
    expect(roms.statut).toBe(200);
    expect(roms.corps.roms[0].nom).toContain('Pepe');
    expect(roms.corps.roms[0].jeu_id).toBeGreaterThan(0);
    expect((await b.admin('GET', 'roms?recherche=' + encodeURIComponent("' or 1=1"))).statut).toBe(200);
    expect((await b.appeler('/api/admin/compagnies')).status).toBe(401);
    expect((await b.appeler('/api/admin/roms')).status).toBe(401);
  });
  it('ne confond pas le drapeau logo avec un identifiant de média', async () => {
    await b.bd.q(`insert into compagnies (nom, logo, logo_mono) values ('Fantôme Logo', true, true)`);
    const liste = await b.admin('GET', 'compagnies?alpha=F');
    const row = liste.corps.compagnies.find((x: any) => x.nom === 'Fantôme Logo');
    expect(row).toMatchObject({ nom: 'Fantôme Logo', logo: true, logo_mono: true, logo_id: null });
    expect(row.medias).toEqual([]);
  });
  it('modifie une compagnie du catalogue, y compris une année avant 1950', async () => {
    const cree = await b.admin('POST', 'compagnies', { nom: 'Studio À Éditer', pays: '', annee: '', site: '', notes: '' });
    expect(cree.statut).toBe(201);
    const id = cree.corps.id;
    const vide = await b.admin('PUT', `compagnies/${id}`, {
      nom: 'Studio À Éditer', pays: 'France', annee: '', site: 'https://studio.test/', notes: 'Aide communauté',
    });
    expect(vide.statut, JSON.stringify(vide.corps)).toBe(200);
    expect(vide.corps.change).toBe(true);
    const ancienne = await b.admin('PUT', `compagnies/${id}`, {
      nom: 'Studio À Éditer', pays: 'Japon', annee: '1889', site: '', notes: '',
    });
    expect(ancienne.statut, JSON.stringify(ancienne.corps)).toBe(200);
    const f = await b.admin('GET', `compagnies/${id}`);
    expect(f.corps.fiche).toMatchObject({ pays: 'Japon', annee: 1889, notes: '' });
  });
  it('refuse une recherche de compagnies trop hostile sans casser', async () => {
    const poison = `x'; drop table compagnies; --`;
    expect((await b.admin('GET', 'compagnies?recherche=' + encodeURIComponent(poison))).statut).toBe(200);
    expect((await b.admin('GET', 'compagnies?alpha=ZZ')).corps.compagnies).toBeDefined();
  });
  it('compte les lettres et ignore les cases vides côté liste', async () => {
    const jeux = await b.admin('GET', 'jeux');
    expect(jeux.corps.lettres['']).toBeGreaterThan(0);
    expect(jeux.corps.lettres.P).toBeGreaterThan(0);
    const p = await b.admin('GET', 'jeux?alpha=P');
    expect(p.corps.jeux.every((j: any) => /^p/i.test(j.titre.normalize('NFD').replace(/[\u0300-\u036f]/g, '')))).toBe(true);
    const roms = await b.admin('GET', 'roms');
    expect(roms.corps.lettres.P).toBeGreaterThan(0);
    const z = await b.admin('GET', 'jeux?alpha=Z');
    expect(z.corps.jeux).toEqual([]);
  });
  it('importe un lot d’empreintes sans recevoir de fichier', async () => {
    const lot = await b.admin('POST', 'roms/lot', {
      systeme: 'super-nes',
      fichiers: [{
        nom: 'Sonic Test (Europe).sfc', taille: 1024, crc: 'aabbccdd',
        md5: 'd41d8cd98f00b204e9800998ecf8427e', sha1: 'da39a3ee5e6b4b0d3255bfef95601890afd80709',
      }],
    });
    expect(lot.statut).toBe(201);
    expect(lot.corps.crees).toBe(1);
    const encore = await b.admin('POST', 'roms/lot', {
      systeme: 'super-nes',
      fichiers: [{
        nom: 'Sonic Test (Europe).sfc', taille: 1024, crc: 'aabbccdd',
        md5: 'd41d8cd98f00b204e9800998ecf8427e', sha1: 'da39a3ee5e6b4b0d3255bfef95601890afd80709',
      }],
    });
    expect(encore.corps.ignores).toBe(1);
    const roms = await b.admin('GET', 'roms?recherche=Sonic');
    expect(roms.corps.roms[0].sha1).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
    expect((await b.admin('POST', 'roms/lot', { systeme: 'super-nes', fichiers: [{ nom: 'x', taille: 1, crc: 'zz', md5: null, sha1: null }] })).statut).toBe(400);
    expect((await b.admin('GET', 'roms?recherche=' + encodeURIComponent("' or 1=1"))).statut).toBe(200);
  });
});
