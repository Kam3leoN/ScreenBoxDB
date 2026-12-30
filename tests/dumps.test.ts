import { describe, expect, it } from 'vitest';
import { classerRom, dumpDe, languesDe } from '../serveur/dumps.js';
import { svgSur } from '../serveur/svg.js';

describe('dumps', () => {
  it('classe les drapeaux No-Intro', () => {
    expect(dumpDe('Sonic The Hedgehog (Europe).md')).toBe('officiel');
    expect(dumpDe('Game [b1].sfc')).toBe('bad');
    expect(dumpDe('Zelda [h1C].sfc')).toBe('hack');
    expect(dumpDe('Mario (Pirate).nes')).toBe('pirate');
    expect(dumpDe('Tetris [T+Fre1.0].gb')).toBe('traduction');
    expect(dumpDe('Fichier.bin')).toBe('inconnu');
  });
  it('lit les langues', () => {
    expect(languesDe('Game (En,Fr,De).sfc')).toEqual(['en', 'fr', 'de']);
    expect(languesDe('Game (Europe).sfc')).toEqual([]);
    expect(classerRom('X (En,Fr) [!].gb')).toMatchObject({ dump: 'officiel', langues: ['en', 'fr'] });
  });
});

describe('svg', () => {
  it('accepte un SVG simple et refuse un script', () => {
    expect(svgSur(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe(true);
    expect(svgSur(new TextEncoder().encode('<svg><script>alert(1)</script></svg>'))).toBe(false);
  });
});
