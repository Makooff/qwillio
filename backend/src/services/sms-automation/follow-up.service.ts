import { planAllows } from '../../config/plan-features';
import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { smsTemplates } from '../sms-templates';
import { emailLocale } from '../../utils/client-locale';
import { businessTimezone } from '../../utils/zoned-time';
import { phoneForms } from '../../utils/phone-forms';
import { todayIso } from '../voice/clock';
import { localHour } from './review-request.service';
import { settingsFor } from './settings';
import { businessPhoneOf, claimAndSend, DAY_MS, firstNameOf } from './automation-send';

/**
 * LA RELANCE D'UN APPEL SANS RENDEZ-VOUS, le lendemain.
 *
 * Un appelant demande un rendez-vous et raccroche sans : le créneau ne lui
 * allait pas, il devait vérifier son agenda, la ligne a coupé. Une réceptionniste
 * humaine le rappellerait ; ici, un SMS le lendemain matin.
 *
 * On n'écrit qu'à coup sûr, et chaque garde ferme un cas réel :
 *  - l'analyse a vu une demande de rendez-vous (`bookingRequested`), l'appel
 *    n'est pas du spam ;
 *  - aucun lead n'a été pris : un lead veut dire qu'on a PROMIS de le rappeler,
 *    et « rappelez-nous » contredirait cette promesse ;
 *  - aucun rendez-vous de ce numéro n'a bougé depuis l'appel (pris, déplacé,
 *    annulé) : quelqu'un qui a annulé ne veut pas qu'on lui écrive de revenir ;
 *  - le LENDEMAIN de l'appel, de 10 h à 19 h du commerce, une relance au plus
 *    par numéro sur trente jours.
 */
const SEND_FROM_HOUR = 10;
const SEND_UNTIL_HOUR = 19;
const LOOKBACK_MS = 3 * DAY_MS;

export async function processCallFollowUps(now: Date = new Date()): Promise<number> {
  const enabled = await prisma.smsAutomationSettings.findMany({ where: { followUpEnabled: true }, select: { clientId: true } });
  if (enabled.length === 0) return 0;
  const clientIds = enabled.map((e) => e.clientId);
  const settings = await settingsFor(clientIds);

  const calls = await prisma.clientCall.findMany({
    where: {
      clientId: { in: clientIds },
      direction: 'inbound',
      bookingRequested: true,
      isLead: false,
      isSpam: false,
      callerNumber: { not: null },
      startedAt: { gte: new Date(now.getTime() - LOOKBACK_MS) },
      clientBookings: { none: {} },
      client: { subscriptionStatus: { in: ['active', 'trialing'] } },
    },
    select: {
      id: true, clientId: true, callerName: true, nameCollected: true, callerNumber: true, startedAt: true, metadata: true,
      client: {
        select: {
          id: true, businessName: true, country: true, city: true, agentLanguage: true, onboardingData: true,
          contactPhone: true, vapiPhoneNumber: true, planType: true,
        },
      },
    },
    orderBy: { startedAt: 'desc' },
    take: 300,
  });

  let sent = 0;
  for (const call of calls) {
    try {
      if (!settings.get(call.clientId)?.followUpEnabled) continue;
      /* Automatisation de remplissage: vendue à partir de Pro. */
      if (!planAllows((call.client as { planType?: string | null }).planType, 'growthAutomations')) continue;
      if (await followUpOne(call, now)) sent++;
    } catch (error) {
      logger.warn(`[FollowUp] appel ${call.id}: ${(error as Error).message}`);
    }
  }
  return sent;
}

type FollowUpCall = {
  id: string; clientId: string; callerName: string | null; nameCollected: string | null; callerNumber: string | null; startedAt: Date | null;
  metadata?: unknown;
  client: {
    id: string; businessName: string; country: string | null; city: string | null; agentLanguage: string | null;
    onboardingData: unknown; contactPhone: string | null; vapiPhoneNumber: string | null;
  };
};

export async function followUpOne(call: FollowUpCall, now: Date): Promise<boolean> {
  const { client } = call;
  if (!call.callerNumber || !call.startedAt) return false;
  if (promisedCallback(call.metadata)) return false;
  const businessPhone = businessPhoneOf(client);
  if (!businessPhone) return false;
  const tz = businessTimezone(client);
  /* Le lendemain, pas le soir même : l'appelant vient de raccrocher. */
  if (todayIso(tz, now) <= todayIso(tz, call.startedAt)) return false;
  const h = localHour(now, tz);
  if (h < SEND_FROM_HOUR || h >= SEND_UNTIL_HOUR) return false;

  const moved = await prisma.clientBooking.findFirst({
    where: { clientId: call.clientId, customerPhone: { in: phoneForms(call.callerNumber) }, updatedAt: { gte: call.startedAt } },
    select: { id: true },
  });
  if (moved) return false;

  const outcome = await claimAndSend({
    clientId: call.clientId,
    kind: 'follow_up',
    refId: call.id,
    rawPhone: call.callerNumber,
    country: client.country,
    body: smsTemplates.callFollowUp({
      firstName: firstNameOf(call.nameCollected ?? call.callerName),
      businessName: client.businessName,
      businessPhone,
      lang: emailLocale(client),
    }),
    cooldownDays: 30,
    now,
  });
  return outcome === 'sent';
}

/**
 * Un rappel PROMIS pendant l'appel, même sans lead écrit sur la ligne : la
 * promesse rattrapée (`promise-rescue`) vit dans `completionLifecycle`, et
 * `isLead` n'est pas toujours posé. « Rappelez-nous » la contredirait.
 */
export function promisedCallback(metadata: unknown): boolean {
  const life = (metadata as { completionLifecycle?: { hasLiveLead?: boolean; promise?: { callbackPromised?: boolean } } } | null)?.completionLifecycle;
  return life?.hasLiveLead === true || life?.promise?.callbackPromised === true;
}
