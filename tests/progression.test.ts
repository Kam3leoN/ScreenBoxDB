import { describe, expect, it } from 'vitest';
import { duree, ligneProgression, tailleLisible } from '../scripts/progression.js';

describe('progression console', () => {
  it('écrit une durée lisible', () => {
    expect(duree(0)).toBe('0 s');
    expect(duree(1500)).toBe('2 s');
    expect(duree(65_000)).toBe('1 min 05 s');
    expect(duree(3_661_000)).toBe('1 h 01 min');
    expect(duree(Number.NaN)).toBe('…');
    expect(duree(-1)).toBe('…');
  });

  it('écrit une taille de média', () => {
    expect(tailleLisible(42)).toBe('42 o');
    expect(tailleLisible(42 * 1024)).toBe('42 Ko');
    expect(tailleLisible(1.2 * 1024 ** 2)).toBe('1,2 Mo');
    expect(tailleLisible(-4)).toBe('…');
  });

  it('calcule le pourcentage et le reste estimé', () => {
    const debut = 1_000_000;
    const ligne = ligneProgression(5, 10, debut, 'roms alpha A  page 3/12', debut + 10_000);
    expect(ligne).toContain('[ 5/10   50.0 %]');
    expect(ligne).toContain('roms alpha A  page 3/12');
    expect(ligne).toContain('10 s');
    expect(ligne).toContain('reste ~10 s');
    expect(ligne).toHaveLength(118);
  });

  it('tronque une ligne trop longue à 118 caractères', () => {
    const extra = 'jeu 69972 ' + 'Titre très long '.repeat(20);
    const ligne = ligneProgression(1, 1541, 0, extra, 1000);
    expect(ligne).toHaveLength(118);
    expect(ligne.startsWith('[   1/1541    0.1 %]')).toBe(true);
  });

  it('reste à 0 % tant que rien n’est fait', () => {
    const ligne = ligneProgression(0, 27, 0, 'Listes ROM…', 5000);
    expect(ligne).toContain('0.0 %');
    expect(ligne).toContain('reste ~0 s');
  });
});
