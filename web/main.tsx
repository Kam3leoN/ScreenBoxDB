/// <reference path="./k3.d.ts" />
import { K3UI } from '@kam3leon/k3ui';
import '@kam3leon/k3ui/k3ui.css';
import '@kam3leon/k3ui/fonts-ui.css';
import './style.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { api, compte, connexion, ErreurAppel, inscription, moi, surFermeture } from './api';
import { Chargement, Hotes, signaler, Vide } from './composants';
import { Compte, MembresRedirect } from './compte';
import { BoutonK3, ChampK3, Ms } from './k3';
import { Fiche, Jeux } from './jeux';
import { Donnees, FicheSociete, Genres, Journal, Roms, Societes, Systemes, Tableau } from './pages';
import { FicheSysteme } from './systeme';
import { useRoute } from './route';

const MENU_CATALOGUE = [
  ['compagnies', 'groups', 'Compagnies'],
  ['systemes', 'devices', 'Systèmes'],
  ['jeux', 'sports_esports', 'Jeux'],
  ['roms', 'folder_zip', 'ROMs'],
  ['genres', 'category', 'Genres'],
] as const;
const MENU_ADMIN = [
  ...MENU_CATALOGUE,
  ['journal', 'history', 'Journal'],
  ['donnees', 'database', 'Données'],
  ['', 'dashboard', 'Accueil'],
  ['compte', 'person', 'Compte'],
] as const;
const MENU_MEMBRE = [...MENU_CATALOGUE, ['compte', 'person', 'Compte']] as const;
const MENU_BARRE = MENU_CATALOGUE;
const MENU_PLUS_ADMIN = [
  ['', 'dashboard', 'Accueil'],
  ['journal', 'history', 'Journal'],
  ['donnees', 'database', 'Données'],
  ['compte', 'person', 'Compte'],
] as const;
const MENU_PLUS_MEMBRE = [['compte', 'person', 'Compte']] as const;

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
      <form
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
        <img src="/icones/icone.svg" alt="" width="72" height="72" />
        <h1>ScreenBox DB</h1>
        <p>{creer ? 'Créez votre compte membre. Un administrateur pourra ensuite vous passer premium.' : 'Connexion à l’espace ScreenBox DB.'}</p>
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
        <BoutonK3 type="submit" variant="filled" icone={creer ? 'person' : 'lock'} loading={occupe}>
          {creer ? 'Créer mon compte' : 'Se connecter'}
        </BoutonK3>
        <BoutonK3 variant="text" onClick={() => { poserMode(creer ? 'connexion' : 'inscription'); dire(''); poserMot(''); poserConfirm(''); if (!creer) { poserId(''); poserEmail(''); } else poserId('Kam3leoN'); }}>
          {creer ? 'J’ai déjà un compte' : 'Créer un compte'}
        </BoutonK3>
      </form>
    </main>
  );
}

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
      <span class="charge-forme" aria-hidden="true" />
      <p>Chargement</p>
    </div>
  );
}

function NavItems({ page, destinations }: { page: string; destinations: readonly (readonly [string, string, string])[] }) {
  return (
    <>
      {destinations.map(([c, icone, nom]) => (
        <k3-nav-item
          key={c || 'accueil'}
          label={nom}
          selected={(c === 'compte' ? page === 'compte' || page === 'membres' : c === page) || undefined}
          onClick={() => { location.hash = '#/' + c; }}
        >
          <Ms nom={icone} />
        </k3-nav-item>
      ))}
    </>
  );
}

function App() {
  const [etat, poser] = useState<'attente' | 'dehors' | 'dedans' | 'coupe'>('attente');
  const { chemin, p } = useRoute();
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
  const brut = chemin === 'societes' ? `compagnies${chemin.slice(8)}` : chemin;
  const [page = '', id] = brut.split('/');
  useEffect(() => {
    if (chemin.startsWith('societes')) location.replace('#/' + brut + (p.size ? '?' + p : ''));
  }, [chemin, brut, p]);
  const admin = compte.role === 'admin';
  const destinations = admin ? MENU_ADMIN : MENU_MEMBRE;
  const barre = MENU_BARRE;
  const plus = admin ? MENU_PLUS_ADMIN : MENU_PLUS_MEMBRE;
  const titre = page === 'membres' || page === 'compte' ? 'Compte' : !admin && page === '' ? 'Compagnies' : destinations.find((m) => m[0] === page)?.[2] ?? 'Page';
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
  return (
    <>
      <a class="saut" href="#contenu" onClick={(e) => (e.preventDefault(), document.getElementById('contenu')?.focus())}>
        Aller au contenu
      </a>
      <k3-nav-rail layout="modal" position="start" active={Math.max(0, destinations.findIndex(([c]) => c === page || (c === 'compte' && page === 'membres') || (!admin && page === '' && c === 'compagnies')))}>
        <NavItems page={page} destinations={destinations} />
        <k3-nav-item slot="trailing" label="Quitter" onClick={sortir}>
          <Ms nom="logout" />
        </k3-nav-item>
      </k3-nav-rail>
      <k3-nav-bar active={Math.max(0, barre.findIndex(([c]) => c === page || (!admin && page === '' && c === 'compagnies')))}>
        <NavItems page={page} destinations={barre} />
      </k3-nav-bar>
      <k3-top-app-bar sticky variant="small">
        <span slot="headline">{titre}</span>
        <k3-menu class="menu-plus" slot="trailing" position="bottom-end">
          <k3-icon-button slot="trigger" variant="standard" label="Plus">
            <Ms nom="more_vert" />
          </k3-icon-button>
          {plus.map(([c, icone, nom]) => (
            <k3-menu-item key={c || 'accueil'} onClick={() => { location.hash = '#/' + c; }}>
              <Ms nom={icone} />
              {nom}
            </k3-menu-item>
          ))}
        </k3-menu>
        <k3-icon-button slot="trailing" variant="standard" label="Quitter" onClick={sortir}>
          <Ms nom="logout" />
        </k3-icon-button>
      </k3-top-app-bar>
      <Passage />
      <main id="contenu" class="k3-container k3-scroll" tabIndex={-1} key={page}>
        <>
            {page === '' && (admin ? <Tableau sortir={sortir} /> : <Societes p={p} />)}
            {page === 'jeux' && (id === 'nouveau' && !admin ? <Vide icone="lock" titre="Réservé à l’administrateur"><BoutonK3 variant="filled" href="#/jeux">Retour aux jeux</BoutonK3></Vide> : id ? <Fiche key={id} id={id === 'nouveau' ? null : Number(id)} /> : <Jeux p={p} />)}
            {page === 'systemes' && (id ? <FicheSysteme id={id} /> : <Systemes />)}
            {page === 'compte' && <Compte onglet={id} />}
            {page === 'membres' && admin && <MembresRedirect />}
            {page === 'compagnies' && (id ? <FicheSociete genre={id} sid={brut.split('/')[2] ?? ''} /> : <Societes p={p} />)}
            {page === 'roms' && <Roms p={p} />}
            {page === 'genres' && <Genres p={p} />}
            {page === 'journal' && admin && <Journal />}
            {page === 'donnees' && admin && <Donnees />}
            {((page === 'journal' || page === 'donnees' || page === 'membres') && !admin) && <Vide icone="lock" titre="Réservé à l’administrateur"><BoutonK3 variant="filled" href="#/compte">Retour au compte</BoutonK3></Vide>}
            {!MENU_ADMIN.some((m) => m[0] === page) && page !== 'membres' && page !== 'genres' && <Vide icone="search" titre="Page inconnue"><BoutonK3 variant="filled" href="#/compagnies">Retour aux compagnies</BoutonK3></Vide>}
          </>
      </main>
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
