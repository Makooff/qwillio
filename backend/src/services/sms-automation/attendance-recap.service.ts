import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { notificationCenter } from '../notification-center.service';
import { type EmailLang } from '../../utils/client-locale';
import { businessTimezone } from '../../utils/zoned-time';
import { todayIso } from '../voice/clock';
import { brandWrap, brandTitle, brandText, brandList, brandButton, brandSmall } from '../email-template';
import { localHour } from './review-request.service';

/**
 * LE RÉCAPITULATIF DU SOIR: « quelqu'un n'est pas venu ? » (14/12/2026).
 *
 * Décision 1B: par défaut la personne est venue, le commerce signale une
 * absence. Un bouton dans le portail ne suffisait pas: le patron d'un salon
 * n'ouvre pas son portail tous les soirs, et chaque absent non signalé reçoit
 * « merci pour votre visite » au lieu d'une proposition de reprendre
 * rendez-vous. Le système va donc chercher le patron là où il est déjà: un
 * courriel (et un SMS s'il le veut) entre 19 h et 23 h, avec la liste du jour
 * et UN lien vers une page où chaque nom a son bouton « Absent ».
 *
 * Trois règles portent le reste:
 *  - la page s'ouvre SANS connexion, par un lien signé (HMAC du client et du
 *    jour) qui ne vaut que pour CE commerce et CE jour, sept jours au plus;
 *  - ouvrir le lien ne change RIEN (GET en lecture seule). Les antivirus de
 *    messagerie ouvrent tous les liens d'un courriel: un lien qui marquerait
 *    l'absence à l'ouverture marquerait tout le monde absent. Le geste est un
 *    bouton, donc un POST;
 *  - rien à signaler, rien à faire: sans clic, tout le monde est venu, et la
 *    demande d'avis attend le lendemain 10 h, après ce récapitulatif.
 */

export const RECAP_FROM_HOUR = 19;
export const RECAP_UNTIL_HOUR = 23;
/** Durée de vie du lien, en jours après le jour qu'il décrit. */
export const RECAP_LINK_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f-]{36}$/i;

export function recapToken(clientId: string, day: string): string {
  return crypto.createHmac('sha256', env.JWT_SECRET).update(`attendance:${clientId}:${day}`).digest('base64url');
}

/** Le jeton, ET la fraîcheur du jour: un lien d'il y a un mois ne marque plus personne. */
export function verifyRecapToken(clientId: string, day: string, token: string, now: Date = new Date()): boolean {
  if (!UUID_RE.test(clientId) || !DAY_RE.test(day)) return false;
  const expected = Buffer.from(recapToken(clientId, day));
  const got = Buffer.from(String(token || ''));
  if (expected.length !== got.length || !crypto.timingSafeEqual(expected, got)) return false;
  const noon = Date.parse(`${day}T12:00:00Z`);
  if (Number.isNaN(noon)) return false;
  return noon <= now.getTime() + DAY_MS && now.getTime() - noon <= (RECAP_LINK_DAYS + 1) * DAY_MS;
}

export function recapUrl(clientId: string, day: string): string {
  const base = (env.API_BASE_URL || '').replace(/\/$/, '');
  const q = new URLSearchParams({ c: clientId, d: day, t: recapToken(clientId, day) });
  return `${base}/api/public/attendance?${q.toString()}`;
}

/** Les rendez-vous sont stockés à midi UTC du jour (`parseDate`): le jour entier en UTC les contient. */
export function dayBounds(day: string): { gte: Date; lte: Date } {
  return { gte: new Date(`${day}T00:00:00.000Z`), lte: new Date(`${day}T23:59:59.999Z`) };
}

export interface RecapBooking {
  id: string;
  customerName: string | null;
  bookingTime: string | null;
  status: string;
}

/** Les rendez-vous d'un jour qui comptent pour la présence: annulés exclus. */
export async function dayBookings(clientId: string, day: string): Promise<RecapBooking[]> {
  const rows = await prisma.clientBooking.findMany({
    where: { clientId, bookingDate: dayBounds(day), status: { in: ['confirmed', 'completed', 'no_show'] } },
    select: { id: true, customerName: true, bookingTime: true, status: true },
    take: 200,
  });
  return rows.sort((a, b) => String(a.bookingTime ?? '').localeCompare(String(b.bookingTime ?? '')));
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

function tr(l: EmailLang, fr: string, nl: string, en: string): string {
  return l === 'fr' ? fr : l === 'nl' ? nl : en;
}

export function dayLabel(day: string, lang: EmailLang): string {
  const locale = lang === 'fr' ? 'fr-BE' : lang === 'nl' ? 'nl-BE' : 'en-GB';
  return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(`${day}T12:00:00Z`));
}

export function bookingLine(b: RecapBooking, lang: EmailLang): string {
  const name = (b.customerName ?? '').trim() || tr(lang, 'Sans nom', 'Zonder naam', 'No name');
  return `${b.bookingTime ? `${b.bookingTime} · ` : ''}${name}`;
}

/** Le courriel, pur: chaque langue se teste sans base ni envoi. */
export function renderRecapEmail(p: {
  lang: EmailLang;
  businessName: string;
  day: string;
  bookings: RecapBooking[];
  url: string;
}): { subject: string; html: string } {
  const { lang: l, bookings } = p;
  const n = bookings.length;
  const date = dayLabel(p.day, l);
  const body = [
    brandTitle(tr(l, 'Quelqu’un n’est pas venu ?', 'Is er iemand niet gekomen?', 'Did anyone not show up?')),
    brandText(tr(l,
      `Les rendez-vous de ${esc(p.businessName)} du ${date} :`,
      `De afspraken van ${esc(p.businessName)} op ${date}:`,
      `${esc(p.businessName)}’s appointments on ${date}:`)),
    brandList(bookings.map(b => esc(bookingLine(b, l)))),
    brandText(tr(l,
      'Un absent ? Un clic sur son nom, il reçoit tout de suite un message pour reprendre rendez-vous. <strong>Tout le monde est venu ? Ne faites rien.</strong>',
      'Iemand afwezig? Eén klik op de naam en die persoon krijgt meteen een bericht om een nieuwe afspraak te maken. <strong>Iedereen gekomen? U hoeft niets te doen.</strong>',
      'Someone missing? One click on their name and they instantly get a message to rebook. <strong>Everyone came? Do nothing.</strong>')),
    brandButton(tr(l, 'Signaler une absence', 'Afwezigheid melden', 'Report a no-show'), p.url),
    brandSmall(tr(l,
      'Ce lien s’ouvre sans mot de passe et ne vaut que pour cette journée, pendant sept jours.',
      'Deze link opent zonder wachtwoord en geldt alleen voor deze dag, zeven dagen lang.',
      'This link opens without a password and only covers this day, for seven days.')),
  ].join('');
  return {
    subject: tr(l,
      `${p.businessName} : ${n} rendez-vous aujourd’hui, quelqu’un n’est pas venu ?`,
      `${p.businessName}: ${n} afspraken vandaag, is er iemand niet gekomen?`,
      `${p.businessName}: ${n} appointments today, did anyone not show up?`),
    html: brandWrap({ lang: l, title: tr(l, 'Les présences du jour', 'Aanwezigheden van vandaag', 'Today’s attendance'), body }),
  };
}

export function renderRecapSms(p: { lang: EmailLang; n: number; url: string }): string {
  return tr(p.lang,
    `Qwillio : ${p.n} rendez-vous aujourd'hui. Quelqu'un n'est pas venu ? Signalez-le ici : ${p.url} Sinon, rien à faire.`,
    `Qwillio: ${p.n} afspraken vandaag. Iemand niet gekomen? Meld het hier: ${p.url} Anders hoeft u niets te doen.`,
    `Qwillio: ${p.n} appointments today. Anyone not show up? Report it here: ${p.url} Otherwise, nothing to do.`);
}

const clientSelect = {
  id: true, userId: true, businessName: true, contactEmail: true, contactPhone: true, vapiConfig: true,
  agentLanguage: true, country: true, city: true, onboardingData: true, timezone: true,
} as const;

/**
 * Appelé par le cron chaque heure (à la demie). Un commerce reçoit son
 * récapitulatif au premier passage entre 19 h et 23 h de SON fuseau, s'il a eu
 * au moins un rendez-vous ce jour-là. Rien d'autre ne part: une journée sans
 * rendez-vous n'appelle aucune question.
 */
export async function processAttendanceRecaps(now: Date = new Date()): Promise<number> {
  /* Un seul aller-retour pour savoir qui a des rendez-vous autour d'aujourd'hui,
     avant de lire le moindre client: la plupart des passages n'ont rien à faire. */
  const around = await prisma.clientBooking.groupBy({
    by: ['clientId'],
    where: {
      bookingDate: { gte: new Date(now.getTime() - 2 * DAY_MS), lte: new Date(now.getTime() + 2 * DAY_MS) },
      status: { in: ['confirmed', 'completed', 'no_show'] },
      client: { subscriptionStatus: { in: ['active', 'trialing'] } },
    },
  });
  if (around.length === 0) return 0;

  const clients = await prisma.client.findMany({
    where: { id: { in: around.map(a => a.clientId) } },
    select: clientSelect,
  });

  let sent = 0;
  for (const client of clients) {
    try {
      if (await sendForClient(client, now)) sent++;
    } catch (error) {
      logger.error(`[Attendance] récapitulatif non envoyé (${client.id}): ${(error as Error).message}`);
    }
  }
  return sent;
}

type RecapClient = Prisma.ClientGetPayload<{ select: typeof clientSelect }>;

export async function sendForClient(client: RecapClient, now: Date = new Date()): Promise<boolean> {
  const tz = businessTimezone(client);
  const h = localHour(now, tz);
  if (h < RECAP_FROM_HOUR || h >= RECAP_UNTIL_HOUR) return false;
  const day = todayIso(tz, now);

  const bookings = await dayBookings(client.id, day);
  if (bookings.length === 0) return false;

  /* La ligne d'abord: c'est elle qui empêche le passage de 20 h 30 (ou une
     seconde instance) de renvoyer. Un envoi qui échoue ensuite ne se rejoue
     pas: mieux vaut un récapitulatif manqué que deux. */
  try {
    await prisma.attendanceRecap.create({ data: { clientId: client.id, day, bookings: bookings.length } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false;
    throw error;
  }

  const url = recapUrl(client.id, day);
  const res = await notificationCenter.dispatch(client, 'attendanceRecap', {
    data: { day, bookings: bookings.length },
    link: '/dashboard/bookings',
    email: lang => renderRecapEmail({ lang, businessName: client.businessName, day, bookings, url }),
    sms: lang => renderRecapSms({ lang, n: bookings.length, url }),
  });
  logger.info(`[Attendance] ${client.businessName} ${day}: ${bookings.length} rdv, ${res.emails} courriel(s), ${res.sms} SMS`);
  return res.emails + res.sms > 0;
}
