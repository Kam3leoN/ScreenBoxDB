// Compagnies : catalogue en tableau, rôles en cartes, fiches comme les genres.
import { useEffect, useState } from 'preact/hooks';
import { aUnLogo, ficheIncomplete, libelleAide } from './aide-compagnie';
import { adresseMediaSociete, api, compte, nb, octets, pluriel, useApi } from './api';
import { Entete } from './chrome';
import { Alphas, annoncer, Attente, Bouton, Champ, confirmerSuppression, Dialogue, GroupeConnecte, Panne, signaler, Vide, Zone } from './composants';
import { enregistrer } from './fichiers';
import { Ms, RechercheK3 } from './k3';
import { Pages, Resultats } from './pages';

const GENRES = [
  ['toutes', 'Toutes', 'compagnies', 'compagnie', 'compagnies'],
  ['fabricants', 'Fabricants', 'systemes', 'système', 'systèmes'],
  ['developpeurs', 'Développeurs', 'jeux', 'jeu', 'jeux'],
  ['editeurs', 'Éditeurs', 'jeux', 'jeu', 'jeux'],
] as const;

const TYPES: Record<string, string> = {
  logo: 'Logo',
  'logo-mono': 'Logo monochrome',
  'logo-svg': 'Logo vectoriel',
  'logo-mono-svg': 'Logo monochrome vectoriel',
  background: 'Fond',
  'background-mini': 'Fond réduit',
};

interface MediaSoc { id: number; type: string; format?: string; taille?: number }
interface Compagnie {
  id: number;
  nom: string;
  pays: string;
  annee: number | null;
  site: string;
  notes?: string;
  ss_nom?: string;
  jeux_edites: number | null;
  jeux_developpes: number | null;
  hacks: number | null;
  logo_id?: number | null;
  /** Identifiant de média (rôles) ou drapeau « annoncé » (catalogue). */
  logo?: number | boolean | null;
  logo_mono?: boolean;
  medias?: MediaSoc[];
  nombre?: number;
}

const changerListe = (base: string, p: URLSearchParams, c: Record<string, string>) => {
  const q = new URLSearchParams(p);
  if (!('page' in c)) q.delete('page');
  for (const [k, v] of Object.entries(c)) v ? q.set(k, v) : q.delete(k);
  location.replace('#/' + base + (q.size ? '?' + q : ''));
};

function mediasDe(s: Compagnie): MediaSoc[] {
  let brut: unknown = s.medias;
  if (typeof brut === 'string') {
    try { brut = JSON.parse(brut); } catch { brut = []; }
  }
  if (Array.isArray(brut) && brut.length)
    return brut.filter((m): m is MediaSoc => m && typeof m.id === 'number' && m.id > 0);
  // `logo` sur la liste compagnies est un booléen (média annoncé), pas un identifiant.
  const id = typeof s.logo_id === 'number' && s.logo_id > 0
    ? s.logo_id
    : typeof s.logo === 'number' && s.logo > 0 ? s.logo : null;
  return id ? [{ id, type: 'logo' }] : [];
}
const media = (s: Compagnie, ...types: string[]) => {
  const l = mediasDe(s);
  for (const t of types) {
    const m = l.find((x) => x.type === t);
    if (m) return m;
  }
  return null;
};

/** Appel à la communauté : logo fichier manquant et/ou pays · année vides. */
function BadgeAide({ s, ligne }: { s: Compagnie; ligne?: boolean }) {
  const logo = !aUnLogo(mediasDe(s));
  const infos = ficheIncomplete(s);
  const libelle = libelleAide(logo, infos);
  if (!libelle) return null;
  const detail = [
    logo ? 'logo manquant' : '',
    infos ? 'pays ou année non renseignés' : '',
  ].filter(Boolean).join(' · ');
  return (
    <span class={`badge-aide${ligne ? ' badge-aide--ligne' : ''}`} title={`${detail}. Aidez la communauté à compléter cette fiche.`} aria-label={`${libelle} : ${detail}. Aidez la communauté.`}>
      {libelle}
    </span>
  );
}

/** Logo raster d’abord (évite l’icône cassée si le SVG n’est pas encore là). Masque pour le mono. */
function LogoCompagnie({ s, class: c }: { s: Compagnie; class?: string }) {
  const [mort, poserMort] = useState(false);
  const m = media(s, 'logo-mono', 'logo', ...(compte.premium ? ['logo-mono-svg', 'logo-svg'] : []));
  if (!m || mort) return <Ms nom="groups" class={c} />;
  const url = adresseMediaSociete(m.id);
  if (m.format === 'svg' || m.type.includes('mono')) {
    return <span class={`logo-genre ${c ?? ''}`} style={{ '--logo': `url("${url}")` }} aria-hidden="true" />;
  }
  return (
    <img
      class={`logo-couleur ${c ?? ''}`}
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => poserMort(true)}
    />
  );
}

function chiffre(n: number | null | undefined) {
  return n == null ? '—' : nb(n);
}

function TableauCompagnies({ liste, cible }: { liste: Compagnie[]; cible: string }) {
  return (
    <k3-table class="table-compagnies" variant="filled" density="compact" sticky-header hide-pagination caption="Compagnies">
      <table>
        <thead>
          <tr>
            <th scope="col" class="col-logo">Logo</th>
            <th scope="col" class="col-nom">Nom</th>
            <th scope="col">Pays</th>
            <th scope="col" class="end masquer-etroit">Année</th>
            <th scope="col" class="end">Édités</th>
            <th scope="col" class="end">Développés</th>
            <th scope="col" class="end masquer-etroit">Hacks</th>
            <th scope="col">Aide</th>
          </tr>
        </thead>
        <tbody>
          {liste.map((s) => {
            const href = `#/compagnies/${cible}/${s.id}`;
            return (
              <tr key={s.id} onClick={(e) => { if ((e.target as HTMLElement).closest('a')) return; location.hash = href; }}>
                <td class="col-logo"><LogoCompagnie s={s} class="petit" /></td>
                <th scope="row" class="col-nom">
                  <a href={href}>{s.nom}</a>
                  {s.ss_nom && s.ss_nom !== s.nom ? <small> {s.ss_nom}</small> : null}
                </th>
                <td>{s.pays || '—'}</td>
                <td class="end masquer-etroit">{s.annee ?? '—'}</td>
                <td class="end">{chiffre(s.jeux_edites)}</td>
                <td class="end">{chiffre(s.jeux_developpes)}</td>
                <td class="end masquer-etroit">{chiffre(s.hacks)}</td>
                <td><BadgeAide s={s} ligne /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </k3-table>
  );
}

function CarteCompagnie({ s, sous, href }: { s: Compagnie; sous: string; href: string }) {
  const fond = media(s, 'background-mini', 'background');
  const [fondMort, poserFondMort] = useState(false);
  return (
    <a class="lien-carte" href={href}>
      <k3-card variant="filled" class={`carte-genre${fond && !fondMort ? ' avec-fond' : ''}`}>
        <span slot="media" class="genre-media">
          {fond && !fondMort && <img src={adresseMediaSociete(fond.id)} alt="" loading="lazy" decoding="async" onError={() => poserFondMort(true)} />}
          <LogoCompagnie s={s} />
          <BadgeAide s={s} />
        </span>
        <span slot="headline">{s.nom}</span>
        <span slot="subhead">{sous || '—'}</span>
        <span class="genre-compteurs">
          {s.nombre != null ? (
            <span class={s.nombre ? 'compteur plein' : 'compteur'}>{s.nombre ? pluriel(s.nombre, 'lien') : 'aucun lien'}</span>
          ) : (
            <>
              {s.jeux_edites != null && <span class={s.jeux_edites ? 'compteur plein' : 'compteur'}>{pluriel(s.jeux_edites, 'édité', 'édités')}</span>}
              {s.jeux_developpes != null && <span class={s.jeux_developpes ? 'compteur plein' : 'compteur'}>{pluriel(s.jeux_developpes, 'développé', 'développés')}</span>}
              {s.jeux_edites == null && s.jeux_developpes == null && <span class="compteur">—</span>}
            </>
          )}
        </span>
      </k3-card>
    </a>
  );
}

export function Societes({ p }: { p: URLSearchParams }) {
  const genre = (GENRES.find((g) => g[0] === p.get('genre')) ?? GENRES[0])[0];
  const meta = GENRES.find((g) => g[0] === genre)!;
  const toutes = genre === 'toutes';
  const [texte, saisir] = useState(p.get('recherche') ?? '');
  useEffect(() => {
    if (texte === (p.get('recherche') ?? '')) return;
    const t = setTimeout(() => changerListe('compagnies', p, { recherche: texte }), 300);
    return () => clearTimeout(t);
  }, [texte, p]);
  const q = new URLSearchParams({
    recherche: p.get('recherche') ?? '', alpha: p.get('alpha') ?? '', page: p.get('page') ?? '1',
  });
  const { donnees, erreur, recharger } = useApi(toutes ? 'compagnies?' + q : genre);
  const [ouvert, ouvrir] = useState<any>(null);
  const net = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const liste: Compagnie[] = toutes
    ? (donnees?.compagnies ?? [])
    : (donnees?.[genre] ?? []).filter((s: Compagnie) => net([s.nom, s.pays, s.site].join(' ')).includes(net(texte.trim())));
  const cible = toutes ? 'compagnies' : genre;
  const total = toutes ? donnees?.total ?? 0 : liste.length;
  const libelle = meta[1] === 'Toutes' ? 'compagnie' : meta[1].slice(0, -1).toLowerCase();
  const libelles = meta[1] === 'Toutes' ? 'compagnies' : meta[1].toLowerCase();
  const avecMedias = liste.some((s) => mediasDe(s).length);
  return (
    <>
      <Entete titre="Compagnies" sousTitre={donnees ? pluriel(total, libelle, libelles) : undefined}>
        {compte.role === 'admin' && <Bouton genre="plein" icone="add" onClick={() => ouvrir({ nouveau: true, nom: '', pays: '', annee: '', site: '', notes: '' })}>Nouveau</Bouton>}
      </Entete>
      <div class="outils">
        <RechercheK3 valeur={texte} changer={(v) => { saisir(v); changerListe('compagnies', p, { recherche: v }); }} nom="Chercher une compagnie" />
        <GroupeConnecte nom="Liste" valeur={genre === 'toutes' ? '' : genre} changer={(v) => { location.hash = '#/compagnies?genre=' + (v || 'toutes'); }} options={GENRES.map((g) => [g[0] === 'toutes' ? '' : g[0], g[1]])} />
      </div>
      {toutes && <Alphas valeur={p.get('alpha') ?? ''} changer={(alpha) => changerListe('compagnies', p, { alpha, genre: 'toutes' })} lettres={donnees?.lettres} />}
      {erreur ? <Panne erreur={erreur} recharger={recharger} /> : !donnees ? <Attente /> : !liste.length ? (
        <Vide icone="groups" titre="Aucune compagnie" />
      ) : (
        <>
          {toutes && !avecMedias && (
            <p class="info" role="note">
              <Ms nom="info" />
              <span>Les logos et fonds arrivent avec <code>compagnies.bat</code> (ou <code>npm run societes -- --tout</code>).</span>
            </p>
          )}
          <Resultats>{pluriel(total, libelle, libelles)}{toutes && donnees.taille ? ` · ${nb(donnees.taille)} par page` : ''}</Resultats>
          {toutes ? (
            <TableauCompagnies liste={liste} cible={cible} />
          ) : (
            <ul class="grille-genres k3-layout-grid" aria-label="Compagnies">
              {liste.map((s) => (
                <li key={s.id}>
                  <CarteCompagnie
                    s={s}
                    href={`#/compagnies/${cible}/${s.id}`}
                    sous={[s.ss_nom && s.ss_nom !== s.nom ? s.ss_nom : '', s.pays, s.annee].filter(Boolean).join(' · ')}
                  />
                </li>
              ))}
            </ul>
          )}
          {toutes && <Pages page={donnees.page} pages={donnees.pages} changer={(n) => changerListe('compagnies', p, { page: String(n), genre: 'toutes' })} />}
          {toutes && <Alphas bas valeur={p.get('alpha') ?? ''} changer={(alpha) => changerListe('compagnies', p, { alpha, genre: 'toutes' })} lettres={donnees.lettres} />}
        </>
      )}
      {compte.role === 'admin' && ouvert && (
        <EditerSociete key={ouvert.id ?? 'nouveau'} genre={cible} s={ouvert} fermer={(change) => (ouvrir(null), change && recharger())} />
      )}
    </>
  );
}

export function FicheSociete({ genre, sid }: { genre: string; sid: string }) {
  const meta = GENRES.find((g) => g[0] === genre || g[2] === genre);
  const id = /^\d{1,9}$/.test(sid) ? sid : '';
  const { donnees, erreur, recharger } = useApi(meta && id ? `${meta[2] === 'compagnies' || genre === 'compagnies' || genre === 'toutes' ? 'compagnies' : genre}/${id}` : null);
  const [ouvert, ouvrir] = useState(false);
  const [vu, voir] = useState<MediaSoc | null>(null);
  const liste = genre === 'toutes' || genre === 'compagnies' ? 'compagnies' : genre;
  const retour = `#/compagnies?genre=${liste === 'compagnies' ? 'toutes' : liste}`;
  if (!meta || !id) return <Vide icone="groups" titre="Compagnie inconnue"><Bouton genre="plein" href="#/compagnies">Retour</Bouton></Vide>;
  if (erreur) return <><Entete titre="Compagnie" retour={retour} /><Panne erreur={erreur} recharger={recharger} /></>;
  if (!donnees) return <><Entete titre="Compagnie" retour={retour} /><Attente /></>;
  const f: Compagnie = donnees.fiche;
  const fond = media(f, 'background');
  const visibles = mediasDe(f).filter((m) => m.type !== 'background-mini');
  const role = meta[1] === 'Toutes' ? 'Compagnie' : meta[1].slice(0, -1);
  const sous = [f.pays, f.annee].filter(Boolean).join(' · ') || role;
  return (
    <>
      <Entete titre={f.nom} retour={retour} sousTitre={sous}>
        {compte.role === 'admin' && (
          <Bouton genre="plein" icone="edit" onClick={() => { ouvrir(false); queueMicrotask(() => ouvrir(true)); }}>Modifier</Bouton>
        )}
      </Entete>
      <div class="k3-layout-grid">
        <k3-card variant="filled" class={`k3-col-full heros-genre${fond ? ' avec-fond' : ''}`}>
          <span slot="media" class="genre-media grand">
            {fond && <img src={adresseMediaSociete(fond.id)} alt="" decoding="async" />}
            <LogoCompagnie s={f} />
            <BadgeAide s={f} />
          </span>
          <span slot="headline">{f.nom}</span>
          <span slot="subhead">
            {f.ss_nom && f.ss_nom !== f.nom ? `${f.ss_nom} · ` : ''}
            {f.pays || 'Pays non renseigné'}
            {f.annee ? ` · ${f.annee}` : ''}
            {f.site && /^https:\/\//i.test(f.site) && <> · <a class="lien" href={f.site} rel="noreferrer noopener" target="_blank">{f.site.replace(/^https:\/\//i, '')}</a></>}
          </span>
          <ul class="chiffres">
            <li><strong>{f.jeux_edites ?? '—'}</strong> jeux édités</li>
            <li><strong>{f.jeux_developpes ?? '—'}</strong> jeux développés</li>
            <li><strong>{f.hacks ?? '—'}</strong> hacks</li>
            <li><strong>{nb(donnees.systemes.length)}</strong> {donnees.systemes.length > 1 ? 'systèmes ici' : 'système ici'}</li>
            <li><strong>{nb(donnees.jeux.length)}</strong> {donnees.jeux.length > 1 ? 'jeux ici' : 'jeu ici'}</li>
            <li><strong>{nb(visibles.length)}</strong> {visibles.length > 1 ? 'médias' : 'média'}</li>
          </ul>
        </k3-card>

        <k3-card variant="filled" class="demi">
          <h2 slot="headline">Fiche</h2>
          {f.notes ? <p class="notes k3-body-medium">{f.notes}</p> : <p class="doux k3-body-medium">Pas de notes pour l’instant.</p>}
        </k3-card>

        <k3-card variant="filled" class="demi">
          <h2 slot="headline">Médias</h2>
          {!visibles.length ? (
            <p class="doux k3-body-medium">Aucun média pour l’instant : lancez <code>compagnies.bat</code> pour les récupérer.</p>
          ) : (
            <ul class="galerie-genre">
              {visibles.map((m) => {
                const reserve = m.format === 'svg' && !compte.premium;
                return (
                  <li key={m.id}>
                    <button type="button" class="apercu-ouvrir" onClick={() => voir(m)} aria-label={`Aperçu : ${TYPES[m.type] ?? m.type}`}>
                      <figure>
                        <span class={`cadre-media ${m.type}`}>
                          {reserve ? <Ms nom="lock" taille="grande" /> : m.type.includes('mono') ? (
                            <span class="logo-genre" style={{ '--logo': `url("${adresseMediaSociete(m.id)}")` }} />
                          ) : <img src={adresseMediaSociete(m.id)} alt="" loading="lazy" decoding="async" />}
                        </span>
                        <figcaption>
                          <strong class="k3-title-small">{TYPES[m.type] ?? m.type}</strong>
                          <small>{reserve ? 'Réservé aux membres premium' : `${(m.format ?? '').toUpperCase()}${m.taille ? ` · ${octets(m.taille)}` : ''}`}</small>
                        </figcaption>
                      </figure>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </k3-card>

        {donnees.roles?.length > 0 && (
          <k3-card variant="filled" class="k3-col-full">
            <h2 slot="headline">Rôles dans cette base</h2>
            <k3-chip-set label="Rôles">
              {donnees.roles.map((r: { genre: string; id: number; nom: string }) => (
                <k3-chip key={`${r.genre}-${r.id}`} variant="assist" onClick={() => { location.hash = `#/compagnies/${r.genre}/${r.id}`; }}>
                  {r.genre === 'fabricants' ? 'Fabricant' : r.genre === 'developpeurs' ? 'Développeur' : 'Éditeur'} · {r.nom}
                </k3-chip>
              ))}
            </k3-chip-set>
          </k3-card>
        )}

        {donnees.systemes.length > 0 && (
          <k3-card variant="filled" class="k3-col-full">
            <h2 slot="headline">Systèmes</h2>
            <k3-list variant="standard" label="Systèmes">
              {donnees.systemes.map((s: { id: string; nom: string; categorie?: string; annee?: number; jeux?: number }) => (
                <k3-list-item key={s.id} href={'#/systemes/' + s.id}>
                  <span slot="headline">{s.nom}</span>
                  <span slot="supporting">{[s.categorie, s.annee, s.jeux ? pluriel(s.jeux, 'jeu', 'jeux') : ''].filter(Boolean).join(' · ')}</span>
                </k3-list-item>
              ))}
            </k3-list>
          </k3-card>
        )}

        <k3-card variant="filled" class="k3-col-full">
          <h2 slot="headline">Jeux de cette compagnie dans la base</h2>
          {!donnees.jeux.length ? (
            <p class="doux k3-body-medium">Aucun jeu de la base n’est relié à cette compagnie.</p>
          ) : (
            <k3-list variant="standard" label="Jeux">
              {donnees.jeux.map((j: { id: number; titre: string; systeme_nom?: string; annee?: number }) => (
                <k3-list-item key={j.id} href={'#/jeux/' + j.id}>
                  <span slot="headline">{j.titre}</span>
                  <span slot="supporting">{[j.systeme_nom, j.annee].filter(Boolean).join(' · ')}</span>
                </k3-list-item>
              ))}
            </k3-list>
          )}
        </k3-card>
      </div>
      {vu && <ApercuMedia m={vu} nom={f.nom} fermer={() => voir(null)} />}
      {compte.role === 'admin' && ouvert && (
        <EditerSociete key={f.id} genre={liste} s={f} fermer={(change) => (ouvrir(false), change && recharger())} />
      )}
    </>
  );
}

function ApercuMedia({ m, nom, fermer }: { m: MediaSoc; nom: string; fermer: () => void }) {
  const [occupe, attendre] = useState(false);
  const reserve = m.format === 'svg' && !compte.premium;
  const url = adresseMediaSociete(m.id);
  const titre = TYPES[m.type] ?? m.type;
  return (
    <Dialogue titre={titre} fermer={fermer} large>
      <div class={`apercu${m.type.includes('mono') ? ' apercu-mono' : ''}`}>
        {reserve ? <Ms nom="lock" taille="grande" /> : m.type.includes('mono') ? (
          <span class="logo-genre" style={{ '--logo': `url("${url}")` }} aria-hidden="true" />
        ) : <img src={url} alt={titre} />}
      </div>
      <p class="doux">{reserve ? 'Réservé aux membres premium' : `${(m.format ?? '').toUpperCase()}${m.taille ? ` · ${octets(m.taille)}` : ''}`}</p>
      <div class="actions">
        {!reserve && (
          <Bouton icone="download" occupe={occupe} onClick={async () => {
            attendre(true);
            try {
              const r = await fetch(url);
              if (!r.ok) throw new Error('Téléchargement impossible.');
              await enregistrer(await r.blob(), `${nom}-${m.type}.${m.format ?? 'bin'}`);
              annoncer('Média enregistré.');
            } catch (e) {
              signaler(e);
            }
            attendre(false);
          }}>Télécharger</Bouton>
        )}
        <Bouton genre="texte" onClick={fermer}>Fermer</Bouton>
      </div>
    </Dialogue>
  );
}

function EditerSociete({ genre, s, fermer }: { genre: string; s: any; fermer: (change: boolean) => void }) {
  const [f, poser] = useState({ ...s, annee: String(s.annee ?? '') });
  const [occupe, attendre] = useState(false);
  const champ = (c: string) => ({ valeur: f[c] ?? '', changer: (v: string) => poser({ ...f, [c]: v }) });
  return (
    <Dialogue titre={s.nouveau ? 'Nouvelle fiche' : s.nom} fermer={() => fermer(false)}>
      <form class="formulaire" onSubmit={async (e) => {
        e.preventDefault();
        attendre(true);
        try {
          const corps = {
            nom: String(f.nom ?? '').trim(),
            pays: f.pays ?? '',
            annee: String(f.annee ?? '').trim() || null,
            site: f.site ?? '',
            notes: f.notes ?? '',
          };
          await api(s.nouveau ? 'POST' : 'PUT', s.nouveau ? genre : `${genre}/${s.id}`, corps);
          annoncer('Fiche enregistrée.');
          fermer(true);
        } catch (x) {
          signaler(x);
          attendre(false);
        }
      }}>
        <Champ nom="Nom" {...champ('nom')} required />
        <div class="duo">
          <Champ nom="Pays" {...champ('pays')} />
          <Champ nom="Année" {...champ('annee')} inputMode="numeric" />
        </div>
        <Champ nom="Site" {...champ('site')} />
        <Zone nom="Notes" {...champ('notes')} />
        <div class="actions">
          {!s.nouveau && (
            <Bouton genre="danger" icone="delete" class="gauche" onClick={async () => {
              if (await confirmerSuppression(s.nom, 'Les jeux et systèmes gardent le nom, sans lien.'))
                api('DELETE', `${genre}/${s.id}`).then(() => {
                  annoncer('Fiche supprimée.');
                  fermer(false);
                  location.hash = '#/compagnies?genre=' + (genre === 'compagnies' ? 'toutes' : genre);
                }, signaler);
            }}>Supprimer</Bouton>
          )}
          <Bouton genre="texte" onClick={() => fermer(false)}>Annuler</Bouton>
          <Bouton type="submit" genre="plein" occupe={occupe}>Enregistrer</Bouton>
        </div>
      </form>
    </Dialogue>
  );
}
