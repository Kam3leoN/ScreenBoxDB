// Liste des jeux et fiche d'un jeu.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { adresseMedia, api, compte, nomRegion, octets, pluriel, quand, REGIONS, TYPES, useApi } from './api';
import { Alphas, annoncer, Attente, Bouton, BoutonIcone, Champ, Choix, Coche, confirmerSuppression, Dialogue, Icone, Panne, signaler, Vide, Zone } from './composants';
import { ActionsPage, Entete } from './chrome';
import { ImportRoms } from './import-roms';
import { libelleSysteme, trierSystemes } from './systemes-choix';
import { FiltresDump, GrilleSystemes, Prefitres } from './nav';
import { ACCEPTES, enregistrer, envoyerMedia } from './fichiers';
import { Pages, Recherche, Resultats, Vignette } from './pages';
import { aller, marquer } from './route';

const optionsRegions = (r: string): [string, string][] => Object.entries(r in REGIONS ? REGIONS : { ...REGIONS, [r]: nomRegion(r) });

const TRIS: [string, string][] = [
  ['', 'Pertinence ou titre'], ['titre.asc', 'Titre, de A à Z'], ['titre.desc', 'Titre, de Z à A'], ['maj.desc', 'Derniers changements'],
  ['annee.asc', 'Plus anciens'], ['annee.desc', 'Plus récents'], ['note.desc', 'Mieux notés'], ['systeme.asc', 'Système'],
];
const MANQUES: [string, string][] = [
  ['', 'Toutes les fiches'], ['texte', 'Sans texte'], ['box-2D', 'Sans boîte'], ['wheel', 'Sans logo'], ['ss', 'Sans capture'], ['video-normalized', 'Sans vidéo'],
];

export function Jeux({ p }: { p: URLSearchParams }) {
  const [texte, saisir] = useState(p.get('recherche') ?? '');
  const [choix, choisir] = useState<ReadonlySet<number>>(new Set());
  const [depot, ouvrirDepot] = useState(false);
  const changer = (c: Record<string, string>) => {
    const q = new URLSearchParams(p);
    if (!('page' in c)) q.delete('page');
    for (const [k, v] of Object.entries(c)) v ? q.set(k, v) : q.delete(k);
    choisir(new Set());
    // Un filtre ne doit pas ajouter une étape au bouton retour.
    location.replace('#/jeux' + (q.size ? '?' + q : ''));
  };
  useEffect(() => {
    if (texte === (p.get('recherche') ?? '')) return;
    const t = setTimeout(() => changer({ recherche: texte }), 300);
    return () => clearTimeout(t);
  }, [texte]);
  const [tri, sens] = (p.get('tri') ?? '').split('.');
  const q = new URLSearchParams({
    recherche: p.get('recherche') ?? '', systeme: p.get('systeme') ?? '', manque: p.get('manque') ?? '', tri: tri ?? '', sens: sens ?? '', page: p.get('page') ?? '1',
    developpeur: p.get('developpeur') ?? '', editeur: p.get('editeur') ?? '', alpha: p.get('alpha') ?? '',
    dump: p.get('dump') ?? '', langue: p.get('langue') ?? '', genre: p.get('genre') ?? '',
  });
  const { donnees: d, erreur, charge, recharger } = useApi('jeux?' + q);
  const { donnees: s } = useApi('systemes');
  const systemes = useMemo(
    () => trierSystemes<{ id: string; nom: string; alias?: string[] }>(s?.systemes ?? []),
    [s],
  );
  const cats = useMemo(() => [...new Set((s?.systemes ?? []).map((x: any) => x.categorie).filter(Boolean))] as string[], [s]);
  const fabs = useMemo(() => {
    const m = new Map<string, { id: string; nom: string; logo?: number | null }>();
    for (const x of s?.systemes ?? []) {
      if (!x.fabricant) continue;
      const id = String(x.fabricant_id ?? x.fabricant);
      if (!m.has(id)) m.set(id, { id, nom: x.fabricant, logo: x.logo });
    }
    return [...m.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  }, [s]);
  const aucunJeu = !(s?.systemes ?? []).some((x: any) => x.jeux);
  const visibles = trierSystemes((s?.systemes ?? []).filter((x: any) =>
    (!p.get('categorie') || x.categorie === p.get('categorie'))
    && (!p.get('fabricant') || String(x.fabricant_id ?? x.fabricant) === p.get('fabricant'))
    && (aucunJeu || x.jeux || x.id === p.get('systeme')),
  ));
  const jeux: any[] = d?.jeux ?? [];
  const filtre = !!(p.get('recherche') || p.get('systeme') || p.get('manque') || p.get('developpeur') || p.get('editeur') || p.get('alpha') || p.get('dump') || p.get('langue') || p.get('genre'));
  const admin = compte.role === 'admin';
  const supprimer = async () => {
    const ids = [...choix];
    if (!(await confirmerSuppression(pluriel(ids.length, 'ce jeu', 'ces jeux'), 'Leurs médias partent aussi. Le journal permet de revenir en arrière.'))) return;
    try {
      const r = await api('POST', 'jeux/supprimer', { ids });
      choisir(new Set());
      recharger();
      annoncer(`${pluriel(r.supprimes, 'jeu supprimé', 'jeux supprimés')}.`, {
        nom: 'Rétablir', faire: () => api('POST', 'journal/annuler', { lot: r.lot }).then(recharger, signaler),
      });
    } catch (e) {
      signaler(e);
    }
  };
  return (
    <>
      <Entete titre="Jeux" sousTitre={d ? pluriel(d.total, 'jeu', 'jeux') : undefined}>
        {admin && <Bouton icone="folder_zip" onClick={() => ouvrirDepot(true)}>Ajouter depuis des fichiers</Bouton>}
        {admin && <Bouton genre="plein" icone="add" href="#/jeux/nouveau">Nouveau jeu</Bouton>}
      </Entete>
      <div class="outils">
        <Recherche valeur={texte} changer={saisir} nom="Chercher un jeu" />
        <Choix nom="Afficher" valeur={p.get('manque') ?? ''} changer={(v) => changer({ manque: v })} options={MANQUES} />
        <Choix nom="Trier par" valeur={p.get('tri') ?? ''} changer={(v) => changer({ tri: v })} options={TRIS} />
      </div>
      {p.get('genre') && (
        <k3-chip-set label="Filtre de genre" class="puces">
          <k3-chip variant="input" removable selected onClick={() => changer({ genre: '' })}>
            Genre : {d?.genre?.nom ?? p.get('genre')}
          </k3-chip>
          {d?.genre && <k3-chip variant="assist" onClick={() => { location.hash = `#/genres/${d.genre.id}`; }}>Voir le genre</k3-chip>}
        </k3-chip-set>
      )}
      {s && (
        <>
          <Prefitres
            categories={cats} fabricants={fabs}
            categorie={p.get('categorie') ?? ''} fabricant={p.get('fabricant') ?? ''}
            changer={(c) => changer({ categorie: c.categorie ?? p.get('categorie') ?? '', fabricant: c.fabricant ?? p.get('fabricant') ?? '', systeme: '' })}
          />
          <GrilleSystemes systemes={visibles} valeur={p.get('systeme') ?? ''} changer={(systeme) => changer({ systeme })} tous="Tous les systèmes" />
        </>
      )}
      <FiltresDump dump={p.get('dump') ?? ''} langue={p.get('langue') ?? ''} changer={(c) => changer({ dump: c.dump ?? p.get('dump') ?? '', langue: c.langue ?? p.get('langue') ?? '' })} />
      <Alphas valeur={p.get('alpha') ?? ''} changer={(alpha) => changer({ alpha })} lettres={d?.lettres} />
      {erreur && <Panne erreur={erreur} recharger={recharger} />}
      {!erreur && !d && <Attente lignes={8} />}
      {!erreur && d && !jeux.length && (
        <Vide icone="sports_esports" titre={filtre ? 'Aucun jeu trouvé' : 'Aucun jeu pour l’instant'}>
          <p>{filtre ? 'Essayez un autre mot ou retirez un filtre.' : 'Ajoutez-en un, ou validez une fiche dans ScreenBox.'}</p>
          {filtre && <Bouton onClick={() => (saisir(''), choisir(new Set()), aller('jeux'))}>Retirer les filtres</Bouton>}
        </Vide>
      )}
      {admin && depot && <ImportRoms systeme={p.get('systeme') ?? ''} systemes={systemes} fermer={() => ouvrirDepot(false)} fini={recharger} />}
      {!erreur && d && jeux.length > 0 && (
        <>
          {admin ? (
            <div class={`barre-choix ${choix.size ? 'active' : ''}`}>
              <Coche nom="Tout sélectionner sur cette page" coche={choix.size === jeux.length} partiel={choix.size > 0 && choix.size < jeux.length}
                changer={(v) => choisir(new Set(v ? jeux.map((j) => j.id) : []))} />
              <span role="status" class="k3-label-large">{choix.size ? pluriel(choix.size, 'sélectionné') : pluriel(d.total, 'jeu', 'jeux')}</span>
              {choix.size > 0 && <Bouton genre="danger" icone="delete" onClick={supprimer}>Supprimer</Bouton>}
            </div>
          ) : <Resultats>{pluriel(d.total, 'jeu', 'jeux')}</Resultats>}
          <k3-list variant="segmented" label="Jeux" class={charge ? 'charge' : ''}>
            {jeux.map((j) => (
              <k3-list-item key={j.id} href={'#/jeux/' + j.id} class={choix.has(j.id) ? 'choisi' : ''}>
                {admin ? (
                  <span slot="leading" class="coche-ligne" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
                    <Coche nom={`Sélectionner ${j.titre}`} coche={choix.has(j.id)} changer={(v) => {
                      const n = new Set(choix);
                      v ? n.add(j.id) : n.delete(j.id);
                      choisir(n);
                    }} />
                    <Vignette id={j.boite} />
                  </span>
                ) : <Vignette id={j.boite} slot="leading" />}
                <span slot="headline">{j.titre}</span>
                <span slot="supporting">{[j.systeme_nom, j.annee, j.genre, j.joueurs, j.note != null ? `${String(j.note).replace('.', ',')}/20` : '', j.developpeur, j.editeur].filter(Boolean).join(' · ')}</span>
                <span slot="trailing" class="meta-ligne">
                  <span>{pluriel(j.medias, 'média')}</span>
                  <span>{quand(j.maj)}</span>
                </span>
              </k3-list-item>
            ))}
          </k3-list>
          <Pages page={d.page} pages={d.pages} changer={(n) => changer({ page: String(n) })} />
          <Alphas bas valeur={p.get('alpha') ?? ''} changer={(alpha) => changer({ alpha })} lettres={d.lettres} />
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------- fiche

const LANGUES: Record<string, string> = {
  fr: 'Texte en français', en: 'Texte en anglais', de: 'Texte en allemand', es: 'Texte en espagnol',
  it: 'Texte en italien', pt: 'Texte en portugais', ja: 'Texte en japonais', nl: 'Texte en néerlandais',
  ru: 'Texte en russe', zh: 'Texte en chinois', ko: 'Texte en coréen', sv: 'Texte en suédois', pl: 'Texte en polonais',
};
const TEXTES_VIDES = Object.fromEntries(Object.keys(LANGUES).map((l) => [l, ''])) as Record<string, string>;
const VIDE = {
  systeme: '', titre: '', region: 'wor', annee: '', joueurs: '', developpeur: '', editeur: '', genre: '', note: '', source: '',
  textes: { ...TEXTES_VIDES }, roms: [] as any[], sorties: [] as any[],
};
type Forme = typeof VIDE;
const versForme = (f: any): Forme => ({
  ...VIDE,
  ...Object.fromEntries(Object.keys(VIDE).map((k) => [k, f[k] ?? ''])),
  annee: String(f.annee ?? ''),
  note: f.note === null ? '' : String(f.note).replace('.', ','),
  textes: { ...TEXTES_VIDES, ...f.textes },
  roms: f.roms.map((r: any) => ({ nom: r.nom, taille: String(r.taille ?? ''), crc: r.crc ?? '', md5: r.md5 ?? '', sha1: r.sha1 ?? '' })),
  sorties: f.sorties.map((s: any) => ({ ...s, annee: String(s.annee ?? ''), date: String(s.date || s.annee || '') })),
});
const nomSysteme = (s: any, id: string) => (s?.systemes ?? []).find((x: any) => x.id === id)?.nom ?? id;

export function Fiche({ id }: { id: number | null }) {
  const { donnees, erreur, recharger } = useApi(id ? `jeux/${id}` : null);
  const { donnees: s } = useApi('systemes');
  const [f, poser] = useState<Forme | null>(id ? null : VIDE);
  const base = useRef('');
  const [occupe, attendre] = useState(false);
  useEffect(() => {
    if (!donnees) return;
    const n = versForme(donnees.fiche);
    // Un média ajouté recharge la fiche : la saisie en cours reste.
    if (!base.current || JSON.stringify(f) === base.current) poser(n);
    base.current = JSON.stringify(n);
  }, [donnees]);
  const change = !!f && JSON.stringify(f) !== (base.current || JSON.stringify(VIDE));
  useEffect(() => {
    marquer(change);
    return () => marquer(false);
  }, [change]);

  if (erreur) return <><Entete titre="Fiche" retour="#/jeux" /><Panne erreur={erreur} recharger={recharger} /></>;
  if (!f) return <><Entete titre="Fiche" retour="#/jeux" /><Attente /></>;
  const champ = (c: keyof Forme) => ({ valeur: f[c] as string, changer: (v: string) => poser({ ...f, [c]: v }) });
  const ligne = (c: 'roms' | 'sorties', i: number, k: string) => ({
    valeur: f[c][i][k] as string,
    changer: (v: string) => poser({ ...f, [c]: f[c].map((x, n) => (n === i ? { ...x, [k]: v } : x)) }),
  });
  const oter = (c: 'roms' | 'sorties', i: number) => poser({ ...f, [c]: f[c].filter((_, n) => n !== i) });
  const tries = trierSystemes<{ id: string; nom: string; alias?: string[] }>(s?.systemes ?? []);
  const systemes: [string, string][] = [['', 'Choisir…'], ...tries.map((x) => [x.id, libelleSysteme(x, tries)] as [string, string])];

  const sauver = async (e: Event) => {
    e.preventDefault();
    if (!f.systeme) return signaler(new Error('Choisissez un système.'));
    attendre(true);
    try {
      const corps = {
        ...f,
        roms: f.roms.filter((r) => r.nom.trim()),
        sorties: f.sorties.map((s) => {
          const date = String(s.date ?? '').trim();
          const annee = /(\d{4})/.exec(date)?.[1] ?? s.annee;
          return { ...s, date, annee };
        }),
      };
      const r = await api(id ? 'PUT' : 'POST', id ? `jeux/${id}` : 'jeux', corps);
      marquer(false);
      annoncer('Fiche enregistrée.');
      if (id) {
        base.current = '';
        recharger();
      } else aller('jeux/' + r.id);
    } catch (x) {
      signaler(x);
    }
    attendre(false);
  };
  const supprimer = async () => {
    if (!(await confirmerSuppression(`« ${donnees.fiche.titre} »`, 'Ses médias partent aussi. Le journal permet de revenir en arrière.'))) return;
    try {
      const r = await api('DELETE', `jeux/${id}`);
      marquer(false);
      aller('jeux');
      annoncer('Jeu supprimé.', { nom: 'Rétablir', faire: () => api('POST', 'journal/annuler', { lot: r.lot }).then(() => aller('jeux/' + id), signaler) });
    } catch (e) {
      signaler(e);
    }
  };

  return (
    <>
      <Entete titre={id ? donnees?.fiche.titre || 'Fiche' : 'Nouveau jeu'} retour="#/jeux" sousTitre={id ? [nomSysteme(s, f.systeme), f.annee].filter(Boolean).join(' · ') : undefined} />
      {id && compte.role === 'admin' && (
        <ActionsPage><BoutonIcone icone="delete" nom="Supprimer ce jeu" danger onClick={supprimer} /></ActionsPage>
      )}
      <form class="fiche" onSubmit={sauver}>
        <div class="colonne">
        {id ? <Medias jeu={id} medias={donnees?.fiche.medias ?? []} region={f.region} recharger={recharger} /> : (
          <k3-card variant="filled" class="medias-attente"><Icone nom="image" taille={32} /><p>Enregistrez la fiche pour ajouter ses images.</p></k3-card>
        )}
        <k3-card variant="filled" class="second">
          <h2 slot="headline">Fichiers de jeu</h2>
          <div class="formulaire">
          {f.roms.map((_, i) => (
            <div class="ligne-rom" key={i}>
              <Champ nom="Nom du fichier" {...ligne('roms', i, 'nom')} spellcheck={false} class="nom" />
              <Champ nom="Taille en octets" {...ligne('roms', i, 'taille')} inputMode="numeric" />
              <Champ nom="CRC" {...ligne('roms', i, 'crc')} spellcheck={false} maxLength={8} />
              <BoutonIcone icone="close" nom="Retirer ce fichier" onClick={() => oter('roms', i)} />
            </div>
          ))}
          </div>
          <div slot="actions"><Bouton icone="add" onClick={() => poser({ ...f, roms: [...f.roms, { nom: '', taille: '', crc: '', md5: '', sha1: '' }] })}>Ajouter un fichier</Bouton></div>
        </k3-card>
        <k3-card variant="filled" class="second">
          <h2 slot="headline">Autres régions</h2>
          <div class="formulaire">
          {f.sorties.map((x, i) => (
            <div class="ligne-sortie" key={i}>
              <Choix nom="Région" {...ligne('sorties', i, 'region')} options={optionsRegions(x.region)} />
              <Champ nom="Titre dans cette région" {...ligne('sorties', i, 'titre')} class="nom" />
              <Champ nom="Date" {...ligne('sorties', i, 'date')} placeholder="28/09/1998" maxLength={10} />
              <BoutonIcone icone="close" nom="Retirer cette région" onClick={() => oter('sorties', i)} />
            </div>
          ))}
          </div>
          <div slot="actions"><Bouton icone="add" onClick={() => poser({ ...f, sorties: [...f.sorties, { region: 'us', titre: '', annee: '', date: '' }] })}>Ajouter une région</Bouton></div>
        </k3-card>
        </div>
        <div class="colonne">
        <k3-card variant="filled">
          <h2 slot="headline">Identité</h2>
          <div class="formulaire">
          <Champ nom="Titre" {...champ('titre')} required maxLength={300} />
          <div class="duo">
            <Choix nom="Système" {...champ('systeme')} options={systemes} />
            <Choix nom="Région" {...champ('region')} options={optionsRegions(f.region)} />
          </div>
          <div class="trio">
            <Champ nom="Année" {...champ('annee')} inputMode="numeric" maxLength={4} />
            <Champ nom="Joueurs" {...champ('joueurs')} placeholder="1-2" />
            <Champ nom="Note sur 20" {...champ('note')} inputMode="decimal" />
          </div>
          <div class="duo">
            <Champ nom="Développeur" {...champ('developpeur')} aide="Le nom crée ou retrouve la fiche développeur." />
            <Champ nom="Éditeur" {...champ('editeur')} aide="Le nom crée ou retrouve la fiche éditeur." />
            <Champ nom="Genre" {...champ('genre')} />
            <Champ nom="Source" {...champ('source')} />
          </div>
          </div>
        </k3-card>
        <k3-card variant="filled">
          <h2 slot="headline">Textes</h2>
          <div class="formulaire">
          {[...new Set([...Object.keys(LANGUES), ...Object.keys(f.textes)])].map((l) => (
            <Zone key={l} nom={LANGUES[l] ?? `Texte (${l})`} valeur={f.textes[l] ?? ''} changer={(v) => poser({ ...f, textes: { ...f.textes, [l]: v } })} />
          ))}
          </div>
        </k3-card>
        </div>
        {compte.role === 'admin' && (change || !id) && (
          <div class="barre-sauver">
            <span>{id ? 'Changements non enregistrés' : 'Nouvelle fiche'}</span>
            {id && <Bouton genre="texte" onClick={() => poser(JSON.parse(base.current))}>Annuler</Bouton>}
            <Bouton type="submit" genre="plein" icone="check" occupe={occupe}>Enregistrer</Bouton>
          </div>
        )}
      </form>
    </>
  );
}

function Medias({ jeu, medias, region, recharger }: { jeu: number; medias: any[]; region: string; recharger: () => void }) {
  const [type, choisirType] = useState('box-2D');
  const [reg, choisirRegion] = useState(region);
  const [envoi, poserEnvoi] = useState<{ nom: string; part: number } | null>(null);
  const [survol, survoler] = useState(false);
  const [vu, voir] = useState<any>(null);
  const champ = useRef<HTMLInputElement>(null);
  const envoyer = async (fichiers: File[]) => {
    let n = 0;
    for (const f of fichiers) {
      poserEnvoi({ nom: f.name, part: 0 });
      try {
        await envoyerMedia(jeu, f, type, reg, (part) => poserEnvoi({ nom: f.name, part }));
        n++;
      } catch (e) {
        signaler(e);
        break;
      }
    }
    poserEnvoi(null);
    if (n) {
      recharger();
      if (n === fichiers.length) annoncer(pluriel(n, 'média ajouté', 'médias ajoutés') + '.');
    }
  };
  return (
    <k3-card
      variant="filled"
      class={`medias ${survol ? 'survol' : ''}`}
      onDragOver={(e: DragEvent) => (e.preventDefault(), survoler(true))}
      onDragLeave={(e: DragEvent) => !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node) && survoler(false)}
      onDrop={(e: DragEvent) => {
        e.preventDefault();
        survoler(false);
        if (!envoi) void envoyer([...(e.dataTransfer?.files ?? [])]);
      }}
    >
      <h2 slot="headline">Médias</h2>
      {medias.length > 0 && (
        <ul class="galerie">
          {medias.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => voir(m)} aria-label={`${TYPES[m.type]}, ${nomRegion(m.region)}`}>
                <span class="cadre">
                  {m.format === 'pdf' ? <Icone nom="menu_book" taille={36} /> : m.format === 'mp4' || m.format === 'webm' ? <Icone nom="movie" taille={36} /> : <img src={adresseMedia(m.id)} alt="" loading="lazy" />}
                </span>
                <strong>{TYPES[m.type]}</strong>
                <small>{nomRegion(m.region)}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {compte.role === 'admin' && <div class="depot">
        <div class="duo">
          <Choix nom="Type d’image" valeur={type} changer={choisirType} options={Object.entries(TYPES).filter(([t]) => t !== 'manuel' && t !== 'video-normalized')} />
          <Choix nom="Région" valeur={reg} changer={choisirRegion} options={optionsRegions(reg)} />
        </div>
        {envoi ? (
          <k3-progress value={envoi.part} label={envoi.nom} show-percent role="status" />
        ) : (
          <Bouton icone="upload" onClick={() => champ.current?.click()}>Ajouter des fichiers</Bouton>
        )}
        <small class="k3-body-small doux">Glissez aussi des fichiers ici. Images 9 Mo, vidéos et manuels 60 Mo au plus ; ces deux derniers sont reconnus seuls.</small>
        <input ref={champ} type="file" multiple hidden accept={ACCEPTES} onChange={(e) => {
          const l = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = '';
          if (l.length) void envoyer(l);
        }} />
      </div>}
      {vu && <Apercu m={vu} fermer={(c) => (voir(null), c && recharger())} />}
    </k3-card>
  );
}

function Apercu({ m, fermer }: { m: any; fermer: (change: boolean) => void }) {
  const [type, choisirType] = useState(m.type);
  const [region, choisirRegion] = useState(m.region);
  const [occupe, attendre] = useState(false);
  const image = !['pdf', 'mp4', 'webm'].includes(m.format);
  const change = type !== m.type || region !== m.region;
  const faire = async (f: () => Promise<unknown>, dit: string, ferme = true) => {
    attendre(true);
    try {
      await f();
      if (dit) annoncer(dit);
      if (ferme) fermer(true);
    } catch (e) {
      signaler(e);
    }
    attendre(false);
  };
  return (
    <Dialogue titre={TYPES[m.type]!} fermer={() => fermer(false)} large>
      <div class="apercu">
        {image ? <img src={adresseMedia(m.id)} alt={TYPES[m.type]} /> : m.format === 'pdf' ? <Icone nom="menu_book" taille={72} /> : <video src={adresseMedia(m.id)} controls preload="metadata" />}
      </div>
      <p class="doux">{m.format.toUpperCase()} · {octets(m.taille)}</p>
      <div class="duo">
        {image && <Choix nom="Type d’image" valeur={type} changer={choisirType} options={Object.entries(TYPES).filter(([t]) => t !== 'manuel' && t !== 'video-normalized')} />}
        <Choix nom="Région" valeur={region} changer={choisirRegion} options={optionsRegions(region)} />
      </div>
      <div class="actions">
        {compte.role === 'admin' && <BoutonIcone icone="delete" nom="Supprimer ce média" danger disabled={occupe} onClick={async () => {
          if (await confirmerSuppression('ce média', 'Le journal permet de revenir en arrière.'))
            await faire(() => api('DELETE', `medias/${m.id}`), 'Média supprimé.');
        }} />}
        <BoutonIcone icone="download" nom="Télécharger ce média" class="gauche" disabled={occupe} onClick={() =>
          faire(async () => {
            const r = await fetch(adresseMedia(m.id));
            if (!r.ok) throw new Error('Téléchargement impossible.');
            await enregistrer(await r.blob(), `${m.type}-${m.region}-${m.id}.${m.format}`);
          }, '', false)} />
        <Bouton genre="texte" onClick={() => fermer(false)}>Fermer</Bouton>
        {change && <Bouton genre="plein" occupe={occupe} onClick={() => faire(() => api('PUT', `medias/${m.id}`, { type, region }), 'Média modifié.')}>Enregistrer</Bouton>}
      </div>
    </Dialogue>
  );
}
