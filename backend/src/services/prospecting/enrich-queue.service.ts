import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { refreshHeat, SALES_COUNTRIES } from './heat.service';

/**
 * Remplit les fiches toutes seules. Avant, une recherche Google Maps posait
 * cent commerces sans jamais ouvrir leur site : le mail, la forme juridique et
 * les raisons d'appeler n'apparaissaient que fiche par fiche, à la main.
 *
 * Ne lit que les SITES (gratuit). Google n'est pas réinterrogé.
 */

const PARALLEL = 3;
let running = false;

export async function enrichPending(limit = 15): Promise<number> {
  // Le lot d'une recherche et la tâche planifiée ne lisent pas deux fois le même site.
  if (running) return 0;
  running = true;
  try {
    const rows = await prisma.prospect.findMany({
      where: {
        enrichedAt: null,
        country: { in: SALES_COUNTRIES },
        status: { notIn: ['converted', 'rejected', 'lost', 'exhausted'] },
        callOptedOut: false,
      },
      orderBy: [{ callListAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: Math.min(Math.max(limit, 1), 200),
      select: { id: true, website: true, email: true },
    });
    const { researchProspect } = await import('../admin-copilot-intake');
    let done = 0;
    for (let i = 0; i < rows.length; i += PARALLEL) {
      await Promise.all(rows.slice(i, i + PARALLEL).map(async row => {
        try {
          if (row.website || row.email) {
            const out = await researchProspect(row.id, { activity: [] }, undefined, { places: false });
            if (!out.ok) throw new Error(String(out.error));
          } else {
            await prisma.prospect.update({ where: { id: row.id }, data: { enrichedAt: new Date() } });
            await refreshHeat(row.id);
          }
          done += 1;
        } catch (error) {
          /* Marquée quand même : un site qui fait échouer la lecture ne doit pas
             revenir en tête de file toutes les dix minutes. */
          await prisma.prospect.update({ where: { id: row.id }, data: { enrichedAt: new Date() } }).catch(() => undefined);
          logger.warn(`[Enrichissement] ${row.id}: ${(error as Error).message}`);
        }
      }));
    }
    if (done) logger.info(`[Enrichissement] ${done} fiche(s) remplie(s)`);
    return done;
  } finally {
    running = false;
  }
}
