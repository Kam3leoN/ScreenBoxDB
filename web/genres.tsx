// Genres : principaux et sous-genres, noms traduits, pictogrammes, logos et fonds d'écran.
import { useState } from 'preact/hooks';
import { compte, nb, octets, pluriel, useApi } from './api';
import { Entete } from './chrome';
import { Attente, Bouton, Choix, GroupeConnecte, Panne, Vide } from './composants';
import { Ms, RechercheK3 } from './k3';
import { Resultats } from './pages';

export const LANGUES: [string, string][] = [
  ['fr', 'Français'], ['en', 'Anglais'], ['de', 'Allemand'], ['es', 'Espagnol'], ['it', 'Italien'], ['pt', 'Portugais'],
];
const TYPES: Record<string, string> = {
  pictoliste: 'Pictogramme de liste',
  'logo-monochrome': 'Logo monochrome',
  'logo-monochrome-svg': 'Logo monochrome vectoriel',
  logo: 'Logo',
  'logo-svg': 'Logo vectoriel',
  background: 'Fond d’écran',
  'background-mini': 'Fond d’écran réduit',
};
const TRIS: [string, string][] = [['', 'Ordre de classement'], ['nom', 'Nom'], ['base', 'Jeux dans la base'], ['recenses', 'Jeux recensés']];

interface MediaGenre { id: number; type: string; format: string; taille: number; sha1: string }
interface Genre {
  id: number;
  parent_id: number | null;
  parent_nom: string | null;
  principal: boolean;
  code: string;
  ordre: number;
  nom: string;
  noms: Record<string, string>;
  jeux_recenses: number | null;
  jeux: number;
  enfants: number;
  medias: MediaGenre[];
}

export const adresseMediaGenre = (id: number) => `/api2/mediaGenre.php?media=${id}`;
const media = (g: Genre, ...types: string[]) => {
  for (const t of types) {
    const m = g.medias.find((x) => x.type === t);
    if (m) return m;
  }
  return null;
};
/** Nom dans la langue choisie, le français sinon ; sans le préfixe du parent quand on est déjà chez lui. */
export function nomGenre(g: Genre, langue: string, parent?: Genre | null) {
  const n = g.noms[langue] || g.nom;
  const p = parent && (parent.noms[langue] || parent.nom);
  return p && n.startsWith(p + ' / ') ? n.slice(p.length + 3) : n;
}
const net = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Logo monochrome teinté aux couleurs du thème (masque CSS) : vectoriel pour premium et admin, PNG sinon. */
function LogoGenre({ g, class: c }: { g: Genre; class?: string }) {
  const m = media(g, ...(compte.premium ? ['logo-monochrome-svg', 'logo-svg'] : []), 'logo-monochrome', 'logo');
  if (!m) {
    const picto = media(g, 'pictoliste');
    return picto ? <img class={`picto ${c ?? ''}`} src={adresseMediaGenre(picto.id)} alt="" loading="lazy" /> : <Ms nom="category" class={c} />;
  }
  return <span class={`logo-genre ${c ?? ''}`} style={{ '--logo': `url("${adresseMediaGenre(m.id)}")` }} aria-hidden="true" />;
}

function CarteGenre({ g, langue, parent }: { g: Genre; langue: string; parent?: Genre | null }) {
  const fond = media(g, 'background-mini', 'background');
  return (
    <a class="lien-carte" href={`#/genres/${g.id}`}>
      <k3-card variant="filled" class={`carte-genre${fond ? ' avec-fond' : ''}`}>
        <span slot="media" class="genre-media">
          {fond && <img src={adresseMediaGenre(fond.id)} alt="" loading="lazy" decoding="async" />}
          <LogoGenre g={g} />
        </span>
        <span slot="headline">{nomGenre(g, langue, parent)}</span>
        <span slot="subhead">
          {g.principal ? (g.enfants ? pluriel(g.enfants, 'sous-genre') : 'Genre principal') : `Sous-genre de ${g.parent_nom ?? '—'}`}
        </span>
        <span class="genre-compteurs">
          <span class={g.jeux ? 'compteur plein' : 'compteur'}>{pluriel(g.jeux, 'jeu ici', 'jeux ici')}</span>
          {g.jeux_recenses != null && <span class="compteur" title="Jeux recensés">{pluriel(g.jeux_recenses, 'recensé', 'recensés')}</span>}
        </span>
      </k3-card>
    </a>
  );
}

const changer = (p: URLSearchParams, c: Record<string, string>) => {
  const q = new URLSearchParams(p);
  for (const [k, v] of Object.entries(c)) v ? q.set(k, v) : q.delete(k);
  location.replace('#/genres' + (q.size ? '?' + q : ''));
};

export function Genres({ p }: { p: URLSearchParams }) {
  const { donnees, erreur, recharger } = useApi('genres');
  const [texte, saisir] = useState(p.get('recherche') ?? '');
  const vue = p.get('vue') === 'tous' ? 'tous' : '';
  const langue = LANGUES.some(([l]) => l === p.get('langue')) ? p.get('langue')! : 'fr';
  const tri = TRIS.some(([t]) => t === p.get('tri')) ? p.get('tri')! : '';
  const genres: Genre[] = donnees?.genres ?? [];
  const parId = new Map(genres.map((g) => [g.id, g]));
  const cherche = net(texte.trim());
  const trouves = cherche ? genres.filter((g) => Object.values(g.noms).some((n) => net(n).includes(cherche)) || g.code.toLowerCase() === cherche) : null;
  const trier = (l: Genre[]) => {
    if (tri === 'nom') return [...l].sort((a, b) => nomGenre(a, langue).localeCompare(nomGenre(b, langue), langue));
    if (tri === 'base') return [...l].sort((a, b) => b.jeux - a.jeux || a.ordre - b.ordre);
    if (tri === 'recenses') return [...l].sort((a, b) => (b.jeux_recenses ?? 0) - (a.jeux_recenses ?? 0) || a.ordre - b.ordre);
    return l;
  };
  const principaux = trier(genres.filter((g) => g.principal));
  const avecMedias = genres.filter((g) => g.medias.length).length;
  return (
    <>
      <Entete titre="Genres" sousTitre={donnees ? `${pluriel(genres.length, 'genre')} · ${pluriel(principaux.length, 'principal', 'principaux')}` : undefined} />
      <div class="outils">
        <RechercheK3 valeur={texte} changer={(v) => { saisir(v); changer(p, { recherche: v }); }} nom="Chercher un genre, dans toutes les langues" />
        <Choix nom="Trier par" valeur={tri} changer={(v) => changer(p, { tri: v })} options={TRIS} />
      </div>
      <div class="filtres rangee">
        <GroupeConnecte nom="Affichage" valeur={vue} changer={(v) => changer(p, { vue: v })} options={[['', 'Principaux'], ['tous', 'Tous les genres']]} />
        <GroupeConnecte nom="Langue des noms" valeur={langue === 'fr' ? '' : langue} changer={(v) => changer(p, { langue: v })} options={LANGUES.map(([l]) => [l === 'fr' ? '' : l, l.toUpperCase()])} />
      </div>
      {erreur ? <Panne erreur={erreur} recharger={recharger} /> : !donnees ? <Attente /> : !genres.length ? (
        <Vide icone="category" titre="Aucun genre pour l’instant"><p>Appliquez la migration 008, puis lancez « npm run genres » pour leurs médias.</p></Vide>
      ) : trouves ? (
        !trouves.length ? <Vide icone="search_off" titre="Aucun genre trouvé"><Bouton onClick={() => { saisir(''); changer(p, { recherche: '' }); }}>Effacer la recherche</Bouton></Vide> : (
          <>
            <Resultats>{pluriel(trouves.length, 'genre trouvé', 'genres trouvés')}</Resultats>
            <ListeGenres genres={trier(trouves)} langue={langue} parId={parId} />
          </>
        )
      ) : vue === 'tous' ? (
        <>
          {!avecMedias && <MediasAbsents />}
          <div class="pile-sections">
            {principaux.map((g) => {
              const enfants = trier(genres.filter((x) => x.parent_id === g.id));
              return (
                <section key={g.id} class="section-genre" aria-labelledby={`genre-${g.id}`}>
                  <a class="tete-section" href={`#/genres/${g.id}`} id={`genre-${g.id}`}>
                    <LogoGenre g={g} class="petit" />
                    <h2 class="k3-title-large">{nomGenre(g, langue)}</h2>
                    <span class="k3-label-large doux">{pluriel(g.jeux, 'jeu ici', 'jeux ici')}</span>
                  </a>
                  {enfants.length > 0 && <ListeGenres genres={enfants} langue={langue} parId={parId} parent={g} />}
                </section>
              );
            })}
            <GenresLibres libres={donnees.libres} />
          </div>
        </>
      ) : (
        <>
          {!avecMedias && <MediasAbsents />}
          <ul class="grille-genres k3-layout-grid" aria-label="Genres principaux">
            {principaux.map((g) => <li key={g.id}><CarteGenre g={g} langue={langue} /></li>)}
          </ul>
          <GenresLibres libres={donnees.libres} />
        </>
      )}
    </>
  );
}

/** Genres écrits sur des fiches sans équivalent dans la liste : on les garde visibles et filtrables. */
function GenresLibres({ libres }: { libres?: { nom: string; jeux: number }[] }) {
  if (!libres?.length) return null;
  return (
    <section class="section-genre" aria-labelledby="genres-libres">
      <div class="tete-section fixe">
        <Ms nom="label" class="petit" />
        <div class="tete-textes">
          <h2 id="genres-libres" class="k3-title-large">Autres genres de la base</h2>
          <p class="k3-body-medium doux">Écrits sur des fiches, sans équivalent dans la liste des genres.</p>
        </div>
      </div>
      <k3-list variant="segmented" label="Autres genres de la base">
        {libres.map((g) => (
          <k3-list-item key={g.nom} href={`#/jeux?genre=${encodeURIComponent(g.nom)}`}>
            <Ms slot="leading" nom="label" />
            <span slot="headline">{g.nom}</span>
            <span slot="trailing" class="compteur plein">{pluriel(g.jeux, 'jeu', 'jeux')}</span>
          </k3-list-item>
        ))}
      </k3-list>
    </section>
  );
}

function MediasAbsents() {
  return (
    <p class="info" role="note">
      <Ms nom="info" />
      <span>Les pictogrammes, logos et fonds d’écran arrivent avec <code>npm run genres</code> (une fois la migration 008 appliquée).</span>
    </p>
  );
}

function ListeGenres({ genres, langue, parId, parent }: { genres: Genre[]; langue: string; parId: Map<number, Genre>; parent?: Genre }) {
  return (
    <k3-list variant="segmented" label={parent ? `Sous-genres de ${parent.nom}` : 'Genres'}>
      {genres.map((g) => {
        const picto = media(g, 'pictoliste');
        const autres = LANGUES.filter(([l]) => l !== langue && g.noms[l] && g.noms[l] !== nomGenre(g, langue)).map(([l]) => `${l.toUpperCase()} ${g.noms[l]}`);
        const p = g.parent_id ? parId.get(g.parent_id) : null;
        return (
          <k3-list-item key={g.id} href={`#/genres/${g.id}`} lines="two">
            <span slot="leading" class="vignette picto-cadre">
              {picto ? <img src={adresseMediaGenre(picto.id)} alt="" loading="lazy" decoding="async" /> : <LogoGenre g={g} class="petit" />}
            </span>
            <span slot="headline">{nomGenre(g, langue, parent ?? null)}{!parent && p ? <span class="doux"> · {nomGenre(p, langue)}</span> : null}</span>
            <span slot="supporting">{autres.join(' · ') || '—'}</span>
            <span slot="trailing" class="genre-compteurs fin">
              <span class={g.jeux ? 'compteur plein' : 'compteur'} title="Jeux dans la base">{nb(g.jeux)} ici</span>
              {g.jeux_recenses != null && <span class="compteur" title="Jeux recensés">{nb(g.jeux_recenses)} recensés</span>}
            </span>
          </k3-list-item>
        );
      })}
    </k3-list>
  );
}

// ---------------------------------------------------------------- fiche

export function FicheGenre({ id }: { id: string }) {
  const valide = /^\d{1,9}$/.test(id);
  const { donnees, erreur, recharger } = useApi(valide ? `genres/${id}` : null);
  const [langue, poserLangue] = useState('fr');
  if (!valide) return <Vide icone="category" titre="Genre inconnu"><Bouton genre="plein" href="#/genres">Retour aux genres</Bouton></Vide>;
  if (erreur) return <><Entete titre="Genre" retour="#/genres" /><Panne erreur={erreur} recharger={recharger} /></>;
  if (!donnees) return <><Entete titre="Genre" retour="#/genres" /><Attente /></>;
  const g: Genre = donnees.fiche;
  const sous: Genre[] = donnees.sousGenres;
  const fond = media(g, 'background');
  const parent = g.parent_id ? { id: g.parent_id, nom: g.parent_nom } : null;
  const visibles = g.medias.filter((m) => m.type !== 'background-mini');
  return (
    <>
      <Entete titre={nomGenre(g, langue)} retour={parent ? `#/genres/${parent.id}` : '#/genres'} sousTitre={parent ? `Sous-genre de ${parent.nom}` : 'Genre principal'}>
        <Bouton icone="sports_esports" href={`#/jeux?genre=${g.id}`} disabled={!g.jeux}>Voir les jeux</Bouton>
      </Entete>
      <div class="k3-layout-grid">
        <k3-card variant="filled" class={`k3-col-full heros-genre${fond ? ' avec-fond' : ''}`}>
          <span slot="media" class="genre-media grand">
            {fond && <img src={adresseMediaGenre(fond.id)} alt="" decoding="async" />}
            <LogoGenre g={g} />
          </span>
          <span slot="headline">{nomGenre(g, langue)}</span>
          <span slot="subhead">
            Code {g.code || '—'} · n° {g.id}
            {parent && <> · <a class="lien" href={`#/genres/${parent.id}`}>{parent.nom}</a></>}
          </span>
          <ul class="chiffres">
            <li><strong>{nb(g.jeux)}</strong> {g.jeux > 1 ? 'jeux dans la base' : 'jeu dans la base'}</li>
            <li><strong>{g.jeux_recenses == null ? '—' : nb(g.jeux_recenses)}</strong> {(g.jeux_recenses ?? 0) > 1 ? 'jeux recensés' : 'jeu recensé'}</li>
            {g.principal && <li><strong>{nb(sous.length)}</strong> {sous.length > 1 ? 'sous-genres' : 'sous-genre'}</li>}
            <li><strong>{nb(visibles.length)}</strong> {visibles.length > 1 ? 'médias' : 'média'}</li>
          </ul>
        </k3-card>

        <k3-card variant="filled" class="demi">
          <h2 slot="headline">Traductions</h2>
          <k3-list variant="standard" selection="single" hide-selection-indicator label="Langue d’affichage">
            {LANGUES.map(([l, nomLangue]) => (
              <k3-list-item key={l} value={l} selected={langue === l || undefined} interactive onClick={() => poserLangue(l)}>
                <span slot="leading" class="langue">{l.toUpperCase()}</span>
                <span slot="headline">{g.noms[l] || '—'}</span>
                <span slot="supporting">{nomLangue}</span>
              </k3-list-item>
            ))}
          </k3-list>
        </k3-card>

        <k3-card variant="filled" class="demi">
          <h2 slot="headline">Médias</h2>
          {!visibles.length ? (
            <p class="doux k3-body-medium">Aucun média pour l’instant : lancez <code>npm run genres</code> pour les récupérer.</p>
          ) : (
            <ul class="galerie-genre">
              {visibles.map((m) => {
                const reserve = m.format === 'svg' && !compte.premium;
                return (
                  <li key={m.id}>
                    <figure>
                      <span class={`cadre-media ${m.type}`}>
                        {reserve ? <Ms nom="lock" taille="grande" /> : m.type.startsWith('logo') ? (
                          <span class="logo-genre" style={{ '--logo': `url("${adresseMediaGenre(m.id)}")` }} />
                        ) : <img src={adresseMediaGenre(m.id)} alt={TYPES[m.type]} loading="lazy" decoding="async" />}
                      </span>
                      <figcaption>
                        <strong class="k3-title-small">{TYPES[m.type] ?? m.type}</strong>
                        <small>{reserve ? 'Réservé aux membres premium' : `${m.format.toUpperCase()} · ${octets(m.taille)}`}</small>
                      </figcaption>
                    </figure>
                    {!reserve && (
                      <a class="telecharger" href={adresseMediaGenre(m.id)} download={`genre-${g.id}-${m.type}.${m.format}`} aria-label={`Télécharger : ${TYPES[m.type] ?? m.type}`}>
                        <Ms nom="download" />
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </k3-card>

        {sous.length > 0 && (
          <section class="k3-col-full" aria-labelledby="titre-sous-genres">
            <h2 id="titre-sous-genres" class="k3-title-large titre-section">Sous-genres</h2>
            <ul class="grille-genres k3-layout-grid" aria-label="Sous-genres">
              {sous.map((x) => <li key={x.id}><CarteGenre g={x} langue={langue} parent={g} /></li>)}
            </ul>
          </section>
        )}

        {donnees.systemes.length > 0 && (
          <k3-card variant="filled" class="k3-col-full">
            <h2 slot="headline">Systèmes</h2>
            <k3-chip-set label="Systèmes de ce genre">
              {donnees.systemes.map((s: any) => (
                <k3-chip key={s.id} variant="assist" onClick={() => { location.hash = `#/jeux?genre=${g.id}&systeme=${s.id}`; }}>
                  {s.nom} · {nb(s.jeux)}
                </k3-chip>
              ))}
            </k3-chip-set>
          </k3-card>
        )}

        <k3-card variant="filled" class="k3-col-full">
          <h2 slot="headline">Jeux de ce genre dans la base</h2>
          {!donnees.jeux.length ? (
            <p class="doux k3-body-medium">Aucun jeu de la base ne porte ce genre, dans aucune langue.</p>
          ) : (
            <k3-list variant="standard" label="Jeux de ce genre">
              {donnees.jeux.map((j: any) => (
                <k3-list-item key={j.id} href={'#/jeux/' + j.id}>
                  <span slot="headline">{j.titre}</span>
                  <span slot="supporting">{[j.systeme_nom, j.annee].filter(Boolean).join(' · ')}</span>
                </k3-list-item>
              ))}
            </k3-list>
          )}
          {g.jeux > donnees.jeux.length && (
            <div slot="actions"><Bouton href={`#/jeux?genre=${g.id}`}>Les {nb(g.jeux)} jeux</Bouton></div>
          )}
        </k3-card>
      </div>
    </>
  );
}
