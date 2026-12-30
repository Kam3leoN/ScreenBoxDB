// Empreintes CRC-32, MD5 et SHA-1, calculées dans le navigateur. Aucun fichier n’est envoyé.

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

const hex = (n: number, w: number) => (n >>> 0).toString(16).padStart(w, '0');

function rotl(x: number, n: number) {
  return (x << n) | (x >>> (32 - n));
}

class Md5 {
  private h = new Uint32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]);
  private buf = new Uint8Array(64);
  private len = 0;
  private n = 0;
  update(p: Uint8Array) {
    this.len += p.length;
    let i = 0;
    if (this.n) {
      const t = Math.min(64 - this.n, p.length);
      this.buf.set(p.subarray(0, t), this.n);
      this.n += t;
      i = t;
      if (this.n === 64) {
        this.bloc(this.buf);
        this.n = 0;
      }
    }
    for (; i + 64 <= p.length; i += 64) this.bloc(p.subarray(i, i + 64));
    if (i < p.length) {
      this.buf.set(p.subarray(i), 0);
      this.n = p.length - i;
    }
  }
  digest() {
    const bits = this.len * 8;
    const fin = new Uint8Array(this.n < 56 ? 64 : 128);
    fin.set(this.buf.subarray(0, this.n));
    fin[this.n] = 0x80;
    const v = new DataView(fin.buffer);
    v.setUint32(fin.length - 8, bits >>> 0, true);
    v.setUint32(fin.length - 4, Math.floor(bits / 0x1_0000_0000), true);
    this.bloc(fin.subarray(0, 64));
    if (fin.length === 128) this.bloc(fin.subarray(64));
    return [...this.h].map((x) => hex(x, 8).match(/../g)!.reverse().join('')).join('');
  }
  private bloc(p: Uint8Array) {
    const w = new Uint32Array(16);
    const v = new DataView(p.buffer, p.byteOffset, 64);
    for (let i = 0; i < 16; i++) w[i] = v.getUint32(i * 4, true);
    let a = this.h[0]!, b = this.h[1]!, c = this.h[2]!, d = this.h[3]!;
    const f = (i: number, x: number, y: number, z: number) => {
      if (i < 16) return { f: (x & y) | (~x & z), g: i };
      if (i < 32) return { f: (x & z) | (y & ~z), g: (5 * i + 1) % 16 };
      if (i < 48) return { f: x ^ y ^ z, g: (3 * i + 5) % 16 };
      return { f: y ^ (x | ~z), g: (7 * i) % 16 };
    };
    const k = [
      0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501, 0x698098d8, 0x8b44f7af, 0xffff5bb1,
      0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821, 0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453,
      0xd8a1e681, 0xe7d3fbc8, 0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a, 0xfffa3942,
      0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70, 0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05,
      0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665, 0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d,
      0x85845dd1, 0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
    ];
    const s = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (let i = 0; i < 64; i++) {
      const { f: ff, g } = f(i, b, c, d);
      const t = (a + ff + k[i]! + w[g]!) >>> 0;
      a = d;
      d = c;
      c = b;
      b = (b + rotl(t, s[(i >> 4) * 4 + (i % 4)]!)) >>> 0;
    }
    this.h[0] = (this.h[0]! + a) >>> 0;
    this.h[1] = (this.h[1]! + b) >>> 0;
    this.h[2] = (this.h[2]! + c) >>> 0;
    this.h[3] = (this.h[3]! + d) >>> 0;
  }
}

class Sha1 {
  private h = new Uint32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]);
  private buf = new Uint8Array(64);
  private len = 0;
  private n = 0;
  update(p: Uint8Array) {
    this.len += p.length;
    let i = 0;
    if (this.n) {
      const t = Math.min(64 - this.n, p.length);
      this.buf.set(p.subarray(0, t), this.n);
      this.n += t;
      i = t;
      if (this.n === 64) {
        this.bloc(this.buf);
        this.n = 0;
      }
    }
    for (; i + 64 <= p.length; i += 64) this.bloc(p.subarray(i, i + 64));
    if (i < p.length) {
      this.buf.set(p.subarray(i), 0);
      this.n = p.length - i;
    }
  }
  digest() {
    const bits = this.len * 8;
    const fin = new Uint8Array(this.n < 56 ? 64 : 128);
    fin.set(this.buf.subarray(0, this.n));
    fin[this.n] = 0x80;
    const v = new DataView(fin.buffer);
    v.setUint32(fin.length - 8, Math.floor(bits / 0x1_0000_0000));
    v.setUint32(fin.length - 4, bits >>> 0);
    this.bloc(fin.subarray(0, 64));
    if (fin.length === 128) this.bloc(fin.subarray(64));
    return [...this.h].map((x) => hex(x, 8)).join('');
  }
  private bloc(p: Uint8Array) {
    const w = new Uint32Array(80);
    const v = new DataView(p.buffer, p.byteOffset, 64);
    for (let i = 0; i < 16; i++) w[i] = v.getUint32(i * 4);
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3]! ^ w[i - 8]! ^ w[i - 14]! ^ w[i - 16]!, 1) >>> 0;
    let a = this.h[0]!, b = this.h[1]!, c = this.h[2]!, d = this.h[3]!, e = this.h[4]!;
    for (let i = 0; i < 80; i++) {
      const f = i < 20 ? (b & c) | (~b & d) : i < 40 ? b ^ c ^ d : i < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
      const k = i < 20 ? 0x5a827999 : i < 40 ? 0x6ed9eba1 : i < 60 ? 0x8f1bbcdc : 0xca62c1d6;
      const t = (rotl(a, 5) + f + e + k + w[i]!) >>> 0;
      e = d;
      d = c;
      c = rotl(b, 30) >>> 0;
      b = a;
      a = t;
    }
    this.h[0] = (this.h[0]! + a) >>> 0;
    this.h[1] = (this.h[1]! + b) >>> 0;
    this.h[2] = (this.h[2]! + c) >>> 0;
    this.h[3] = (this.h[3]! + d) >>> 0;
    this.h[4] = (this.h[4]! + e) >>> 0;
  }
}

export interface Empreinte {
  crc: string;
  md5: string;
  sha1: string;
  taille: number;
}

/** Lit le fichier par blocs et calcule CRC-32, MD5 et SHA-1. */
export async function empreinteFichier(f: Blob, avance?: (n: number) => void): Promise<Empreinte> {
  const md5 = new Md5();
  const sha1 = new Sha1();
  let crc = 0xffffffff;
  let taille = 0;
  const lecteur = f.stream().getReader();
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    const p = value;
    taille += p.length;
    md5.update(p);
    sha1.update(p);
    for (let i = 0; i < p.length; i++) crc = CRC_TABLE[(crc ^ p[i]!) & 0xff]! ^ (crc >>> 8);
    avance?.(taille);
  }
  return { crc: hex(crc ^ 0xffffffff, 8), md5: md5.digest(), sha1: sha1.digest(), taille };
}

export async function empreinteOctets(o: Uint8Array): Promise<Empreinte> {
  return empreinteFichier(new Blob([o.slice()]));
}
