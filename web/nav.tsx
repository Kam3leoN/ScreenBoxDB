// Filtres partagés : catégories, fabricants, dumps, langues, et grille de systèmes.
import { adresseMediaSociete, adresseMediaSysteme, DUMPS, LANGUES_FILTRE, pluriel } from './api';
import { PucesK3 } from './k3';
import { libelleSysteme } from './systemes-choix';

export const CATEGORIES: Record<string, string> = {
  console: 'Consoles',
  portable: 'Portables',
  handheld: 'Portables',
  arcade: 'Arcade',
  computer: 'Ordinateurs',
  ordinateur: 'Ordinateurs',
  accessory: 'Accessoires',
  engine: 'Moteurs',
  port: 'Ports',
  pinball: 'Flippers',
  virtual: 'Virtuels',
};

export function Prefitres({
  categories, fabricants, categorie, fabricant, changer,
}: {
  categories: string[];
  fabricants: { id: string; nom: string; logo?: number | null }[];
  categorie: string;
  fabricant: string;
  changer: (c: { categorie?: string; fabricant?: string }) => void;
}) {
  return (
    <div class="filtres">
      <PucesK3
        nom="Catégories"
        defile
        valeur={categorie}
        changer={(c) => changer({ categorie: c })}
        options={[{ valeur: '', texte: 'Toutes les catégories' }, ...categories.map((c) => ({ valeur: c, texte: CATEGORIES[c] ?? c }))]}
      />
      {fabricants.length > 0 && (
        <PucesK3
          nom="Fabricants"
          defile
          valeur={fabricant}
          changer={(f) => changer({ fabricant: f })}
          options={[
            { valeur: '', texte: 'Tous les fabricants' },
            ...fabricants.map((f) => ({ valeur: f.id, texte: f.nom, image: f.logo ? adresseMediaSociete(f.logo) : undefined })),
          ]}
        />
      )}
    </div>
  );
}

export function FiltresDump({
  dump, langue, changer,
}: { dump: string; langue: string; changer: (c: { dump?: string; langue?: string }) => void }) {
  return (
    <div class="filtres">
      <PucesK3 nom="Type de dump" defile valeur={dump} changer={(dump) => changer({ dump })} options={DUMPS.map(([valeur, texte]) => ({ valeur, texte }))} />
      <PucesK3 nom="Langues" defile valeur={langue} changer={(langue) => changer({ langue })} options={LANGUES_FILTRE.map(([valeur, texte]) => ({ valeur, texte }))} />
    </div>
  );
}

export function logoSysteme(s: { logo?: number | null; logo_systeme?: boolean }) {
  if (!s.logo) return null;
  return s.logo_systeme ? adresseMediaSysteme(s.logo) : adresseMediaSociete(s.logo);
}

export type CompteSysteme = 'jeux' | 'roms';

const nombreCompte = (s: { jeux?: number; roms?: number }, compte: CompteSysteme) =>
  compte === 'roms' ? (s.roms ?? 0) : (s.jeux ?? 0);

const libelleCompte = (n: number, compte: CompteSysteme) =>
  compte === 'roms' ? pluriel(n, 'ROM', 'ROMs') : pluriel(n, 'jeu', 'jeux');

/** Carte d'un système : logo, nom, fabricant et année, nombre de jeux ou de ROM. */
export function CarteSysteme({ s, choisi, compte = 'jeux' }: { s: any; choisi?: boolean; compte?: CompteSysteme }) {
  const logo = logoSysteme(s);
  const n = nombreCompte(s, compte);
  return (
    <k3-card variant="filled" class={`carte-systeme${choisi ? ' choisi' : ''}`}>
      <span class="carte-logo" aria-hidden="true">{logo ? <img src={logo} alt="" loading="lazy" decoding="async" /> : null}</span>
      <span slot="headline">{s.nom}</span>
      <span slot="subhead">{[s.fabricant, s.annee].filter(Boolean).join(' · ') || s.categorie}</span>
      <span class={n ? 'compteur plein' : 'compteur'}>{n ? libelleCompte(n, compte) : 'vide'}</span>
    </k3-card>
  );
}

/** Systèmes à choisir comme filtre ; un second clic retire le filtre. Un système choisi masque la grille. */
export function GrilleSystemes({
  systemes, valeur, changer, tous, compte = 'jeux',
}: {
  systemes: any[];
  valeur: string;
  changer: (id: string) => void;
  tous?: string;
  compte?: CompteSysteme;
}) {
  const montres = valeur ? systemes.filter((s) => s.id === valeur) : systemes;
  const total = systemes.reduce((n, s) => n + nombreCompte(s, compte), 0);
  return (
    <ul class="grille-cartes filtre-systemes k3-layout-grid k3-scroll k3-scroll--x" aria-label="Filtrer par système">
      {tous != null && (
        <li>
          <button type="button" class="lien-carte" aria-pressed={!valeur} onClick={() => changer('')}>
            <k3-card variant="filled" class={`carte-systeme${!valeur ? ' choisi' : ''}`}>
              <span slot="headline">{tous}</span>
              <span slot="subhead">{pluriel(systemes.length, 'système')}</span>
              <span class="compteur plein">{libelleCompte(total, compte)}</span>
            </k3-card>
          </button>
        </li>
      )}
      {montres.map((s) => (
        <li key={s.id}>
          <button type="button" class="lien-carte" aria-pressed={valeur === s.id} onClick={() => changer(valeur === s.id ? '' : s.id)}>
            <CarteSysteme s={{ ...s, nom: libelleSysteme(s, systemes) }} choisi={valeur === s.id} compte={compte} />
          </button>
        </li>
      ))}
    </ul>
  );
}
