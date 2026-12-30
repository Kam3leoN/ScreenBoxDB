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
    // En-tête de potrace (logos de genres) : standalone n'est pas un attribut on….
    const potrace = '<?xml version="1.0" standalone="no"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 20010904//EN" "http://www.w3.org/TR/2001/REC-SVG-20010904/DTD/svg10.dtd">\n<svg version="1.0" xmlns="http://www.w3.org/2000/svg"><path d="M0 0h8v8z"/></svg>';
    expect(svgSur(new TextEncoder().encode(potrace))).toBe(true);
    for (const piege of ['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>', '<svg/onload=alert(1)>', '<svg xmlns="http://www.w3.org/2000/svg"><a ONCLICK = "x"/></svg>'])
      expect(svgSur(new TextEncoder().encode(piege)), piege).toBe(false);
  });
});
