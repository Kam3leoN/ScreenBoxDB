import { describe, expect, it } from 'vitest';
import { creerSource } from '../serveur/catalogue-source.js';
import {
  lireFicheJeu, lireListeJeux, lireListeRoms, lireMediasJeu, lireRomsFiche, romAcceptable, tailleCatalogue, urlsMediaJeu,
} from '../serveur/catalogue-jeux.js';

const SOURCE = creerSource('https://www.catalogue.test');

const LISTE_JEUX = `
<a href="gameinfos.php?plateforme=9&gameid=482075"><font class="cssstatsfontsemibig"><div id="gamechangenameint482075">10-Pin Bowling<div></font></a>
<a href="gameinfos.php?plateforme=9&gameid=69972"><font class="cssstatsfontsemibig"><div id="gamechangenameint69972">Pocket Blue<div></font></a>
`;

const LISTE_ROMS = `
<tr class="csstabletr">
<td class="csstabletd" nowrap>
<a href="rominfos.php?romid=176423"><b><font class="csstablefontbig">001 Super Mario Land.gb</font></b></a><br>
</td>
</tr></table>
Super Mario Land
</td>
<td class="csstabletd" nowrap align="right"><font class="csssize">64</font><font class="csssizeunit">&nbsp;Ko</font></td>
<td class="csstabletd" nowrap align="center">
<img loading="lazy" src="images/true.png" TITLE="90776841" width="16" height="16"><br>
<img loading="lazy" src="images/true.png" TITLE="B48161623F12F86FEC88320166A21FCE" width="16" height="16"><br>
<img loading="lazy" src="images/true.png" TITLE="3A4DDB39B234A67FFB361EE7ABC3D23E0A8B1C89" width="16" height="16"><br>
</td>
<td class="csstabletd" align="center"><img loading="lazy" src="images/romstype/rom.png" TITLE="rom" width="64" height="64"></td>
</tr>
`;

const FICHE = `
<meta property="og:title" content="Pocket Blue : fiche" />
<div class="cssbigtitle">Pocket Blue<font size="3"> - Console</font></div>
<a href="gameinfos.php?gameid=69972&action=onglet&zone=gameinfosinfos"></a>
Nom du jeu (par Région)
<tr>
<td class="cssadmintabletdwhite" nowrap><img src="images/flags/fr.png"> France</td>
<td class="cssadmintabletdwhite">Pocket : Version Bleue</td>
</tr>
<a name="mediazoneediteur"></a>
<img TITLE="Nintendo">
<a name="mediazonedeveloppeur"></a>
<img TITLE="Game Freak">
<a name="mediazonescore"></a>
<a href="recherche.php?numpage=0&action=newrecherche&recherchegenre=3557">18/20</a>
<a name="mediazonegenres"></a>
<a href="recherche.php?numpage=0&action=newrecherche&recherchegenre=8">Jeu de rôles</a>
<a href="recherche.php?numpage=0&action=newrecherche&recherchegenre=3304">1-2</a>
<a name="mediazonedatessortie"></a>
<tr>
<td class="cssadmintabletdwhite"><img src="images/flags/us.png"> USA</td>
<td class="cssadmintabletdwhite">28/09/1998</td>
</tr>
<tr>
<td class="cssadmintabletdwhite"><img src="images/flags/eu.png"> Europe</td>
<td class="cssadmintabletdwhite">08/10/1999</td>
</tr>
<a name="mediazonedescription"></a>
<tr>
<td class="cssadmintabletdwhite"><img src="images/flags/fr.png"> Français</td>
<td class="cssadmintabletdwhite">Vous débutez votre aventure à Bourg Palette où vous incarnez un jeune garçon. Après une dangereuse altercation, le professeur vous apprend à capturer.</td>
</tr>
`;

const ROMS_FICHE = `
<a href="rominfos.php?romid=176134">Pocket Blue (USA, Europe).gb</a>
<td><font class="csssize">1</font><font class="csssizeunit">&nbsp;Mo</font></td>
<td><font style="font-size: 12px;">D6DA8A1A<br>50927E843568814F7ED45EC4F944BD8B<br>D7037C83E1AE5B39BDE3C30787637BA1D4C48CE2</font></td>
<img src="images/romstype/rom.png" TITLE="rom">
<a href="rominfos.php?romid=25032">Pocket Blue (USA, Europe).zip</a>
<td><font class="csssize">800</font><font class="csssizeunit">&nbsp;Ko</font></td>
<td><font style="font-size: 12px;">AAAAAAAA<br>BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB<br>CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC</font></td>
<img src="images/romstype/rom.png" TITLE="rom">
`;

const MEDIAS = `
<img id="ss-wor" src="image.php?gameid=69972&media=ss&region=wor">
<img id="sstitle-wor" src="image.php?gameid=69972&media=sstitle&region=wor">
<img id="wheel-us" src="image.php?gameid=69972&media=wheel&region=us">
<img id="box-2D-fr" src="image.php?gameid=69972&media=box-2D&region=fr">
<img id="steamgrid-" src="image.php?gameid=69972&media=steamgrid&region=">
<source src="medias/9/69972/video-normalized.mp4" type="video/mp4" />
<img src="images/icon32x32-pdf.png" TITLE="Média Présent">
`;

describe('catalogue jeux', () => {
  it('convertit les tailles affichées', () => {
    expect(tailleCatalogue('64 Ko')).toBe(65536);
    expect(tailleCatalogue('1 Mo')).toBe(1024 ** 2);
    expect(tailleCatalogue('131072')).toBe(131072);
  });

  it('lit la liste des jeux', () => {
    expect(lireListeJeux(LISTE_JEUX)).toEqual([
      { id: 482075, nom: '10-Pin Bowling' },
      { id: 69972, nom: 'Pocket Blue' },
    ]);
  });

  it('lit les empreintes d’une liste de ROM', () => {
    const roms = lireListeRoms(LISTE_ROMS);
    expect(roms).toHaveLength(1);
    expect(roms[0]).toMatchObject({
      id: 176423,
      nom: '001 Super Mario Land.gb',
      jeu: 'Super Mario Land',
      taille: 65536,
      crc: '90776841',
      md5: 'b48161623f12f86fec88320166a21fce',
      sha1: '3a4ddb39b234a67ffb361ee7abc3d23e0a8b1c89',
      type: 'rom',
    });
    expect(romAcceptable(roms[0]!)).toBe(true);
    expect(romAcceptable({ ...roms[0]!, crc: null, md5: null, sha1: null })).toBe(true);
  });

  it('lit aussi les ROM hors-jeu de la liste', () => {
    const html = LISTE_ROMS + `
<tr class="csstabletrnotgame">
<td class="csstabletd" nowrap>
<a href="rominfos.php?romid=763309"><b><font class="csstablefontbig">098 Cricket.gb</font></b></a><br>
</td>
</tr></table>
#NONGAME
</td>
<td class="csstabletd" nowrap align="right"><font class="csssize">32</font><font class="csssizeunit">&nbsp;Ko</font></td>
<td class="csstabletd" nowrap align="center">
<img loading="lazy" src="images/true.png" TITLE="11111111" width="16" height="16"><br>
</td>
<td class="csstabletd" align="center"><img loading="lazy" src="images/romstype/rom.png" TITLE="rom" width="64" height="64"></td>
</tr>
`;
    const roms = lireListeRoms(html);
    expect(roms.map((r) => r.nom)).toEqual(['001 Super Mario Land.gb', '098 Cricket.gb']);
  });

  it('distingue l’empreinte d’un fichier à nu et celle d’un zip', () => {
    const roms = lireRomsFiche(ROMS_FICHE);
    expect(roms).toHaveLength(2);
    expect(roms[0]).toMatchObject({ nom: 'Pocket Blue (USA, Europe).gb', crc: 'd6da8a1a', taille: 1024 ** 2 });
    expect(roms[1]).toMatchObject({ nom: 'Pocket Blue (USA, Europe).zip', crc: 'aaaaaaaa', taille: 800 * 1024 });
    expect(roms[0]!.sha1).not.toBe(roms[1]!.sha1);
  });

  it('lit une fiche : titre, sociétés, note, genre, sorties, synopsis', () => {
    const f = lireFicheJeu(FICHE, 69972);
    expect(f).toMatchObject({
      id: 69972,
      titre: 'Pocket : Version Bleue',
      editeur: 'Nintendo',
      developpeur: 'Game Freak',
      joueurs: '1-2',
      note: 18,
      genre: 'Jeu de rôles',
      annee: 1998,
    });
    expect(f!.textes.fr).toMatch(/Bourg Palette/);
    expect(f!.sorties.some((s) => s.region === 'us' && s.annee === 1998 && s.date === '28/09/1998')).toBe(true);
    expect(f!.sorties.some((s) => s.region === 'eu' && s.date === '08/10/1999')).toBe(true);
  });

  it('ne retient que les médias connus, avec région', () => {
    const m = lireMediasJeu(MEDIAS);
    expect(m).toEqual(expect.arrayContaining([
      { type: 'ss', region: 'wor' },
      { type: 'sstitle', region: 'wor' },
      { type: 'wheel', region: 'us' },
      { type: 'box-2D', region: 'fr' },
      { type: 'video-normalized', region: 'wor' },
    ]));
    expect(m.some((x) => x.type === 'steamgrid' || x.type === 'manuel' || x.type === 'fanart')).toBe(false);
  });

  it('construit des adresses de médias sur la source configurée', () => {
    const urls = urlsMediaJeu(SOURCE, 9, 69972, { type: 'box-2D', region: 'us' });
    expect(urls[0]).toBe('https://www.catalogue.test/image.php?gameid=69972&media=box-2D&region=us');
    expect(urls.some((u) => u.startsWith('https://catalogue.test/medias/9/69972/'))).toBe(true);
  });
});
