import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * « RENOBIM existe sur Google et je ne le trouve pas » : la page ne cherchait
 * que dans les fiches déjà en base, et la recherche Google partait d'un métier
 * et d'une commune. Ces tests gardent la recherche PAR NOM et l'ajout du
 * résultat choisi.
 */
const m = vi.hoisted(() => ({
  findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(),
}));
vi.mock('../../config/database', () => ({
  prisma: { prospect: { findMany: m.findMany, findUnique: m.findUnique, create: m.create, update: m.update } },
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { lookupPlaces, addProspectFromPlace, placeLocality, LOOKUP_MAX, type ResearchDeps } from '../admin-copilot-intake';

const deps = (fetchJson: (url: string) => Promise<any>, placesKey = 'k'): ResearchDeps => ({
  placesKey, fetchPage: vi.fn(), fetchJson: vi.fn(fetchJson),
});

beforeEach(() => {
  vi.clearAllMocks();
  m.findMany.mockResolvedValue([]);
  m.create.mockImplementation(async ({ data }: any) => ({ id: 'p-new', businessName: data.businessName }));
  m.update.mockResolvedValue({});
  m.findUnique.mockResolvedValue({ address: null, googleRating: null, googleReviewsCount: null, googlePlaceId: null });
});

describe('lookupPlaces', () => {
  it('rend les candidats Google pour un nom, sans rien écrire', async () => {
    const d = deps(async () => ({
      status: 'OK',
      results: Array.from({ length: 9 }, (_, i) => ({
        place_id: `g${i}`, name: i === 0 ? 'RENOBIM' : `Autre ${i}`, formatted_address: 'Rue A 1, 1000 Bruxelles, Belgique',
        rating: 4.9, user_ratings_total: 30, business_status: i === 1 ? 'CLOSED_PERMANENTLY' : 'OPERATIONAL',
      })),
    }));
    const out: any = await lookupPlaces('  RENOBIM ', d);
    expect(out.ok).toBe(true);
    expect(out.candidats).toHaveLength(LOOKUP_MAX);
    expect(out.candidats[0]).toEqual({
      placeId: 'g0', nom: 'RENOBIM', adresse: 'Rue A 1, 1000 Bruxelles, Belgique', note: 4.9, avis: 30, ferme: false,
    });
    expect(out.candidats[1].ferme).toBe(true);
    expect((d.fetchJson as any).mock.calls[0][0]).toContain('query=RENOBIM&');
    expect(m.create).not.toHaveBeenCalled();
  });

  it('dit pourquoi quand Google refuse, au lieu d’une liste vide', async () => {
    const out: any = await lookupPlaces('RENOBIM', deps(async () => ({ status: 'REQUEST_DENIED', error_message: 'API key invalid' })));
    expect(out).toEqual({ ok: false, error: expect.stringContaining('REQUEST_DENIED') });
  });

  it('refuse sans clé et sous deux caractères', async () => {
    expect((await lookupPlaces('RENOBIM', deps(async () => ({}), ''))).ok).toBe(false);
    expect((await lookupPlaces('R', deps(async () => ({})))).ok).toBe(false);
  });
});

describe('placeLocality', () => {
  it('lit la commune et le pays d’une adresse Google', () => {
    expect(placeLocality('Rue de la Station 12, 1410 Waterloo, Belgique')).toEqual({ city: 'Waterloo', country: 'BE' });
    expect(placeLocality('3 Rue X, 75002 Paris, France')).toEqual({ city: 'Paris', country: 'FR' });
    expect(placeLocality(null)).toEqual({ city: null, country: null });
  });
});

describe('addProspectFromPlace', () => {
  it('crée la fiche avec le numéro, le site, la commune et les champs Google', async () => {
    const d = deps(async () => ({ result: {
      place_id: 'g0', name: 'RENOBIM', formatted_address: 'Rue A 1, 1410 Waterloo, Belgique',
      international_phone_number: '+32 470 11 22 33', website: 'https://renobim.be', rating: 4.9, user_ratings_total: 30,
      types: ['general_contractor'],
    } }));
    const out: any = await addProspectFromPlace('g0', { activity: [] }, d);
    expect(out).toMatchObject({ ok: true, dejaExistant: false, prospectId: 'p-new', telephone: '+32 470 11 22 33' });
    expect(m.create.mock.calls[0][0].data).toMatchObject({
      businessName: 'RENOBIM', phone: '+32 470 11 22 33', website: 'https://renobim.be', city: 'Waterloo', country: 'BE',
    });
    const writes = m.update.mock.calls.map(c => c[0].data);
    expect(writes).toContainEqual(expect.objectContaining({ address: 'Rue A 1, 1410 Waterloo, Belgique', googleRating: 4.9, googleReviewsCount: 30 }));
    expect(writes).toContainEqual({ googlePlaceId: 'g0' });
  });

  it('refuse une fiche que Google ne rend plus', async () => {
    const out: any = await addProspectFromPlace('g0', { activity: [] }, deps(async () => ({ status: 'NOT_FOUND' })));
    expect(out.ok).toBe(false);
    expect(m.create).not.toHaveBeenCalled();
  });
});
