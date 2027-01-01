/**
 * Prospection, routes admin.
 *
 * Il ne reste que la recherche Google Maps lancee a la main depuis la page
 * Prospection. Les appels de prospection par IA (moteur sortant, scripts A/B,
 * meilleures heures, relances automatiques) ont ete retires: plus rien ici ne
 * compose un numero.
 */
import { Router, Request, Response } from 'express';
import { requireAdmin } from '../middleware/auth.middleware';
import { apifyScrapingService } from '../services/apify-scraping.service';
import { logger } from '../config/logger';
import { env } from '../config/env';

const router = Router();

// All routes require admin access — clients are rejected with 403
router.use(requireAdmin);

/** POST /api/prospecting/trigger/custom-scrape — Targeted scrape from campaign builder */
router.post('/trigger/custom-scrape', async (req: Request, res: Response) => {
  if (!env.APIFY_API_KEY) {
    res.status(400).json({ error: 'APIFY_API_KEY non configurée' });
    return;
  }

  const { niches, cities, extraQueries, maxPlaces } = req.body as {
    niches?: string[];
    cities?: string[];
    extraQueries?: string[];
    maxPlaces?: number;
  };

  if (!niches?.length || !cities?.length) {
    res.status(400).json({ error: 'niches et cities requis' });
    return;
  }

  // Respond immediately, run in background
  res.json({ success: true, message: 'Scraping personnalisé démarré', niches, cities });

  setImmediate(async () => {
    try {
      const result = await apifyScrapingService.runCustomScrape({ niches, cities, extraQueries, maxPlaces: Number(maxPlaces) || undefined });
      logger.info(`[API/CustomScrape] Complete: ${result.added} added, ${result.skipped} skipped`);
    } catch (err) {
      logger.error('[API/CustomScrape] Error:', err);
    }
  });
});

export default router;
