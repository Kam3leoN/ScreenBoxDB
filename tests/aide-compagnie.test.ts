import { describe, expect, it } from 'vitest';
import { aUnLogo, ficheIncomplete, libelleAide } from '../web/aide-compagnie.js';

describe('aide compagnie', () => {
  it('détecte un logo fichier, pas un fond seul', () => {
    expect(aUnLogo([{ type: 'logo' }])).toBe(true);
    expect(aUnLogo([{ type: 'logo-mono-svg' }])).toBe(true);
    expect(aUnLogo([{ type: 'background' }])).toBe(false);
    expect(aUnLogo([])).toBe(false);
  });
  it('considère la fiche incomplète sans pays ni année', () => {
    expect(ficheIncomplete({ pays: '', annee: null })).toBe(true);
    expect(ficheIncomplete({ pays: '  ', annee: null })).toBe(true);
    expect(ficheIncomplete({ pays: 'Japon', annee: null })).toBe(false);
    expect(ficheIncomplete({ pays: '', annee: 2005 })).toBe(false);
  });
  it('choisit le libellé d’appel à la communauté', () => {
    expect(libelleAide(true, true)).toBe('À aider');
    expect(libelleAide(true, false)).toBe('Sans logo');
    expect(libelleAide(false, true)).toBe('Infos manquantes');
    expect(libelleAide(false, false)).toBeNull();
  });
});
