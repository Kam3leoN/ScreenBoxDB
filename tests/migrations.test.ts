import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RETOUCHEES, sansCommentaires, sha256 } from '../scripts/migrations-retouchees.js';

describe('migrations retouchées', () => {
  it('ôte les commentaires sans toucher aux chaînes', () => {
    expect(sansCommentaires("select '--pas un commentaire', 'l''apostrophe' -- un commentaire\n/* bloc */ from t;\n\n"))
      .toBe("select '--pas un commentaire', 'l''apostrophe'\n from t;");
  });

  it('n’ont changé que dans leurs commentaires depuis leur application', () => {
    for (const [nom, r] of Object.entries(RETOUCHEES)) {
      const sql = readFileSync(new URL(`../migrations/${nom}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
      expect(sha256(sansCommentaires(sql)), nom).toBe(r.sql);
      expect(sha256(sql), nom).not.toBe(r.avant);
    }
  });
});
