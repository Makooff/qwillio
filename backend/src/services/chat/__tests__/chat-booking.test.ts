import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ taken: vi.fn(), create: vi.fn() }));
vi.mock('../../../config/database', () => ({ prisma: { clientBooking: { create: h.create } } }));
vi.mock('../../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../voice/worker-calendar.service', () => ({ workerCalendarService: { takenSlots: h.taken } }));
vi.mock('../../voice/tool-runtime.service', () => ({ toolRuntimeService: { syncBookingToCalendar: vi.fn(), sendBookingSms: vi.fn() } }));
vi.mock('../../webhooks/outbound-webhook.service', () => ({ outboundWebhookService: { emitBooking: vi.fn() } }));

import { availableSlots, createWrittenBooking, freeSlotsFor } from '../chat-booking.service';

const profile = { clientId: 'c1', timezone: 'Europe/Brussels', weekHours: null, closures: null } as never;
// Lundi 14/12/2026, 08:00 à Bruxelles.
const now = new Date('2026-12-14T07:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  h.taken.mockResolvedValue(['10:00']);
  h.create.mockResolvedValue({ id: 'b1' });
});

describe('written-channel agenda', () => {
  it('subtracts taken slots from the opening window', () => {
    expect(freeSlotsFor({ from: '09:00', to: '10:30' }, ['09:30'])).toEqual(['09:00', '10:00']);
  });

  it('refuses a past day and a closed day without reading the agenda', async () => {
    expect(await availableSlots(profile, '2026-12-01', now)).toMatchObject({ ok: false, reason: 'past' });
    expect(await availableSlots(profile, '2026-12-19', now)).toMatchObject({ ok: false, reason: 'closed', nextOpen: '2026-12-21' });
    expect(h.taken).not.toHaveBeenCalled();
  });

  it('books a free slot at noon UTC and refuses a taken one', async () => {
    expect(await createWrittenBooking(profile, { day: '2026-12-15', slot: '10:00', name: 'Jean Dupont', phone: '+32475123456', email: null, service: null }, now))
      .toEqual({ ok: false, reason: 'slot_taken' });
    expect(await createWrittenBooking(profile, { day: '2026-12-15', slot: '09:30', name: 'Jean Dupont', phone: '+32475123456', email: null, service: null }, now))
      .toEqual({ ok: true, id: 'b1' });
    expect(h.create.mock.calls[0][0].data.bookingDate.toISOString()).toBe('2026-12-15T12:00:00.000Z');
    expect(await createWrittenBooking(profile, { day: '2026-12-15', slot: '20:00', name: 'Jean Dupont', phone: null, email: null, service: null }, now))
      .toEqual({ ok: false, reason: 'outside_hours' });
  });

  it('treats the unique index as the judge of a race', async () => {
    h.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
    expect(await createWrittenBooking(profile, { day: '2026-12-15', slot: '09:30', name: 'Jean Dupont', phone: null, email: null, service: null }, now))
      .toEqual({ ok: false, reason: 'slot_taken' });
  });
});
