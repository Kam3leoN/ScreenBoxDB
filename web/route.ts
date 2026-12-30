// Adresses de l'application, dans le dièse : #/jeux?recherche=…
import { useEffect, useState } from 'preact/hooks';
import { confirmer } from './composants';

export interface Route {
  chemin: string;
  p: URLSearchParams;
}
const lire = (): Route => {
  const [chemin = '', q = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return { chemin, p: new URLSearchParams(q) };
};
export const aller = (chemin: string) => void (location.hash = '#/' + chemin);

let modifie = false;
/** À lever tant qu'une fiche contient des changements non enregistrés. */
export const marquer = (v: boolean) => void (modifie = v);
addEventListener('beforeunload', (e) => modifie && e.preventDefault());

export function useRoute(): Route {
  const [route, poser] = useState(lire);
  useEffect(() => {
    let actuel = location.hash;
    const suivre = async () => {
      const voulu = location.hash;
      if (voulu === actuel) return;
      if (modifie) {
        history.replaceState(null, '', actuel || '#/');
        const oui = await confirmer({
          titre: 'Quitter sans enregistrer ?', texte: 'Les changements de cette fiche seront perdus.', action: 'Quitter', danger: true,
        });
        if (!oui) return;
        modifie = false;
        history.replaceState(null, '', voulu);
      }
      const page = (h: string) => h.split('?')[0];
      // La page défile dans #defilement (sous la barre d'application), pas dans la fenêtre.
      if (page(actuel) !== page(voulu)) document.getElementById('defilement')?.scrollTo(0, 0);
      actuel = voulu;
      poser(lire());
    };
    addEventListener('hashchange', suivre);
    return () => removeEventListener('hashchange', suivre);
  }, []);
  return route;
}
