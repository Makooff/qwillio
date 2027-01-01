import { describe, expect, it } from 'vitest';
import { NICHE_QUERIES, scrapedExtras } from '../apify-scraping.service';

describe('ce que la recherche Google Maps garde', () => {
  it('range horaires, lien et catégories là où la fiche les lit', () => {
    const x = scrapedExtras({
      title: 'Chauffage Martin', phone: '010 12 34 56', address: 'Rue Haute 1', city: 'Wavre', totalScore: 4.7, reviewsCount: 80, website: 'https://x.be',
      placeId: 'ChIJ1', url: 'https://maps.google.com/?cid=1', postalCode: '1300', categoryName: 'Chauffagiste', categories: ['Chauffagiste', 'Plombier'],
      openingHours: [{ day: 'lundi', hours: '08:00–18:00' }],
    } as any);
    expect(x).toMatchObject({ googlePlaceId: 'ChIJ1', postalCode: '1300', googleTypes: ['Chauffagiste', 'Plombier'] });
    expect(x.google).toMatchObject({ horaires: ['lundi: 08:00–18:00'], lienMaps: 'https://maps.google.com/?cid=1' });
  });
  it('supporte une sortie sans aucun de ces champs', () => {
    expect(scrapedExtras({ title: 'X' } as any)).toMatchObject({ googlePlaceId: null, postalCode: null, googleTypes: [], google: { horaires: [], lienMaps: null } });
  });
  it('ne cherche jamais un « plumber » en Belgique', () => {
    for (const q of Object.values(NICHE_QUERIES)) expect(q.fr.join(' ')).not.toMatch(/plumber|electrician|lawyer|accountant/i);
  });
});
