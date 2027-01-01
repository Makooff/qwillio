import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const h = vi.hoisted(() => ({ book: vi.fn(), move: vi.fn(), byToken: vi.fn(), today: vi.fn(async () => 0), prospect: vi.fn(), config: vi.fn() }));

vi.mock('../../config/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('../../services/prospecting/appointments.service', () => ({
  bookAppointment: h.book, moveAppointment: h.move, byToken: h.byToken, onlineBookingsToday: h.today,
  busyBetween: vi.fn(async () => []), cancelAppointment: vi.fn(async () => true), slotsOn: vi.fn(async () => ['10:00']),
}));
vi.mock('../../services/prospecting/page.service', () => ({ optOut: vi.fn(), prospectByToken: h.prospect, recordEvent: vi.fn() }));
vi.mock('../../services/prospecting/traffic.service', () => ({ recordView: vi.fn() }));
vi.mock('../../services/prospecting/settings.service', () => ({ getConfig: h.config, TIMEZONE: 'Europe/Brussels' }));

import router, { publicProspectingLimiters as limits } from '../public-prospecting.routes';
import { SlidingLimiter } from '../../services/chat/chat-widget.service';

const app = express().use(express.json()).use('/', router);
const appointment = { id: 'a1', token: 't', startsAt: new Date(Date.now() + 86_400_000), durationMinutes: 30, mode: 'phone', status: 'booked', name: 'Jo', address: null, lang: 'fr', phone: '+32470001002', note: 'privé' };

beforeEach(() => {
  vi.clearAllMocks();
  limits.bookings = new SlidingLimiter(15, 3600_000);
  limits.moves = new SlidingLimiter(6, 3600_000);
  h.config.mockResolvedValue({ bookingOpen: false, hostName: 'Alex', hostPhone: '+32470000001' });
  h.today.mockResolvedValue(0);
  h.byToken.mockResolvedValue(appointment);
  h.book.mockResolvedValue({ ok: true, appointment });
  h.move.mockResolvedValue({ ok: true, appointment });
});

describe('la prospection vue de dehors', () => {
  it('ferme la prise de rendez-vous sans donner le numéro du fondateur', async () => {
    const r = await request(app).get('/meeting');
    expect(r.body).toEqual({ open: false, hostName: 'Alex' });
  });

  it('un robot qui remplit le champ caché croit avoir réservé', async () => {
    const r = await request(app).post('/meeting').send({ website: 'http://spam.test', name: 'x' });
    expect(r.status).toBe(201);
    expect(h.book).not.toHaveBeenCalled();
  });

  it('s’arrête au plafond du jour', async () => {
    h.today.mockResolvedValue(40);
    expect((await request(app).post('/meeting').send({ name: 'Jo' })).status).toBe(429);
    expect(h.book).not.toHaveBeenCalled();
  });

  it('une page de prospect ne rend que le nom, le métier et la ville', async () => {
    h.prospect.mockResolvedValue({ id: 'p1', businessName: 'Plomberie Exemple', niche: 'home_services', businessType: 'x', city: 'Ixelles', callOptedOut: false, phone: '+32470001000', pageVisits: 3 });
    const r = await request(app).get('/prospect-page/abcdefgh23');
    expect(Object.keys(r.body).sort()).toEqual(['businessName', 'businessType', 'calendar', 'city', 'optedOut']);
  });

  it('un lien de rendez-vous ne rend ni le numéro ni la note', async () => {
    const r = await request(app).get('/meeting/QvXgs7DslNon7Mcuq-ZGmlgP');
    expect(r.body).not.toHaveProperty('phone');
    expect(r.body).not.toHaveProperty('note');
  });

  it('chaque déplacement coûte un SMS : six par heure, pas plus', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 8; i++) codes.push((await request(app).post('/meeting/QvXgs7DslNon7Mcuq-ZGmlgP/move').send({ day: '2027-02-01', slot: '10:00' })).status);
    expect(codes).toEqual([200, 200, 200, 200, 200, 200, 429, 429]);
    expect(h.move).toHaveBeenCalledTimes(6);
  });
});
