import { describe, expect, it } from 'vitest';
import { prendreFichiers } from '../web/fichiers-champ.js';
import { dossierDeChemin, libelleSysteme, systemeDepuisDossier, trierSystemes } from '../web/systemes-choix.js';

const SYSTEMES = [
  { id: 'game-boy', nom: 'Game Boy', alias: ['Game Boy', 'gb', 'Nintendo - Game Boy'] },
  { id: 'game-boy2-players', nom: 'Game Boy', alias: ['Game Boy 2 Players', 'gb2players'] },
  { id: 'nes', nom: 'NES', alias: ['nes', 'Nintendo - Nintendo Entertainment System'] },
  { id: 'snes', nom: 'Super Nintendo', alias: ['snes'] },
];

describe('choix des systèmes', () => {
  it('trie les noms de A à Z', () => {
    expect(trierSystemes(SYSTEMES).map((s) => s.id)).toEqual(['game-boy', 'game-boy2-players', 'nes', 'snes']);
    expect(trierSystemes([{ nom: 'ZyX' }, { nom: 'abc' }, { nom: 'Ému' }]).map((s) => s.nom)).toEqual(['abc', 'Ému', 'ZyX']);
  });
  it('lit le premier dossier d’un chemin Windows ou Unix', () => {
    expect(dossierDeChemin('Game Boy/Tetris.gb')).toBe('Game Boy');
    expect(dossierDeChemin('Game Boy\\Tetris.gb')).toBe('Game Boy');
  });
  it('reconnaît Game Boy par le nom de dossier, sans confondre avec Game Boy 2 joueurs', () => {
    expect(systemeDepuisDossier('Game Boy', SYSTEMES)).toBe('game-boy');
    expect(systemeDepuisDossier('gb', SYSTEMES)).toBe('game-boy');
    expect(systemeDepuisDossier('Game Boy 2 Players', SYSTEMES)).toBe('game-boy2-players');
    expect(systemeDepuisDossier('inconnu', SYSTEMES)).toBe('');
  });
  it('distingue deux systèmes qui portent le même nom', () => {
    expect(libelleSysteme(SYSTEMES[0]!, SYSTEMES)).toBe('Game Boy');
    expect(libelleSysteme(SYSTEMES[1]!, SYSTEMES)).toBe('Game Boy (Game Boy 2 Players)');
    expect(libelleSysteme(SYSTEMES[2]!, SYSTEMES)).toBe('NES');
  });
  it('copie les fichiers avant de vider le champ', () => {
    const fichier = { name: 'Tetris.gb' } as File;
    const vivant = [fichier];
    let valeur = 'C:\\fakepath\\Tetris.gb';
    const champ = {
      get files() {
        return vivant;
      },
      get value() {
        return valeur;
      },
      set value(v: string) {
        valeur = v;
        vivant.length = 0;
      },
    };
    expect(prendreFichiers(champ).map((f) => f.name)).toEqual(['Tetris.gb']);
    expect(vivant).toEqual([]);
  });
});
