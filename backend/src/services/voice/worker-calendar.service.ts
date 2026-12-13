import { prisma } from '../../config/database';
import { businessTimezone, zonedInstant } from '../../utils/zoned-time';
import { resolveCalendar, type ResolvedCalendar } from '../calendar-provider.service';
import { googleCalendarService } from '../google-calendar.service';
import { outlookCalendarService } from '../outlook-calendar.service';
import { activeBookingBackend, BookingBackendService, bookingBackendService } from '../booking-backends/booking-backend.service';

const SLOT_MS = 30 * 60_000;
type BusyInterval = { start: Date; end: Date };

function dayBounds(day: string): { start: Date; end: Date; nextDay: string } {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith('0000')) {
    throw new Error('Invalid day: expected YYYY-MM-DD');
  }
  const start = new Date(`${day}T00:00:00.000Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== day) {
    throw new Error('Invalid day: nonexistent date');
  }
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end, nextDay: end.toISOString().split('T')[0] };
}

function slotMinutes(raw: unknown): number {
  const match = typeof raw === 'string' ? raw.trim().match(/^(\d{1,2}):(\d{2})$/) : null;
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
    // Corrupt confirmed data must not silently become a free slot.
    throw new Error('Invalid confirmed booking time');
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function checkedInterval(start: Date, end: Date): BusyInterval {
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end) {
    throw new Error('Invalid calendar busy interval');
  }
  return { start, end };
}

function googleInstant(value: unknown): Date {
  // Never interpret a provider timestamp in the process timezone.
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw new Error('Invalid Google busy timestamp');
  }
  return new Date(value);
}

/** Vrai quand [start, end) est entièrement couvert par l'union des plages. */
export function coveredBy(interval: BusyInterval, spans: Array<{ start: number; end: number }>): boolean {
  let cursor = interval.start.getTime();
  const end = interval.end.getTime();
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    if (span.start > cursor) break;
    if (span.end > cursor) cursor = span.end;
    if (cursor >= end) return true;
  }
  return cursor >= end;
}

/** Read-only adapter for the worker's 30-minute grid, independent of Vapi hours.
 * No availability cache: every read checks this client's currently active agenda.
 */
export class WorkerCalendarService {
  // Local injection seam: tests replace the provider transport, never global fetch.
  constructor(
    private readonly request: typeof fetch = (...args) => fetch(...args),
    private readonly backends: BookingBackendService = bookingBackendService,
  ) {}

  /**
   * Les créneaux PRIS ce jour-là, pour un site quand on le connaît.
   *
   * MULTI-SITES (13/12/2026): l'index anti-double-réservation porte le site
   * (`client_bookings_slot_site_unique`), donc 10 h à Bruxelles ne prend plus
   * 10 h à Liège. Avec `locationId`, seuls les rendez-vous de CE site et ceux
   * sans site (pris avant les sites, ou depuis le portail) occupent la grille.
   * Sans site, tout le client occupe la grille, comme avant: lire trop large
   * fait proposer moins, jamais un créneau que la base refuserait.
   *
   * L'agenda connecté est le plus souvent UN seul agenda pour tous les sites,
   * et chaque rendez-vous y pose son événement: sans correction, le 10 h de
   * Bruxelles y bloquerait encore Liège. Une plage occupée ENTIÈREMENT
   * couverte par des rendez-vous d'autres sites est donc écartée; dès qu'elle
   * dépasse (une réunion du gérant, un congé), elle bloque, parce qu'on ne
   * sait plus ce qu'elle contient.
   */
  async takenSlots(clientId: string, day: string, locationId?: string | null): Promise<string[]> {
    const { start, end, nextDay } = dayBounds(day);
    // Both reads are independent and the worker waits on this during a live
    // call: issue them together instead of paying two sequential round-trips.
    const [client, bookings] = await Promise.all([
      prisma.client.findUnique({
        where: { id: clientId },
        select: {
          googleCalendarRefreshToken: true, googleCalendarId: true,
          outlookRefreshToken: true, outlookCalendarId: true, calendarProvider: true,
          calcomCredentials: true, calendlyCredentials: true,
          onboardingData: true, country: true, city: true, agentLanguage: true,
        },
      }),
      // bookingDate is a day label stored as a timestamp, not a local instant.
      prisma.clientBooking.findMany({
        where: {
          clientId, status: 'confirmed', bookingTime: { not: null },
          bookingDate: { gte: start, lt: end },
        },
        select: { bookingTime: true, locationId: true },
      }),
    ]);
    if (!client) throw new Error('Client not found');
    const site = locationId || null;
    const ours = site ? bookings.filter(b => !b.locationId || b.locationId === site) : bookings;
    const others = site ? bookings.filter(b => b.locationId && b.locationId !== site) : [];
    const taken = new Set<string>();
    for (const booking of ours) {
      const minutes = slotMinutes(booking.bookingTime);
      // Worker bookings last 30 minutes, including legacy unaligned starts.
      for (let slot = Math.floor(minutes / 30) * 30; slot < Math.min(minutes + 30, 1440); slot += 30) {
        taken.add(hhmm(slot));
      }
    }

    const backend = activeBookingBackend(client);
    const target = backend ? null : resolveCalendar(client);
    if (!target && !backend) return [...taken].sort(); // A calendar is optional; DB is not.
    const timezone = businessTimezone(client);
    const localStart = zonedInstant(day, '00:00', timezone);
    const localEnd = zonedInstant(nextDay, '00:00', timezone);
    const clock = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
    });

    if (backend) {
      /* Calendly and Cal.com answer with FREE start times, and only accept a
         booking on one of them. A grid slot is free only when the provider
         offers that exact start: a 9:30 inside a 9:00-10:00 slot would be
         refused at booking time, after the caller heard it confirmed. */
      const free = await this.backends.availableIntervals(client, backend, day, nextDay, localStart, localEnd, timezone);
      const starts = new Set(free.map(interval => interval.start.getTime()));
      for (let instant = localStart.getTime(); instant < localEnd.getTime(); instant += SLOT_MS) {
        if (!starts.has(instant)) taken.add(clock.format(new Date(instant)));
      }
      return [...taken].sort();
    }

    const allBusy = await this.readBusy(target!, start, timezone, localStart, localEnd);
    const otherSpans = others.map(b => {
      const from = zonedInstant(day, hhmm(slotMinutes(b.bookingTime)), timezone).getTime();
      return { start: from, end: from + SLOT_MS };
    });
    const busy = otherSpans.length
      ? allBusy.filter(interval => !coveredBy(interval, otherSpans))
      : allBusy;
    // Walk real instants, not 48 assumed wall-clock slots: DST can remove or
    // repeat an hour. Either occupied occurrence blocks a repeated HH:MM label.
    for (let instant = localStart.getTime(); instant < localEnd.getTime(); instant += SLOT_MS) {
      const slotEnd = Math.min(instant + SLOT_MS, localEnd.getTime());
      if (busy.some(interval => instant < interval.end.getTime() && slotEnd > interval.start.getTime())) {
        taken.add(clock.format(new Date(instant)));
      }
    }
    return [...taken].sort();
  }

  private async readBusy(
    target: ResolvedCalendar, date: Date, timezone: string, start: Date, end: Date,
  ): Promise<BusyInterval[]> {
    if (target.provider === 'outlook') {
      const busy = await outlookCalendarService.getBusySlots(
        target.refreshToken, target.calendarId || 'primary', date, timezone,
      );
      return busy.map(interval => checkedInterval(interval.start, interval.end));
    }

    const accessToken = await googleCalendarService.getAccessTokenFromRefresh(target.refreshToken);
    const calendarId = target.calendarId || 'primary';
    // getAvailability returns one-hour FREE slots. It cannot represent partial
    // overlaps on this grid; use the same freeBusy source and existing OAuth.
    const response = await this.request('https://www.googleapis.com/calendar/v3/freeBusy', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeMin: start.toISOString(), timeMax: end.toISOString(), items: [{ id: calendarId }] }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Google FreeBusy request failed: ${response.status}`);
    const data = await response.json() as {
      calendars?: Record<string, { errors?: unknown[]; busy?: Array<{ start: string; end: string }> }>;
    } | null;
    const calendar = data?.calendars?.[calendarId];
    // HTTP 200 can still carry per-calendar failures. Missing data is not free.
    if (!calendar || (calendar.errors !== undefined && (!Array.isArray(calendar.errors) || calendar.errors.length > 0)) || !Array.isArray(calendar.busy)) {
      throw new Error('Google FreeBusy calendar unavailable');
    }
    return calendar.busy.map(interval => checkedInterval(googleInstant(interval?.start), googleInstant(interval?.end)));
  }
}

export const workerCalendarService = new WorkerCalendarService();
