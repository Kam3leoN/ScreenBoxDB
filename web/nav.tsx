// Filtres partagés : catégories, fabricants, dumps, langues, et grille de systèmes.
import { adresseMediaSociete, adresseMediaSysteme, DUMPS, LANGUES_FILTRE, nb, pluriel } from './api';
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

/** Carte d'un système : logo, nom, fabricant et année, nombre de jeux. */
export function CarteSysteme({ s, choisi }: { s: any; choisi?: boolean }) {
  const logo = logoSysteme(s);
  return (
    <k3-card variant="filled" class={`carte-systeme${choisi ? ' choisi' : ''}`}>
      <span class="carte-logo" aria-hidden="true">{logo ? <img src={logo} alt="" loading="lazy" decoding="async" /> : null}</span>
      <span slot="headline">{s.nom}</span>
      <span slot="subhead">{[s.fabricant, s.annee].filter(Boolean).join(' · ') || s.categorie}</span>
      <span class={s.jeux ? 'compteur plein' : 'compteur'}>{s.jeux ? pluriel(s.jeux, 'jeu', 'jeux') : 'vide'}</span>
    </k3-card>
  );
}

/** Systèmes à choisir comme filtre ; un second clic retire le filtre. */
export function GrilleSystemes({
  systemes, valeur, changer, tous,
}: {
  systemes: any[];
  valeur: string;
  changer: (id: string) => void;
  tous?: string;
}) {
  return (
    <ul class="grille-cartes filtre-systemes k3-layout-grid k3-scroll k3-scroll--x" aria-label="Filtrer par système">
      {tous != null && (
        <li>
          <button type="button" class="lien-carte" aria-pressed={!valeur} onClick={() => changer('')}>
            <k3-card variant="filled" class={`carte-systeme${!valeur ? ' choisi' : ''}`}>
              <span slot="headline">{tous}</span>
              <span slot="subhead">{pluriel(systemes.length, 'système')}</span>
              <span class="compteur plein">{nb(systemes.reduce((n, s) => n + (s.jeux ?? 0), 0))} jeux</span>
            </k3-card>
          </button>
        </li>
      )}
      {systemes.map((s) => (
        <li key={s.id}>
          <button type="button" class="lien-carte" aria-pressed={valeur === s.id} onClick={() => changer(valeur === s.id ? '' : s.id)}>
            <CarteSysteme s={{ ...s, nom: libelleSysteme(s, systemes) }} choisi={valeur === s.id} />
          </button>
        </li>
      ))}
    </ul>
  );
}
