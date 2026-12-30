// Le nom du catalogue externe n'apparaît nulle part dans le dépôt, ses adresses non plus (elles le contiennent).
// Il n'est pas écrit ici : on cherche son empreinte dans le texte de chaque fichier, réduit à ses lettres.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const RACINE = new URL('..', import.meta.url);
const NOM = { longueur: 13, cible: 1643237970, empreinte: '5b86f9d9f8c0215083b1a56b9e92523c55de75b2563577882abbbae97e547fbd' };

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
/** Minuscules sans accents, lettres seules : « Nom-Composé » et « nom composé » deviennent « nomcompose ». */
const lettres = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');

/** Empreinte glissante (base 31, modulo 2³²) de chaque suite de `longueur` lettres ; SHA-256 pour confirmer. */
function contient(texte: string, n: { longueur: number; cible: number; empreinte: string }): boolean {
  const t = lettres(texte);
  let puissance = 1;
  for (let i = 1; i < n.longueur; i++) puissance = Math.imul(puissance, 31) >>> 0;
  let h = 0;
  for (let i = 0; i < t.length; i++) {
    if (i >= n.longueur) h = (h - Math.imul(t.charCodeAt(i - n.longueur), puissance)) >>> 0;
    h = (Math.imul(h, 31) + t.charCodeAt(i)) >>> 0;
    if (i >= n.longueur - 1 && h === n.cible && sha256(t.slice(i - n.longueur + 1, i + 1)) === n.empreinte) return true;
  }
  return false;
}

function fichiersDuDepot(): string[] | null {
  try {
    const sortie = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: RACINE, encoding: 'utf8', maxBuffer: 64 * 1024 ** 2 });
    return sortie.split('\n').filter(Boolean);
  } catch {
    return null;
  }
}

describe('neutralité du dépôt', () => {
  it('repère un mot par son empreinte, quelle que soit sa graphie', () => {
    const mot = 'kamaleon';
    let cible = 0;
    for (const c of mot) cible = (Math.imul(cible, 31) + c.charCodeAt(0)) >>> 0;
    const n = { longueur: mot.length, cible, empreinte: sha256(mot) };
    expect(contient('Un texte avec KAMA-léon au milieu.', n)).toBe(true);
    expect(contient('kama\nleon', n)).toBe(true);
    expect(contient('Un texte sans ce mot.', n)).toBe(false);
  });

  const fichiers = fichiersDuDepot();
  it.skipIf(!fichiers)('aucun fichier ne nomme le catalogue externe', () => {
    const fautifs: string[] = [];
    for (const f of fichiers!) {
      if (contient(f, NOM)) fautifs.push(f);
      let octets: Buffer;
      try {
        octets = readFileSync(new URL(f, RACINE));
      } catch {
        continue; // supprimé du disque mais encore suivi
      }
      if (octets.subarray(0, 8000).includes(0)) continue; // binaire
      if (contient(octets.toString('utf8'), NOM)) fautifs.push(f);
    }
    expect(fautifs).toEqual([]);
  });
});
