import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { cancelBooking } from '../booking-cancel';
import { availabilitySpeculator } from '../voice/availability-speculator';
import { smsTemplates } from '../sms-templates';
import { emailLocale } from '../../utils/client-locale';
import { parseOptKeyword, parseReminderReply } from './reply';
import { phoneKey, storedPhoneForms } from './phone';
import { toE164 } from '../../utils/sms-e164';

/**
 * ÉTAPE DE ROUTAGE des SMS entrants: les réponses aux rappels, et rien d'autre.
 *
 * Un autre gestionnaire (réponses automatiques du chat) lit aussi les SMS
 * entrants. Cette étape ne RÉCLAME un message que s'il est sans ambiguïté une
 * réponse à un rappel: un seul mot (1 / 2 / OUI / NON / JA / NEE / YES / NO),
 * d'un numéro qui a reçu un rappel « 1 = confirmer, 2 = annuler » dans les
 * 48 dernières heures, pour un rendez-vous encore à venir. Tout le reste passe
 * à l'étape suivante, intact.
 *
 * STOP et START ne sont jamais réclamés: ils sont ENREGISTRÉS pour les
 * commerces qui ont écrit à ce numéro (rappels, demandes d'avis), puis passés
 * aux autres étapes, qui ont leurs propres listes d'opposition.
 */
export const REPLY_WINDOW_MS = 48 * 60 * 60 * 1000;
const OPT_LOOKBACK_MS = 400 * 24 * 60 * 60 * 1000;
const AUTOMATION_TYPES = ['booking_reminder', 'review_request'];

export interface InboundSms {
  from: string;
  to?: string | null;
  body: string;
}

export interface RouteResult {
  claimed: boolean;
  /** Le texte à renvoyer à l'expéditeur (TwiML <Message>), quand il y en a un. */
  reply?: string;
  action?: 'confirmed' | 'cancelled' | 'ambiguous' | 'opt-out' | 'opt-in';
}

const NOT_CLAIMED: RouteResult = { claimed: false };

export async function routeReminderReply(sms: InboundSms, now: Date = new Date()): Promise<RouteResult> {
  const from = toE164(sms.from) ?? sms.from;
  if (!phoneKey(from)) return NOT_CLAIMED;

  const opt = parseOptKeyword(sms.body);
  if (opt) {
    await recordOpt(from, opt, now).catch((e) => logger.warn(`[ReminderReply] opposition non enregistrée: ${(e as Error).message}`));
    return { claimed: false, action: opt === 'stop' ? 'opt-out' : 'opt-in' };
  }

  const intent = parseReminderReply(sms.body);
  if (!intent) return NOT_CLAIMED;

  const candidates = await prisma.clientBooking.findMany({
    where: {
      customerPhone: { in: storedPhoneForms(from) },
      reminderSmsSentAt: { gte: new Date(now.getTime() - REPLY_WINDOW_MS) },
      status: 'confirmed',
      smsReplyAction: null,
    },
    orderBy: { reminderSmsSentAt: 'desc' },
    take: 5,
    select: {
      id: true,
      clientId: true,
      bookingDate: true,
      client: { select: { businessName: true, contactPhone: true, vapiPhoneNumber: true, agentLanguage: true, country: true } },
    },
  });
  if (candidates.length === 0) return NOT_CLAIMED;

  /* Plusieurs commerces partagent la ligne des essais: le numéro qui a REÇU
     la réponse départage quand il est la ligne d'un des commerces. */
  let pool = candidates;
  if (pool.length > 1 && sms.to) {
    const toForms = new Set(storedPhoneForms(toE164(sms.to) ?? sms.to));
    const owned = await prisma.phoneNumberStock.findMany({
      where: { clientId: { in: pool.map((c) => c.clientId) }, number: { in: Array.from(toForms) } },
      select: { clientId: true },
    }).catch(() => [] as Array<{ clientId: string | null }>);
    const owners = new Set(owned.map((o) => o.clientId));
    const narrowed = pool.filter((c) => owners.has(c.clientId));
    if (narrowed.length > 0) pool = narrowed;
  }

  const first = pool[0];
  const lang = emailLocale(first.client);
  const businessPhone = first.client.contactPhone || first.client.vapiPhoneNumber || null;

  if (intent === 'confirm') {
    /* Confirmer plusieurs rendez-vous à la fois ne coûte rien: chacun était
       déjà réservé, la réponse ne fait que dire « je viens ». */
    await prisma.clientBooking.updateMany({
      where: { id: { in: pool.map((b) => b.id) }, status: 'confirmed', smsReplyAction: null },
      data: { smsConfirmedAt: now, smsReplyAction: 'confirmed' },
    });
    return { claimed: true, action: 'confirmed', reply: smsTemplates.reminderConfirmed({ businessName: first.client.businessName, lang }) };
  }

  /* ANNULER: jamais au hasard. Deux rendez-vous possibles, rien n'est annulé
     (un rendez-vous annulé par erreur ne se rattrape pas, 6septsexagesies). */
  if (pool.length > 1) {
    return { claimed: true, action: 'ambiguous', reply: smsTemplates.reminderAmbiguous({ businessName: first.client.businessName, businessPhone, lang }) };
  }

  const outcome = await cancelBooking(first.clientId, first.id);
  if (!outcome.ok) return NOT_CLAIMED;
  await prisma.clientBooking.updateMany({
    where: { id: first.id, clientId: first.clientId },
    data: { smsReplyAction: 'cancelled' },
  });
  availabilitySpeculator.invalidate(first.clientId, first.bookingDate);
  logger.info(`[ReminderReply] rendez-vous ${first.id} annulé par SMS`);
  return { claimed: true, action: 'cancelled', reply: smsTemplates.reminderCancelled({ businessName: first.client.businessName, businessPhone, lang }) };
}

/** STOP / START pour chaque commerce qui a envoyé un rappel ou une demande d'avis à ce numéro. */
async function recordOpt(fromE164: string, opt: 'stop' | 'start', now: Date): Promise<void> {
  const phone = phoneKey(fromE164);
  const logs = await prisma.smsLog.findMany({
    where: {
      to: fromE164,
      messageType: { in: AUTOMATION_TYPES },
      clientId: { not: null },
      createdAt: { gte: new Date(now.getTime() - OPT_LOOKBACK_MS) },
    },
    distinct: ['clientId'],
    select: { clientId: true },
  });
  const clientIds = logs.map((l) => l.clientId).filter((id): id is string => !!id);
  for (const clientId of clientIds) {
    if (opt === 'stop') {
      await prisma.smsOptOut.upsert({
        where: { clientId_phone: { clientId, phone } },
        update: {},
        create: { clientId, phone, keyword: 'stop' },
      });
    } else {
      await prisma.smsOptOut.deleteMany({ where: { clientId, phone } });
    }
  }
}
