// Lecture ZIP bornée : stored et deflate. Pas de chemins hors archive.

const u16 = (v: DataView, o: number) => v.getUint16(o, true);
const u32 = (v: DataView, o: number) => v.getUint32(o, true);

async function gonfler(src: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const flux = new Blob([src.slice()]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(flux).arrayBuffer());
}

function nomSur(n: string) {
  const p = n.replace(/\\/g, '/');
  if (!p || p.startsWith('/') || p.includes('..') || p.includes('\0')) return '';
  return p;
}

export interface EntreeZip {
  nom: string;
  data: Uint8Array;
}

/** Extrait les fichiers d’un ZIP. Ignore les dossiers. Refuse les archives trop grosses. */
export async function lireZip(buf: ArrayBuffer, maxFichiers = 400, maxOctets = 512 * 1024 ** 2): Promise<EntreeZip[]> {
  const v = new DataView(buf);
  const o = new Uint8Array(buf);
  let eocd = -1;
  for (let i = o.length - 22; i >= 0 && i >= o.length - 22 - 65535; i--) {
    if (u32(v, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Archive ZIP illisible.');
  const n = u16(v, eocd + 10);
  let cd = u32(v, eocd + 16);
  if (n > maxFichiers) throw new Error(`Trop de fichiers dans l’archive (${n}).`);
  const out: EntreeZip[] = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    if (u32(v, cd) !== 0x02014b50) throw new Error('Archive ZIP illisible.');
    const methode = u16(v, cd + 10);
    const comp = u32(v, cd + 20);
    const brut = u32(v, cd + 24);
    const nomL = u16(v, cd + 28);
    const extraL = u16(v, cd + 30);
    const commL = u16(v, cd + 32);
    const local = u32(v, cd + 42);
    const nom = nomSur(new TextDecoder().decode(o.subarray(cd + 46, cd + 46 + nomL)));
    cd += 46 + nomL + extraL + commL;
    if (!nom || nom.endsWith('/')) continue;
    if (u32(v, local) !== 0x04034b50) throw new Error('Archive ZIP illisible.');
    const nL = u16(v, local + 26);
    const eL = u16(v, local + 28);
    const debut = local + 30 + nL + eL;
    const slice = o.subarray(debut, debut + comp);
    let data: Uint8Array;
    if (methode === 0) data = slice;
    else if (methode === 8) data = await gonfler(slice);
    else throw new Error(`Compression ZIP non gérée (${methode}).`);
    if (data.length !== brut) throw new Error('Fichier ZIP tronqué.');
    total += data.length;
    if (total > maxOctets) throw new Error('Archive trop grosse une fois ouverte.');
    out.push({ nom: nom.split('/').pop() || nom, data });
  }
  return out;
}

export const estZip = (nom: string, debut?: Uint8Array) =>
  /\.zip$/i.test(nom) || (!!debut && debut[0] === 0x50 && debut[1] === 0x4b && debut[2] === 0x03 && debut[3] === 0x04);
