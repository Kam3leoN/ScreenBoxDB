// Dépôt ZIP / dossier : empreintes locales, envoi des métadonnées seulement.
import { useRef, useState } from 'preact/hooks';
import { api } from './api';
import { annoncer, Bouton, Choix, Dialogue, Icone, signaler } from './composants';
import { empreinteFichier, empreinteOctets } from './empreintes';
import { prendreFichiers } from './fichiers-champ';
import { dossierDeChemin, libelleSysteme, systemeDepuisDossier, trierSystemes, type SystemeChoix } from './systemes-choix';
import { estZip, lireZip } from './zip';

const JUNK = /\.(txt|nfo|diz|url|html?|xml|jpe?g|png|gif|webp|pdf|md5|sfv|dat)$/i;
const MAX = 2 * 1024 ** 3;

type Pret = { nom: string; taille: number; crc: string; md5: string; sha1: string };
type FichierDepot = File & { dossierDepot?: string };

async function fichiersDeListe(list: FileList | File[]) {
  return [...list].filter((f) => f.size > 0 && !JUNK.test(f.name));
}

async function lireEntree(e: FileSystemEntry, out: File[], racine?: string) {
  if (e.isFile) {
    const f = await new Promise<File>((ok, ko) => (e as FileSystemFileEntry).file(ok, ko));
    if (f.size && !JUNK.test(f.name)) {
      if (racine) (f as FichierDepot).dossierDepot = racine;
      out.push(f);
    }
  } else if (e.isDirectory) {
    const lecteur = (e as FileSystemDirectoryEntry).createReader();
    const nom = racine ?? e.name;
    for (;;) {
      const lot = await new Promise<FileSystemEntry[]>((ok, ko) => lecteur.readEntries(ok, ko));
      if (!lot.length) break;
      for (const x of lot) await lireEntree(x, out, nom);
    }
  }
}

export async function fichiersDuDepot(dt: DataTransfer) {
  const items = [...(dt.items ?? [])];
  if (items.some((i) => i.webkitGetAsEntry?.())) {
    const out: File[] = [];
    for (const i of items) {
      const e = i.webkitGetAsEntry?.();
      if (e) await lireEntree(e, out);
    }
    return out;
  }
  return fichiersDeListe(dt.files);
}

function dossierDesFichiers(fichiers: File[]) {
  for (const f of fichiers) {
    const d = (f as FichierDepot).dossierDepot || dossierDeChemin(f.webkitRelativePath || '');
    if (d && d !== f.name) return d;
  }
  return '';
}

async function empreintesDe(fichiers: File[], avance: (t: string) => void): Promise<Pret[]> {
  const out: Pret[] = [];
  for (const f of fichiers) {
    if (f.size > MAX) throw new Error(`« ${f.name} » dépasse 2 Go.`);
    avance(f.name);
    const debut = new Uint8Array(await f.slice(0, 4).arrayBuffer());
    if (estZip(f.name, debut)) {
      const inner = await lireZip(await f.arrayBuffer());
      const roms = inner.filter((x) => !JUNK.test(x.nom) && !estZip(x.nom));
      const cibles = roms.length ? roms : [{ nom: f.name, data: new Uint8Array(await f.arrayBuffer()) }];
      for (const r of cibles) {
        const e = await empreinteOctets(r.data);
        out.push({ nom: r.nom, ...e });
      }
    } else {
      const e = await empreinteFichier(f);
      out.push({ nom: f.name, ...e });
    }
  }
  return out;
}

export function ImportRoms({
  systeme, systemes, fermer, fini,
}: {
  systeme: string;
  systemes: SystemeChoix[];
  fermer: () => void;
  fini: () => void;
}) {
  const zip = useRef<HTMLInputElement>(null);
  const dossier = useRef<HTMLInputElement>(null);
  const [sys, poserSys] = useState(systeme);
  const [etat, poserEtat] = useState('');
  const [occupe, attendre] = useState(false);
  const tries = trierSystemes(systemes.filter((s) => s.id));

  const lancer = async (fichiers: File[]) => {
    const choisi = sys || systemeDepuisDossier(dossierDesFichiers(fichiers), tries);
    if (choisi && choisi !== sys) poserSys(choisi);
    if (!choisi) {
      signaler(new Error('Choisissez d’abord un système.'));
      return;
    }
    if (!fichiers.length) {
      signaler(new Error('Aucun fichier de jeu dans ce dépôt.'));
      return;
    }
    attendre(true);
    try {
      const prets = await empreintesDe(fichiers, (n) => poserEtat('Empreinte : ' + n));
      let crees = 0, ignores = 0;
      for (let i = 0; i < prets.length; i += 40) {
        poserEtat(`Envoi ${Math.min(i + 40, prets.length)} / ${prets.length}`);
        const r = await api('POST', 'roms/lot', { systeme: choisi, fichiers: prets.slice(i, i + 40) });
        crees += r.crees;
        ignores += r.ignores;
      }
      annoncer(`${crees} fiche${crees > 1 ? 's' : ''} ajoutée${crees > 1 ? 's' : ''}${ignores ? `, ${ignores} déjà connue${ignores > 1 ? 's' : ''}` : ''}.`);
      fini();
      fermer();
    } catch (e) {
      signaler(e);
    }
    attendre(false);
    poserEtat('');
  };

  return (
    <Dialogue titre="Ajouter des jeux depuis vos fichiers" fermer={fermer} large>
      <p class="doux">Les fichiers restent sur cet appareil. Seuls le nom, la taille, le CRC, le MD5 et le SHA-1 partent vers la base.</p>
      <Choix
        nom="Système"
        valeur={sys}
        changer={poserSys}
        options={[['', 'Choisir un système'], ...tries.map((s) => [s.id, libelleSysteme(s, tries)] as [string, string])]}
        disabled={occupe}
      />
      <div
        class={`depot ${occupe ? 'occupe' : ''}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!occupe) void fichiersDuDepot(e.dataTransfer!).then(lancer);
        }}
      >
        <Icone nom="folder_zip" taille={32} />
        <p>Déposez un ZIP, des fichiers ou un dossier.</p>
        <div class="rangee">
          <Bouton icone="upload" disabled={occupe} onClick={() => zip.current?.click()}>Fichiers ou ZIP</Bouton>
          <Bouton icone="folder_zip" disabled={occupe} onClick={() => dossier.current?.click()}>Dossier</Bouton>
        </div>
        {etat && <p role="status">{etat}</p>}
      </div>
      <input ref={zip} type="file" multiple hidden onChange={(e) => {
        const f = prendreFichiers(e.currentTarget);
        if (f.length) void lancer(f);
      }} />
      <input ref={(el) => { dossier.current = el; if (el) { el.setAttribute('webkitdirectory', ''); el.setAttribute('directory', ''); } }} type="file" multiple hidden onChange={(e) => {
        const f = prendreFichiers(e.currentTarget);
        if (f.length) void lancer(f);
      }} />
    </Dialogue>
  );
}
