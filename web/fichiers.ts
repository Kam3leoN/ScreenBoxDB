// Envoi des médias vers le stockage, et téléchargement de toute la base.
import { A_RECHARGER, api, ErreurAppel, octets, verifie } from './api';

const MIMES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf',
};
export const ACCEPTES = Object.values(MIMES).join(',');

/** Format réel, lu dans les premiers octets (le serveur refait ce contrôle). */
function format(o: Uint8Array): string | null {
  const t = String.fromCharCode(...o.slice(0, 16));
  if (t.startsWith('\x89PNG')) return 'png';
  if (t.startsWith('\xff\xd8\xff')) return 'jpg';
  if (t.startsWith('RIFF') && t.slice(8, 12) === 'WEBP') return 'webp';
  if (t.startsWith('GIF8')) return 'gif';
  if (t.slice(4, 8) === 'ftyp') return 'mp4';
  if (t.startsWith('\x1a\x45\xdf\xa3')) return 'webm';
  if (t.startsWith('%PDF-')) return 'pdf';
  return null;
}

export async function envoyerMedia(jeu: number, fichier: File, type: string, region: string, avance: (part: number) => void) {
  const contenu = new Uint8Array(await fichier.arrayBuffer());
  const f = format(contenu);
  if (!f) throw new Error(`« ${fichier.name} » : ce format n’est pas accepté.`);
  const vrai = f === 'pdf' ? 'manuel' : f === 'mp4' || f === 'webm' ? 'video-normalized' : type;
  const sha1 = [...new Uint8Array(await crypto.subtle.digest('SHA-1', contenu))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const { medias } = await api('POST', `jeux/${jeu}/medias`, {
    medias: [{ type: vrai, region, sha1, format: f, taille: contenu.length }],
  });
  const m = medias[0];
  if (m.etat === 'a_envoyer') {
    await new Promise<void>((ok, non) => {
      const x = new XMLHttpRequest();
      x.open(m.methode, m.url);
      for (const [k, v] of Object.entries(m.entetes)) x.setRequestHeader(k, v as string);
      x.upload.onprogress = (e) => e.lengthComputable && avance(e.loaded / e.total);
      x.onload = () => (x.status < 300 ? ok() : non(new Error(`Le stockage a refusé « ${fichier.name} » (${x.status}).`)));
      x.onerror = () => non(new Error('Envoi interrompu. Vérifiez votre réseau.'));
      x.send(contenu);
    });
    const fin = await api('POST', 'medias/fin', { jeu, medias: [sha1] });
    const rate = fin.medias.find((y: any) => y.etat !== 'present');
    if (rate) throw new Error(`« ${fichier.name} » : ${rate.erreur}`);
  }
}

// ---------------------------------------------------------------- enregistrer sur l'appareil

interface Pont {
  debut(nom: string, mime: string): string;
  morceau(base64: string): boolean;
  fin(): boolean;
}
declare global {
  interface Window {
    ScreenBoxAndroid?: Pont;
    showDirectoryPicker?: (o: unknown) => Promise<any>;
  }
}

/** Dans l'application Android, le fichier passe par un pont ; ailleurs, par un lien. */
export async function enregistrer(blob: Blob, nom: string) {
  const pont = window.ScreenBoxAndroid;
  if (pont) {
    const erreur = pont.debut(nom, blob.type || 'application/octet-stream');
    if (erreur) throw new Error(erreur);
    const PAS = 768 * 1024;
    for (let i = 0; i < blob.size; i += PAS) {
      const o = new Uint8Array(await blob.slice(i, i + PAS).arrayBuffer());
      let t = '';
      for (let j = 0; j < o.length; j += 8192) t += String.fromCharCode(...o.subarray(j, j + 8192));
      if (!pont.morceau(btoa(t))) throw new Error('Écriture impossible sur l’appareil.');
    }
    if (!pont.fin()) throw new Error('Écriture impossible sur l’appareil.');
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

export const dateFichier = () => new Date().toISOString().slice(0, 10);

/** Toutes les fiches, au format que l'import sait relire. */
export async function toutesLesFiches(avance: (n: number) => void): Promise<Blob> {
  const tout = { format: 'screenbox-db/1', date: new Date().toISOString(), systemes: [] as unknown[], fiches: [] as unknown[] };
  let curseur = '';
  do {
    const p = await api('GET', `export?curseur=${curseur}`);
    tout.systemes.push(...p.systemes);
    tout.fiches.push(...p.fiches);
    curseur = p.suivant ?? '';
    avance(tout.fiches.length);
  } while (curseur);
  return new Blob([JSON.stringify(tout, null, 1)], { type: 'application/json' });
}

export async function toutLeCsv(): Promise<Blob> {
  const morceaux: string[] = [];
  let curseur = '';
  do {
    const r = await demander(`/api2/export?format=csv&curseur=${curseur}`);
    const t = await r.text();
    morceaux.push(morceaux.length ? t.slice(t.indexOf('\r\n') + 2) : t);
    curseur = r.headers.get('X-Curseur-Suivant') ?? '';
  } while (curseur);
  return new Blob(['\ufeff', ...morceaux], { type: 'text/csv' });
}

/** Attend et recommence quand le serveur demande de ralentir ; s'arrête net si le mois est plein. */
async function demander(url: string): Promise<Response> {
  for (let essai = 0; ; essai++) {
    const r = await fetch(url).catch(() => null);
    if (r?.ok) return r;
    if (r && verifie(r)) throw new ErreurAppel(A_RECHARGER, r.status, 'VERCEL');
    const j = await r?.json().catch(() => null);
    if (essai >= 4 || (r && j?.code !== 'SBDB-RYTHME' && r.status !== 503))
      throw new ErreurAppel(j?.header?.error || 'Téléchargement interrompu.', r?.status ?? 0, j?.code);
    await new Promise((ok) => setTimeout(ok, Number(r?.headers.get('Retry-After') || 3) * 1000));
  }
}

export interface MediaDistant {
  url: string;
  fichier: string;
  size: string;
}
export async function manifeste(): Promise<{ medias: MediaDistant[]; octets: number }> {
  const medias: MediaDistant[] = [];
  let curseur = '';
  let total = 0;
  do {
    const { response } = await (await demander(`/api2/manifest?curseur=${curseur}`)).json();
    medias.push(...response.medias);
    total = response.total.octets;
    curseur = response.suivant ?? '';
  } while (curseur);
  return { medias, octets: total };
}

export interface Avance {
  fait: number;
  total: number;
  texte: string;
}

/** Dossier choisi (Chrome sous Windows, avec reprise) ou archives ZIP de 200 Mo au plus. */
export async function toutTelecharger(medias: MediaDistant[], dossier: any, avance: (a: Avance) => void, arret: AbortSignal) {
  const fiches = await toutesLesFiches(() => undefined);
  let fait = 0;
  let recu = 0;
  const dire = () => avance({ fait, total: medias.length, texte: `${fait} sur ${medias.length} médias · ${octets(recu)}` });
  dire();

  if (dossier) {
    const poser = async (chemin: string, contenu: Blob) => {
      const parts = chemin.split('/');
      const nom = parts.pop()!;
      let d = dossier;
      for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
      const f = await d.getFileHandle(nom, { create: true });
      const flux = await f.createWritable();
      await flux.write(contenu);
      await flux.close();
    };
    const present = async (m: MediaDistant) => {
      try {
        const parts = m.fichier.split('/');
        const nom = parts.pop()!;
        let d = await dossier.getDirectoryHandle('medias');
        for (const p of parts) d = await d.getDirectoryHandle(p);
        return (await (await d.getFileHandle(nom)).getFile()).size === Number(m.size);
      } catch {
        return false;
      }
    };
    await poser(`fiches-${dateFichier()}.json`, fiches);
    const file = [...medias];
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let m = file.shift(); m && !arret.aborted; m = file.shift()) {
          if (!(await present(m))) {
            const b = await (await demander(new URL(m.url).pathname + new URL(m.url).search)).blob();
            await poser('medias/' + m.fichier, b);
            recu += b.size;
          }
          fait++;
          dire();
        }
      }),
    );
    return;
  }

  let zip = new Zip();
  let tome = 1;
  await zip.ajouter(`fiches-${dateFichier()}.json`, fiches);
  const livrer = async () => {
    await enregistrer(zip.finir(), `screenbox-db-${dateFichier()}-${tome++}.zip`);
    zip = new Zip();
  };
  for (const m of medias) {
    if (arret.aborted) return;
    if (zip.taille + Number(m.size) > 200e6 && zip.nombre) await livrer();
    const b = await (await demander(new URL(m.url).pathname + new URL(m.url).search)).blob();
    await zip.ajouter('medias/' + m.fichier, b);
    recu += b.size;
    fait++;
    dire();
  }
  if (zip.nombre) await livrer();
}

/** Archive ZIP sans compression : les médias le sont déjà. */
export class Zip {
  private morceaux: BlobPart[] = [];
  private index: Uint8Array<ArrayBuffer>[] = [];
  taille = 0;
  nombre = 0;
  private static table = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  async ajouter(nom: string, blob: Blob) {
    const o = new Uint8Array(await blob.arrayBuffer());
    let c = 0xffffffff;
    for (let i = 0; i < o.length; i++) c = Zip.table[(c ^ o[i]!) & 255]! ^ (c >>> 8);
    c = (c ^ 0xffffffff) >>> 0;
    const n = new TextEncoder().encode(nom);
    const d = new Date();
    const heure = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const jour = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const commun = (v: DataView, p: number) => {
      v.setUint16(p, 20, true);
      v.setUint16(p + 2, 0x800, true); // noms en UTF-8
      v.setUint16(p + 6, heure, true);
      v.setUint16(p + 8, jour, true);
      v.setUint32(p + 10, c, true);
      v.setUint32(p + 14, o.length, true);
      v.setUint32(p + 18, o.length, true);
      v.setUint16(p + 22, n.length, true);
    };
    const local = new Uint8Array(30 + n.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    commun(lv, 4);
    local.set(n, 30);
    const central = new Uint8Array(46 + n.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    commun(cv, 6);
    cv.setUint32(42, this.taille, true);
    central.set(n, 46);
    this.index.push(central);
    this.morceaux.push(local, blob);
    this.taille += local.length + o.length;
    this.nombre++;
  }
  finir(): Blob {
    const t = this.index.reduce((a, x) => a + x.length, 0);
    const fin = new Uint8Array(22);
    const v = new DataView(fin.buffer);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, this.nombre, true);
    v.setUint16(10, this.nombre, true);
    v.setUint32(12, t, true);
    v.setUint32(16, this.taille, true);
    return new Blob([...this.morceaux, ...this.index, fin], { type: 'application/zip' });
  }
}
