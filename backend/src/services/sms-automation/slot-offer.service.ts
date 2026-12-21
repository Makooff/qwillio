import { planAllows } from '../../config/plan-features';
import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { smsTemplates } from '../sms-templates';
import { emailLocale } from '../../utils/client-locale';
import { businessTimezone } from '../../utils/zoned-time';
import { bookingInstant } from '../booking-reminder.service';
import { withinSendingHours } from './review-request.service';
import { getSettings, optOutKey } from './settings';
import { businessPhoneOf, claimAndSend, DAY_MS, firstNameOf } from './automation-send';

/**
 * LE CRÉNEAU LIBÉRÉ, proposé à ceux qui attendent plus tard.
 *
 * Une annulation laisse un trou dans l'agenda, et le trou reste vide : personne
 * ne sait qu'il existe. Ici, il est proposé aux clients qui ont DÉJÀ un
 * rendez-vous plus tard (au même site), les plus proches d'abord, trois au plus.
 * Ce sont eux qui ont le plus de raisons d'avancer, et on ne sollicite personne
 * qui n'a rien demandé.
 *
 * Le SMS ne déplace rien. Il dit d'appeler, et c'est l'appel qui déplace, après
 * avoir relu l'agenda (`checkAvailability` puis `rescheduleBooking`) : le
 * premier qui appelle a la place, le suivant entend qu'elle est prise. Réserver
 * par SMS sur une place offerte à trois personnes ferait trois rendez-vous au
 * même créneau.
 *
 * Bornes : un créneau à plus de trois heures (sinon personne n'a le temps de
 * venir) et à moins de quatorze jours, une proposition par numéro et par
 * semaine, et jamais hors de 9 h-20 h du commerce.
 */
export const SLOT_OFFER_MIN_LEAD_MS = 3 * 60 * 60 * 1000;
export const SLOT_OFFER_MAX_AHEAD_DAYS = 14;
/** Jusqu'où chercher, après le créneau libéré, les rendez-vous qu'on pourrait avancer. */
export const SLOT_OFFER_SEARCH_DAYS = 30;
export const SLOT_OFFER_MAX_RECIPIENTS = 3;

export async function offerFreedSlot(clientId: string, cancelledBookingId: string, now: Date = new Date()): Promise<number> {
  const prefs = await getSettings(clientId);
  if (!prefs.slotOffersEnabled) return 0;

  const freed = await prisma.clientBooking.findFirst({
    where: { id: cancelledBookingId, clientId, status: 'cancelled' },
    select: {
      id: true, bookingDate: true, bookingTime: true, locationId: true, customerPhone: true,
      client: {
        select: {
          id: true, businessName: true, country: true, city: true, agentLanguage: true, onboardingData: true,
          contactPhone: true, vapiPhoneNumber: true, subscriptionStatus: true, planType: true,
        },
      },
    },
  });
  if (!freed || !freed.bookingTime) return 0;
  const client = freed.client;
  if (!['active', 'trialing'].includes(String(client.subscriptionStatus))) return 0;
  if (!planAllows(client.planType, 'growthAutomations')) return 0;
  const businessPhone = businessPhoneOf(client);
  if (!businessPhone) return 0;
  const tz = businessTimezone(client);
  const start = bookingInstant(freed, tz);
  if (!start) return 0;
  const lead = start.getTime() - now.getTime();
  if (lead < SLOT_OFFER_MIN_LEAD_MS || lead > SLOT_OFFER_MAX_AHEAD_DAYS * DAY_MS) return 0;
  if (!withinSendingHours(now, tz)) return 0;

  const candidates = await prisma.clientBooking.findMany({
    where: {
      clientId,
      status: 'confirmed',
      customerPhone: { not: null },
      locationId: freed.locationId ?? null,
      bookingDate: { gt: freed.bookingDate, lte: new Date(freed.bookingDate.getTime() + SLOT_OFFER_SEARCH_DAYS * DAY_MS) },
    },
    select: { id: true, customerName: true, customerPhone: true, bookingDate: true },
    orderBy: [{ bookingDate: 'asc' }, { bookingTime: 'asc' }],
    take: 30,
  });

  const lang = emailLocale(client);
  const cancelledKey = optOutKey(freed.customerPhone, client.country);
  const seen = new Set<string>([cancelledKey].filter(Boolean));
  let sent = 0;
  for (const c of candidates) {
    if (sent >= SLOT_OFFER_MAX_RECIPIENTS) break;
    const key = optOutKey(c.customerPhone, client.country);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    try {
      const outcome = await claimAndSend({
        clientId,
        kind: 'slot_offer',
        refId: freed.id,
        rawPhone: c.customerPhone!,
        country: client.country,
        body: smsTemplates.slotOffer({
          firstName: firstNameOf(c.customerName),
          businessName: client.businessName,
          businessPhone,
          date: freed.bookingDate,
          time: freed.bookingTime,
          lang,
        }),
        cooldownDays: 7,
        now,
      });
      if (outcome === 'sent') sent++;
    } catch (error) {
      logger.warn(`[SlotOffer] ${freed.id}: ${(error as Error).message}`);
    }
  }
  if (sent > 0) logger.info(`[SlotOffer] créneau ${freed.id} proposé à ${sent} client(s)`);
  return sent;
}
