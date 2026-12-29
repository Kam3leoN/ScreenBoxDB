import '@fontsource-variable/roboto-flex/wght.css';
import './style.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { api, connexion, ErreurAppel, moi, surFermeture } from './api';
import { Bouton, BoutonIcone, Champ, Hotes, Icone, signaler, Vide } from './composants';
import { Fiche, Jeux } from './jeux';
import { Donnees, Journal, Systemes, Tableau } from './pages';
import { useRoute } from './route';

const MENU = [
  ['', 'dashboard', 'Accueil'],
  ['jeux', 'sports_esports', 'Jeux'],
  ['systemes', 'devices', 'Systèmes'],
  ['journal', 'history', 'Journal'],
  ['donnees', 'database', 'Données'],
] as const;

function Connexion({ entrer }: { entrer: () => void }) {
  const [nom, poserNom] = useState('Kam3leoN');
  const [mot, poserMot] = useState('');
  const [visible, voir] = useState(false);
  const [erreur, dire] = useState('');
  const [occupe, attendre] = useState(false);
  return (
    <main class="connexion">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          attendre(true);
          dire('');
          try {
            await connexion(nom, mot);
            entrer();
          } catch (x) {
            dire((x as Error).message);
          }
          attendre(false);
        }}
      >
        <img src="/icones/icone.svg" alt="" width="72" height="72" />
        <h1>ScreenBox DB</h1>
        <p>Accès réservé à l’administrateur.</p>
        <Champ nom="Identifiant" valeur={nom} changer={poserNom} autocomplete="username" autocapitalize="none" spellcheck={false} required />
        <div class="avec-bouton">
          <Champ
            nom="Mot de passe" valeur={mot} changer={poserMot} type={visible ? 'text' : 'password'} autocomplete="current-password"
            required autofocus erreur={erreur}
          />
          <BoutonIcone
            icone={visible ? 'visibility_off' : 'visibility'} nom={visible ? 'Cacher le mot de passe' : 'Voir le mot de passe'}
            onClick={() => voir(!visible)}
          />
        </div>
        <Bouton type="submit" genre="plein" icone="lock" occupe={occupe} class="grand">
          Se connecter
        </Bouton>
      </form>
    </main>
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
    surFermeture(() => poser('dehors'));
    verifier();
  }, []);
  const [page = '', id] = chemin.split('/');
  useEffect(() => {
    document.title = `${MENU.find((m) => m[0] === page)?.[2] ?? 'Page'} · ScreenBox DB`;
  }, [page]);

  if (etat === 'attente') return <div class="ouverture"><span class="rond" role="status" aria-label="Ouverture" /></div>;
  if (etat === 'dehors') return <Connexion entrer={() => poser('dedans')} />;
  if (etat === 'coupe')
    return (
      <main class="ouverture">
        <Vide icone="cloud_off" titre="Base injoignable">
          <p>Vérifiez votre réseau, puis réessayez.</p>
          <Bouton genre="plein" onClick={verifier}>Réessayer</Bouton>
        </Vide>
      </main>
    );
  const sortir = () => api('POST', 'deconnexion', {}).then(() => poser('dehors'), signaler);
  return (
    <>
      <a class="saut" href="#contenu" onClick={(e) => (e.preventDefault(), document.getElementById('contenu')?.focus())}>
        Aller au contenu
      </a>
      <nav class="menu" aria-label="Menu principal">
        <img src="/icones/icone.svg" alt="ScreenBox DB" width="48" height="48" />
        {MENU.map(([c, icone, nom]) => (
          <a key={c} href={'#/' + c} aria-current={c === page ? 'page' : undefined}>
            <span class="puce"><Icone nom={icone} /></span>
            {nom}
          </a>
        ))}
        <button type="button" class="sortie" onClick={sortir}>
          <span class="puce"><Icone nom="logout" /></span>
          Quitter
        </button>
      </nav>
      <main id="contenu" tabIndex={-1}>
        {page === '' && <Tableau sortir={sortir} />}
        {page === 'jeux' && (id ? <Fiche key={id} id={id === 'nouveau' ? null : Number(id)} /> : <Jeux p={p} />)}
        {page === 'systemes' && <Systemes />}
        {page === 'journal' && <Journal />}
        {page === 'donnees' && <Donnees />}
        {!MENU.some((m) => m[0] === page) && <Vide icone="search" titre="Page inconnue"><a class="bouton plein" href="#/">Retour à l’accueil</a></Vide>}
      </main>
    </>
  );
}

render(<><App /><Hotes /></>, document.getElementById('app')!);
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js');
