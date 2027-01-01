import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { aiScriptGeneratorService, GeneratedScript, ScriptContext } from './ai-script-generator.service';
import { adminClientsService, ManualClientResult } from './admin-clients.service';

/**
 * What the founder needs in front of him to call a business by hand: a briefing
 * he can read in ten seconds, a script written for that specific business, and
 * a way to turn a prospect into a customer once the call goes well.
 */

export const SALES_SCRIPT_VERSION = 'founder-discovery-v2';

const FRENCH_COUNTRIES = ['FR', 'BE', 'LU', 'MC', 'CH'];

function isFrench(country?: string | null): boolean {
  return FRENCH_COUNTRIES.includes(String(country || '').toUpperCase());
}

/** Ce que la lecture du site et de Google a trouvé (`researchProspect`). */
function researchOf(data: unknown): Record<string, any> | null {
  const r = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, any>).research : null;
  return r && typeof r === 'object' ? r : null;
}

/** Lit le site une fois. Un site mort ne doit pas empêcher d'ouvrir la fiche. */
async function readOnce(p: { id: string; website: string | null; email: string | null; enrichedAt: Date | null }): Promise<boolean> {
  if (p.enrichedAt || (!p.website && !p.email)) return false;
  try {
    const { researchProspect } = await import('./admin-copilot-intake');
    await researchProspect(p.id, { activity: [] }, undefined, { places: false });
    return true;
  } catch (err) {
    logger.warn(`[workbench] enrichment failed for ${p.id}: ${(err as Error).message}`);
    return false;
  }
}

export const prospectWorkbenchService = {
  /**
   * Everything worth knowing before dialling. Enriches the website on first
   * open, since nothing ever exposed the enrichment service over HTTP.
   */
  async brief(prospectId: string) {
    let prospect = await prisma.prospect.findUnique({
      where: { id: prospectId },
      include: {
        calls: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    });
    if (!prospect) return null;

    if (await readOnce(prospect)) {
      prospect = await prisma.prospect.findUnique({
        where: { id: prospectId },
        include: { calls: { orderBy: { createdAt: 'desc' }, take: 5 } },
      });
    }
    if (!prospect) return null;

    const research = researchOf(prospect.enrichedData);
    const fr = isFrench(prospect.country);

    return {
      id: prospect.id,
      businessName: prospect.businessName,
      niche: prospect.niche,
      businessType: prospect.businessType,
      phone: prospect.phone,
      email: prospect.email,
      website: prospect.website,
      address: prospect.address,
      city: prospect.city,
      country: prospect.country,
      contactName: prospect.contactName,
      google: {
        rating: prospect.googleRating,
        reviews: prospect.googleReviewsCount,
      },
      score: prospect.score,
      priorityScore: prospect.priorityScore,
      interestLevel: prospect.interestLevel,
      status: prospect.status,
      isFavorite: prospect.isFavorite,
      talkingPoints: (research?.angles ?? []) as string[],
      siteResearch: research?.site ?? null,
      painPoints: prospect.painPoints || [],
      notes: prospect.notes,
      lastContactDate: prospect.lastContactDate,
      callAttempts: prospect.callAttempts,
      calls: prospect.calls.map((c) => ({
        id: c.id,
        createdAt: c.createdAt,
        outcome: (c as any).outcome ?? null,
        durationSeconds: (c as any).durationSeconds ?? null,
      })),
      hasScript: !!prospect.salesScript,
      language: fr ? 'fr' : 'en',
    };
  },

  /**
   * The sales script for this exact business. Generated on the first click and
   * kept, so re-reading it before a call costs nothing.
   */
  async script(prospectId: string, refresh = false): Promise<{ script: GeneratedScript; cached: boolean } | null> {
    const prospect = await prisma.prospect.findUnique({ where: { id: prospectId } });
    if (!prospect) return null;

    if (!refresh && prospect.salesScript && (prospect.salesScript as any).version === SALES_SCRIPT_VERSION) {
      return { script: prospect.salesScript as unknown as GeneratedScript, cached: true };
    }

    await readOnce(prospect);

    const fr = isFrench(prospect.country);
    const ctx: ScriptContext = {
      businessName: prospect.businessName,
      niche: prospect.niche || prospect.businessType || 'other',
      city: prospect.city || '',
      reviewCount: prospect.googleReviewsCount,
      rating: prospect.googleRating ? Number(prospect.googleRating) : null,
      hasWebsite: !!prospect.website,
      agentName: fr ? 'Marie' : 'Ashley',
      language: fr ? 'fr' : 'en',
    };

    const generated = await aiScriptGeneratorService.generateScript(ctx);
    const script = { ...generated, version: SALES_SCRIPT_VERSION };

    await prisma.prospect.update({
      where: { id: prospectId },
      data: {
        salesScript: script as unknown as import('@prisma/client').Prisma.InputJsonValue,
        salesScriptAt: new Date(),
      },
    });

    logger.info(`[workbench] script generated for ${prospect.businessName}`);
    return { script, cached: false };
  },

  /** Records that the founder dialled this business himself. */
  async markContacted(prospectId: string) {
    const prospect = await prisma.prospect.findUnique({ where: { id: prospectId } });
    if (!prospect) return null;

    return prisma.prospect.update({
      where: { id: prospectId },
      data: {
        // Never walk a prospect backwards: 'converted' or 'rejected' outrank a dial.
        status: ['new', 'contacted'].includes(prospect.status) ? 'contacted' : prospect.status,
        lastContactDate: new Date(),
        callAttempts: { increment: 1 },
      },
      select: { id: true, status: true, callAttempts: true, lastContactDate: true },
    });
  },

  /**
   * Turns a prospect into a paying customer. `Client.prospectId` has been in the
   * schema since the beginning without a single writer; this fills it, so the
   * customer stays traceable back to the lead that produced them.
   */
  async convert(
    prospectId: string,
    input: { contactEmail?: unknown; planType?: unknown; contactName?: unknown },
  ): Promise<ManualClientResult | { ok: false; status: 404; error: string }> {
    const prospect = await prisma.prospect.findUnique({ where: { id: prospectId } });
    if (!prospect) return { ok: false, status: 404, error: 'prospect_not_found' };

    if (prospect.status === 'converted') {
      const existing = await prisma.client.findFirst({ where: { prospectId } });
      return { ok: false, status: 409, error: 'already_converted', clientId: existing?.id };
    }

    // The scraper never collects an email, so the form usually supplies it.
    const contactEmail = String(input.contactEmail || prospect.email || '').trim();
    if (!contactEmail) {
      return { ok: false, status: 400, error: 'contact_email_required' };
    }

    const result = await adminClientsService.create({
      businessName: prospect.businessName,
      businessType: prospect.businessType || prospect.niche || 'other',
      contactName: input.contactName || prospect.contactName || prospect.businessName,
      contactEmail,
      contactPhone: prospect.phone,
      city: prospect.city,
      country: prospect.country,
      planType: input.planType,
      prospectId,
    });
    if (!result.ok) return result;

    await prisma.prospect.update({
      where: { id: prospectId },
      data: { status: 'converted', eligibleForCall: false, lastContactDate: new Date() },
    });

    logger.info(`[workbench] ${prospect.businessName} converted → client ${result.client.id}`);
    return result;
  },
};

/**
 * Saved searches. Working through a couple of thousand leads by hand takes many
 * sittings, so a search remembers both its filters and where the calling
 * stopped.
 */
export const savedSearchService = {
  list(userId: string) {
    return prisma.savedSearch.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });
  },

  /** Re-saving under the same name updates it instead of piling up duplicates. */
  save(userId: string, name: string, filters: Record<string, unknown>) {
    const clean = String(name || '').trim().slice(0, 120);
    if (!clean) return null;
    return prisma.savedSearch.upsert({
      where: { userId_name: { userId, name: clean } },
      create: { userId, name: clean, filters: filters as any },
      update: { filters: filters as any },
    });
  },

  /** Remembers the last business called, so the next sitting picks up there. */
  async setProgress(userId: string, id: string, lastProspectId: string | null) {
    const owned = await prisma.savedSearch.findFirst({ where: { id, userId } });
    if (!owned) return null;
    return prisma.savedSearch.update({ where: { id }, data: { lastProspectId } });
  },

  async remove(userId: string, id: string) {
    const owned = await prisma.savedSearch.findFirst({ where: { id, userId } });
    if (!owned) return false;
    await prisma.savedSearch.delete({ where: { id } });
    return true;
  },
};
