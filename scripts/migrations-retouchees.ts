// Migrations déjà appliquées dont seuls les commentaires ont changé depuis.
// npm run migrer reconnaît leur ancienne empreinte, vérifie que le SQL (commentaires ôtés) n'a pas bougé,
// puis enregistre la nouvelle. Toute autre retouche reste refusée : on écrit une nouvelle migration.
import { createHash } from 'node:crypto';

export const sha256 = (texte: string) => createHash('sha256').update(texte).digest('hex');

/** Le SQL sans ses commentaires (-- et bloc), ni lignes vides, ni espaces en fin de ligne. Les chaînes sont respectées. */
export function sansCommentaires(sql: string): string {
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i]!;
    if (c === "'") {
      const fin = sql.indexOf("'", i + 1);
      const j = fin < 0 ? sql.length - 1 : fin;
      out += sql.slice(i, j + 1);
      i = j;
    } else if (c === '-' && sql[i + 1] === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && sql[i + 1] === '*') {
      const fin = sql.indexOf('*/', i + 2);
      i = fin < 0 ? sql.length : fin + 1;
    } else out += c;
  }
  return out.split('\n').map((l) => l.trimEnd()).filter(Boolean).join('\n');
}

/** Nom du fichier → empreinte du fichier tel qu'il a été appliqué, et empreinte de son SQL sans commentaires. */
export const RETOUCHEES: Record<string, { avant: string; sql: string }> = {
  '003_societes_ss.sql': {
    avant: '204b33689a5e84aa768b32e544127cf554ebe880c23294dc4befcc8f603d23eb',
    sql: '043b1923a3f79844d012291fd1037eb59901ffd0207b5e3b41442c61f45b4a53',
  },
  '004_compagnies.sql': {
    avant: '7a4202818228933aee6a8e5c45b618b273ac7357235f85d44db18a3328d7aa67',
    sql: 'b3a9a32b7d858bf97a7442810617bae6ee3d0f9244918bcdac0792545da6e8ee',
  },
  '008_genres.sql': {
    avant: '9590530e2d996bfa0e465fbfc1a5b3d21048a92ee7c1a018beb75b3e37336dda',
    sql: 'cd581af9cf8143ff5d9d4031c8277c41943af5b16dd01bea778bace004972f45',
  },
};
