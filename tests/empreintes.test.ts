import { describe, expect, it } from 'vitest';
import { empreinteOctets } from '../web/empreintes.js';
import { lireZip } from '../web/zip.js';

const abc = new TextEncoder().encode('abc');

describe('empreintes', () => {
  it('calcule CRC, MD5 et SHA-1 connus', async () => {
    const e = await empreinteOctets(abc);
    expect(e).toEqual({
      crc: '352441c2',
      md5: '900150983cd24fb0d6963f7d28e17f72',
      sha1: 'a9993e364706816aba3e25717850c26c9cd0d89d',
      taille: 3,
    });
  });
  it('accepte un fichier vide', async () => {
    const e = await empreinteOctets(new Uint8Array());
    expect(e.crc).toBe('00000000');
    expect(e.md5).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(e.sha1).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
  });
});

function zipStocke(nom: string, data: Uint8Array) {
  const n = new TextEncoder().encode(nom);
  const local = new Uint8Array(30 + n.length + data.length);
  const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(8, 0, true);
  lv.setUint32(18, data.length, true);
  lv.setUint32(22, data.length, true);
  lv.setUint16(26, n.length, true);
  local.set(n, 30);
  local.set(data, 30 + n.length);
  const cd = new Uint8Array(46 + n.length);
  const cv = new DataView(cd.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint32(20, data.length, true);
  cv.setUint32(24, data.length, true);
  cv.setUint16(28, n.length, true);
  cv.setUint32(42, 0, true);
  cd.set(n, 46);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, cd.length, true);
  ev.setUint32(16, local.length, true);
  const out = new Uint8Array(local.length + cd.length + eocd.length);
  out.set(local, 0);
  out.set(cd, local.length);
  out.set(eocd, local.length + cd.length);
  return out.buffer;
}

describe('zip', () => {
  it('extrait un fichier stocké', async () => {
    const fichiers = await lireZip(zipStocke('jeu.bin', abc));
    expect(fichiers).toHaveLength(1);
    expect(fichiers[0]!.nom).toBe('jeu.bin');
    expect([...fichiers[0]!.data]).toEqual([...abc]);
  });
  it('refuse un chemin qui sort de l’archive', async () => {
    const fichiers = await lireZip(zipStocke('../secret.bin', abc));
    expect(fichiers).toHaveLength(0);
  });
});
