import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const h = vi.hoisted(() => ({
  groupBy: vi.fn(),
  bookings: vi.fn(),
  bookingFirst: vi.fn(),
  bookingUpdate: vi.fn(),
  clients: vi.fn(),
  clientOne: vi.fn(),
  recapCreate: vi.fn(),
  dispatch: vi.fn(),
  markNoShow: vi.fn(),
}));

vi.mock('../../../config/database', () => ({
  prisma: {
    clientBooking: { groupBy: h.groupBy, findMany: h.bookings, findFirst: h.bookingFirst, updateMany: h.bookingUpdate },
    client: { findMany: h.clients, findUnique: h.clientOne },
    attendanceRecap: { create: h.recapCreate },
  },
}));
vi.mock('../../../config/env', () => ({ env: { API_BASE_URL: 'https://api.example.be', JWT_SECRET: 'test-secret' } }));
vi.mock('../../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../notification-center.service', () => ({ notificationCenter: { dispatch: h.dispatch } }));
vi.mock('../../sms.service', () => ({ smsService: {} }));
vi.mock('../../email.service', () => ({ emailService: {} }));
vi.mock('../../discord.service', () => ({ discordService: {} }));
vi.mock('../../booking-reminder.service', async (orig) => {
  const real = await orig<typeof import('../../booking-reminder.service')>();
  return { ...real, bookingReminderService: { markNoShow: h.markNoShow } };
});

import {
  processAttendanceRecaps, recapToken, recapUrl, renderRecapEmail, renderRecapSms, verifyRecapToken,
} from '../attendance-recap.service';
import attendanceRoutes from '../../../routes/public-attendance.routes';

const C = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const client = {
  id: C, userId: 'u1', businessName: 'Salon Ann', contactEmail: 'ann@example.be', contactPhone: '+32470111222',
  vapiConfig: null, agentLanguage: 'fr', country: 'BE', city: 'Liège', onboardingData: null, timezone: 'Europe/Brussels',
};
const rows = [
  { id: B, customerName: 'Marie Dupont', bookingTime: '14:00', status: 'confirmed' },
  { id: '33333333-3333-3333-3333-333333333333', customerName: 'Paul', bookingTime: '09:30', status: 'completed' },
];
const evening = new Date('2026-12-14T18:30:00Z'); // 19 h 30 à Bruxelles

beforeEach(() => {
  vi.clearAllMocks();
  h.groupBy.mockResolvedValue([{ clientId: C }]);
  h.clients.mockResolvedValue([client]);
  h.clientOne.mockResolvedValue(client);
  h.bookings.mockResolvedValue(rows);
  h.recapCreate.mockResolvedValue({ id: 'r1' });
  h.dispatch.mockResolvedValue({ inbox: 0, emails: 1, sms: 1 });
});

describe('le lien signé', () => {
  it('vaut pour CE client et CE jour', () => {
    const t = recapToken(C, '2026-12-14');
    expect(verifyRecapToken(C, '2026-12-14', t, evening)).toBe(true);
    expect(verifyRecapToken(C, '2026-12-13', t, evening)).toBe(false);
    expect(verifyRecapToken(B, '2026-12-14', t, evening)).toBe(false);
    expect(verifyRecapToken(C, '2026-12-14', 'x' + t.slice(1), evening)).toBe(false);
  });

  it('expire après sept jours', () => {
    const t = recapToken(C, '2026-12-14');
    expect(verifyRecapToken(C, '2026-12-14', t, new Date('2026-12-21T12:00:00Z'))).toBe(true);
    expect(verifyRecapToken(C, '2026-12-14', t, new Date('2026-12-23T12:00:00Z'))).toBe(false);
  });

  it('pointe vers la page publique', () => {
    expect(recapUrl(C, '2026-12-14')).toMatch(/^https:\/\/api\.example\.be\/api\/public\/attendance\?c=.+&d=2026-12-14&t=/);
  });
});

describe('les messages', () => {
  it('le courriel liste les noms, échappés, et dit que ne rien faire suffit', () => {
    const { subject, html } = renderRecapEmail({
      lang: 'fr', businessName: 'Salon Ann', day: '2026-12-14',
      bookings: [{ id: B, customerName: '<script>x</script>', bookingTime: '14:00', status: 'confirmed' }],
      url: 'https://api.example.be/x',
    });
    expect(subject).toContain('1 rendez-vous');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>x');
    expect(html).toContain('Ne faites rien');
    expect(html).toContain('lundi 14 décembre');
  });

  it('le SMS porte le lien, dans la langue du commerce', () => {
    expect(renderRecapSms({ lang: 'nl', n: 3, url: 'https://x' })).toMatch(/^Qwillio: 3 afspraken vandaag.*https:\/\/x/);
  });
});

describe('processAttendanceRecaps', () => {
  it('envoie le soir, une fois, avec le lien du jour', async () => {
    expect(await processAttendanceRecaps(evening)).toBe(1);
    expect(h.recapCreate.mock.calls[0][0].data).toEqual({ clientId: C, day: '2026-12-14', bookings: 2 });
    const [, event, opts] = h.dispatch.mock.calls[0];
    expect(event).toBe('attendanceRecap');
    expect(opts.sms('fr')).toContain('/api/public/attendance?');
  });

  it('rien avant 19 h ni après 23 h du commerce', async () => {
    expect(await processAttendanceRecaps(new Date('2026-12-14T16:30:00Z'))).toBe(0);
    expect(await processAttendanceRecaps(new Date('2026-12-14T22:30:00Z'))).toBe(0);
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it('une journée sans rendez-vous ne pose aucune question', async () => {
    h.bookings.mockResolvedValue([]);
    expect(await processAttendanceRecaps(evening)).toBe(0);
    expect(h.recapCreate).not.toHaveBeenCalled();
  });

  it('déjà envoyé (passage de 20 h 30 ou autre instance): rien ne repart', async () => {
    const { Prisma } = await import('@prisma/client');
    h.recapCreate.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }));
    expect(await processAttendanceRecaps(evening)).toBe(0);
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it('personne n\'a de rendez-vous autour d\'aujourd\'hui: aucun client lu', async () => {
    h.groupBy.mockResolvedValue([]);
    expect(await processAttendanceRecaps(evening)).toBe(0);
    expect(h.clients).not.toHaveBeenCalled();
  });
});

describe('la page publique', () => {
  /* Le lien signé vaut sept jours. Sans horloge figée, ces tests tombaient
     le 21/12/2026, une semaine après le jour qu'ils signent. */
  beforeEach(() => { vi.useFakeTimers({ now: evening, toFake: ['Date'] }); });
  afterEach(() => { vi.useRealTimers(); });
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use('/api/public', attendanceRoutes);
  const q = (day = '2026-12-14') => `c=${C}&d=${day}&t=${recapToken(C, day)}`;

  it('un lien faux ne montre rien', async () => {
    const res = await request(app).get(`/api/public/attendance?c=${C}&d=2026-12-14&t=faux`);
    expect(res.status).toBe(400);
    expect(h.bookings).not.toHaveBeenCalled();
  });

  it('ouvrir le lien ne marque PERSONNE absent (les antivirus de messagerie ouvrent les liens)', async () => {
    vi.useFakeTimers({ now: evening, toFake: ['Date'] });
    try {
      const res = await request(app).get(`/api/public/attendance?${q()}`);
      expect(res.status).toBe(200);
      expect(res.text).toContain('Marie Dupont');
      expect(res.text).toContain('method="post"');
      expect(h.markNoShow).not.toHaveBeenCalled();
      expect(h.bookingUpdate).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('le bouton « Absent » marque le rendez-vous et revient sur la page', async () => {
    h.bookingFirst.mockResolvedValue({ id: B, bookingDate: new Date('2026-12-14T12:00:00Z'), bookingTime: '14:00' });
    h.markNoShow.mockResolvedValue('marked');
    const res = await request(app).post(`/api/public/attendance?${q()}`).type('form').send({ b: B, a: 'absent' });
    expect(res.status).toBe(303);
    expect(res.headers.location).toMatch(/ok=(absent|late)/);
    expect(h.markNoShow).toHaveBeenCalledWith(C, B, expect.any(Date));
    expect(h.bookingFirst.mock.calls[0][0].where).toMatchObject({ id: B, clientId: C });
  });

  it('un rendez-vous d\'un autre client ou d\'un autre jour est ignoré', async () => {
    h.bookingFirst.mockResolvedValue(null);
    const res = await request(app).post(`/api/public/attendance?${q()}`).type('form').send({ b: B, a: 'absent' });
    expect(res.status).toBe(303);
    expect(h.markNoShow).not.toHaveBeenCalled();
  });

  it('« Finalement venu » corrige une erreur', async () => {
    h.bookingFirst.mockResolvedValue({ id: B, bookingDate: new Date('2026-12-14T12:00:00Z'), bookingTime: '14:00' });
    h.bookingUpdate.mockResolvedValue({ count: 1 });
    const res = await request(app).post(`/api/public/attendance?${q()}`).type('form').send({ b: B, a: 'present' });
    expect(res.status).toBe(303);
    expect(h.bookingUpdate.mock.calls[0][0]).toEqual({
      where: { id: B, clientId: C, status: { in: ['no_show', 'confirmed'] } },
      data: { status: 'completed' },
    });
  });
});
