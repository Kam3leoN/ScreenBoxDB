// Accueil, systèmes, compagnies, ROMs, journal et données.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { adresseMedia, adresseMediaSociete, api, compte, nb, octets, pluriel, quand, useApi } from './api';
import { Entete } from './chrome';
import { Alphas, annoncer, Attente, Bouton, BoutonIcone, Champ, comptesLettres, confirmer, confirmerSuppression, Dialogue, GroupeConnecte, Jauge, lettreDe, Panne, signaler, Vide, Zone } from './composants';
import { ImportRoms } from './import-roms';
import { Ms, RechercheK3 } from './k3';
import { CarteSysteme, FiltresDump, GrilleSystemes, Prefitres } from './nav';
import { EditerSysteme } from './systeme';
import { type Avance, dateFichier, enregistrer, manifeste, toutesLesFiches, toutLeCsv, toutTelecharger } from './fichiers';

export { Entete } from './chrome';

/** Vignette carrée d'un jeu : sa boîte, ou une manette. */
export function Vignette({ id, slot }: { id: number | null; slot?: string }) {
  return (
    <span class="vignette" slot={slot}>
      {id ? <img src={adresseMedia(id)} alt="" loading="lazy" decoding="async" /> : <Ms nom="sports_esports" />}
    </span>
  );
}

/** Pages précédente / suivante. */
export function Pages({ page, pages, changer }: { page: number; pages: number; changer: (p: number) => void }) {
  if (pages <= 1) return null;
  const aller = (p: number) => {
    changer(p);
    document.getElementById('defilement')?.scrollTo({ top: 0 });
  };
  return (
    <nav class="pages" aria-label="Pages">
      <BoutonIcone icone="chevron_left" nom="Page précédente" disabled={page <= 1} onClick={() => aller(page - 1)} />
      <span class="k3-label-large">Page {nb(page)} sur {nb(pages)}</span>
      <BoutonIcone icone="chevron_right" nom="Page suivante" disabled={page >= pages} onClick={() => aller(page + 1)} />
    </nav>
  );
}

/** Nombre de résultats, annoncé aux lecteurs d'écran. */
export function Resultats({ children }: { children: ComponentChildren }) {
  return <p class="compte k3-label-large" role="status">{children}</p>;
}

export function Recherche({ valeur, changer, nom }: { valeur: string; changer: (v: string) => void; nom: string }) {
  return <RechercheK3 valeur={valeur} changer={changer} nom={nom} />;
}

const CONSO: [string, string, ((n: number) => string)?][] = [
  ['octets', 'Données sorties ce mois-ci'],
  ['calcul', 'Calcul de la base ce mois-ci', (n) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} h`],
  ['demandes', 'Demandes ce mois-ci', nb],
  ['stockage', 'Médias stockés'],
  ['base', 'Taille de la base'],
];

export function Tableau() {
  const { donnees: d, erreur, recharger } = useApi('tableau');
  if (erreur) return <Panne erreur={erreur} recharger={recharger} />;
  if (!d) return <><Entete titre="Accueil" /><Attente /></>;
  const e = d.etat;
  const max = Math.max(1, ...d.parSysteme.map((s: any) => s.jeux));
  const chiffres: [string, number, string, string][] = [
    ['#/systemes', d.nombres.systemes, 'système', 'systèmes'],
    ['#/compagnies?genre=fabricants', d.nombres.fabricants, 'fabricant', 'fabricants'],
    ['#/compagnies?genre=developpeurs', d.nombres.developpeurs, 'développeur', 'développeurs'],
    ['#/compagnies', d.nombres.compagnies ?? 0, 'compagnie', 'compagnies'],
    ['#/genres', d.nombres.genres ?? 0, 'genre', 'genres'],
    ['#/jeux', d.nombres.medias, 'média', 'médias'],
    ['#/roms', d.nombres.roms, 'fichier de jeu', 'fichiers de jeu'],
  ];
  return (
    <>
      <Entete titre="Accueil">
        <Bouton genre="plein" icone="add" href="#/jeux/nouveau">Nouveau jeu</Bouton>
      </Entete>
      {compte.role === 'admin' && !e.ouvert && <p class="alerte" role="alert"><Ms nom="warning" />Plafond du mois atteint : la lecture publique est coupée jusqu’au 1er du mois prochain.</p>}
      {compte.role === 'admin' && !e.ajouts && <p class="alerte" role="alert"><Ms nom="warning" />Plus de place : supprimez des fiches ou des médias, puis videz la corbeille.</p>}
      <div class="k3-layout-grid tableau">
        <k3-card variant="filled" class="heros demi">
          <a href="#/jeux" class="grand-nombre"><strong class="k3-display-large-emphasized">{nb(d.nombres.jeux)}</strong> <span class="k3-headline-small">{d.nombres.jeux > 1 ? 'jeux' : 'jeu'}</span></a>
          <ul class="chiffres">
            {chiffres.map(([h, n, un, des]) => (
              <li key={h + un}><a href={h}><strong>{nb(n)}</strong> {n > 1 ? des : un}</a></li>
            ))}
          </ul>
          {d.nombres.jeux > 0 && (
            <div slot="actions" class="rangee">
              <Bouton href="#/jeux?manque=box-2D" icone="image_not_supported">{nb(d.nombres.sans_boite)} sans boîte</Bouton>
              <Bouton href="#/jeux?manque=texte" icone="notes">{nb(d.nombres.sans_texte)} sans texte</Bouton>
            </div>
          )}
        </k3-card>
        {compte.role === 'admin' && (
          <k3-card variant="filled" class="demi conso">
            <h2 slot="headline">Consommation</h2>
            <div class="jauges">
              {CONSO.map(([c, nom, ecrire]) => (
                <Jauge key={c} nom={nom} valeur={e.usage[c]} plafond={e.plafonds[c]} limite={e.limites[c]} ecrire={ecrire} />
              ))}
            </div>
            <p class="k3-body-small doux">Tout s’arrête à 80 % des limites gratuites. Le temps de calcul est une estimation.</p>
          </k3-card>
        )}
        <k3-card variant="filled" class="demi">
          <h2 slot="headline">Derniers changements</h2>
          {d.recents.length ? (
            <k3-list variant="standard" label="Derniers changements">
              {d.recents.map((j: any) => (
                <k3-list-item key={j.id} href={'#/jeux/' + j.id}>
                  <Vignette id={j.boite} slot="leading" />
                  <span slot="headline">{j.titre}</span>
                  <span slot="supporting">{j.systeme_nom} · {quand(j.maj)}</span>
                </k3-list-item>
              ))}
            </k3-list>
          ) : <p class="doux">Aucune fiche pour l’instant. Celles que ScreenBox valide arriveront ici.</p>}
        </k3-card>
        {d.parSysteme.length > 0 && (
          <k3-card variant="filled" class="demi">
            <h2 slot="headline">Systèmes les plus remplis</h2>
            <k3-list variant="standard" label="Systèmes les plus remplis">
              {d.parSysteme.map((s: any) => (
                <k3-list-item key={s.id} href={'#/jeux?systeme=' + s.id}>
                  <span slot="headline">{s.nom}</span>
                  <k3-progress slot="supporting" value={s.jeux / max} show-stop="false" aria-label={`${s.nom} : ${pluriel(s.jeux, 'jeu', 'jeux')}`} />
                  <span slot="trailing" class="k3-label-large">{nb(s.jeux)}</span>
                </k3-list-item>
              ))}
            </k3-list>
          </k3-card>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- systèmes

export function Systemes() {
  const { donnees, erreur, recharger } = useApi('systemes');
  const [filtre, filtrer] = useState('');
  const [categorie, poserCat] = useState('');
  const [fabricant, poserFab] = useState('');
  const [alpha, poserAlpha] = useState('');
  const [ouvert, ouvrir] = useState<any>(null);
  const net = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const tous = donnees?.systemes ?? [];
  const cats = [...new Set(tous.map((s: any) => s.categorie).filter(Boolean))] as string[];
  const fabs = (() => {
    const m = new Map<string, { id: string; nom: string; logo?: number | null }>();
    for (const s of tous) {
      if (!s.fabricant) continue;
      const id = String(s.fabricant_id ?? s.fabricant);
      if (!m.has(id)) m.set(id, { id, nom: s.fabricant, logo: s.logo });
    }
    return [...m.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  })();
  const base = tous.filter((s: any) =>
    net([s.id, s.nom, s.fabricant, ...s.alias, ...Object.values(s.lanceurs ?? {}).flat()].join(' ')).includes(net(filtre.trim()))
    && (!categorie || s.categorie === categorie)
    && (!fabricant || String(s.fabricant_id ?? s.fabricant) === fabricant),
  );
  const lettres = comptesLettres(base.map((s: any) => s.nom));
  const liste = base.filter((s: any) => !alpha || lettreDe(s.nom) === alpha);
  return (
    <>
      <Entete titre="Systèmes" sousTitre={donnees ? pluriel(tous.length, 'système') : undefined}>
        {compte.role === 'admin' && (
          <Bouton genre="plein" icone="add" onClick={() => ouvrir({ nouveau: true, id: '', nom: '', fabricant: '', categorie: 'console', annee: '', ordre: 1000, alias: [] })}>
            Nouveau
          </Bouton>
        )}
      </Entete>
      <div class="outils"><Recherche valeur={filtre} changer={filtrer} nom="Chercher un système" /></div>
      {donnees && (
        <Prefitres
          categories={cats} fabricants={fabs} categorie={categorie} fabricant={fabricant}
          changer={(c) => {
            if (c.categorie !== undefined) poserCat(c.categorie);
            if (c.fabricant !== undefined) poserFab(c.fabricant);
          }}
        />
      )}
      <Alphas valeur={alpha} changer={poserAlpha} lettres={donnees ? lettres : undefined} />
      {erreur ? <Panne erreur={erreur} recharger={recharger} /> : !donnees ? <Attente /> : !liste.length ? (
        <Vide icone="devices" titre="Aucun système trouvé" />
      ) : (
        <>
          <Resultats>{pluriel(liste.length, 'système')}</Resultats>
          <ul class="grille-cartes k3-layout-grid" aria-label="Systèmes">
            {liste.map((s: any) => (
              <li key={s.id}>
                <a class="lien-carte" href={'#/systemes/' + s.id}><CarteSysteme s={s} /></a>
              </li>
            ))}
          </ul>
        </>
      )}
      {compte.role === 'admin' && ouvert && <EditerSysteme s={ouvert} fermer={(change) => (ouvrir(null), change && recharger())} />}
    </>
  );
}

// ---------------------------------------------------------------- compagnies

const GENRES = [
  ['toutes', 'Toutes', 'compagnies', 'compagnie', 'compagnies'],
  ['fabricants', 'Fabricants', 'systemes', 'système', 'systèmes'],
  ['developpeurs', 'Développeurs', 'jeux', 'jeu', 'jeux'],
  ['editeurs', 'Éditeurs', 'jeux', 'jeu', 'jeux'],
] as const;

const changerListe = (base: string, p: URLSearchParams, c: Record<string, string>) => {
  const q = new URLSearchParams(p);
  if (!('page' in c)) q.delete('page');
  for (const [k, v] of Object.entries(c)) v ? q.set(k, v) : q.delete(k);
  location.replace('#/' + base + (q.size ? '?' + q : ''));
};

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
  const liste = toutes
    ? (donnees?.compagnies ?? [])
    : (donnees?.[genre] ?? []).filter((s: any) => net([s.nom, s.pays, s.site].join(' ')).includes(net(texte.trim())));
  const cible = toutes ? 'compagnies' : genre;
  const total = toutes ? donnees?.total ?? 0 : liste.length;
  return (
    <>
      <Entete titre="Compagnies" sousTitre={donnees ? pluriel(total, meta[1] === 'Toutes' ? 'compagnie' : meta[1].slice(0, -1).toLowerCase(), meta[1] === 'Toutes' ? 'compagnies' : meta[1].toLowerCase()) : undefined}>
        {compte.role === 'admin' && <Bouton genre="plein" icone="add" onClick={() => ouvrir({ nouveau: true, nom: '', pays: '', annee: '', site: '', notes: '' })}>Nouveau</Bouton>}
      </Entete>
      <div class="outils">
        <GroupeConnecte nom="Liste" valeur={genre === 'toutes' ? '' : genre} changer={(v) => { location.hash = '#/compagnies?genre=' + (v || 'toutes'); }} options={GENRES.map((g) => [g[0] === 'toutes' ? '' : g[0], g[1]])} />
        <Recherche valeur={texte} changer={saisir} nom="Chercher une compagnie" />
      </div>
      {toutes && <Alphas valeur={p.get('alpha') ?? ''} changer={(alpha) => changerListe('compagnies', p, { alpha, genre: 'toutes' })} lettres={donnees?.lettres} />}
      {erreur ? <Panne erreur={erreur} recharger={recharger} /> : !donnees ? <Attente /> : !liste.length ? (
        <Vide icone="groups" titre="Aucune compagnie" />
      ) : (
        <>
          <Resultats>{pluriel(total, meta[1] === 'Toutes' ? 'compagnie' : meta[1].slice(0, -1).toLowerCase(), meta[1] === 'Toutes' ? 'compagnies' : meta[1].toLowerCase())}</Resultats>
          <ul class="grille-cartes k3-layout-grid" aria-label="Compagnies">
            {liste.map((s: any) => (
              <li key={s.id}>
                <a class="lien-carte" href={`#/compagnies/${cible}/${s.id}`}>
                  <k3-card variant="filled" class="carte-systeme">
                    <span class="carte-logo" aria-hidden="true">{(s.logo_id || s.logo) ? <img src={adresseMediaSociete(s.logo_id ?? s.logo)} alt="" loading="lazy" decoding="async" /> : null}</span>
                    <span slot="headline">{s.nom}</span>
                    <span slot="subhead">{[s.ss_nom && s.ss_nom !== s.nom ? s.ss_nom : '', s.pays, s.annee].filter(Boolean).join(' · ') || '—'}</span>
                    <span class={(s.nombre || s.jeux_edites || s.jeux_developpes) ? 'compteur plein' : 'compteur'}>
                      {toutes
                        ? [s.jeux_edites != null ? pluriel(s.jeux_edites, 'édité', 'édités') : '', s.jeux_developpes != null ? pluriel(s.jeux_developpes, 'développé', 'développés') : ''].filter(Boolean).join(' · ') || '—'
                        : s.nombre ? pluriel(s.nombre, meta[3], meta[4]) : 'aucun lien'}
                    </span>
                  </k3-card>
                </a>
              </li>
            ))}
          </ul>
          {toutes && <Pages page={donnees.page} pages={donnees.pages} changer={(n) => changerListe('compagnies', p, { page: String(n), genre: 'toutes' })} />}
          {toutes && <Alphas bas valeur={p.get('alpha') ?? ''} changer={(alpha) => changerListe('compagnies', p, { alpha, genre: 'toutes' })} lettres={donnees.lettres} />}
        </>
      )}
      {compte.role === 'admin' && ouvert && <EditerSociete genre={cible} s={ouvert} fermer={(change) => (ouvrir(null), change && recharger())} />}
    </>
  );
}

export function FicheSociete({ genre, sid }: { genre: string; sid: string }) {
  const meta = GENRES.find((g) => g[0] === genre || g[2] === genre);
  const id = /^\d{1,9}$/.test(sid) ? sid : '';
  const { donnees, erreur, recharger } = useApi(meta && id ? `${meta[2] === 'compagnies' || genre === 'compagnies' || genre === 'toutes' ? 'compagnies' : genre}/${id}` : null);
  const [ouvert, ouvrir] = useState(false);
  const liste = genre === 'toutes' || genre === 'compagnies' ? 'compagnies' : genre;
  const retour = `#/compagnies?genre=${liste === 'compagnies' ? 'toutes' : liste}`;
  if (!meta || !id) return <Vide icone="groups" titre="Compagnie inconnue"><Bouton genre="plein" href="#/compagnies">Retour</Bouton></Vide>;
  if (erreur) return <Panne erreur={erreur} recharger={recharger} />;
  if (!donnees) return <><Entete titre="Compagnie" retour={retour} /><Attente /></>;
  const f = donnees.fiche;
  const logo = (f.medias ?? []).find((m: any) => m.type === 'logo') ?? (f.medias ?? [])[0];
  const mono = (f.medias ?? []).find((m: any) => m.type === 'logo-mono');
  const role = meta[1] === 'Toutes' ? 'Compagnie' : meta[1].slice(0, -1);
  return (
    <>
      <Entete titre={f.nom} retour={retour} sousTitre={role}>
        {compte.role === 'admin' && <Bouton genre="plein" icone="edit" onClick={() => ouvrir(true)}>Modifier</Bouton>}
      </Entete>
      <div class="k3-layout-grid">
        <k3-card variant="filled" class="k3-col-full">
          <div class="societe-tete">
            {logo && <img class="societe-logo" src={adresseMediaSociete(logo.id)} alt="" />}
            {mono && <img class="societe-logo mono" src={adresseMediaSociete(mono.id)} alt="" />}
            <div class="pile">
              {f.ss_nom && f.ss_nom !== f.nom && <p class="k3-title-medium">{f.ss_nom}</p>}
              <p class="k3-body-medium">{[f.pays, f.annee].filter(Boolean).join(' · ') || 'Pays et année non renseignés.'}</p>
              {f.site && /^https:\/\//i.test(f.site) && <p class="k3-body-medium"><a class="lien" href={f.site} rel="noreferrer noopener" target="_blank">{f.site}</a></p>}
            </div>
          </div>
          <ul class="chiffres">
            <li><strong>{f.jeux_edites ?? '—'}</strong> jeux édités</li>
            <li><strong>{f.jeux_developpes ?? '—'}</strong> jeux développés</li>
            <li><strong>{f.hacks ?? '—'}</strong> hacks</li>
            <li><strong>{nb(donnees.systemes.length)}</strong> {donnees.systemes.length > 1 ? 'systèmes' : 'système'} ici</li>
            <li><strong>{nb(donnees.jeux.length)}</strong> {donnees.jeux.length > 1 ? 'jeux' : 'jeu'} ici</li>
          </ul>
          {f.notes && <p class="notes k3-body-medium">{f.notes}</p>}
        </k3-card>
        <k3-card variant="filled" class="demi">
          <h2 slot="headline">Systèmes</h2>
          {donnees.systemes.length ? (
            <k3-list variant="standard" label="Systèmes">
              {donnees.systemes.map((s: any) => (
                <k3-list-item key={s.id} href={'#/systemes/' + s.id}>
                  <span slot="headline">{s.nom}</span>
                  <span slot="supporting">{[s.categorie, s.annee, s.jeux ? pluriel(s.jeux, 'jeu', 'jeux') : ''].filter(Boolean).join(' · ')}</span>
                </k3-list-item>
              ))}
            </k3-list>
          ) : <p class="doux">Aucun système relié dans cette base.</p>}
        </k3-card>
        <k3-card variant="filled" class="demi">
          <h2 slot="headline">Jeux</h2>
          {donnees.jeux.length ? (
            <k3-list variant="standard" label="Jeux">
              {donnees.jeux.map((j: any) => (
                <k3-list-item key={j.id} href={'#/jeux/' + j.id}>
                  <span slot="headline">{j.titre}</span>
                  <span slot="supporting">{[j.systeme_nom, j.annee].filter(Boolean).join(' · ')}</span>
                </k3-list-item>
              ))}
            </k3-list>
          ) : <p class="doux">Aucun jeu relié dans cette base.</p>}
        </k3-card>
      </div>
      {compte.role === 'admin' && ouvert && <EditerSociete genre={liste} s={f} fermer={(change) => (ouvrir(false), change && recharger())} />}
    </>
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
          const corps = { nom: f.nom, pays: f.pays, annee: f.annee, site: f.site, notes: f.notes };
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

// ---------------------------------------------------------------- ROMs

export function Roms({ p }: { p: URLSearchParams }) {
  const [texte, saisir] = useState(p.get('recherche') ?? '');
  const [depot, ouvrirDepot] = useState(false);
  useEffect(() => {
    if (texte === (p.get('recherche') ?? '')) return;
    const t = setTimeout(() => changerListe('roms', p, { recherche: texte }), 300);
    return () => clearTimeout(t);
  }, [texte, p]);
  const q = new URLSearchParams({
    recherche: p.get('recherche') ?? '', systeme: p.get('systeme') ?? '', alpha: p.get('alpha') ?? '', page: p.get('page') ?? '1',
    dump: p.get('dump') ?? '', langue: p.get('langue') ?? '',
  });
  const { donnees: d, erreur, charge, recharger } = useApi('roms?' + q);
  const { donnees: s } = useApi('systemes');
  const systemes: [string, string][] = [['', 'Tous les systèmes'], ...(s?.systemes ?? []).map((x: any) => [x.id, x.nom] as [string, string])];
  const cats = [...new Set((s?.systemes ?? []).map((x: any) => x.categorie).filter(Boolean))] as string[];
  const fabs = (() => {
    const m = new Map<string, { id: string; nom: string; logo?: number | null }>();
    for (const x of s?.systemes ?? []) {
      if (!x.fabricant) continue;
      const id = String(x.fabricant_id ?? x.fabricant);
      if (!m.has(id)) m.set(id, { id, nom: x.fabricant, logo: x.logo });
    }
    return [...m.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  })();
  const visibles = (s?.systemes ?? []).filter((x: any) =>
    (!p.get('categorie') || x.categorie === p.get('categorie'))
    && (!p.get('fabricant') || String(x.fabricant_id ?? x.fabricant) === p.get('fabricant')),
  );
  const roms: any[] = d?.roms ?? [];
  return (
    <>
      <Entete titre="ROMs" sousTitre={d ? pluriel(d.total, 'fichier', 'fichiers') : undefined}>
        {compte.role === 'admin' && <Bouton genre="plein" icone="folder_zip" onClick={() => ouvrirDepot(true)}>Ajouter depuis des fichiers</Bouton>}
      </Entete>
      <div class="outils">
        <Recherche valeur={texte} changer={saisir} nom="Chercher un fichier, un jeu ou une empreinte" />
      </div>
      {s && (
        <>
          <Prefitres
            categories={cats} fabricants={fabs}
            categorie={p.get('categorie') ?? ''} fabricant={p.get('fabricant') ?? ''}
            changer={(c) => changerListe('roms', p, { categorie: c.categorie ?? p.get('categorie') ?? '', fabricant: c.fabricant ?? p.get('fabricant') ?? '', systeme: '' })}
          />
          <GrilleSystemes systemes={visibles} valeur={p.get('systeme') ?? ''} changer={(systeme) => changerListe('roms', p, { systeme })} tous="Tous les systèmes" />
        </>
      )}
      <FiltresDump dump={p.get('dump') ?? ''} langue={p.get('langue') ?? ''} changer={(c) => changerListe('roms', p, { dump: c.dump ?? p.get('dump') ?? '', langue: c.langue ?? p.get('langue') ?? '' })} />
      <Alphas valeur={p.get('alpha') ?? ''} changer={(alpha) => changerListe('roms', p, { alpha })} lettres={d?.lettres} />
      {erreur ? <Panne erreur={erreur} recharger={recharger} /> : !d ? <Attente lignes={8} /> : !roms.length ? (
        <Vide icone="folder_zip" titre="Aucun fichier de jeu">
          <p>Déposez un ZIP ou un dossier : seules les empreintes sont enregistrées. Aucun fichier ROM n’est hébergé ici.</p>
        </Vide>
      ) : (
        <>
          <Resultats>{pluriel(d.total, 'fichier', 'fichiers')}</Resultats>
          <k3-list variant="segmented" label="Fichiers de jeu" class={charge ? 'charge' : ''}>
            {roms.map((r) => (
              <k3-list-item key={r.id} href={'#/jeux/' + r.jeu_id} lines="three">
                <span slot="leading" class="vignette"><Ms nom="folder_zip" /></span>
                <span slot="headline">{r.nom}</span>
                <span slot="supporting">
                  {[r.titre, r.systeme_nom, r.dump && r.dump !== 'inconnu' ? r.dump : '', (r.langues ?? []).join(', '), r.taille != null ? octets(r.taille) : ''].filter(Boolean).join(' · ')}
                  <span class="hash">{[r.crc && `CRC ${r.crc}`, r.md5 && `MD5 ${r.md5}`, r.sha1 && `SHA-1 ${r.sha1}`].filter(Boolean).join(' · ') || 'Empreinte absente'}</span>
                </span>
              </k3-list-item>
            ))}
          </k3-list>
          <Pages page={d.page} pages={d.pages} changer={(n) => changerListe('roms', p, { page: String(n) })} />
          <Alphas bas valeur={p.get('alpha') ?? ''} changer={(alpha) => changerListe('roms', p, { alpha })} lettres={d.lettres} />
        </>
      )}
      {compte.role === 'admin' && depot && <ImportRoms systeme={p.get('systeme') ?? ''} systemes={systemes} fermer={() => ouvrirDepot(false)} fini={recharger} />}
    </>
  );
}

// ---------------------------------------------------------------- journal

const ACTIONS: Record<string, [string, string]> = {
  creer: ['add', 'Création'], modifier: ['edit', 'Modification'], supprimer: ['delete', 'Suppression'], annuler: ['undo', 'Retour en arrière'],
};
const CHAMPS: Record<string, string> = {
  sorties: 'régions', textes: 'textes', roms: 'fichiers', medias: 'médias', annee: 'année', developpeur: 'développeur', editeur: 'éditeur', systeme: 'système',
};

export function Journal() {
  const { donnees, erreur, recharger } = useApi('journal');
  const [suite, poserSuite] = useState<any[]>([]);
  const [suivant, poserSuivant] = useState<number | null>(null);
  useEffect(() => {
    poserSuite([]);
    poserSuivant(donnees?.suivant ?? null);
  }, [donnees]);
  const annuler = async (l: any) => {
    const oui = await confirmer({
      titre: 'Revenir en arrière ?', action: 'Revenir en arrière',
      texte: `L’état d’avant sera remis pour ${pluriel(l.nombre, 'élément')}. Ce retour pourra lui aussi être annulé.`,
    });
    if (!oui) return;
    try {
      await api('POST', 'journal/annuler', { lot: l.lot });
      annoncer('État précédent remis.');
      recharger();
    } catch (e) {
      signaler(e);
    }
  };
  if (erreur) return <Panne erreur={erreur} recharger={recharger} />;
  const lots = [...(donnees?.lots ?? []), ...suite];
  return (
    <>
      <Entete titre="Journal" />
      {!donnees ? <Attente /> : !lots.length ? <Vide icone="history" titre="Aucun changement" /> : (
        <k3-list variant="segmented" label="Journal" class="journal">
          {lots.map((l) => {
            const [icone, nom] = ACTIONS[l.action] ?? ['edit', l.action];
            const lien = l.nombre === 1 && l.cible === 'jeu' && l.action !== 'supprimer' ? '#/jeux/' + l.cible_id : null;
            const titre = l.titres.join(', ') + (l.nombre > l.titres.length ? `… (${nb(l.nombre)})` : '');
            return (
              <k3-list-item key={l.lot} class={`${l.action} ${l.annule ? 'annule' : ''}`}>
                <span slot="leading" class="pastille"><Ms nom={icone} /></span>
                <span slot="headline">{lien ? <a class="lien" href={lien}>{titre}</a> : titre}</span>
                <span slot="supporting">
                  {nom}{l.action === 'modifier' && l.resume ? ` : ${l.resume.split(', ').map((c: string) => CHAMPS[c] ?? c).join(', ')}` : ''}
                  {' · '}{l.auteur === 'screenbox' ? 'ScreenBox' : 'vous'} · {quand(l.date)}{l.annule ? ' · annulé' : ''}
                </span>
                {!l.annule && <span slot="trailing"><BoutonIcone icone="undo" nom={`Annuler : ${nom}, ${titre}`} onClick={() => annuler(l)} /></span>}
              </k3-list-item>
            );
          })}
        </k3-list>
      )}
      {suivant && (
        <div class="centre">
          <Bouton onClick={() => api('GET', 'journal?avant=' + suivant).then((d) => (poserSuite([...suite, ...d.lots]), poserSuivant(d.suivant)), signaler)}>
            Voir plus
          </Bouton>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- données

export function Donnees() {
  const [occupe, attendre] = useState('');
  const [avance, avancer] = useState<Avance | null>(null);
  const arret = useRef<AbortController | null>(null);
  const fichier = useRef<HTMLInputElement>(null);
  const { donnees: t, recharger } = useApi('tableau');

  const faire = async (nom: string, f: () => Promise<unknown>) => {
    attendre(nom);
    try {
      await f();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') signaler(e);
    }
    attendre('');
    avancer(null);
  };
  const tout = () =>
    faire('tout', async () => {
      // Le choix du dossier doit suivre le clic sans attendre.
      const dossier = window.showDirectoryPicker && !window.ScreenBoxAndroid ? await window.showDirectoryPicker({ mode: 'readwrite', id: 'screenbox-db' }) : null;
      const m = await manifeste();
      const oui = await confirmer({
        titre: 'Tout télécharger ?', action: 'Télécharger',
        texte: `Toutes les fiches et ${pluriel(m.medias.length, 'média')}, soit ${octets(m.octets)}. ${dossier ? 'Les médias déjà présents dans le dossier sont gardés.' : 'Le tout arrive en archives ZIP de 200 Mo au plus.'}`,
      });
      if (!oui) return;
      arret.current = new AbortController();
      await toutTelecharger(m.medias, dossier, avancer, arret.current.signal);
      annoncer(arret.current.signal.aborted ? 'Téléchargement arrêté.' : 'Tout est téléchargé.');
    });
  const importer = (f: File) =>
    faire('import', async () => {
      let j: any;
      try {
        j = JSON.parse(await f.text());
      } catch {
        throw new Error('Ce fichier n’est pas un export de ScreenBox DB.');
      }
      if (j?.format !== 'screenbox-db/1') throw new Error('Ce fichier n’est pas un export de ScreenBox DB.');
      const oui = await confirmer({
        titre: 'Importer ces données ?', action: 'Importer',
        texte: `${pluriel(j.systemes?.length ?? 0, 'système')} et ${pluriel(j.fiches?.length ?? 0, 'fiche')}. Les fiches déjà connues sont mises à jour.`,
      });
      if (!oui) return;
      const lot = crypto.randomUUID();
      const bilan = { crees: 0, modifies: 0, inchanges: 0, erreurs: [] as string[], medias: 0 };
      const envoyer = async (corps: object) => {
        const r = await api('POST', 'import', { lot, ...corps });
        for (const c of ['crees', 'modifies', 'inchanges'] as const) bilan[c] += r[c];
        bilan.erreurs.push(...r.erreurs);
        bilan.medias += r.medias.length;
      };
      await envoyer({ systemes: j.systemes ?? [] });
      const fiches: object[] = j.fiches ?? [];
      for (let i = 0; i < fiches.length; ) {
        const paquet: object[] = [];
        for (let poids = 0; i < fiches.length && paquet.length < 50; i++) {
          poids += JSON.stringify(fiches[i]).length * 2;
          if (poids > 3e6 && paquet.length) break;
          paquet.push(fiches[i]!);
        }
        await envoyer({ fiches: paquet });
        avancer({ fait: i, total: fiches.length, texte: `${nb(i)} sur ${pluriel(fiches.length, 'fiche')}` });
      }
      recharger();
      await confirmer({
        titre: 'Import terminé', action: 'Fermer',
        texte: (
          <>
            <p>{pluriel(bilan.crees, 'fiche créée', 'fiches créées')}, {pluriel(bilan.modifies, 'modifiée')}, {pluriel(bilan.inchanges, 'inchangée')}.</p>
            {bilan.medias > 0 && <p>{pluriel(bilan.medias, 'média manque', 'médias manquent')} : relancez « npm run restaurer » sur le PC pour les renvoyer.</p>}
            {bilan.erreurs.length > 0 && <ul>{bilan.erreurs.slice(0, 20).map((e) => <li key={e}>{e}</li>)}</ul>}
          </>
        ),
      });
    });

  return (
    <>
      <Entete titre="Données" />
      {avance && (
        <k3-card variant="filled" class="avance" role="status">
          <k3-progress value={avance.fait / (avance.total || 1)} label={avance.texte} show-percent />
          {occupe === 'tout' && <div slot="actions"><Bouton genre="texte" onClick={() => arret.current?.abort()}>Arrêter</Bouton></div>}
        </k3-card>
      )}
      <div class="k3-layout-grid donnees">
        <k3-card variant="filled" class="heros demi">
          <h2 slot="headline">Tout télécharger</h2>
          <p class="k3-body-medium">Fiches et médias, pour garder une copie complète chez vous.</p>
          <div slot="actions">
            <Bouton genre="plein" icone="cloud_download" occupe={occupe === 'tout'} disabled={!!occupe} onClick={tout}>Tout télécharger</Bouton>
          </div>
        </k3-card>
        <k3-card variant="filled" class="demi">
          <h2 slot="headline">Fiches seules</h2>
          <p class="k3-body-medium doux">Le JSON se réimporte ici. Le CSV s’ouvre dans un tableur.</p>
          <div slot="actions" class="rangee">
            <Bouton icone="download" occupe={occupe === 'json'} disabled={!!occupe} onClick={() => faire('json', async () => enregistrer(await toutesLesFiches(() => undefined), `screenbox-db-${dateFichier()}.json`))}>JSON</Bouton>
            <Bouton icone="download" occupe={occupe === 'csv'} disabled={!!occupe} onClick={() => faire('csv', async () => enregistrer(await toutLeCsv(), `screenbox-db-${dateFichier()}.csv`))}>CSV</Bouton>
            <Bouton icone="upload" occupe={occupe === 'import'} disabled={!!occupe} onClick={() => fichier.current?.click()}>Importer</Bouton>
          </div>
          <input ref={fichier} type="file" accept=".json,application/json" hidden onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (f) void importer(f);
          }} />
        </k3-card>
        <k3-card variant="filled" class="demi">
          <h2 slot="headline">Corbeille</h2>
          <p class="k3-body-medium doux">{t ? (t.etat.usage.corbeille ? `${octets(t.etat.usage.corbeille)} de médias sans fiche, effacés après 30 jours.` : 'Aucun média à effacer.') : 'Lecture…'}</p>
          <div slot="actions">
            <Bouton icone="restore_from_trash" disabled={!t?.etat.usage.corbeille || !!occupe} occupe={occupe === 'corbeille'} onClick={async () => {
              if (await confirmerSuppression('le contenu de la corbeille', 'Ces médias ne pourront plus être rétablis depuis le journal.', { action: 'Vider' }))
                await faire('corbeille', async () => {
                  const r = await api('POST', 'corbeille/vider', {});
                  annoncer(`${octets(r.octets)} libérés.`);
                  recharger();
                });
            }}>Vider la corbeille</Bouton>
          </div>
        </k3-card>
        <k3-card variant="outlined" class="demi sensible">
          <h2 slot="headline">Tout supprimer</h2>
          <p class="k3-body-medium doux">Retire toutes les fiches de jeux. Les systèmes restent, et le journal permet de revenir en arrière.</p>
          <div slot="actions">
            <Bouton genre="danger" icone="delete" disabled={!t?.nombres.jeux || !!occupe} onClick={async () => {
              if (await confirmerSuppression('toutes les fiches', `${pluriel(t.nombres.jeux, 'jeu', 'jeux')} et leurs médias. Téléchargez d’abord une copie.`, { action: 'Tout supprimer', mot: 'TOUT SUPPRIMER' }))
                await faire('raz', async () => {
                  const r = await api('POST', 'jeux/supprimer', { tout: true, confirmation: 'TOUT SUPPRIMER' });
                  annoncer(`${pluriel(r.supprimes, 'jeu supprimé', 'jeux supprimés')}.`);
                  recharger();
                });
            }}>Tout supprimer</Bouton>
          </div>
        </k3-card>
      </div>
    </>
  );
}

