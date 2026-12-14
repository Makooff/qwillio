import { describe, it, expect } from 'vitest';
import { parseProspectSearch, prospectSearchWhere, phonePatterns } from '../prospect-search';

describe('recherche directe de Prospection', () => {
  it('lit un métier et une commune dans la même saisie', () => {
    const p = parseProspectSearch('dentiste Uccle');
    expect(p.niche?.key).toBe('dental');
    expect(p.city).toMatchObject({ name: 'Uccle', country: 'BE' });
    expect(p.terms).toEqual([]);
  });

  it('reconnaît une commune sans accent, et garde la forme accentuée pour la base', () => {
    expect(parseProspectSearch('garage liege').city?.name).toBe('Liège');
  });

  it('reconnaît une commune en plusieurs mots, avec ou sans tirets', () => {
    expect(parseProspectSearch('woluwe saint lambert').city?.name).toBe('Woluwe-Saint-Lambert');
    expect(parseProspectSearch('Woluwe-Saint-Lambert coiffeur').niche?.key).toBe('salon');
  });

  it('un nom reste un nom', () => {
    const p = parseProspectSearch('Fiduciaire Dupont');
    expect(p.niche?.key).toBe('financial');
    expect(p.terms).toEqual(['Dupont']);
  });

  it('un numéro, quelle que soit son écriture', () => {
    expect(parseProspectSearch('0483 62 09 80').phoneDigits).toBe('0483620980');
    expect(parseProspectSearch('+32 483/62.09.80').phoneDigits).toBe('32483620980');
    expect(phonePatterns('0483620980')).toEqual(expect.arrayContaining(['%0483620980%', '%483620980%']));
    expect(phonePatterns('32483620980')).toEqual(expect.arrayContaining(['%483620980%']));
  });

  it('chaque mot doit trouver sa place (ET), et la commune se cherche aussi dans le nom', () => {
    const w: any = prospectSearchWhere(parseProspectSearch('garage namur martin'));
    expect(w.AND).toHaveLength(3);
    expect(JSON.stringify(w.AND[0])).toContain('businessName');
    expect(JSON.stringify(w.AND[1])).toContain('"niche":"auto"');
  });

  it('un numéro sans fiche ne rend rien, pas tout', () => {
    expect(prospectSearchWhere(parseProspectSearch('0483 62 09 80'), [])).toEqual({ id: { in: [] } });
  });

  it('une saisie vide ne filtre rien', () => {
    expect(prospectSearchWhere(parseProspectSearch('   '))).toBeNull();
  });
});
