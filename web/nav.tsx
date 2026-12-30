// Grille de systèmes : logos, préfiltres, 6 colonnes.
import { adresseMediaSociete, adresseMediaSysteme, DUMPS, LANGUES_FILTRE, nb, pluriel } from './api';
import { GroupeConnecte, Icone } from './composants';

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
    <div class="prefiltres">
      <GroupeConnecte
        nom="Catégories"
        valeur={categorie}
        options={[['', 'Toutes'], ...categories.map((c) => [c, CATEGORIES[c] ?? c] as [string, string])]}
        changer={(c) => changer({ categorie: c })}
      />
      {fabricants.length > 0 && (
        <div class="groupe-connecte fabricants" role="radiogroup" aria-label="Fabricants">
          <button type="button" role="radio" aria-checked={!fabricant} aria-pressed={!fabricant} onClick={() => changer({ fabricant: '' })}>
            {!fabricant && <Icone nom="check" taille={18} />}
            <span>Tous les fabricants</span>
          </button>
          {fabricants.map((f) => {
            const choisi = fabricant === f.id;
            return (
              <button key={f.id} type="button" role="radio" aria-checked={choisi} aria-pressed={choisi} onClick={() => changer({ fabricant: choisi ? '' : f.id })}>
                {choisi && <Icone nom="check" taille={18} />}
                {f.logo ? <img src={adresseMediaSociete(f.logo)} alt="" /> : null}
                <span>{f.nom}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function FiltresDump({
  dump, langue, changer,
}: { dump: string; langue: string; changer: (c: { dump?: string; langue?: string }) => void }) {
  return (
    <div class="prefiltres">
      <GroupeConnecte nom="Type de dump" valeur={dump} options={DUMPS} changer={(dump) => changer({ dump })} />
      <GroupeConnecte nom="Langues" valeur={langue} options={LANGUES_FILTRE} changer={(langue) => changer({ langue })} />
    </div>
  );
}

export function logoSysteme(s: { logo?: number | null; logo_systeme?: boolean }) {
  if (!s.logo) return null;
  return s.logo_systeme ? adresseMediaSysteme(s.logo) : adresseMediaSociete(s.logo);
}

export function GrilleSystemes({
  systemes, valeur, changer, tous,
}: {
  systemes: any[];
  valeur: string;
  changer: (id: string) => void;
  tous?: string;
}) {
  return (
    <ul class="grille-nav">
      {tous != null && (
        <li>
          <button type="button" class={!valeur ? 'choisi' : ''} onClick={() => changer('')}>
            <strong>{tous}</strong>
            <small>{pluriel(systemes.length, 'système')}</small>
          </button>
        </li>
      )}
      {systemes.map((s) => (
        <li key={s.id}>
          <button type="button" class={valeur === s.id ? 'choisi' : ''} onClick={() => changer(valeur === s.id ? '' : s.id)}>
            {logoSysteme(s) ? <img src={logoSysteme(s)!} alt="" /> : null}
            <strong>{s.nom}</strong>
            <small>{[s.fabricant, s.annee].filter(Boolean).join(' · ') || s.categorie}</small>
            <span class={s.jeux ? 'badge plein' : 'badge'}>{s.jeux ? `${nb(s.jeux)} jeu${s.jeux > 1 ? 'x' : ''}` : 'vide'}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
