// Barre d'application : chaque page y pose son titre, son lien retour et ses actions.
import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';

export interface Chrome {
  /** Titre de la page ; vide = titre de la destination du rail. */
  titre: string;
  /** Sous-titre court (catégorie, nombre…). */
  sousTitre?: string;
  /** Adresse du bouton retour (#/…). */
  retour?: string;
}

let actuel: Chrome = { titre: '' };
const abonnes = new Set<(c: Chrome) => void>();
const publier = (c: Chrome) => {
  actuel = c;
  for (const f of abonnes) f(c);
};

/** Lu par la coquille. */
export function useChromeActuel(): Chrome {
  const [c, poser] = useState(actuel);
  useEffect(() => {
    abonnes.add(poser);
    poser(actuel);
    return () => void abonnes.delete(poser);
  }, []);
  return c;
}

/** Posé par une page : titre, sous-titre, retour. Effacé quand la page part. */
export function useTitre(titre: string, options: { retour?: string; sousTitre?: string } = {}) {
  useEffect(() => {
    publier({ titre, retour: options.retour, sousTitre: options.sousTitre });
  }, [titre, options.retour, options.sousTitre]);
  useEffect(() => () => publier({ titre: '' }), []);
}

/** Actions de la page, rendues dans la zone de fin de la barre d'application. */
export function ActionsPage({ children }: { children?: ComponentChildren }) {
  const [hote, poserHote] = useState<HTMLElement | null>(() => document.getElementById('actions-page'));
  useEffect(() => {
    if (!hote) poserHote(document.getElementById('actions-page'));
  }, [hote]);
  return hote && children ? createPortal(<>{children}</>, hote) : null;
}

/** Titre et actions d'une page, en une ligne. */
export function Entete({ titre, retour, sousTitre, children }: { titre: string; retour?: string; sousTitre?: string; children?: ComponentChildren }) {
  useTitre(titre, { retour, sousTitre });
  return <ActionsPage>{children}</ActionsPage>;
}
