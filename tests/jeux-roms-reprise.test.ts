import { describe, expect, it } from 'vitest';
import { sauteListe } from '../scripts/jeux-roms-reprise.js';

describe('reprise des listes jeux / ROM', () => {
  it('ne saute rien quand l’étape jeux n’a pas encore de lettre', () => {
    expect(sauteListe({ etape: 'jeux' }, 'jeux')).toBe(false);
    expect(sauteListe({ etape: 'jeux', alpha: '' }, 'jeux')).toBe(false);
  });

  it('reprend à la lettre enregistrée', () => {
    expect(sauteListe({ etape: 'jeux', alpha: 'G', page: 2 }, 'jeux')).toBe(true);
    expect(sauteListe({ etape: 'roms', alpha: '0', page: 0 }, 'roms')).toBe(true);
    expect(sauteListe({ etape: 'reste', alpha: 'Z', page: 1 }, 'reste')).toBe(true);
  });

  it('ignore une reprise d’une autre étape', () => {
    expect(sauteListe({ etape: 'roms', alpha: 'A', page: 1 }, 'jeux')).toBe(false);
    expect(sauteListe(null, 'jeux')).toBe(false);
    expect(sauteListe({ etape: 'fin' }, 'jeux')).toBe(false);
  });
});
