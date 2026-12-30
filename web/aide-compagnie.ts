/** Signale une fiche à compléter (logo fichier et/ou pays · année). */

export function aUnLogo(medias: { type: string }[]) {
  return medias.some((m) => m.type.startsWith('logo'));
}

export function ficheIncomplete(s: { pays?: string | null; annee?: number | null }) {
  return !(s.pays ?? '').trim() && s.annee == null;
}

export function libelleAide(logoManquant: boolean, infosManquantes: boolean) {
  if (!logoManquant && !infosManquantes) return null;
  if (logoManquant && infosManquantes) return 'À aider';
  if (logoManquant) return 'Sans logo';
  return 'Infos manquantes';
}
