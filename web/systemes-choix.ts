// Tri des listes de systèmes, et reconnaissance d’un dossier du type « Game Boy ».

export type SystemeChoix = { id: string; nom: string; alias?: string[] };

const cle = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Ordre alphabétique français, sans tenir compte de la casse. */
export function trierSystemes<T extends { nom: string }>(liste: T[]): T[] {
  return [...liste].sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }));
}

/** Premier dossier d’un chemin relatif (`Game Boy/jeu.gb` → `Game Boy`). */
export function dossierDeChemin(chemin: string): string {
  return chemin.replace(/\\/g, '/').split('/').filter(Boolean)[0] ?? '';
}

/**
 * Identifiant du système dont le dossier, l’alias ou le nom correspond.
 * Un alias unique l’emporte : « Game Boy » ne doit pas tomber sur « Game Boy 2 joueurs ».
 */
export function systemeDepuisDossier(dossier: string, systemes: SystemeChoix[]): string {
  const n = cle(dossier);
  if (!n) return '';
  const parAlias = systemes.filter((s) => cle(s.id) === n || (s.alias ?? []).some((a) => cle(a) === n));
  if (parAlias.length === 1) return parAlias[0]!.id;
  const parNom = systemes.filter((s) => cle(s.nom) === n);
  return parNom.length === 1 ? parNom[0]!.id : '';
}

/** Nom affiché ; si deux systèmes portent le même nom, on ajoute un alias distinct. */
export function libelleSysteme(s: SystemeChoix, liste: SystemeChoix[]): string {
  if (liste.filter((x) => x.nom === s.nom).length < 2) return s.nom;
  if (systemeDepuisDossier(s.nom, liste) === s.id) return s.nom;
  const extra = (s.alias ?? []).find((a) => a && a !== s.nom && systemeDepuisDossier(a, liste) === s.id) ?? s.id;
  return `${s.nom} (${extra})`;
}
