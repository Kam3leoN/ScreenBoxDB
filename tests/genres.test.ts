import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { creerSource, lireGroupes, urlMediaGroupe, urlsMediaGroupe } from '../serveur/catalogue-source.js';
import { ADRESSE, type Banc, banc, fiche, png, sha1, SNES } from './outils.js';

const RELEVE = JSON.parse(readFileSync(new URL('../donnees/genres.json', import.meta.url), 'utf8'));
const SOURCE = creerSource('https://www.catalogue.test');

let b: Banc;
/** Pose un fichier dans le bucket d'essai et le relie à un genre, comme le fait npm run genres. */
async function poser(genre: number, type: string, octets: Uint8Array, format: string) {
  const s = sha1(octets);
  const cle = `${s.slice(0, 2)}/${s}.${format}`;
  await b.bucket.ecrire(cle, octets);
  await b.bd.q(
    `insert into objets (sha1, cle, format, mime, taille, pret, orphelin) values ($1, $2, $3, $4, $5, true, null) on conflict do nothing`,
    [s, cle, format, format === 'svg' ? 'image/svg+xml' : 'image/png', octets.length],
  );
  const [m] = await b.bd.q(
    `insert into medias_genres (genre_id, type, sha1) values ($1, $2, $3)
     on conflict (genre_id, type) do update set sha1 = excluded.sha1 returning id`,
    [genre, type, s],
  );
  return { id: m!.id as number, sha1: s };
}

beforeAll(async () => {
  b = await banc();
  await b.connecter();
  await b.admin('POST', 'systemes', SNES);
  await b.admin('POST', 'jeux', fiche({ titre: 'Saute-Mouton', genre: 'Plateforme', roms: [{ nom: 'saute.sfc' }], sorties: [] }));
  await b.admin('POST', 'jeux', fiche({ titre: 'Jump Jump', genre: 'Platform', roms: [{ nom: 'jump.sfc' }], sorties: [] }));
  await b.admin('POST', 'jeux', fiche({ titre: 'Tir au But', genre: 'Sport / Football', roms: [{ nom: 'but.sfc' }], sorties: [] }));
  await b.admin('POST', 'jeux', fiche({ titre: 'Maison', genre: 'Genre maison', roms: [{ nom: 'maison.sfc' }], sorties: [] }));
});

describe('genres posés par la migration', () => {
  it('reprend les 157 genres avec leur hiérarchie', async () => {
    const { statut, corps } = await b.admin('GET', 'genres');
    expect(statut).toBe(200);
    expect(corps.genres).toHaveLength(RELEVE.genres.length);
    expect(corps.genres.filter((g: any) => g.principal)).toHaveLength(31);
    expect(corps.langues).toEqual(['fr', 'en', 'de', 'es', 'it', 'pt']);
    const aventure = corps.genres.find((g: any) => g.id === 3566);
    expect(aventure).toMatchObject({ parent_id: 10, parent_nom: 'Action', principal: false, code: '0100', jeux_recenses: 3252 });
    expect(aventure.noms).toEqual({
      fr: 'Action / Aventure', de: 'Action / Abenteuer', en: 'Action / Adventure', es: 'Acción / Aventura', it: 'Azione / Avventura', pt: 'Ação / Aventura',
    });
    expect(corps.genres.find((g: any) => g.id === 685).enfants).toBe(32);
    // Les genres écrits sur les fiches sans équivalent dans la liste restent visibles.
    expect(corps.libres).toEqual([{ nom: 'Genre maison', jeux: 1 }]);
  });

  it('compte les jeux de la base quelle que soit la langue du genre', async () => {
    const { corps } = await b.admin('GET', 'genres');
    expect(corps.genres.find((g: any) => g.id === 7).jeux).toBe(2);
    expect(corps.genres.find((g: any) => g.id === 2847).jeux).toBe(1);
    const f = await b.admin('GET', 'genres/7');
    expect(f.statut).toBe(200);
    expect(f.corps.fiche).toMatchObject({ id: 7, nom: 'Plateforme', principal: true, jeux: 2 });
    expect(f.corps.jeux.map((j: any) => j.titre).sort()).toEqual(['Jump Jump', 'Saute-Mouton']);
    expect(f.corps.sousGenres.map((g: any) => g.id)).toEqual([2896, 2915, 2897, 2887]);
    expect(f.corps.systemes).toEqual([{ id: 'super-nes', nom: 'Super NES', jeux: 2 }]);
    expect((await b.admin('GET', 'genres/999999')).statut).toBe(404);
  });

  it('filtre la liste des jeux par genre', async () => {
    const r = await b.admin('GET', 'jeux?genre=7');
    expect(r.corps.total).toBe(2);
    expect(r.corps.genre).toEqual({ id: 7, nom: 'Plateforme' });
    expect(r.corps.lettres).toMatchObject({ '': 2, J: 1, S: 1 });
    expect((await b.admin('GET', 'jeux?genre=Plateforme')).corps.total).toBe(1);
    expect((await b.admin('GET', 'jeux?genre=999999')).statut).toBe(404);
  });
});

describe('schéma', () => {
  it('ne garde aucune adresse d’origine des médias', async () => {
    const colonnes = async (t: string) =>
      (await b.bd.q(`select column_name from information_schema.columns where table_name = $1`, [t])).map((c: any) => c.column_name);
    expect(await colonnes('medias_genres')).not.toContain('source');
    expect(await colonnes('genres')).toContain('jeux_recenses');
  });

  it('signale une base en retard sur le code au lieu de planter', async () => {
    await b.bd.q('alter table genres rename column jeux_recenses to jeux_anciens');
    try {
      expect(await b.admin('GET', 'genres')).toMatchObject({ statut: 503, corps: { code: 'SBDB-MIGRATION' } });
    } finally {
      await b.bd.q('alter table genres rename column jeux_anciens to jeux_recenses');
    }
  });
});

describe('api2', () => {
  it('genresListe rend la forme api2', async () => {
    const { statut, corps, entetes } = await b.lire('/api2/genresListe.php');
    expect(statut).toBe(200);
    expect(entetes.get('access-control-allow-origin')).toBe('*');
    const action = corps.response.genres.find((g: any) => g.id === '10');
    expect(action).toMatchObject({ nomcourt: '0100', parentid: '0', principale: '1', jeux_recenses: '14011' });
    expect(action.noms[0]).toEqual({ langue: 'fr', text: 'Action' });
    expect(action.noms).toHaveLength(6);
    expect(corps.response.genres.find((g: any) => g.id === '3566')).toMatchObject({ parentid: '10', principale: '0' });
  });

  it('genreInfos donne le parent, les sous-genres et les jeux', async () => {
    const r = await b.lire('/api2/genreInfos.php?id=2847');
    expect(r.statut).toBe(200);
    expect(r.corps.response.genre).toMatchObject({ id: '2847', parent: { id: '685', text: 'Sport' }, jeux: '1' });
    expect(r.corps.response.genre.jeux_liste).toEqual([{ id: expect.any(String), titre: 'Tir au But', systeme: { id: 'super-nes', text: 'Super NES' }, annee: '1994' }]);
    expect((await b.lire('/api2/genreInfos.php?id=685')).corps.response.genre.sousgenres).toHaveLength(32);
    expect((await b.lire('/api2/genreInfos.php?id=abc')).statut).toBe(400);
    expect((await b.lire('/api2/genreInfos.php?id=4242424')).statut).toBe(404);
  });
});

describe('médias des genres', () => {
  it('sert le PNG à tous et le SVG aux seuls membres premium', async () => {
    const picto = await poser(10, 'pictoliste', png('picto-action'), 'png');
    const logo = await poser(10, 'logo-monochrome-svg', new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><rect width="8" height="8"/></svg>'), 'svg');
    const r = await b.appeler(`/api2/mediaGenre.php?media=${picto.id}`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(r.headers.get('cache-control')).toMatch(/immutable/);
    expect((await b.appeler(`/api2/mediaGenre.php?media=${logo.id}`)).status).toBe(403);
    const admin = await b.appeler(`/api2/mediaGenre.php?media=${logo.id}`, { headers: { cookie: b.session().cookie } });
    expect(admin.status).toBe(200);
    expect(admin.headers.get('content-security-policy')).toMatch(/default-src 'none'/);
    expect(admin.headers.get('cache-control')).toBe('private, no-store');
    const liste = await b.lire('/api2/genresListe.php');
    const action = liste.corps.response.genres.find((g: any) => g.id === '10');
    expect(action.medias.map((m: any) => m.type)).toEqual(['pictoliste', 'logo-monochrome-svg']);
    expect(action.medias[0].url).toBe(`${ADRESSE}/api2/mediaGenre.php?media=${picto.id}`);
    expect((await b.appeler('/api2/mediaGenre.php?media=999999')).status).toBe(404);
  });

  it('ne met pas en corbeille un fichier encore utilisé', async () => {
    const commun = png('partage');
    const a = await poser(13, 'pictoliste', commun, 'png');
    await poser(14, 'pictoliste', commun, 'png');
    await b.bd.q('delete from medias_genres where id = $1', [a.id]);
    expect((await b.bd.q('select orphelin from objets where sha1 = $1', [a.sha1]))[0]!.orphelin).toBeNull();
    await b.bd.q('delete from medias_genres where genre_id = 14 and type = $1', ['pictoliste']);
    expect((await b.bd.q('select orphelin from objets where sha1 = $1', [a.sha1]))[0]!.orphelin).not.toBeNull();
    await poser(14, 'pictoliste', commun, 'png');
    expect((await b.bd.q('select orphelin from objets where sha1 = $1', [a.sha1]))[0]!.orphelin).toBeNull();
  });
});

describe('lecture de groupes.php', () => {
  const ligne = (id: number, nom: string, enfant: boolean, code: string, traductions: [string, string][], jeux: number, medias: string) => `
<tr class="csstabletr">
<td class="csstabletd" align="center">${enfant ? '' : `<b><font size="3">${nom[0]}</font></b>`}</td>
<td class="csstabletd" nowrap>
${enfant ? `<a name="${id}"><img loading="lazy" src="images/icon-children.png">&nbsp; </a><a href="groupe.php?groupid=${id}"><b><font size="3">${nom}</font></b></a> <br>`
    : `<a name="${id}"></a>\n<a href="groupe.php?groupid=${id}"><b><font class="cssstatsfontbig">${nom}</font></b></a><br>`}
</td>
<td class="csstabletd" align="center" nowrap>${code}<br>
</td>
<td class="csstabletd" nowrap>
<table>
${traductions.map(([l, t]) => `<tr><td><img loading="lazy" src="images/flags/${l}.png" width="16" height="11"></td><td style="font-size: 11px" nowrap>${t}</td></tr>`).join('\n')}
</table>
</td>
<td class="csstabletd" nowrap align="right">
<a href="recherche.php?numpage=0&amp;action=newrecherche&amp;recherchegenre=${id}"><b>${jeux}</b> jeux</a>
</td>
${medias}
</tr>`;
  const html = `<html><body><table>
<tr><td>Français</td><td>Nom Court</td></tr>
${ligne(10, 'Action', false, '0100', [['de', 'Action'], ['en', 'Action'], ['es', 'Acción'], ['it', 'Azione'], ['pt', 'A&ccedil;&atilde;o']], 14011,
    `<td class="csstabletd" nowrap align="center"><img loading="lazy" src="medias/groups/10/pictoliste.png"></td>
<td class="csstabletd" nowrap align="center"><img loading="lazy" src="image.php?groupid=10&amp;media=logo-monochrome&amp;maxwidth=64" width="64"></td>
<td class="csstabletd" nowrap align="center"><img loading="lazy" src="medias/groups/10/logo-monochrome-svg.svg" width="64"></td>
<td class="csstabletd" nowrap align="center"><center><img loading="lazy" src="images/false.png"></center></td>
<td class="csstabletd" nowrap align="center"><center><img loading="lazy" src="images/false.png"></center></td>
<td class="csstabletd" nowrap align="center"><img loading="lazy" src="image.php?groupid=10&amp;media=background&amp;maxwidth=120" width="120"></td>`)}
${ligne(3566, 'Action / Aventure', true, '0100', [['de', 'Action / Abenteuer'], ['en', 'Action / Adventure']], 3252,
    `<td class="csstabletd" nowrap align="center"><center><img loading="lazy" src="images/false.png"></center></td>`)}
${ligne(2899, 'Tir / 3eme Personne', true, '', [['en', 'Shooter / TPV']], 796, '')}
</table></body></html>`;

  it('lit noms, hiérarchie, codes, compteurs et médias annoncés', () => {
    const g = lireGroupes(html);
    expect(g.map((x) => x.id)).toEqual([10, 3566, 2899]);
    expect(g[0]).toMatchObject({
      principal: true, parent: null, code: '0100', ordre: 0, jeux_recenses: 14011,
      medias: { pictoliste: true, 'logo-monochrome': true, 'logo-monochrome-svg': true, logo: false, 'logo-svg': false, background: true },
    });
    expect(g[0]!.noms).toEqual({ fr: 'Action', de: 'Action', en: 'Action', es: 'Acción', it: 'Azione', pt: 'A&ccedil;&atilde;o' });
    expect(g[1]).toMatchObject({ principal: false, parent: 10, noms: { fr: 'Action / Aventure', en: 'Action / Adventure' } });
    expect(g[1]!.medias.pictoliste).toBe(false);
    expect(g[2]).toMatchObject({ code: '', parent: 10, jeux_recenses: 796 });
  });

  it('propose les adresses directes des fichiers', () => {
    expect(urlsMediaGroupe(SOURCE, 10, 'logo-monochrome-svg')).toEqual(['https://catalogue.test/medias/groups/10/logo-monochrome-svg.svg']);
    expect(urlsMediaGroupe(SOURCE, 10, 'background')[0]).toBe('https://catalogue.test/medias/groups/10/background.jpg');
    expect(urlMediaGroupe(SOURCE, 10, 'pictoliste', 'png')).toBe('https://catalogue.test/medias/groups/10/pictoliste.png');
  });

  it('le relevé livré est cohérent', () => {
    const ids = new Set(RELEVE.genres.map((g: any) => g.id));
    expect(ids.size).toBe(157);
    for (const g of RELEVE.genres) {
      if (g.parent) expect(ids.has(g.parent)).toBe(true);
      expect(g.principal).toBe(g.parent === null);
      // Formats et tailles seulement : aucune adresse dans le relevé.
      for (const m of Object.values(g.medias) as any[]) {
        expect(Object.keys(m).sort()).toEqual(['format', 'taille']);
        expect(['png', 'svg', 'jpg', 'webp']).toContain(m.format);
        expect(m.taille).toBeGreaterThan(0);
      }
    }
  });
});
