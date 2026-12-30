import { describe, expect, it } from 'vitest';
import { aliasCompagnie, choisirCompagnie, creerSource, lireCatalogueCompagnies, lireDernierePage, lireFicheCompagnie, lireListeCompagnies, lireListeSystemes, nomsLanceurs, sansSociete, urlAutorisee, urlLogoCompagnie } from '../serveur/catalogue-source.js';

const SOURCE = creerSource('https://www.catalogue.test');

const LISTE = `
<a href="companieinfos.php?companyid=286"><b><font class="fontsemibig">Nintendo</font></b></a>
<td class="csstabletd"  nowrap><center>120</center></td>
<td class="csstabletd"  nowrap><center>80</center></td>
<td class="csstabletd"  nowrap><center>3</center></td>
<a href="companieinfos.php?companyid=47102"><b><font class="fontsemibig">Nintendo of America</font></b></a>
<td class="csstabletd"  nowrap><center>10</center></td>
<td class="csstabletd"  nowrap><center></center></td>
<td class="csstabletd"  nowrap><center></center></td>
`;

const LISTE_REELLE = `
<a href="companieinfos.php?companyid=286"><b><font class="fontsemibig">Nintendo</font></b></a>
<td class="csstabletd"  align="center" nowrap>
<img loading="lazy" src="image.php?companyid=286&media=logo-monochrome&maxwidth=90" width="90">
</td>
<td class="csstabletd" align="center" nowrap>
<img loading="lazy" src="image.php?companyid=286&media=wheel&maxwidth=120" width="120">
</td>
<td class="csstabletd"  nowrap><center>2030</center></td>
<td class="csstabletd"  nowrap><center>854</center></td>
<td class="csstabletd"  nowrap><center></center></td>
`;

const FICHE = `
<meta property="og:title" content="SEGA : données et des médias de la compagnie" />
<div class="cssnavigationcolonne">SEGA</div>
<img src="image.php?companyid=3&media=logo-monochrome">
<img src="image.php?companyid=3&media=wheel">
`;

describe('lecture du catalogue des compagnies', () => {
  it('lit identifiant, nom et compteurs', () => {
    const l = lireListeCompagnies(LISTE);
    expect(l).toEqual([
      { id: 286, nom: 'Nintendo', jeux_edites: 120, jeux_developpes: 80, hacks: 3 },
      { id: 47102, nom: 'Nintendo of America', jeux_edites: 10, jeux_developpes: null, hacks: null },
    ]);
  });
  it('lit une ligne réelle malgré les cellules de logos', () => {
    expect(lireListeCompagnies(LISTE_REELLE)).toEqual([
      { id: 286, nom: 'Nintendo', jeux_edites: 2030, jeux_developpes: 854, hacks: null },
    ]);
  });
  it('ne retient que le nom exact, jamais un homonyme', () => {
    const l = lireListeCompagnies(LISTE);
    expect(choisirCompagnie('Nintendo', l)?.id).toBe(286);
    expect(choisirCompagnie('Nintendo of America', l)?.id).toBe(47102);
    expect(choisirCompagnie('Ports', l)).toBeNull();
    expect(choisirCompagnie('Nintend', l)).toBeNull();
    expect(sansSociete('Ports')).toBe(true);
    expect(aliasCompagnie('Epoch Co')).toEqual(['epoch']);
    expect(aliasCompagnie('3DO Company')).toEqual(['the3docompany', '3do']);
    expect(urlLogoCompagnie(SOURCE, 286, 'wheel')).toBe(
      'https://www.catalogue.test/image.php?companyid=286&media=wheel&region=&num=&version=&maxwidth=565&maxheight=200',
    );
  });
  it('lit le nom et la présence des logos', () => {
    expect(lireFicheCompagnie(FICHE, 3)).toEqual({ id: 3, nom: 'SEGA', logo: true, logo_mono: true });
    expect(lireFicheCompagnie('<html></html>', 3)).toBeNull();
  });
  it('refuse un hôte hors de la source configurée', () => {
    expect(urlAutorisee(SOURCE, new URL('https://www.catalogue.test/companies.php'))).toBe(true);
    expect(urlAutorisee(SOURCE, new URL('https://catalogue.test/medias/groups/10/pictoliste.png'))).toBe(true);
    expect(urlAutorisee(SOURCE, new URL('https://evil.test/'))).toBe(false);
    expect(urlAutorisee(SOURCE, new URL('https://catalogue.test.evil.test/'))).toBe(false);
    expect(urlAutorisee(SOURCE, new URL('http://www.catalogue.test/'))).toBe(false);
  });
  it('lit l’adresse du catalogue dans la configuration seulement', () => {
    expect(SOURCE).toMatchObject({ origine: 'https://www.catalogue.test', medias: 'https://catalogue.test/medias/groups' });
    expect([...SOURCE.hotes].sort()).toEqual(['api.catalogue.test', 'catalogue.test', 'www.catalogue.test']);
    expect(() => creerSource(undefined)).toThrow(/SOURCE_CATALOGUE/);
    expect(() => creerSource('')).toThrow(/SOURCE_CATALOGUE/);
    expect(() => creerSource('http://www.catalogue.test')).toThrow(/https/);
  });
  it('repère les logos et la dernière page du catalogue', () => {
    const html = `${LISTE_REELLE}
      <a href="companieinfos.php?companyid=3"><b><font class="fontsemibig">SEGA</font></b></a>
      <td class="csstabletd" nowrap><center>10</center></td>
      <td class="csstabletd" nowrap><center>4</center></td>
      <td class="csstabletd" nowrap><center></center></td>
      companies.php?alpha=N&numpage=0 companies.php?alpha=N&numpage=3`;
    const l = lireCatalogueCompagnies(html);
    expect(l[0]).toMatchObject({ id: 286, nom: 'Nintendo', logo: true, logo_mono: true });
    expect(lireDernierePage(html, 'companies')).toBe(3);
  });
  it('lit les noms de lanceurs d’un système', () => {
    const html = `
<tr  class="csstabletr"  style="height: 120px" >
<td class="csstabletd" align="center" nowrap>Panasonic<br>
<a href="systemeinfos.php?plateforme=29&alpha=0&numpage=0">
<b><font class="fontbig">3DO</font></b><br>
</a>
<font class="fontlittle">Nom Recalbox : <b>3do</b></font><br>
<font class="fontlittle">Nom Retropie : <b>3do</b></font><br>
<font class="fontlittle">Nom Launchbox : <b>3DO Interactive Multiplayer</b></font><br>
<font class="fontlittle">Nom Hyperspin : <b>Panasonic 3DO</b></font><br>
<font class="fontlittle">Nom TheGamesDB : <b>3DO</b></font><br>
</tr>`;
    expect(lireListeSystemes(html)).toEqual([{
      id: 29, nom: '3DO', compagnie: 'Panasonic',
      lanceurs: {
        recalbox: ['3do'], retropie: ['3do'], launchbox: ['3DO Interactive Multiplayer'],
        hyperspin: ['Panasonic 3DO'], thegamesdb: ['3DO'],
      },
    }]);
    expect(nomsLanceurs({ recalbox: ['arcade', 'mame'] })).toEqual(['arcade', 'mame']);
  });
});
