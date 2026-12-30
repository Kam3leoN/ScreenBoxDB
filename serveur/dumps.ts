/** Classe un nom de fichier No-Intro / TOSEC : dump et langues. */

export const DUMPS = [
  'officiel', 'pirate', 'hack', 'traduction', 'proto', 'beta', 'demo', 'alt', 'bad', 'overdump', 'unl', 'homebrew', 'inconnu',
] as const;
export type Dump = (typeof DUMPS)[number];

const LANGUES: Record<string, string> = {
  en: 'en', english: 'en', fr: 'fr', french: 'fr', de: 'de', german: 'de', es: 'es', spanish: 'es',
  it: 'it', italian: 'it', ja: 'ja', jp: 'ja', japanese: 'ja', nl: 'nl', dutch: 'nl', pt: 'pt',
  sv: 'sv', no: 'no', da: 'da', fi: 'fi', zh: 'zh', ko: 'ko', ru: 'ru', pl: 'pl', cs: 'cs',
};

/** Déduit le type de dump depuis les drapeaux du nom de fichier. */
export function dumpDe(nom: string): Dump {
  const n = nom.toLowerCase();
  if (/\[b\d*\]|\(bad\)|\[bad dump\]/.test(n)) return 'bad';
  if (/\[o\d*\]|\(overdump\)/.test(n)) return 'overdump';
  if (/\[h\d*|\[t\+|hack|\[f\d/.test(n) || /\(hack\)/.test(n)) return /\[t\+|translat/.test(n) ? 'traduction' : 'hack';
  if (/\[p\d*\]|\(pirate\)|\(unl\)/.test(n) && /pirate/.test(n)) return 'pirate';
  if (/\(unl\)|\[unl\]/.test(n)) return 'unl';
  if (/\(proto\)|\[proto\]/.test(n)) return 'proto';
  if (/\(beta\)|\[beta\]/.test(n)) return 'beta';
  if (/\(demo\)|\(sample\)|\[demo\]/.test(n)) return 'demo';
  if (/\[a\d*\]|\(alt\)/.test(n)) return 'alt';
  if (/\(homebrew\)|\[homebrew\]/.test(n)) return 'homebrew';
  if (/\[!\]/.test(n) || /\((europe|usa|japan|world|france|germany|spain|italy)\)/i.test(nom)) return 'officiel';
  return 'inconnu';
}

/** Langues lues dans `(En,Fr,De)` ou `(En+Fr)`. */
export function languesDe(nom: string): string[] {
  const bloc = [...nom.matchAll(/\(([^)]+)\)/g)].map((m) => m[1] ?? '').find((s) => /[,+]/.test(s) || /^(en|fr|de|es|it|ja|jp)$/i.test(s));
  if (!bloc) return [];
  const vus = new Set<string>();
  for (const p of bloc.split(/[,+\/]/)) {
    const c = LANGUES[p.trim().toLowerCase()];
    if (c) vus.add(c);
  }
  return [...vus];
}

export function classerRom(nom: string) {
  return { dump: dumpDe(nom), langues: languesDe(nom) };
}
