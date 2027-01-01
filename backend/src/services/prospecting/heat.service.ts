import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { prospectHeat, type SiteSignals } from './signals';

/**
 * Recalcule « qui appeler d'abord » pour une fiche, à chaque chose qui bouge :
 * une visite, un appel noté, une réponse, une lecture de site.
 *
 * Ne lève jamais : un score est un confort, il ne doit pas faire échouer la
 * visite ou l'appel qui l'a déclenché.
 */

const CLOSED = new Set(['converted', 'rejected', 'lost', 'exhausted']);
const UNREACHED = new Set(['no_answer', 'voicemail']);

const SELECT = {
  id: true, niche: true, businessType: true, googleRating: true, googleReviewsCount: true, website: true,
  enrichedData: true, callTestResult: true, lastVisitAt: true, pageVisits: true, status: true,
  callOptedOut: true, heat: true,
  callLogs: { orderBy: { createdAt: 'desc' as const }, take: 10, select: { outcome: true } },
  visits: { where: { kind: 'call' }, take: 1, select: { id: true } },
  outreachMessages: { where: { direction: 'in' }, orderBy: { createdAt: 'desc' as const }, take: 1, select: { createdAt: true } },
  appointments: { where: { status: 'booked' }, orderBy: { startsAt: 'desc' as const }, take: 1, select: { startsAt: true } },
} as const;

type Row = {
  id: string; niche: string | null; businessType: string; googleRating: number | null; googleReviewsCount: number | null;
  website: string | null; enrichedData: unknown; callTestResult: string | null; lastVisitAt: Date | null; pageVisits: number;
  status: string; callOptedOut: boolean; heat: number;
  callLogs: Array<{ outcome: string }>; visits: Array<{ id: string }>;
  outreachMessages: Array<{ createdAt: Date }>; appointments: Array<{ startsAt: Date }>;
};

export function heatOf(p: Row, now: Date = new Date()) {
  const data = (p.enrichedData && typeof p.enrichedData === 'object' && !Array.isArray(p.enrichedData) ? p.enrichedData : {}) as Record<string, any>;
  const site = data.research?.site ?? null;
  const firstReached = p.callLogs.findIndex(l => !UNREACHED.has(l.outcome));
  return prospectHeat({
    niche: p.niche ?? p.businessType,
    rating: p.googleRating,
    reviews: p.googleReviewsCount,
    website: Boolean(p.website),
    signals: (site?.signaux as SiteSignals | undefined) ?? null,
    onlineBooking: site ? (site.reservationEnLigne?.length ?? 0) > 0 : data.hasOnlineBooking === true,
    aiVoice: site ? site.dejaUneIaVocale === true : data.hasAIReceptionist === true,
    callTest: p.callTestResult,
    lastVisitAt: p.lastVisitAt,
    pageVisits: p.pageVisits,
    triedDemo: p.visits.length > 0,
    repliedAt: p.outreachMessages[0]?.createdAt ?? null,
    status: p.status,
    hasUpcomingAppointment: (p.appointments[0]?.startsAt?.getTime() ?? 0) > now.getTime(),
    closed: p.callOptedOut || CLOSED.has(p.status),
    unreachedAttempts: firstReached === -1 ? p.callLogs.length : firstReached,
  }, now);
}

export async function refreshHeat(prospectId: string, now: Date = new Date()): Promise<void> {
  try {
    const row = await prisma.prospect.findUnique({ where: { id: prospectId }, select: SELECT });
    if (!row) return;
    const { score, reasons } = heatOf(row as Row, now);
    await prisma.prospect.update({ where: { id: prospectId }, data: { heat: score, heatReasons: reasons } });
  } catch (error) {
    logger.warn(`[Heat] score non recalculé (${prospectId}): ${(error as Error).message}`);
  }
}

/** Les pays où le fondateur vend. Les fiches américaines de l'ancien moteur restent dehors. */
export const SALES_COUNTRIES = ['BE', 'FR', 'LU', 'CH'];

/**
 * Chaque nuit : une visite vieillit, un rendez-vous passe. Par paquets, et
 * seules les fiches dont le score change sont réécrites.
 */
export async function refreshAllHeat(now: Date = new Date(), max = 5000): Promise<number> {
  let changed = 0;
  let cursor: string | undefined;
  for (let seen = 0; seen < max;) {
    const rows = await prisma.prospect.findMany({
      where: { country: { in: SALES_COUNTRIES } },
      orderBy: { id: 'asc' }, take: 200, select: SELECT,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    if (!rows.length) break;
    for (const row of rows as Row[]) {
      const { score, reasons } = heatOf(row, now);
      if (score === row.heat) continue;
      await prisma.prospect.update({ where: { id: row.id }, data: { heat: score, heatReasons: reasons } });
      changed += 1;
    }
    seen += rows.length;
    cursor = rows[rows.length - 1].id;
  }
  return changed;
}
