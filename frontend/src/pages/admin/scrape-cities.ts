/**
 * Les villes que l'admin peut faire scraper, par pays.
 *
 * Chaque nom doit exister TEL QUEL dans `CITIES_COORDINATES`
 * (`backend/src/utils/constants.ts`). Une ville absente de cette table est
 * traitée comme américaine par le scraping : recherche Google Maps en anglais,
 * biais géographique américain, numéros belges rejetés ou préfixés en +1. Le
 * scrape ne tombe pas en erreur, il rend des fiches fausses. C'est arrivé avec
 * Anvers, Gand et Bruges, envoyés d'office à chaque recherche belge.
 * `backend/src/services/__tests__/scrape-geo.test.ts` relit ce fichier et
 * vérifie chaque nom.
 *
 * Groupées comme une tournée se prépare : une séance d'appels, c'est une
 * commune, pas un pays.
 */
export interface CityGroup { label: string; cities: string[] }

export const SCRAPE_CITY_GROUPS: Record<'BE' | 'FR', CityGroup[]> = {
  BE: [
    {
      label: 'Bruxelles',
      cities: [
        'Bruxelles', 'Ixelles', 'Uccle', 'Etterbeek', 'Woluwe-Saint-Lambert',
        'Woluwe-Saint-Pierre', 'Auderghem', 'Schaerbeek', 'Anderlecht', 'Forest',
      ],
    },
    {
      label: 'Brabant wallon',
      cities: [
        'Waterloo', "Braine-l'Alleud", 'Wavre', 'Nivelles', 'Ottignies-Louvain-la-Neuve',
        'Rixensart', 'La Hulpe', 'Genappe', 'Tubize', 'Jodoigne',
      ],
    },
    {
      label: 'Wallonie',
      cities: ['Namur', 'Liège', 'Charleroi', 'Mons', 'La Louvière', 'Tournai'],
    },
  ],
  FR: [
    { label: 'France', cities: ['Paris', 'Lyon', 'Marseille', 'Lille', 'Toulouse', 'Bordeaux', 'Nantes'] },
  ],
};

/** Plafond par recherche : chaque ville est un lot de requêtes Apify payées. */
export const MAX_SCRAPE_CITIES = 4;
