/**
 * Apify Google Maps scraping service — Part 1 of the prospecting engine
 * Scrapes 18 niches across US, France, and Belgium
 */
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { env } from '../config/env';
import { discordService } from './discord.service';
import { prospectScoringService } from './prospect-scoring.service';
import { phoneValidationService } from './phone-validation.service';
import { CITIES_COORDINATES } from '../utils/constants';

/** Requêtes maximum par couple niche/ville, pour tenir les crédits Apify. */
const MAX_QUERIES_PER_CITY = 3;

// ─── Belgian cities (no state abbreviation in query strings) ─
// Repli seulement: getCityMeta() consulte CITIES_COORDINATES en premier, et
// c'est LÀ qu'une nouvelle ville doit être ajoutée. Une ville absente des deux
// est traitée comme américaine (voir le commentaire de la table).
const BE_CITIES = new Set([
  'Bruxelles', 'Liège', 'Charleroi', 'Namur', 'Mons', 'La Louvière', 'Tournai',
]);

// ─── French cities ────────────────────────────────────────
const FR_CITIES = new Set([
  'Paris', 'Lyon', 'Marseille', 'Toulouse', 'Nice', 'Nantes', 'Montpellier',
  'Strasbourg', 'Bordeaux', 'Lille', 'Rennes', 'Reims', 'Saint-Étienne',
  'Toulon', 'Grenoble', 'Dijon', 'Angers', 'Nîmes', 'Aix-en-Provence',
  'Clermont-Ferrand',
]);

/** Derive country code and timezone from a city name */
function getCityMeta(cityName: string): { country: string; timezone: string } {
  // Try exact match in CITIES_COORDINATES first
  const meta = CITIES_COORDINATES[cityName];
  if (meta) return { country: meta.country, timezone: meta.timezone };

  // Fallback by set membership
  if (BE_CITIES.has(cityName)) return { country: 'BE', timezone: 'Europe/Brussels' };
  if (FR_CITIES.has(cityName)) return { country: 'FR', timezone: 'Europe/Paris' };
  return { country: 'US', timezone: 'America/New_York' };
}

/**
 * Les requêtes envoyées à l'acteur pour un couple niche/ville, dans l'ordre.
 *
 * Pure et exportée pour être vérifiable, parce que la règle qu'elle porte
 * n'est pas évidente: le plafond existe pour tenir les crédits Apify, et il
 * doit tomber sur les requêtes par défaut, jamais sur le mot-clé que
 * l'opérateur vient de taper dans l'admin.
 */
export function buildScrapeQueries(
  baseQueries: string[],
  extraQueries: string[] = [],
  cap = 3,
): string[] {
  return [...extraQueries, ...baseQueries].slice(0, cap);
}

/**
 * Les recherches par métier et par LANGUE. Une seule liste mélangeait les deux :
 * à Namur, sur trois recherches payées, la deuxième était « plumber ».
 * L'ordre compte, seules les premières partent (`MAX_QUERIES_PER_CITY`).
 */
export const NICHE_QUERIES: Record<string, { fr: string[]; en: string[] }> = {
  home_services: { fr: ['plombier', 'chauffagiste', 'électricien', 'serrurier', 'couvreur'], en: ['plumber', 'HVAC contractor', 'electrician', 'locksmith', 'roofer'] },
  dental:        { fr: ['dentiste', 'cabinet dentaire', 'orthodontiste'], en: ['dentist', 'dental clinic', 'orthodontist'] },
  auto:          { fr: ['garage automobile', 'mécanicien auto', 'carrosserie'], en: ['auto repair shop', 'car mechanic', 'auto body'] },
  medical:       { fr: ['kinésithérapeute', 'ostéopathe', 'médecin généraliste'], en: ['chiropractor', 'family doctor', 'urgent care'] },
  salon:         { fr: ['salon de coiffure', 'institut de beauté', 'barbier'], en: ['hair salon', 'beauty salon', 'barbershop'] },
  veterinary:    { fr: ['vétérinaire', 'clinique vétérinaire'], en: ['veterinarian', 'animal hospital'] },
  law:           { fr: ['avocat', 'notaire', 'cabinet d\'avocat'], en: ['lawyer', 'attorney'] },
  restaurant:    { fr: ['restaurant', 'traiteur', 'brasserie'], en: ['restaurant', 'catering'] },
  fitness:       { fr: ['salle de sport', 'coach sportif', 'yoga'], en: ['gym', 'personal trainer', 'yoga studio'] },
  real_estate:   { fr: ['agence immobilière', 'agent immobilier', 'syndic'], en: ['real estate agent', 'property management'] },
  financial:     { fr: ['fiduciaire', 'expert-comptable', 'courtier assurance'], en: ['tax accountant', 'insurance agency'] },
  childcare:     { fr: ['crèche', 'garderie'], en: ['daycare', 'preschool'] },
  pet:           { fr: ['toilettage chien', 'pension chien'], en: ['dog grooming', 'dog boarding'] },
  hotel:         { fr: ['hôtel', 'chambre d\'hôtes'], en: ['boutique hotel', 'bed and breakfast'] },
  cleaning:      { fr: ['entreprise de nettoyage', 'nettoyage de bureaux'], en: ['cleaning service', 'house cleaning'] },
  funeral:       { fr: ['pompes funèbres'], en: ['funeral home'] },
};

// ─── Niche query map ─────────────────────────────────────
// Ordered by revenue priority (highest-value niches first).
// Each city string must include state abbreviation for accurate geo.
const SCRAPE_QUERIES: Array<{ niche: string; queries: string[]; cities: string[] }> = [
  // ── Tier 1: Home Services (highest call-to-close rate) ──
  {
    niche: 'home_services',
    queries: ['plumber', 'HVAC contractor', 'electrician', 'roofing contractor'],
    cities: [
      'Houston TX', 'Dallas TX', 'San Antonio TX', 'Austin TX',
      'Miami FL', 'Tampa FL', 'Orlando FL', 'Jacksonville FL',
      'Atlanta GA', 'Charlotte NC', 'Phoenix AZ', 'Las Vegas NV',
      'Nashville TN', 'Denver CO', 'Minneapolis MN',
    ],
  },
  {
    niche: 'home_services',
    queries: ['locksmith', 'moving company', 'house painter', 'general contractor'],
    cities: [
      'Chicago IL', 'Los Angeles CA', 'New York NY', 'Philadelphia PA',
      'Seattle WA', 'Boston MA', 'Columbus OH', 'Indianapolis IN',
    ],
  },
  // ── Tier 2: Dental ──────────────────────────────────────
  {
    niche: 'dental',
    queries: ['dental office', 'dentist', 'cosmetic dentist', 'orthodontist'],
    cities: [
      'Los Angeles CA', 'San Diego CA', 'Atlanta GA', 'Phoenix AZ',
      'Houston TX', 'Dallas TX', 'Miami FL', 'Chicago IL',
      'New York NY', 'Seattle WA', 'Boston MA', 'Denver CO',
    ],
  },
  // ── Tier 3: Auto ────────────────────────────────────────
  {
    niche: 'auto',
    queries: ['auto repair shop', 'car mechanic', 'transmission repair', 'auto body shop'],
    cities: [
      'Houston TX', 'Dallas TX', 'Los Angeles CA', 'Phoenix AZ',
      'Atlanta GA', 'San Antonio TX', 'Chicago IL', 'Indianapolis IN',
    ],
  },
  // ── Tier 4: Law ─────────────────────────────────────────
  {
    niche: 'law',
    queries: ['personal injury lawyer', 'family law attorney', 'criminal defense lawyer', 'immigration attorney'],
    cities: [
      'New York NY', 'Los Angeles CA', 'Houston TX', 'Miami FL',
      'Chicago IL', 'Atlanta GA', 'Dallas TX', 'Philadelphia PA',
    ],
  },
  // ── Tier 5: Medical ─────────────────────────────────────
  {
    niche: 'medical',
    queries: ['urgent care clinic', 'family doctor', 'chiropractor', 'physical therapy'],
    cities: [
      'Houston TX', 'Los Angeles CA', 'Phoenix AZ', 'Atlanta GA',
      'Chicago IL', 'Dallas TX', 'Miami FL', 'Seattle WA',
    ],
  },
  // ── Tier 6: Salon & Beauty ──────────────────────────────
  {
    niche: 'salon',
    queries: ['hair salon', 'nail salon', 'barbershop', 'beauty spa'],
    cities: [
      'Los Angeles CA', 'Miami FL', 'New York NY', 'Atlanta GA',
      'Houston TX', 'Dallas TX', 'Chicago IL', 'Las Vegas NV',
    ],
  },
  // ── Tier 7: Veterinary ──────────────────────────────────
  {
    niche: 'veterinary',
    queries: ['veterinarian', 'animal hospital', 'pet clinic'],
    cities: [
      'Houston TX', 'Los Angeles CA', 'Chicago IL', 'Atlanta GA',
      'Seattle WA', 'Denver CO', 'Minneapolis MN', 'Austin TX',
    ],
  },
  // ── Tier 8: Restaurant ──────────────────────────────────
  {
    niche: 'restaurant',
    queries: ['restaurant', 'catering company', 'food truck'],
    cities: [
      'New York NY', 'Los Angeles CA', 'Miami FL', 'Chicago IL',
      'Las Vegas NV', 'Nashville TN', 'Houston TX', 'Atlanta GA',
    ],
  },
  // ── Tier 9: Fitness ────────────────────────────────────
  {
    niche: 'fitness',
    queries: ['gym', 'personal trainer', 'yoga studio', 'crossfit gym'],
    cities: [
      'Los Angeles CA', 'Miami FL', 'New York NY', 'Austin TX',
      'Denver CO', 'Seattle WA', 'San Diego CA', 'Chicago IL',
    ],
  },
  // ── Tier 10: Real Estate ────────────────────────────────
  {
    niche: 'real_estate',
    queries: ['real estate agent', 'property management company', 'real estate broker'],
    cities: [
      'Miami FL', 'Los Angeles CA', 'New York NY', 'Dallas TX',
      'Houston TX', 'Las Vegas NV', 'Phoenix AZ', 'Atlanta GA',
    ],
  },
  // ── Tier 11: Financial ──────────────────────────────────
  {
    niche: 'financial',
    queries: ['insurance agency', 'tax accountant', 'financial advisor', 'bookkeeper'],
    cities: [
      'New York NY', 'Chicago IL', 'Los Angeles CA', 'Houston TX',
      'Miami FL', 'Atlanta GA', 'Dallas TX', 'Boston MA',
    ],
  },
  // ── Tier 12: Childcare ──────────────────────────────────
  {
    niche: 'childcare',
    queries: ['daycare center', 'preschool', 'after school program'],
    cities: [
      'Houston TX', 'Atlanta GA', 'Charlotte NC', 'Columbus OH',
      'Indianapolis IN', 'Nashville TN', 'Austin TX', 'Dallas TX',
    ],
  },
  // ── Tier 13: Pet Services ───────────────────────────────
  {
    niche: 'pet',
    queries: ['dog grooming', 'dog training', 'pet boarding', 'dog daycare'],
    cities: [
      'Los Angeles CA', 'New York NY', 'Seattle WA', 'Denver CO',
      'Austin TX', 'Chicago IL', 'Atlanta GA', 'Boston MA',
    ],
  },
  // ── Tier 14: Hotel / Lodging ────────────────────────────
  {
    niche: 'hotel',
    queries: ['boutique hotel', 'bed and breakfast', 'motel'],
    cities: [
      'Las Vegas NV', 'Miami FL', 'New York NY', 'Los Angeles CA',
      'Nashville TN', 'New Orleans LA', 'Chicago IL', 'San Francisco CA',
    ],
  },
  // ── Tier 15: Photography / Creative ─────────────────────
  {
    niche: 'creative',
    queries: ['wedding photographer', 'event photographer', 'videographer'],
    cities: [
      'New York NY', 'Los Angeles CA', 'Miami FL', 'Chicago IL',
      'Atlanta GA', 'Houston TX', 'Nashville TN', 'Dallas TX',
    ],
  },
  // ── Tier 16: Cleaning Services ──────────────────────────
  {
    niche: 'home_services',
    queries: ['house cleaning service', 'commercial cleaning', 'carpet cleaning', 'window cleaning'],
    cities: [
      'New York NY', 'Los Angeles CA', 'Chicago IL', 'Houston TX',
      'Miami FL', 'Seattle WA', 'Boston MA', 'San Francisco CA',
    ],
  },
  // ── Tier 17: Florist / Events ───────────────────────────
  {
    niche: 'retail',
    queries: ['florist', 'event planner', 'wedding planner'],
    cities: [
      'New York NY', 'Los Angeles CA', 'Miami FL', 'Atlanta GA',
      'Chicago IL', 'Houston TX', 'Nashville TN', 'Dallas TX',
    ],
  },
  // ── Tier 18: Funeral ────────────────────────────────────
  {
    niche: 'funeral',
    queries: ['funeral home', 'cremation services'],
    cities: [
      'Houston TX', 'Los Angeles CA', 'Chicago IL', 'Philadelphia PA',
      'Atlanta GA', 'Dallas TX', 'Phoenix AZ', 'Indianapolis IN',
    ],
  },

  // ════════════════════════════════════════════════════════
  // FRANCE — French-language queries (Marie script)
  // ════════════════════════════════════════════════════════

  // ── FR Tier 1: Services à domicile ──────────────────────
  {
    niche: 'home_services',
    queries: ['plombier', 'électricien', 'chauffagiste', 'serrurier', 'couvreur', 'entreprise de déménagement'],
    cities: [
      'Paris', 'Lyon', 'Marseille', 'Toulouse', 'Nice',
      'Nantes', 'Montpellier', 'Bordeaux', 'Lille', 'Strasbourg',
      'Grenoble', 'Rennes', 'Saint-Étienne', 'Toulon', 'Dijon',
    ],
  },
  // ── FR Tier 2: Dentaire ──────────────────────────────────
  {
    niche: 'dental',
    queries: ['cabinet dentaire', 'dentiste', 'orthodontiste', 'chirurgien dentiste'],
    cities: [
      'Paris', 'Lyon', 'Marseille', 'Toulouse', 'Nice',
      'Nantes', 'Bordeaux', 'Lille', 'Montpellier', 'Rennes',
    ],
  },
  // ── FR Tier 3: Auto ──────────────────────────────────────
  {
    niche: 'auto',
    queries: ['garage automobile', 'mécanicien auto', 'carrosserie', 'centre auto'],
    cities: [
      'Paris', 'Lyon', 'Marseille', 'Toulouse', 'Bordeaux',
      'Nantes', 'Lille', 'Nice', 'Strasbourg', 'Montpellier',
    ],
  },
  // ── FR Tier 4: Médical / Para-médical ────────────────────
  {
    niche: 'medical',
    queries: ['cabinet médecin généraliste', 'kinésithérapeute', 'ostéopathe', 'centre médical'],
    cities: [
      'Paris', 'Lyon', 'Marseille', 'Toulouse', 'Nice',
      'Nantes', 'Bordeaux', 'Lille', 'Rennes', 'Grenoble',
    ],
  },
  // ── FR Tier 5: Salon & Beauté ─────────────────────────────
  {
    niche: 'salon',
    queries: ['salon de coiffure', 'institut de beauté', 'barbier', 'spa'],
    cities: [
      'Paris', 'Lyon', 'Marseille', 'Nice', 'Bordeaux',
      'Toulouse', 'Nantes', 'Lille', 'Montpellier', 'Strasbourg',
    ],
  },
  // ── FR Tier 6: Vétérinaire ───────────────────────────────
  {
    niche: 'veterinary',
    queries: ['vétérinaire', 'clinique vétérinaire', 'cabinet vétérinaire'],
    cities: [
      'Paris', 'Lyon', 'Marseille', 'Toulouse', 'Nantes',
      'Bordeaux', 'Lille', 'Rennes', 'Nice', 'Grenoble',
    ],
  },
  // ── FR Tier 7: Juridique ─────────────────────────────────
  {
    niche: 'law',
    queries: ['avocat', 'cabinet d\'avocat', 'notaire', 'huissier'],
    cities: [
      'Paris', 'Lyon', 'Marseille', 'Bordeaux', 'Toulouse',
      'Lille', 'Nantes', 'Strasbourg', 'Nice', 'Rennes',
    ],
  },
  // ── FR Tier 8: Restaurant ────────────────────────────────
  {
    niche: 'restaurant',
    queries: ['restaurant', 'traiteur', 'brasserie', 'pizzeria'],
    cities: [
      'Paris', 'Lyon', 'Marseille', 'Nice', 'Bordeaux',
      'Toulouse', 'Nantes', 'Strasbourg', 'Lille', 'Montpellier',
    ],
  },
  // ── FR Tier 9: Comptabilité / Finance ────────────────────
  {
    niche: 'financial',
    queries: ['expert-comptable', 'cabinet comptable', 'conseiller financier', 'courtier en assurance'],
    cities: [
      'Paris', 'Lyon', 'Marseille', 'Bordeaux', 'Toulouse',
      'Nantes', 'Lille', 'Strasbourg', 'Nice', 'Rennes',
    ],
  },
  // ── FR Tier 10: Immobilier ───────────────────────────────
  {
    niche: 'real_estate',
    queries: ['agence immobilière', 'agent immobilier', 'promoteur immobilier'],
    cities: [
      'Paris', 'Lyon', 'Marseille', 'Nice', 'Bordeaux',
      'Toulouse', 'Nantes', 'Montpellier', 'Lille', 'Rennes',
    ],
  },

  // ════════════════════════════════════════════════════════
  // BELGIQUE — French-language queries (Marie script)
  // ════════════════════════════════════════════════════════

  // ── BE Tier 1: Services à domicile ──────────────────────
  {
    niche: 'home_services',
    queries: ['plombier', 'électricien', 'chauffagiste', 'serrurier', 'toiture', 'déménagement'],
    cities: [
      'Bruxelles', 'Liège', 'Charleroi', 'Namur', 'Mons',
      'La Louvière', 'Tournai',
    ],
  },
  // ── BE Tier 2: Dentaire ──────────────────────────────────
  {
    niche: 'dental',
    queries: ['dentiste', 'cabinet dentaire', 'orthodontiste'],
    cities: [
      'Bruxelles', 'Liège', 'Charleroi', 'Namur', 'Mons',
    ],
  },
  // ── BE Tier 3: Auto ──────────────────────────────────────
  {
    niche: 'auto',
    queries: ['garage auto', 'mécanicien', 'carrosserie'],
    cities: [
      'Bruxelles', 'Liège', 'Charleroi', 'Namur', 'Mons',
    ],
  },
  // ── BE Tier 4: Médical ───────────────────────────────────
  {
    niche: 'medical',
    queries: ['médecin généraliste', 'kinésithérapeute', 'ostéopathe'],
    cities: [
      'Bruxelles', 'Liège', 'Charleroi', 'Namur', 'Mons',
    ],
  },
  // ── BE Tier 5: Salon & Beauté ────────────────────────────
  {
    niche: 'salon',
    queries: ['coiffeur', 'salon de coiffure', 'institut de beauté'],
    cities: [
      'Bruxelles', 'Liège', 'Charleroi', 'Namur', 'Mons',
    ],
  },
  // ── BE Tier 6: Juridique ─────────────────────────────────
  {
    niche: 'law',
    queries: ['avocat', 'cabinet juridique', 'notaire'],
    cities: [
      'Bruxelles', 'Liège', 'Namur', 'Mons', 'Charleroi',
    ],
  },
  // ── BE Tier 7: Comptabilité ──────────────────────────────
  {
    niche: 'financial',
    queries: ['comptable', 'fiduciaire', 'expert-comptable', 'courtier assurance'],
    cities: [
      'Bruxelles', 'Liège', 'Charleroi', 'Namur', 'Mons',
    ],
  },
];

// E.164 normalisation lives in utils/phone: the voice path needs it too, and
// reaching it through a scraping module was the reason it got duplicated once.
export { toE164 } from '../utils/phone';
import { toE164 } from '../utils/phone';

interface ApifyResult {
  title?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  totalScore?: number;
  reviewsCount?: number;
  website?: string;
  openingHours?: Array<{ day: string; hours: string }>;
  /* Tout ce qui suit est lu s'il est là, jamais exigé : l'acteur n'est pas à
     nous et sa sortie peut changer. */
  placeId?: string;
  url?: string;
  postalCode?: string;
  categoryName?: string;
  categories?: string[];
  permanentlyClosed?: boolean;
}

/**
 * Ce que Google Maps vient de dire du commerce, rangé comme `researchProspect`
 * le range (`enrichedData.research.google`) : la fiche se lit au même endroit,
 * qu'elle vienne d'une recherche en lot ou d'un ajout à la main.
 */
export function scrapedExtras(item: ApifyResult) {
  const types = [...new Set([item.categoryName, ...(Array.isArray(item.categories) ? item.categories : [])]
    .filter((t): t is string => typeof t === 'string' && t.length > 0))].slice(0, 6);
  const hours = Array.isArray(item.openingHours)
    ? item.openingHours.filter(h => h?.day && h?.hours).slice(0, 7).map(h => `${h.day}: ${h.hours}`)
    : [];
  return {
    googlePlaceId: typeof item.placeId === 'string' && item.placeId ? item.placeId.slice(0, 255) : null,
    postalCode: typeof item.postalCode === 'string' && item.postalCode ? item.postalCode.slice(0, 20) : null,
    googleTypes: types,
    google: {
      nom: item.title ?? '',
      adresse: item.address ?? null,
      telephone: item.phone ?? null,
      site: item.website ?? null,
      note: item.totalScore ?? null,
      avis: item.reviewsCount ?? null,
      horaires: hours,
      ouvert: item.permanentlyClosed ? 'CLOSED_PERMANENTLY' : null,
      lienMaps: typeof item.url === 'string' ? item.url : null,
      placeId: item.placeId ?? '',
      types,
      correspond: true,
    },
  };
}

export class ApifyScrapingService {
  private readonly BASE_URL = 'https://api.apify.com/v2';

  /** Run actor synchronously (wait for results) */
  private async runActor(input: object, maxPlaces = 20): Promise<ApifyResult[]> {
    if (!env.APIFY_API_KEY) {
      logger.warn('[Apify] APIFY_API_KEY not set, skipping scrape');
      return [];
    }

    const actorId = env.APIFY_ACTOR_ID;
    const keyPreview = env.APIFY_API_KEY.slice(0, 12) + '…';

    try {
      // Start actor run — retry up to 3× on 5xx with exponential backoff
      let startRes: Response | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0) {
          await new Promise(r => setTimeout(r, 2000 * attempt));
          logger.info(`[Apify] Retry attempt ${attempt} for actor ${actorId}`);
        }
        try {
          startRes = await fetch(
            `${this.BASE_URL}/acts/${actorId}/runs?token=${env.APIFY_API_KEY}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${env.APIFY_API_KEY}`,
              },
              body: JSON.stringify({ ...input, maxCrawledPlacesPerSearch: maxPlaces }),
              signal: AbortSignal.timeout(30000),
            }
          );
          if (startRes.status < 500) break; // don't retry 4xx or success
          const body = await startRes.text();
          logger.warn(`[Apify] HTTP ${startRes.status} on attempt ${attempt + 1}: ${body.slice(0, 200)}`);
          startRes = null; // mark as failed so we retry
        } catch (fetchErr) {
          logger.warn(`[Apify] Fetch error on attempt ${attempt + 1}: ${(fetchErr as Error).message}`);
          startRes = null;
        }
      }

      if (!startRes || !startRes.ok) {
        const body = startRes ? await startRes.text().catch(() => '') : '(no response)';
        logger.error(`[Apify] Failed to start actor ${actorId} (key: ${keyPreview}): HTTP ${startRes?.status ?? 0} — ${body.slice(0, 300)}`);
        // On 402 (billing), throw special error to abort entire batch — no point retrying
        if (startRes?.status === 402) {
          throw new Error('APIFY_BILLING_EXHAUSTED');
        }
        return [];
      }

      const startData = await startRes.json() as any;
      const runId: string = startData.data?.id;
      if (!runId) {
        logger.error(`[Apify] No run ID returned from actor ${actorId}. Response: ${JSON.stringify(startData)}`);
        return [];
      }

      // Poll until SUCCEEDED (max 10 min: several searches share one run)
      for (let i = 0; i < 120; i++) {
        await new Promise(r => setTimeout(r, 5000));

        const statusRes = await fetch(
          `${this.BASE_URL}/actor-runs/${runId}?token=${env.APIFY_API_KEY}`,
          { headers: { 'Authorization': `Bearer ${env.APIFY_API_KEY}` } }
        );
        const statusData = await statusRes.json() as any;
        const status: string = statusData.data?.status;

        if (status === 'SUCCEEDED') {
          const datasetId: string = statusData.data?.defaultDatasetId;
          const itemsRes = await fetch(
            `${this.BASE_URL}/datasets/${datasetId}/items?format=json`,
            { headers: { 'Authorization': `Bearer ${env.APIFY_API_KEY}` } }
          );
          return (await itemsRes.json() as any) || [];
        }

        if (status === 'FAILED' || status === 'ABORTED') {
          logger.error(`[Apify] Actor run ${runId} ended with status: ${status}`);
          return [];
        }
      }

      logger.error(`[Apify] Actor run ${runId} timed out after 10 minutes`);
      return [];
    } catch (err) {
      logger.error(`[Apify] Actor run exception (actor: ${actorId}, key: ${keyPreview}): ${(err as Error).message}`);
      return [];
    }
  }

  /** Main daily scraping job — only runs if callable prospects are running low */
  async runDailyScraping(): Promise<number> {
    // Check how many callable prospects remain before spending Apify credits
    const callableCount = await prisma.prospect.count({
      where: {
        status: 'new',
        phone: { not: null },
        callAttempts: { lt: 3 },
        NOT: { phoneValidated: false, phoneValidatedAt: { not: null } }, // exclude invalid phones
      },
    });

    const MIN_CALLABLE = 50; // Only scrape when below this threshold
    if (callableCount >= MIN_CALLABLE) {
      logger.info(`[Apify] Skipping scrape — ${callableCount} callable prospects remaining (threshold: ${MIN_CALLABLE})`);
      return 0;
    }

    logger.info(`[Apify] Only ${callableCount} callable prospects left (< ${MIN_CALLABLE}) — starting scrape...`);
    let totalAdded = 0;

    for (const { niche, queries, cities } of SCRAPE_QUERIES) {
      for (const city of cities) {
        for (const query of queries) {
          try {
            const searchStr = `${query} ${city}`;
            logger.info(`[Apify] Scraping: "${searchStr}"`);

            const { country: cityCountry } = getCityMeta(city);
            const actorLang = cityCountry === 'US' ? 'en' : 'fr';
            const actorCountry = cityCountry.toLowerCase();

            const results = await this.runActor({
              searchStringsArray: [searchStr],
              language: actorLang,
              countryCode: actorCountry,
            });

            for (const item of results) {
              const phone = toE164(item.phone, cityCountry);
              if (!phone) continue;

              // Skip if phone already exists
              const existing = await prisma.prospect.findFirst({
                where: { phone },
              });
              if (existing) continue;

              // Derive city/state — US queries have "City ST" format; EU queries just "City"
              const [cityName, stateName] = (item.city && item.state)
                ? [item.city, item.state]
                : city.split(' ').reduce<[string, string]>((acc, part, i, arr) => {
                    if (i === arr.length - 1 && part.length === 2 && part === part.toUpperCase()) {
                      // Looks like a US state abbreviation (e.g. "TX")
                      acc[1] = part;
                    } else {
                      acc[0] = (acc[0] ? acc[0] + ' ' : '') + part;
                    }
                    return acc;
                  }, ['', '']);

              const resolvedCity = cityName || city;
              const { country: countryCode, timezone } = getCityMeta(resolvedCity);

              const priorityScore = prospectScoringService.computeScore({
                niche,
                googleRating: item.totalScore ?? null,
                reviewCount: item.reviewsCount ?? null,
                hasWebsite: !!item.website,
                state: stateName || null,
                city: resolvedCity,
                country: countryCode,
              });

              await prisma.prospect.create({
                data: {
                  businessName: item.title || 'Unknown',
                  businessType: niche,
                  niche,
                  phone,
                  address: item.address ?? null,
                  city: resolvedCity,
                  state: stateName || null,
                  country: countryCode,
                  website: item.website ?? null,
                  googleRating: item.totalScore ?? null,
                  googleReviewsCount: item.reviewsCount ?? null,
                  score: priorityScore,
                  priorityScore,
                  status: 'new',
                  eligibleForCall: true,
                  phoneValidated: false,
                  timezone,
                },
              });
              totalAdded++;
            }
          } catch (err: any) {
            if (err?.message === 'APIFY_BILLING_EXHAUSTED') {
              logger.error('[Apify] Billing exhausted — aborting all scraping. Recharge at https://console.apify.com/billing');
              return totalAdded;
            }
            logger.error(`[Apify] Error scraping "${query} ${city}":`, err);
          }
        }
      }
    }

    logger.info(`[Apify] Scraping complete: ${totalAdded} new prospects added`);

    // Validate phones for newly added prospects
    if (totalAdded > 0) {
      try {
        await phoneValidationService.validateBatch(Math.min(totalAdded, 50));
      } catch (err) {
        logger.warn('[Apify] Phone validation batch failed:', err);
      }
    }

    // Discord notification (never throws)
    const uniqueNiches = [...new Set(SCRAPE_QUERIES.map(n => n.niche))];
    const uniqueCities = [...new Set(SCRAPE_QUERIES.flatMap(n => n.cities))];
    await discordService.notifySystem(
      `🕷️ SCRAPING COMPLETE\n\nNew prospects: ${totalAdded}\nNiches: ${uniqueNiches.join(', ')}\nCities: ${uniqueCities.length} targeted`
    );

    // Update analytics (non-critical, don't fail scraping if this errors)
    try {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      await prisma.analyticsDaily.upsert({
        where: { date: today },
        update: { prospectsAdded: { increment: totalAdded } },
        create: { date: today, prospectsAdded: totalAdded },
      });
    } catch (err) {
      logger.warn('[Apify] Analytics update failed (non-critical):', err);
    }

    // Update bot lastProspection timestamp
    try {
      const bot = await prisma.botStatus.findFirst({ select: { id: true } });
      if (bot) {
        await prisma.botStatus.update({
          where: { id: bot.id },
          data: { lastProspection: new Date() },
        });
      }
    } catch (err) {
      logger.warn('[Apify] BotStatus timestamp update failed:', err);
    }

    return totalAdded;
  }

  /** Écrit un commerce trouvé, ou complète celui qu'on connaît déjà. Vrai s'il est nouveau. */
  private async saveCustomResult(
    item: ApifyResult,
    at: { niche: string; city: string; countryCode: string; timezone: string },
  ): Promise<boolean> {
    const phone = toE164(item.phone, at.countryCode);
    if (!phone || item.permanentlyClosed) return false;
    const extra = scrapedExtras(item);
    const research = { at: new Date().toISOString(), site: null, google: extra.google, angles: [] as string[] };

    const existing = await prisma.prospect.findFirst({
      where: { OR: [{ phone }, ...(extra.googlePlaceId ? [{ googlePlaceId: extra.googlePlaceId }] : [])] },
      select: { id: true, googlePlaceId: true, postalCode: true, enrichedData: true, googleTypes: true },
    });
    if (existing) {
      // Une fiche connue gagne ce que Google dit de plus, sans rien perdre.
      const fill: Record<string, unknown> = {};
      if (!existing.postalCode && extra.postalCode) fill.postalCode = extra.postalCode;
      if (!existing.googleTypes.length && extra.googleTypes.length) fill.googleTypes = extra.googleTypes;
      if (!existing.enrichedData) fill.enrichedData = { research };
      if (Object.keys(fill).length) await prisma.prospect.update({ where: { id: existing.id }, data: fill as any });
      return false;
    }

    const city = item.city || at.city;
    const priorityScore = prospectScoringService.computeScore({
      niche: at.niche,
      googleRating: item.totalScore ?? null,
      reviewCount: item.reviewsCount ?? null,
      hasWebsite: !!item.website,
      city,
      country: at.countryCode,
    });
    await prisma.prospect.create({
      data: {
        businessName: (item.title || 'Sans nom').slice(0, 500),
        businessType: at.niche,
        niche: at.niche,
        phone,
        address: item.address ?? null,
        city,
        state: item.state?.slice(0, 50) ?? null,
        postalCode: extra.postalCode,
        country: at.countryCode,
        website: item.website?.slice(0, 500) ?? null,
        googlePlaceId: extra.googlePlaceId,
        googleTypes: extra.googleTypes,
        googleRating: item.totalScore ?? null,
        googleReviewsCount: item.reviewsCount ?? null,
        enrichedData: { research } as any,
        score: priorityScore,
        priorityScore,
        status: 'new',
        eligibleForCall: true,
        phoneValidated: false,
        timezone: at.timezone,
      },
    });
    return true;
  }

  /**
   * On-demand targeted scrape — called from the admin campaign builder.
   * @param niches  Internal niche names (e.g. ['home_services', 'dental'])
   * @param cities  City names matching CITIES_COORDINATES keys (e.g. ['Paris', 'Houston TX'])
   * @param extraQueries  Optional extra keyword queries
   */
  async runCustomScrape(params: {
    niches: string[];
    cities: string[];
    extraQueries?: string[];
    /** Commerces rendus par recherche, de 10 à 100. Chaque commerce coûte du crédit. */
    maxPlaces?: number;
  }): Promise<{ added: number; skipped: number }> {
    if (!env.APIFY_API_KEY) {
      logger.warn('[Apify/Custom] APIFY_API_KEY not set');
      return { added: 0, skipped: 0 };
    }

    let added = 0;
    let skipped = 0;

    const maxPlaces = Math.min(Math.max(Math.round(params.maxPlaces ?? 20) || 20, 10), 100);

    for (const niche of params.niches) {
      for (const city of params.cities) {
        const { country: countryCode, timezone } = getCityMeta(city);
        const lang = countryCode === 'US' ? 'en' : 'fr';
        /* Le mot-clé saisi passe DEVANT les requêtes par défaut, et c'est un
           correctif, pas une préférence: le plafond existe pour tenir les
           crédits, et une niche qui déclare déjà dix requêtes (home_services)
           écartait donc systématiquement celui que l'opérateur venait de taper.
           Le champ existait dans l'admin et ne faisait rien. */
        const queries = buildScrapeQueries(NICHE_QUERIES[niche]?.[lang] ?? [niche], params.extraQueries, MAX_QUERIES_PER_CITY);
        try {
          /* Une seule exécution pour toutes les recherches d'une commune :
             trois lancements l'un après l'autre prenaient trois fois plus long. */
          logger.info(`[Apify/Custom] Scraping ${city}: ${queries.join(', ')}`);
          const results = await this.runActor({
            searchStringsArray: queries.map(q => `${q} ${city}`),
            language: lang,
            countryCode: countryCode.toLowerCase(),
          }, maxPlaces);

          for (const item of results) {
            const saved = await this.saveCustomResult(item, { niche, city, countryCode, timezone }).catch((err: Error) => {
              logger.warn(`[Apify/Custom] fiche non écrite: ${err.message}`);
              return false;
            });
            if (saved) added++; else skipped++;
          }
        } catch (err: any) {
          if (err?.message === 'APIFY_BILLING_EXHAUSTED') {
            logger.error('[Apify/Custom] Billing exhausted — aborting');
            return { added, skipped };
          }
          logger.error(`[Apify/Custom] Error on "${niche} ${city}":`, err);
        }
      }
    }

    /* Les sites se lisent dans la foulée, sans faire attendre : la tâche
       planifiée reprend ce qui dépasse. */
    if (added > 0) {
      void import('./prospecting/enrich-queue.service')
        .then(m => m.enrichPending(Math.min(added, 200)))
        .catch(err => logger.warn(`[Apify/Custom] enrichissement non lancé: ${(err as Error).message}`));
    }

    logger.info(`[Apify/Custom] Done: ${added} added, ${skipped} skipped`);
    await discordService.notifySystem(
      `🎯 CAMPAGNE PERSONNALISÉE\n\nNiches: ${params.niches.join(', ')}\nVilles: ${params.cities.join(', ')}\nAjoutés: ${added}`
    );

    return { added, skipped };
  }
}

export const apifyScrapingService = new ApifyScrapingService();
