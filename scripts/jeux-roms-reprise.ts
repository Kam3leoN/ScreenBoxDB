// Reprise des listes jeux / ROM. Une étape sans lettre ne doit rien sauter.

export type EtapeJeuxRoms = 'roms' | 'jeux' | 'fiches' | 'reste' | 'fin';

export type RepriseJeuxRoms = {
  etape: EtapeJeuxRoms;
  alpha?: string;
  page?: number;
  jeu?: number;
};

/** Vrai seulement si la reprise désigne une lettre déjà parcourue. */
export function sauteListe(reprise: RepriseJeuxRoms | null, etape: EtapeJeuxRoms): boolean {
  return reprise?.etape === etape && typeof reprise.alpha === 'string' && reprise.alpha.length > 0;
}
