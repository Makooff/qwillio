import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const h = vi.hoisted(() => ({
  settings: vi.fn(),
  client: vi.fn(),
  profile: vi.fn(),
  taken: vi.fn(),
  create: vi.fn(),
  dispatch: vi.fn(),
  discord: vi.fn(async () => undefined),
}));

vi.mock('../../config/database', () => ({
  prisma: {
    chatChannelSettings: { findUnique: h.settings },
    client: { findUnique: h.client },
    clientBooking: { create: h.create },
  },
}));
vi.mock('../../config/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('../../config/tenant-rls', () => ({
  tenantContextMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  narrowToTenant: vi.fn(),
}));
vi.mock('../../services/voice/realtime-context.service', () => ({ realtimeContextService: { getClientProfile: h.profile } }));
vi.mock('../../services/voice/worker-calendar.service', () => ({ workerCalendarService: { takenSlots: h.taken } }));
vi.mock('../../services/voice/tool-runtime.service', () => ({
  toolRuntimeService: { syncBookingToCalendar: vi.fn(async () => undefined), sendBookingSms: vi.fn(async () => undefined) },
}));
vi.mock('../../services/webhooks/outbound-webhook.service', () => ({ outboundWebhookService: { emitBooking: vi.fn() } }));
vi.mock('../../services/discord.service', () => ({ discordService: { notify: h.discord } }));
vi.mock('../../services/notification-center.service', () => ({ notificationCenter: { dispatch: h.dispatch } }));

import router, { bookingPageLimiters, freshBookingPageLimiters } from '../public-booking-page.routes';

const KEY = 'qw_abcdefghijklmnop';
const OPEN = { open: true, from: '09:00', to: '12:00' };
const profile = {
  clientId: 'c1', businessName: 'Salon Marie', agentName: 'Camille', timezone: 'Europe/Brussels', country: 'BE',
  services: ['Coupe', 'Couleur'], bookingEnabled: true, calendarConnected: true,
  weekHours: { monday: OPEN, tuesday: OPEN, wednesday: OPEN, thursday: OPEN, friday: OPEN, saturday: OPEN, sunday: OPEN },
  closures: null,
};

function app() {
  const a = express();
  a.use(express.json());
  a.use('/api/public', router);
  return a;
}

/** Un jour ouvert, demain, dans le fuseau du commerce. */
function tomorrow(): string {
  return new Date(Date.now() + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Brussels' });
}

const valid = () => ({ day: tomorrow(), slot: '10:00', firstName: 'Jean', lastName: 'Dupont', phone: '0475 12 34 56' });

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(bookingPageLimiters, freshBookingPageLimiters());
  h.settings.mockResolvedValue({ clientId: 'c1', bookingPageEnabled: true, brandColor: null });
  h.client.mockResolvedValue({ subscriptionStatus: 'active', id: 'c1' });
  h.profile.mockResolvedValue(profile);
  h.taken.mockResolvedValue(['09:00']);
  h.create.mockResolvedValue({ id: 'b1' });
  h.dispatch.mockResolvedValue({ inbox: 1, emails: 0, sms: 0 });
});

describe('page publique de réservation', () => {
  it('rend le commerce, ses services et les jours, sans rien révéler de plus', async () => {
    const r = await request(app()).get(`/api/public/booking-page/${KEY}`);
    expect(r.status).toBe(200);
    expect(r.body.businessName).toBe('Salon Marie');
    expect(r.body.services).toEqual(['Coupe', 'Couleur']);
    expect(r.body.days).toHaveLength(61);
    expect(r.body.clientId).toBeUndefined();
  });

  it.each([
    ['éteinte', () => h.settings.mockResolvedValue({ clientId: 'c1', bookingPageEnabled: false, brandColor: null })],
    ['clé inconnue', () => h.settings.mockResolvedValue(null)],
    ['abonnement arrêté', () => h.client.mockResolvedValue({ subscriptionStatus: 'canceled' })],
    ['prise de rendez-vous coupée', () => h.profile.mockResolvedValue({ ...profile, bookingEnabled: false })],
  ])('répond 404 quand la page est %s, et n\'écrit rien', async (_label, arrange) => {
    arrange();
    const r = await request(app()).post(`/api/public/booking-page/${KEY}/bookings`).send(valid());
    expect(r.status).toBe(404);
    expect(r.body.error).toBe('booking_page_unavailable');
    expect(h.create).not.toHaveBeenCalled();
  });

  it('sans agenda externe, la page réserve dans l\'agenda Qwillio', async () => {
    h.profile.mockResolvedValue({ ...profile, calendarConnected: false });
    const slots = await request(app()).get(`/api/public/booking-page/${KEY}/slots?day=${tomorrow()}`);
    expect(slots.body.free).toContain('10:00');
    const r = await request(app()).post(`/api/public/booking-page/${KEY}/bookings`).send(valid());
    expect(r.status).toBe(201);
    expect(h.create).toHaveBeenCalledTimes(1);
  });

  it('ne lit pas la base sur une clé mal formée', async () => {
    const r = await request(app()).get('/api/public/booking-page/pas-une-cle');
    expect(r.status).toBe(404);
    expect(h.settings).not.toHaveBeenCalled();
  });

  it('rend les créneaux libres du jour, sans ceux déjà pris', async () => {
    const r = await request(app()).get(`/api/public/booking-page/${KEY}/slots?day=${tomorrow()}`);
    expect(r.status).toBe(200);
    expect(r.body.free).toEqual(['09:30', '10:00', '10:30', '11:00', '11:30']);
  });

  it('agenda injoignable: 503 nommé, aucun créneau inventé, équipe prévenue une fois', async () => {
    h.taken.mockRejectedValue(new Error('invalid_grant'));
    const a = await request(app()).get(`/api/public/booking-page/${KEY}/slots?day=${tomorrow()}`);
    const b = await request(app()).get(`/api/public/booking-page/${KEY}/slots?day=${tomorrow()}`);
    expect(a.status).toBe(503);
    expect(a.body).toEqual({ error: 'calendar_unavailable' });
    expect(b.status).toBe(503);
    expect(h.discord).toHaveBeenCalledTimes(1);
    expect(String(h.discord.mock.calls[0][0])).toContain('reconnecter');
  });

  it('refuse un jour au-delà de l\'horizon de réservation', async () => {
    const far = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
    const r = await request(app()).get(`/api/public/booking-page/${KEY}/slots?day=${far}`);
    expect(r.body).toEqual({ ok: false, reason: 'too_far' });
    expect(h.taken).not.toHaveBeenCalled();
  });

  it('réserve, marque la source, et prévient le gérant', async () => {
    const r = await request(app()).post(`/api/public/booking-page/${KEY}/bookings`).send({ ...valid(), service: 'Coupe', notes: 'Cheveux longs' });
    expect(r.status).toBe(201);
    const data = h.create.mock.calls[0][0].data;
    expect(data.customerName).toBe('Jean Dupont');
    expect(data.customerPhone).toBe('+32475123456');
    expect(data.serviceType).toBe('Coupe');
    expect(data.specialRequests).toBe('Réservé en ligne. Cheveux longs');
    await vi.waitFor(() => expect(h.dispatch).toHaveBeenCalled());
    expect(h.dispatch.mock.calls[0][1]).toBe('booking');
  });

  it('écarte un service qui n\'est pas dans la liste du commerce', async () => {
    await request(app()).post(`/api/public/booking-page/${KEY}/bookings`).send({ ...valid(), service: '<script>' });
    expect(h.create.mock.calls[0][0].data.serviceType).toBeNull();
  });

  it.each([
    ['bad_name', { lastName: '' }],
    ['bad_name', { firstName: 'Salon', lastName: 'Marie' }],
    ['bad_phone', { phone: '12' }],
    ['bad_email', { email: 'pas-un-courriel' }],
  ])('refuse %s sans écrire', async (reason, patch) => {
    const r = await request(app()).post(`/api/public/booking-page/${KEY}/bookings`).send({ ...valid(), ...patch });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe(reason);
    expect(h.create).not.toHaveBeenCalled();
  });

  it('dit 409 quand le créneau vient d\'être pris', async () => {
    const r = await request(app()).post(`/api/public/booking-page/${KEY}/bookings`).send({ ...valid(), slot: '09:00' });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe('slot_taken');
  });

  it('le pot de miel répond un succès et n\'écrit rien', async () => {
    const r = await request(app()).post(`/api/public/booking-page/${KEY}/bookings`).send({ ...valid(), website: 'http://spam' });
    expect(r.status).toBe(201);
    expect(h.create).not.toHaveBeenCalled();
  });

  it('borne les réservations par IP', async () => {
    const a = app();
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await request(a).post(`/api/public/booking-page/${KEY}/bookings`).send({ ...valid(), phone: '12' });
      codes.push(r.status);
    }
    expect(codes.slice(0, 5).every((c) => c === 400)).toBe(true);
    expect(codes[5]).toBe(429);
  });
});
