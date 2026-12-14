import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { smsService } from '../sms.service';
import { smsTemplates } from '../sms-templates';
import { emailLocale } from '../../utils/client-locale';
import { businessTimezone, ymdOf } from '../../utils/zoned-time';
import { bookingInstant } from '../booking-reminder.service';
import { todayIso } from '../voice/clock';
import { isOptedOut, optOutKey, settingsFor, validateReviewUrl } from './settings';

/**
 * DEMANDES D'AVIS GOOGLE, par SMS, une fois par client du commerce et par période.
 *
 * Deux déclencheurs:
 *  - un rendez-vous PASSÉ que le commerce n'a pas marqué « absent ». Décision
 *    du 13/12/2026 (« 1B »): par défaut la personne est venue, le commerce
 *    signale une absence, et le récapitulatif du soir (`attendance-recap`) le
 *    lui demande entre 19 h et 23 h. Un rendez-vous resté « confirmé » attend
 *    donc le LENDEMAIN à 10 h (`REVIEW_NEXT_DAY_HOUR`), après ce récapitulatif:
 *    partir trois heures après, c'était partir avant que le patron ait pu
 *    répondre. Un rendez-vous marqué « venu » part une heure après l'heure
 *    dite: le commerce a déjà dit ce qu'il fallait;
 *  - un appel entrant jugé satisfait (`sentiment: 'positive'`), non spam.
 *
 * Les garde-fous, dans l'ordre: avis activé avec un lien https valide, STOP
 * respecté, une demande au plus par numéro sur `reviewCooldownDays`, une seule
 * par rendez-vous et par appel (index uniques), et jamais la nuit: entre 9 h
 * et 20 h dans le fuseau du commerce.
 */
export const REVIEW_DELAY_MS = 60 * 60 * 1000;
/** Rendez-vous resté « confirmé »: la demande part le lendemain, à partir de cette heure du commerce. */
export const REVIEW_NEXT_DAY_HOUR = 10;
const LOOKBACK_MS = 3 * 24 * 60 * 60 * 1000;
const SEND_FROM_HOUR = 9;
const SEND_UNTIL_HOUR = 20;

export function reviewLink(token: string): string {
  return `${env.API_BASE_URL.replace(/\/$/, '')}/api/public/review/${token}`;
}

export function localHour(now: Date, timezone: string): number {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(now);
  return Number(h);
}

export function withinSendingHours(now: Date, timezone: string): boolean {
  const h = localHour(now, timezone);
  return h >= SEND_FROM_HOUR && h < SEND_UNTIL_HOUR;
}

interface Candidate {
  clientId: string;
  phone: string;
  firstName: string;
  bookingId?: string;
  clientCallId?: string;
}

const clientSelect = {
  id: true, businessName: true, country: true, city: true, agentLanguage: true, onboardingData: true,
} as const;

export async function processReviewRequests(now: Date = new Date()): Promise<number> {
  const enabled = await prisma.smsAutomationSettings.findMany({
    where: { reviewsEnabled: true, reviewUrl: { not: null } },
    select: { clientId: true },
  });
  if (enabled.length === 0) return 0;
  const clientIds = enabled.map((e) => e.clientId);
  const settings = await settingsFor(clientIds);
  const since = new Date(now.getTime() - LOOKBACK_MS);

  const [bookings, calls] = await Promise.all([
    prisma.clientBooking.findMany({
      where: { clientId: { in: clientIds }, status: { in: ['completed', 'confirmed'] }, customerPhone: { not: null }, bookingDate: { gte: since, lte: now } },
      select: { id: true, clientId: true, status: true, customerName: true, customerPhone: true, bookingDate: true, bookingTime: true, client: { select: clientSelect } },
      take: 200,
    }),
    prisma.clientCall.findMany({
      where: {
        clientId: { in: clientIds },
        sentiment: 'positive',
        isSpam: false,
        callerNumber: { not: null },
        endedAt: { gte: since, lte: new Date(now.getTime() - REVIEW_DELAY_MS) },
      },
      select: { id: true, clientId: true, callerName: true, callerNumber: true, client: { select: clientSelect } },
      take: 200,
    }),
  ]);

  const clients = new Map<string, (typeof bookings)[number]['client']>();
  const candidates: Candidate[] = [];
  for (const b of bookings) {
    const tz = businessTimezone(b.client);
    const start = bookingInstant(b, tz);
    if (!start || !reviewDue(b, start, now, tz)) continue;
    clients.set(b.clientId, b.client);
    candidates.push({ clientId: b.clientId, phone: b.customerPhone!, firstName: firstNameOf(b.customerName), bookingId: b.id });
  }
  for (const c of calls) {
    clients.set(c.clientId, c.client);
    candidates.push({ clientId: c.clientId, phone: c.callerNumber!, firstName: firstNameOf(c.callerName), clientCallId: c.id });
  }

  let sent = 0;
  for (const cand of candidates) {
    const client = clients.get(cand.clientId)!;
    const prefs = settings.get(cand.clientId)!;
    const url = validateReviewUrl(prefs.reviewUrl);
    if (!prefs.reviewsEnabled || !url.ok) continue;
    if (!withinSendingHours(now, businessTimezone(client))) continue;
    try {
      if (await sendOne(cand, client, prefs.reviewCooldownDays, now)) sent++;
    } catch (error) {
      logger.error(`[Reviews] demande non envoyée (${cand.bookingId ?? cand.clientCallId}): ${(error as Error).message}`);
    }
  }
  return sent;
}

/**
 * Un rendez-vous est-il mûr pour la demande d'avis ? « Venu » : une heure après
 * l'heure dite. « Confirmé » (personne n'a rien signalé) : le lendemain, à
 * partir de 10 h du commerce, pour laisser passer le récapitulatif du soir.
 */
export function reviewDue(
  b: { status: string; bookingDate: Date },
  start: Date,
  now: Date,
  timezone: string,
): boolean {
  if (b.status === 'completed') return now.getTime() - start.getTime() >= REVIEW_DELAY_MS;
  if (now.getTime() <= start.getTime()) return false;
  return todayIso(timezone, now) > ymdOf(b.bookingDate) && localHour(now, timezone) >= REVIEW_NEXT_DAY_HOUR;
}

function firstNameOf(name: string | null | undefined): string {
  const first = String(name ?? '').trim().split(/\s+/)[0] ?? '';
  return /\d/.test(first) ? '' : first;
}

async function sendOne(
  cand: Candidate,
  client: { id: string; businessName: string; country: string | null; agentLanguage: string | null },
  cooldownDays: number,
  now: Date,
): Promise<boolean> {
  const phone = optOutKey(cand.phone, client.country);
  if (!phone) return false;

  /* Déjà traité ? L'index unique dit non sans requête de plus, mais une ligne
     existante évite aussi de relire l'opposition à chaque passage. */
  const existing = await prisma.reviewRequest.findFirst({
    where: { clientId: cand.clientId, OR: [cand.bookingId ? { bookingId: cand.bookingId } : { clientCallId: cand.clientCallId! }] },
    select: { id: true },
  });
  if (existing) return false;

  if (await isOptedOut(cand.clientId, cand.phone, client.country)) return false;

  const recent = await prisma.reviewRequest.findFirst({
    where: {
      clientId: cand.clientId,
      phone,
      status: { in: ['pending', 'sent'] },
      createdAt: { gte: new Date(now.getTime() - cooldownDays * 24 * 60 * 60 * 1000) },
    },
    select: { id: true },
  });
  if (recent) return false;

  const token = crypto.randomBytes(18).toString('base64url');
  let row: { id: string };
  try {
    row = await prisma.reviewRequest.create({
      data: { clientId: cand.clientId, phone, bookingId: cand.bookingId ?? null, clientCallId: cand.clientCallId ?? null, token, status: 'pending' },
      select: { id: true },
    });
  } catch (error) {
    /* Une autre instance a réclamé la même ligne à la même minute. */
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false;
    throw error;
  }

  const body = smsTemplates.reviewRequest({
    firstName: cand.firstName,
    businessName: client.businessName,
    link: reviewLink(token),
    lang: emailLocale(client),
  });
  const result = await smsService.sendSMS(cand.phone, body, { messageType: 'review_request', clientId: cand.clientId });
  await prisma.reviewRequest.updateMany({
    where: { id: row.id, clientId: cand.clientId },
    data: result.success ? { status: 'sent', sentAt: now } : { status: 'failed' },
  });
  return result.success;
}

/** Le clic: compté, puis redirigé vers le lien d'avis ACTUEL du commerce. */
export async function resolveReviewClick(token: string, now: Date = new Date()): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const row = await prisma.reviewRequest.findUnique({ where: { token }, select: { id: true, clientId: true, clickedAt: true } });
  if (!row) return null;
  const prefs = await prisma.smsAutomationSettings.findUnique({ where: { clientId: row.clientId }, select: { reviewUrl: true } });
  const url = validateReviewUrl(prefs?.reviewUrl);
  if (!url.ok) return null;
  await prisma.reviewRequest.updateMany({
    where: { id: row.id, clientId: row.clientId },
    data: { clickCount: { increment: 1 }, ...(row.clickedAt ? {} : { clickedAt: now }) },
  });
  return url.url;
}

export interface SmsAutomationStats {
  days: number;
  remindersSent: number;
  confirmedBySms: number;
  cancelledBySms: number;
  reviewsSent: number;
  reviewsClicked: number;
  recallsSent: number;
  slotOffersSent: number;
  followUpsSent: number;
}

/** Les compteurs du portail, lus en base sous le `clientId` du jeton. Rien d'estimé. */
export async function automationStats(clientId: string, days = 30, now: Date = new Date()): Promise<SmsAutomationStats> {
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const sentKind = (kind: string) => prisma.automationSend.count({ where: { clientId, kind, status: 'sent', sentAt: { gte: since } } });
  const [remindersSent, confirmedBySms, cancelledBySms, reviewsSent, reviewsClicked, recallsSent, slotOffersSent, followUpsSent] = await Promise.all([
    prisma.smsLog.count({ where: { clientId, messageType: 'booking_reminder', status: 'sent', createdAt: { gte: since } } }),
    prisma.clientBooking.count({ where: { clientId, smsReplyAction: 'confirmed', smsConfirmedAt: { gte: since } } }),
    prisma.clientBooking.count({ where: { clientId, smsReplyAction: 'cancelled', reminderSmsSentAt: { gte: since } } }),
    prisma.reviewRequest.count({ where: { clientId, status: 'sent', sentAt: { gte: since } } }),
    prisma.reviewRequest.count({ where: { clientId, status: 'sent', sentAt: { gte: since }, clickedAt: { not: null } } }),
    sentKind('recall'),
    sentKind('slot_offer'),
    sentKind('follow_up'),
  ]);
  return { days, remindersSent, confirmedBySms, cancelledBySms, reviewsSent, reviewsClicked, recallsSent, slotOffersSent, followUpsSent };
}
