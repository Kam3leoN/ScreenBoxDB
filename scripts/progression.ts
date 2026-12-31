/** Durée lisible pour la console (secondes, minutes, heures). */
export function duree(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return '…';
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return `${h} h ${String(m).padStart(2, '0')} min`;
  if (m) return `${m} min ${String(s % 60).padStart(2, '0')} s`;
  return `${s} s`;
}

/** Taille reçue, pour la ligne de téléchargement d’un média. */
export function tailleLisible(octets: number) {
  if (!Number.isFinite(octets) || octets < 0) return '…';
  if (octets < 1024) return `${Math.round(octets)} o`;
  if (octets < 1024 ** 2) return `${Math.round(octets / 1024)} Ko`;
  return `${(octets / 1024 ** 2).toFixed(1).replace('.', ',')} Mo`;
}

/** Ligne `[fait/total %] extra · écoulé · reste ~ …`, bornée à 118 caractères. */
export function ligneProgression(fait: number, total: number, debut: number, extra: string, maintenant = Date.now()) {
  const pct = total ? ((100 * fait) / total).toFixed(1) : '0.0';
  const elapsed = maintenant - debut;
  const reste = fait > 0 ? (elapsed / fait) * Math.max(0, total - fait) : 0;
  const largeur = String(Math.max(total, 1)).length;
  const ligne = `[${String(fait).padStart(largeur)}/${total}  ${pct.padStart(5)} %]  ${extra}  · ${duree(elapsed)} · reste ~${duree(reste)}`;
  return ligne.slice(0, 118).padEnd(118);
}

/**
 * Une ligne qui se met à jour. `figer` écrit tout de suite un saut de ligne
 * (listes page par page). Sinon, comme les compagnies : figer au 1er, au dernier, tous les 10.
 */
export function ecrireProgression(fait: number, total: number, debut: number, extra: string, figer = false) {
  process.stdout.write(`\r${ligneProgression(fait, total, debut, extra)}`);
  if (figer || fait === 1 || fait === total || (fait > 0 && fait % 10 === 0)) process.stdout.write('\n');
}

export function finProgression() {
  process.stdout.write('\n');
}
