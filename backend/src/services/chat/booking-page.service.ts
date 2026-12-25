import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { realtimeContextService, type ClientVoiceProfile } from '../voice/realtime-context.service';
import { todayIso } from '../voice/clock';
import { addDays, dayWindow } from '../../utils/opening-hours';
import { normalizeLeadPhone } from '../lead-identity';
import { nameProblem } from '../../utils/spelled-name';
import { notificationCenter } from '../notification-center.service';
import { availableSlots, createWrittenBooking, validDay, writtenBookingOpen, type WrittenBookingResult } from './chat-booking.service';
import { brandColorOf, pageLang } from './chat-widget.service';
import type { ChatLang } from './chat-engine.service';

/**
 * La page publique de réservation (`/reserver/<publicKey>`).
 *
 * Le commerce la met sur Google, Instagram ou son site. Elle n'invente aucune
 * règle: les créneaux viennent de `availableSlots` (horaires, fermetures,
 * agenda connecté, base) et l'écriture de `createWrittenBooking`, le chemin du
 * chat. Postgres reste le seul juge du doublon, donc une personne au
 * téléphone et une autre sur la page ne peuvent pas prendre la même heure.
 *
 * La clé publique désigne le commerce, elle n'autorise rien: ce sont
 * l'interrupteur, l'abonnement actif, le débit et les
 * bornes de date qui protègent.
 */

/** Au-delà, une réservation en ligne est presque toujours une erreur de saisie. */
export const MAX_DAYS_AHEAD = 60;
/** Les jours proposés d'emblée dans le sélecteur. */
/* Tout l'horizon: la page montre un vrai calendrier du mois, donc chaque jour
   réservable doit dire s'il est ouvert. Le calcul est local, sans lecture. */
export const PICKER_DAYS = MAX_DAYS_AHEAD + 1;

export interface BookingPageSettings {
  clientId: string;
  bookingPageEnabled: boolean;
  brandColor: string | null;
}

export async function bookingPageByKey(key: string): Promise<BookingPageSettings | null> {
  if (!/^qw_[A-Za-z0-9_-]{10,60}$/.test(key)) return null;
  return prisma.chatChannelSettings.findUnique({
    where: { publicKey: key },
    select: { clientId: true, bookingPageEnabled: true, brandColor: true },
  });
}

export type PageGate =
  | { ok: true; profile: ClientVoiceProfile }
  | { ok: false; reason: 'disabled' | 'inactive' | 'booking_off' };

/**
 * La page n'ouvre que si TOUT est vrai: l'interrupteur, un abonnement qui
 * tourne, et la prise de rendez-vous. Sans agenda externe, les rendez-vous
 * vivent dans l'agenda Qwillio (page « Rendez-vous » du portail).
 */
export async function gatePage(settings: BookingPageSettings | null): Promise<PageGate> {
  if (!settings || !settings.bookingPageEnabled) return { ok: false, reason: 'disabled' };
  const client = await prisma.client.findUnique({
    where: { id: settings.clientId },
    select: { subscriptionStatus: true },
  });
  if (!client || !['active', 'trialing'].includes(String(client.subscriptionStatus))) {
    return { ok: false, reason: 'inactive' };
  }
  const profile = await realtimeContextService.getClientProfile(settings.clientId);
  if (!profile || !writtenBookingOpen(profile)) return { ok: false, reason: 'booking_off' };
  return { ok: true, profile };
}

/** Les prochains jours, ouverts ou non, pour le sélecteur. */
export function pickerDays(profile: Pick<ClientVoiceProfile, 'timezone' | 'weekHours' | 'closures'>, now: Date = new Date()): Array<{ day: string; open: boolean }> {
  const tz = profile.timezone || 'Europe/Brussels';
  const today = todayIso(tz, now);
  const out: Array<{ day: string; open: boolean }> = [];
  for (let i = 0; i < PICKER_DAYS; i++) {
    const day = addDays(today, i);
    out.push({ day, open: dayWindow(profile.weekHours, day, tz, profile.closures ?? null).open });
  }
  return out;
}

/** Le jour demandé est-il dans la fenêtre de réservation en ligne? */
export function withinHorizon(day: string, timezone: string, now: Date = new Date()): boolean {
  return day <= addDays(todayIso(timezone || 'Europe/Brussels', now), MAX_DAYS_AHEAD);
}

export function publicConfig(settings: BookingPageSettings, profile: ClientVoiceProfile, lang: ChatLang, now: Date = new Date()) {
  return {
    businessName: profile.businessName,
    color: brandColorOf(settings.brandColor),
    lang,
    timezone: profile.timezone || 'Europe/Brussels',
    services: profile.services.slice(0, 30),
    days: pickerDays(profile, now),
    maxDaysAhead: MAX_DAYS_AHEAD,
    /* Le numéro où joindre le commerce, pour qu'un visiteur que la page ne
       peut pas servir (agenda injoignable) ait toujours une issue. */
    phone: profile.inboundNumber || profile.inboundLines?.[0]?.number || null,
  };
}

export async function pageSlots(profile: ClientVoiceProfile, day: unknown, now: Date = new Date()) {
  const ymd = validDay(day);
  if (ymd && !withinHorizon(ymd, profile.timezone, now)) return { ok: false as const, reason: 'too_far' as const };
  return availableSlots(profile, day, now);
}

export interface PageBookingInput {
  day: unknown;
  slot: unknown;
  firstName: unknown;
  lastName: unknown;
  phone: unknown;
  email?: unknown;
  service?: unknown;
  notes?: unknown;
}

function str(v: unknown, max: number): string | null {
  return typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null;
}

export type PageBookingResult =
  | WrittenBookingResult
  | { ok: false; reason: 'bad_name' | 'bad_phone' | 'bad_email' | 'too_far' };

export async function bookFromPage(profile: ClientVoiceProfile, input: PageBookingInput, now: Date = new Date()): Promise<PageBookingResult> {
  const first = str(input.firstName, 60);
  const last = str(input.lastName, 60);
  const name = first && last ? `${first} ${last}` : null;
  if (!name || nameProblem(name, [profile.agentName, profile.businessName])) return { ok: false, reason: 'bad_name' };

  const phone = normalizeLeadPhone(str(input.phone, 40), profile.country);
  if (!phone) return { ok: false, reason: 'bad_phone' };

  const rawEmail = str(input.email, 255);
  const email = rawEmail ? (/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(rawEmail) ? rawEmail.toLowerCase() : undefined) : null;
  if (email === undefined) return { ok: false, reason: 'bad_email' };

  const ymd = validDay(input.day);
  if (ymd && !withinHorizon(ymd, profile.timezone, now)) return { ok: false, reason: 'too_far' };

  /* Un service hors de la liste du commerce n'est pas une donnée: c'est un
     champ libre déguisé, et il finirait tel quel dans l'agenda. */
  const asked = str(input.service, 120);
  const service = asked && profile.services.includes(asked) ? asked : null;
  const notes = str(input.notes, 500);

  const r = await createWrittenBooking(profile, {
    day: input.day, slot: input.slot, name, phone, email, service,
    notes: notes ? `Réservé en ligne. ${notes}` : 'Réservé en ligne.',
  }, now);
  if (r.ok) void notifyOwner(profile.clientId, { name, day: String(input.day), slot: String(input.slot), service });
  return r;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

/** Le gérant apprend la réservation comme celle d'un appel: cloche, et courriel / SMS selon ses préférences. */
async function notifyOwner(clientId: string, b: { name: string; day: string; slot: string; service: string | null }) {
  try {
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: { id: true, userId: true, contactEmail: true, contactPhone: true, vapiConfig: true, agentLanguage: true, country: true, businessName: true },
    });
    if (!client) return;
    const line = (lang: string) => {
      const what = b.service ? ` (${b.service})` : '';
      if (lang === 'nl') return `Online afspraak: ${b.name}, ${b.day} om ${b.slot}${what}.`;
      if (lang === 'en') return `Online booking: ${b.name}, ${b.day} at ${b.slot}${what}.`;
      return `Réservation en ligne : ${b.name}, le ${b.day} à ${b.slot}${what}.`;
    };
    await notificationCenter.dispatch(client, 'booking', {
      data: { channel: 'web', customerName: b.name, date: b.day, time: b.slot },
      link: '/dashboard/bookings',
      email: (lang) => ({
        subject: line(lang).replace(/\.$/, ''),
        html: `<p>${esc(line(lang))}</p>`,
      }),
      sms: (lang) => line(lang),
    });
  } catch (error) {
    logger.warn(`[booking-page] gérant non prévenu: ${(error as Error).message}`);
  }
}

export { pageLang };
