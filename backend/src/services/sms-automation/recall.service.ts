import { planAllows } from '../../config/plan-features';
import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { smsTemplates } from '../sms-templates';
import { emailLocale } from '../../utils/client-locale';
import { businessTimezone } from '../../utils/zoned-time';
import { phoneForms } from '../../utils/phone-forms';
import { localHour } from './review-request.service';
import { effectiveRecallWeeks, optOutKey, settingsFor } from './settings';
import { businessPhoneOf, claimAndSend, DAY_MS, firstNameOf } from './automation-send';

/**
 * RAPPEL DE RETOUR : « votre dernier rendez-vous date d'un moment ».
 *
 * Un cabinet dentaire vit du contrôle à six mois, un salon de la coupe à six
 * semaines, et personne ne relance à la main. Le SMS part quand le DERNIER
 * rendez-vous d'un numéro a `recallWeeks` semaines (le choix du commerce, sinon
 * le défaut de son métier) et qu'aucun rendez-vous plus récent n'existe : un
 * client qui a déjà repris rendez-vous ne reçoit rien.
 *
 * Fenêtre de quatorze jours après l'échéance : un cron manqué, un SMS refusé
 * par la plage horaire, se rattrapent le lendemain. Au-delà, on laisse tomber
 * plutôt que d'écrire à quelqu'un venu il y a un an et demi. Un rappel au plus
 * par numéro sur la moitié de la période, et jamais hors de 10 h-19 h du
 * commerce.
 */
export const RECALL_GRACE_DAYS = 14;
const SEND_FROM_HOUR = 10;
const SEND_UNTIL_HOUR = 19;
/** Plafond par passage et par commerce : l'allumage ne doit pas vider le stock de SMS d'un coup. */
export const RECALL_MAX_PER_RUN = 40;

export async function processRecalls(now: Date = new Date()): Promise<number> {
  const enabled = await prisma.smsAutomationSettings.findMany({ where: { recallEnabled: true }, select: { clientId: true } });
  if (enabled.length === 0) return 0;
  const clientIds = enabled.map((e) => e.clientId);
  const [settings, clients] = await Promise.all([
    settingsFor(clientIds),
    prisma.client.findMany({
      where: { id: { in: clientIds }, subscriptionStatus: { in: ['active', 'trialing'] } },
      select: {
        id: true, businessName: true, businessType: true, country: true, city: true, agentLanguage: true,
        onboardingData: true, contactPhone: true, vapiPhoneNumber: true, planType: true,
      },
    }),
  ]);

  let sent = 0;
  /* Automatisation de remplissage: vendue à partir de Pro. */
  for (const client of clients.filter((c) => planAllows(c.planType, 'growthAutomations'))) {
    try {
      sent += await recallForClient(client, settings.get(client.id)!, now);
    } catch (error) {
      logger.error(`[Recall] ${client.id}: ${(error as Error).message}`);
    }
  }
  return sent;
}

type RecallClient = {
  id: string; businessName: string; businessType: string | null; country: string | null; city: string | null;
  agentLanguage: string | null; onboardingData: unknown; contactPhone: string | null; vapiPhoneNumber: string | null;
};

export async function recallForClient(
  client: RecallClient,
  prefs: { recallEnabled: boolean; recallWeeks: number | null },
  now: Date,
): Promise<number> {
  if (!prefs.recallEnabled) return 0;
  const weeks = effectiveRecallWeeks(prefs, client.businessType);
  const businessPhone = businessPhoneOf(client);
  if (!weeks || !businessPhone) return 0;
  const h = localHour(now, businessTimezone(client));
  if (h < SEND_FROM_HOUR || h >= SEND_UNTIL_HOUR) return 0;

  const due = new Date(now.getTime() - weeks * 7 * DAY_MS);
  const from = new Date(due.getTime() - RECALL_GRACE_DAYS * DAY_MS);
  const sources = await prisma.clientBooking.findMany({
    where: { clientId: client.id, status: { in: ['completed', 'confirmed'] }, customerPhone: { not: null }, bookingDate: { gte: from, lte: due } },
    select: { id: true, customerName: true, customerPhone: true, bookingDate: true },
    orderBy: { bookingDate: 'desc' },
    take: 300,
  });
  if (sources.length === 0) return 0;

  /* Le rendez-vous le plus récent de chaque numéro, toutes écritures confondues. */
  const forms = Array.from(new Set(sources.flatMap((s) => phoneForms(s.customerPhone!))));
  const later = await prisma.clientBooking.findMany({
    where: { clientId: client.id, customerPhone: { in: forms }, status: { not: 'cancelled' }, bookingDate: { gt: from } },
    select: { customerPhone: true, bookingDate: true },
  });
  const latest = new Map<string, number>();
  for (const b of later) {
    const key = optOutKey(b.customerPhone, client.country);
    latest.set(key, Math.max(latest.get(key) ?? 0, b.bookingDate.getTime()));
  }

  const lang = emailLocale(client);
  const seen = new Set<string>();
  let sent = 0;
  for (const s of sources) {
    if (sent >= RECALL_MAX_PER_RUN) break;
    const key = optOutKey(s.customerPhone, client.country);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    /* Un rendez-vous plus récent que celui-ci (même à venir) : la personne est revenue, ou va revenir. */
    if ((latest.get(key) ?? 0) > s.bookingDate.getTime()) continue;
    const outcome = await claimAndSend({
      clientId: client.id,
      kind: 'recall',
      refId: s.id,
      rawPhone: s.customerPhone!,
      country: client.country,
      body: smsTemplates.recall({ firstName: firstNameOf(s.customerName), businessName: client.businessName, businessPhone, lang }),
      cooldownDays: Math.max(28, Math.round((weeks * 7) / 2)),
      now,
    });
    if (outcome === 'sent') sent++;
  }
  return sent;
}
