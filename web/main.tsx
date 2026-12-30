/// <reference path="./k3.d.ts" />
import './manuel';
import { K3UI } from '@kam3leon/k3ui/lazy';
import '@kam3leon/k3ui/k3ui.css';
import '@kam3leon/k3ui/fonts-ui.css';
import './style.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { api, compte, connexion, ErreurAppel, inscription, moi, surFermeture } from './api';
import { useChromeActuel } from './chrome';
import { Chargement, Hotes, signaler, Vide } from './composants';
import { Compte, MembresRedirect } from './compte';
import { FicheGenre, Genres } from './genres';
import { BoutonIconeK3, BoutonK3, ChampK3, Ms } from './k3';
import { Fiche, Jeux } from './jeux';
import { FicheSociete, Societes } from './compagnies';
import { Donnees, Journal, Roms, Systemes, Tableau } from './pages';
import { FicheSysteme } from './systeme';
import { useRoute } from './route';

type Destination = readonly [chemin: string, icone: string, nom: string];
const CATALOGUE: Destination[] = [
  ['compagnies', 'groups', 'Compagnies'],
  ['systemes', 'devices', 'Systèmes'],
  ['jeux', 'sports_esports', 'Jeux'],
  ['roms', 'folder_zip', 'ROMs'],
  ['genres', 'category', 'Genres'],
];
const ACCUEIL: Destination = ['', 'dashboard', 'Accueil'];
const JOURNAL: Destination = ['journal', 'history', 'Journal'];
const DONNEES: Destination = ['donnees', 'database', 'Données'];
const COMPTE: Destination = ['compte', 'person', 'Compte'];
const RESERVEES = new Set(['journal', 'donnees', 'membres']);

function Connexion({ entrer }: { entrer: () => void }) {
  const [mode, poserMode] = useState<'connexion' | 'inscription'>('connexion');
  const [identifiant, poserId] = useState('Kam3leoN');
  const [nom, poserNom] = useState('');
  const [email, poserEmail] = useState('');
  const [mot, poserMot] = useState('');
  const [confirm, poserConfirm] = useState('');
  const [erreur, dire] = useState('');
  const [occupe, attendre] = useState(false);
  const creer = mode === 'inscription';
  return (
    <main class="connexion">
      <k3-card variant="filled" class="connexion-carte">
        <form
          class="formulaire"
          onSubmit={async (e) => {
            e.preventDefault();
            if (creer && mot !== confirm) return dire('Les deux mots de passe ne correspondent pas.');
            attendre(true);
            dire('');
            try {
              if (creer) await inscription(identifiant, nom, email, mot);
              else await connexion(identifiant, mot);
              entrer();
            } catch (x) {
              dire((x as Error).message);
            }
            attendre(false);
          }}
        >
          <img src="/icones/icone.svg" alt="" width="64" height="64" class="connexion-logo" />
          <h1 class="k3-headline-medium">ScreenBox DB</h1>
          <p class="k3-body-medium doux">{creer ? 'Créez votre compte membre. Un administrateur pourra ensuite vous passer premium.' : 'Connexion à l’espace ScreenBox DB.'}</p>
          <ChampK3 label="Identifiant" valeur={identifiant} changer={poserId} autocomplete="username" required />
          {creer && <ChampK3 label="Nom" valeur={nom} changer={poserNom} autocomplete="name" />}
          {creer && <ChampK3 label="E-mail" valeur={email} changer={poserEmail} type="email" autocomplete="email" required />}
          <ChampK3
            label="Mot de passe" valeur={mot} changer={poserMot} type="password"
            autocomplete={creer ? 'new-password' : 'current-password'}
            required erreur={erreur} minLength={creer ? 10 : undefined}
            aide={creer ? '10 caractères au moins.' : undefined}
          />
          {creer && (
            <ChampK3 label="Confirmation" valeur={confirm} changer={poserConfirm} type="password" autocomplete="new-password" required />
          )}
          <div class="actions">
            <BoutonK3 variant="text" onClick={() => { poserMode(creer ? 'connexion' : 'inscription'); dire(''); poserMot(''); poserConfirm(''); if (!creer) { poserId(''); poserEmail(''); } else poserId('Kam3leoN'); }}>
              {creer ? 'J’ai déjà un compte' : 'Créer un compte'}
            </BoutonK3>
            <BoutonK3 type="submit" variant="filled" icone={creer ? 'person_add' : 'login'} loading={occupe}>
              {creer ? 'Créer mon compte' : 'Se connecter'}
            </BoutonK3>
          </div>
        </form>
      </k3-card>
    </main>
  );
}

/** Voile de chargement quand une page tarde (plus de 280 ms). */
function Passage() {
  const [long, poser] = useState(false);
  useEffect(() => {
    const voir = () => poser(document.documentElement.dataset.charge === 'long');
    const obs = new MutationObserver(voir);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-charge'] });
    voir();
    return () => obs.disconnect();
  }, []);
  if (!long) return null;
  return (
    <div class="passage" role="status" aria-live="polite">
      <k3-loading-indicator contained />
      <p class="k3-title-small">Chargement</p>
    </div>
  );
}

const lien = (c: string) => '#/' + c;
const estIci = (c: string, page: string, admin: boolean) =>
  c === page || (c === 'compte' && page === 'membres') || (!admin && page === '' && c === 'compagnies');

function Rail({ page, admin, sortir }: { page: string; admin: boolean; sortir: () => void }) {
  const debut = admin ? [ACCUEIL, ...CATALOGUE] : CATALOGUE;
  const fin = admin ? [JOURNAL, DONNEES, COMPTE] : [COMPTE];
  const toutes = [...debut, ...fin];
  return (
    <k3-nav-rail layout="modal" position="start" active={toutes.findIndex(([c]) => estIci(c, page, admin))}>
      {debut.map(([c, icone, nom]) => <k3-nav-item key={c || 'accueil'} icon={icone} label={nom} href={lien(c)} />)}
      {fin.map(([c, icone, nom]) => <k3-nav-item key={c} slot="trailing" icon={icone} label={nom} href={lien(c)} />)}
      <k3-nav-item slot="trailing" data-nav-aux icon="logout" label="Quitter" onClick={sortir} />
    </k3-nav-rail>
  );
}

function Barre({ page, admin }: { page: string; admin: boolean }) {
  return (
    <k3-nav-bar active={CATALOGUE.findIndex(([c]) => estIci(c, page, admin))}>
      {CATALOGUE.map(([c, icone, nom]) => <k3-nav-item key={c} icon={icone} label={nom} href={lien(c)} />)}
    </k3-nav-bar>
  );
}

function App() {
  const [etat, poser] = useState<'attente' | 'dehors' | 'dedans' | 'coupe'>('attente');
  const { chemin, p } = useRoute();
  const chrome = useChromeActuel();
  const verifier = () => {
    poser('attente');
    moi().then(
      () => poser('dedans'),
      (e) => poser(e instanceof ErreurAppel && e.statut === 401 ? 'dehors' : 'coupe'),
    );
  };
  useEffect(() => {
    document.getElementById('chargement')?.remove();
    surFermeture(() => poser('dehors'));
    verifier();
  }, []);
  const brut = chemin.startsWith('societes') ? `compagnies${chemin.slice(8)}` : chemin;
  const [page = '', id] = brut.split('/');
  useEffect(() => {
    if (chemin.startsWith('societes')) location.replace('#/' + brut + (p.size ? '?' + p : ''));
  }, [chemin, brut, p]);
  const admin = compte.role === 'admin';
  const toutes = admin ? [ACCUEIL, ...CATALOGUE, JOURNAL, DONNEES, COMPTE] : [...CATALOGUE, COMPTE];
  const destination = toutes.find(([c]) => estIci(c, page, admin));
  const titre = chrome.titre || destination?.[2] || 'ScreenBox DB';
  useEffect(() => {
    document.title = `${titre} · ScreenBox DB`;
  }, [titre]);

  if (etat === 'attente') return <Chargement texte="Ouverture de l’administration" />;
  if (etat === 'dehors') return <Connexion entrer={() => poser('dedans')} />;
  if (etat === 'coupe')
    return (
      <main class="ouverture">
        <Vide icone="cloud_off" titre="Base injoignable">
          <p>Vérifiez votre réseau, puis réessayez.</p>
          <BoutonK3 variant="filled" onClick={verifier}>Réessayer</BoutonK3>
        </Vide>
      </main>
    );
  const sortir = () => api('POST', 'deconnexion', {}).then(() => poser('dehors'), signaler);
  // Sur téléphone, la barre de navigation n'a que le catalogue : le reste passe par ce menu.
  const plus = admin ? [ACCUEIL, JOURNAL, DONNEES, COMPTE] : [COMPTE];
  const reserve = RESERVEES.has(page) && !admin;
  const connue = toutes.some(([c]) => c === page) || page === 'membres';
  return (
    <>
      <a class="saut" href="#contenu" onClick={(e) => (e.preventDefault(), document.getElementById('contenu')?.focus())}>
        Aller au contenu
      </a>
      <Rail page={page} admin={admin} sortir={sortir} />
      <Barre page={page} admin={admin} />
      <div class="coquille">
        <k3-top-app-bar sticky variant="small" scroll-target="defilement" subtitle={chrome.sousTitre ?? ''}>
          {chrome.retour && <BoutonIconeK3 slot="leading" icone="arrow_back" nom="Retour" href={chrome.retour} />}
          <h1 slot="headline" class="titre-barre">{titre}</h1>
          <div slot="trailing" id="actions-page" class="actions-page" />
          <k3-menu class="menu-plus" slot="trailing" position="bottom-end">
            <k3-icon-button slot="trigger" variant="standard" label="Plus">
              <Ms nom="more_vert" />
            </k3-icon-button>
            {plus.map(([c, icone, nom]) => (
              <k3-menu-item key={c || 'accueil'} onClick={() => { location.hash = lien(c); }}>
                <Ms nom={icone} slot="icon" />
                {nom}
              </k3-menu-item>
            ))}
            <k3-menu-item onClick={sortir}>
              <Ms nom="logout" slot="icon" />
              Quitter
            </k3-menu-item>
          </k3-menu>
        </k3-top-app-bar>
        <Passage />
        <div id="defilement" class="defilement k3-scroll">
          <main id="contenu" class="k3-container" tabIndex={-1} key={page}>
            {page === '' && (admin ? <Tableau /> : <Societes p={p} />)}
            {page === 'jeux' && (id === 'nouveau' && !admin ? <Vide icone="lock" titre="Réservé à l’administrateur"><BoutonK3 variant="filled" href="#/jeux">Retour aux jeux</BoutonK3></Vide> : id ? <Fiche key={id} id={id === 'nouveau' ? null : Number(id)} /> : <Jeux p={p} />)}
            {page === 'systemes' && (id ? <FicheSysteme id={id} /> : <Systemes />)}
            {page === 'compte' && <Compte onglet={id} />}
            {page === 'membres' && admin && <MembresRedirect />}
            {page === 'compagnies' && (id ? <FicheSociete genre={id} sid={brut.split('/')[2] ?? ''} /> : <Societes p={p} />)}
            {page === 'roms' && <Roms p={p} />}
            {page === 'genres' && (id ? <FicheGenre key={id} id={id} /> : <Genres p={p} />)}
            {page === 'journal' && admin && <Journal />}
            {page === 'donnees' && admin && <Donnees />}
            {reserve && <Vide icone="lock" titre="Réservé à l’administrateur"><BoutonK3 variant="filled" href="#/compte">Retour au compte</BoutonK3></Vide>}
            {!connue && <Vide icone="search_off" titre="Page inconnue"><BoutonK3 variant="filled" href="#/compagnies">Retour aux compagnies</BoutonK3></Vide>}
          </main>
        </div>
      </div>
    </>
  );
}

async function demarrer() {
  await K3UI.init({
    locale: 'fr-FR',
    direction: 'ltr',
    theme: {
      seed: '#0099ff',
      mode: 'dark',
      variant: 'tonalspot',
      contrast: 'auto',
      specVersion: '2025',
      motion: 'expressive',
    },
    motion: { reduce: 'system' },
    interaction: { ripple: true },
    overlays: { scrollLock: false },
    components: 'auto',
  });
  render(<><App /><Hotes /></>, document.getElementById('app')!);
}
void demarrer();
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js');
