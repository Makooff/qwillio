import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { workerCalendarService } from '../voice/worker-calendar.service';
import { toolRuntimeService } from '../voice/tool-runtime.service';
import { outboundWebhookService } from '../webhooks/outbound-webhook.service';
import { dayWindow, minutesOf, nextOpenDay } from '../../utils/opening-hours';
import { todayIso } from '../voice/clock';
import type { ClientVoiceProfile } from '../voice/realtime-context.service';

/**
 * L'agenda vu depuis le canal ÉCRIT (widget, SMS).
 *
 * Mêmes sources que la voix: les créneaux pris viennent de
 * `workerCalendarService.takenSlots` (base + agenda connecté), les horaires et
 * fermetures de `dayWindow`, et l'écriture suit la règle du pont voice-core
 * (date à midi UTC, créneau `HH:MM`, l'index unique de Postgres comme seul
 * juge du doublon). La route du pont n'est pas réutilisée telle quelle: elle
 * vit derrière la clé du worker et ses tests lisent son source.
 */

const SLOT_MINUTES = 30;

/**
 * Les canaux écrits (page, chat, SMS) peuvent-ils réserver ?
 *
 * Un agenda externe est facultatif: l'agenda Qwillio (la base) suffit, comme
 * au téléphone (`voice-core.routes.ts`). Exiger Google fermait la page de
 * réservation à un commerce qui prenait déjà ses rendez-vous dans le portail
 * (décision du propriétaire, 25/12/2026).
 */
export function writtenBookingOpen(profile: Pick<ClientVoiceProfile, 'bookingEnabled'>): boolean {
  return profile.bookingEnabled;
}

export type SlotsResult =
  | { ok: true; day: string; from: string; to: string; free: string[] }
  | { ok: false; reason: 'bad_date' | 'past' | 'closed'; nextOpen?: string | null; closureMessage?: string | null };

function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** Minutes écoulées depuis minuit dans le fuseau du commerce. */
export function nowMinutesIn(timezone: string, now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(now);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

export function validDay(ymd: unknown): string | null {
  if (typeof ymd !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ymd.trim())) return null;
  const d = new Date(`${ymd.trim()}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== ymd.trim() ? null : ymd.trim();
}

/** Les créneaux libres d'un jour, pure: la grille de la fenêtre moins ce qui est pris. */
export function freeSlotsFor(window: { from: string; to: string }, taken: string[], minStart = 0): string[] {
  const from = minutesOf(window.from);
  const to = minutesOf(window.to);
  if (from === null || to === null) return [];
  const prises = new Set(taken);
  const out: string[] = [];
  for (let m = from; m + SLOT_MINUTES <= to; m += SLOT_MINUTES) {
    if (m < minStart) continue;
    const s = hhmm(m);
    if (!prises.has(s)) out.push(s);
  }
  return out;
}

export async function availableSlots(profile: ClientVoiceProfile, day: unknown, now: Date = new Date()): Promise<SlotsResult> {
  const ymd = validDay(day);
  if (!ymd) return { ok: false, reason: 'bad_date' };
  const tz = profile.timezone || 'Europe/Brussels';
  const today = todayIso(tz, now);
  if (ymd < today) return { ok: false, reason: 'past' };
  const win = dayWindow(profile.weekHours, ymd, tz, profile.closures ?? null);
  if (!win.open) {
    return {
      ok: false,
      reason: 'closed',
      nextOpen: nextOpenDay(profile.weekHours, ymd, tz, profile.closures ?? null),
      closureMessage: win.closure?.message ?? null,
    };
  }
  const taken = await workerCalendarService.takenSlots(profile.clientId, ymd);
  const minStart = ymd === today ? nowMinutesIn(tz, now) + SLOT_MINUTES : 0;
  return { ok: true, day: ymd, from: win.from, to: win.to, free: freeSlotsFor({ from: win.from, to: win.to }, taken, minStart) };
}

export type WrittenBookingResult =
  | { ok: true; id: string }
  | { ok: false; reason: 'bad_fields' | 'past' | 'closed' | 'outside_hours' | 'slot_taken' | 'failed' };

export async function createWrittenBooking(
  profile: ClientVoiceProfile,
  input: { day: unknown; slot: unknown; name: string; phone: string | null; email: string | null; service: string | null; notes?: string | null },
  now: Date = new Date(),
): Promise<WrittenBookingResult> {
  const ymd = validDay(input.day);
  const slot = typeof input.slot === 'string' && /^\d{2}:\d{2}$/.test(input.slot.trim()) ? input.slot.trim() : null;
  if (!ymd || !slot || !input.name) return { ok: false, reason: 'bad_fields' };

  const slots = await availableSlots(profile, ymd, now);
  if (!slots.ok) return { ok: false, reason: slots.reason === 'bad_date' ? 'bad_fields' : slots.reason };
  if (!slots.free.includes(slot)) {
    const min = minutesOf(slot);
    const inWindow = min !== null && min >= (minutesOf(slots.from) ?? 0) && min + SLOT_MINUTES <= (minutesOf(slots.to) ?? 0);
    return { ok: false, reason: inWindow ? 'slot_taken' : 'outside_hours' };
  }

  let id: string;
  try {
    const cree = await prisma.clientBooking.create({
      data: {
        clientId: profile.clientId,
        bookingDate: new Date(`${ymd}T12:00:00Z`),
        bookingTime: slot,
        customerName: input.name.slice(0, 120),
        customerPhone: input.phone,
        customerEmail: input.email,
        serviceType: input.service ? input.service.slice(0, 120) : null,
        specialRequests: input.notes ? input.notes.slice(0, 500) : null,
        status: 'confirmed',
      },
      select: { id: true },
    });
    id = cree.id;
  } catch (error) {
    if ((error as { code?: string } | null)?.code === 'P2002') return { ok: false, reason: 'slot_taken' };
    logger.error('[chat] réservation refusée:', error);
    return { ok: false, reason: 'failed' };
  }

  void outboundWebhookService.emitBooking(profile.clientId, 'booking.created', id);
  void (async () => {
    try {
      await toolRuntimeService.syncBookingToCalendar(profile.clientId, id);
    } catch (error) {
      logger.warn(`[chat] agenda non synchronisé (${id}): ${(error as Error).message}`);
    }
    try {
      if (input.phone) {
        await toolRuntimeService.sendBookingSms(profile, id, input.phone, input.name, new Date(`${ymd}T12:00:00Z`), slot, input.service);
      }
    } catch (error) {
      logger.warn(`[chat] SMS de confirmation non parti (${id}): ${(error as Error).message}`);
    }
  })();
  return { ok: true, id };
}
