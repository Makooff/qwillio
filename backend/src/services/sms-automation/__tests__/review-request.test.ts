import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  settingsMany: vi.fn(),
  settingsOne: vi.fn(),
  bookings: vi.fn(),
  calls: vi.fn(),
  rrFindFirst: vi.fn(),
  rrCreate: vi.fn(),
  rrUpdateMany: vi.fn(),
  rrFindUnique: vi.fn(),
  optOut: vi.fn(),
  send: vi.fn(),
}));

vi.mock('../../../config/database', () => ({
  prisma: {
    smsAutomationSettings: { findMany: h.settingsMany, findUnique: h.settingsOne },
    clientBooking: { findMany: h.bookings },
    clientCall: { findMany: h.calls },
    reviewRequest: { findFirst: h.rrFindFirst, create: h.rrCreate, updateMany: h.rrUpdateMany, findUnique: h.rrFindUnique },
    smsOptOut: { findUnique: h.optOut },
  },
}));
vi.mock('../../../config/env', () => ({ env: { API_BASE_URL: 'https://api.example.be' } }));
vi.mock('../../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../sms.service', () => ({ smsService: { sendSMS: h.send } }));
vi.mock('../../email.service', () => ({ emailService: {} }));
vi.mock('../../discord.service', () => ({ discordService: {} }));

import { processReviewRequests, resolveReviewClick } from '../review-request.service';

const client = { id: 'c1', businessName: 'Salon Ann', country: 'BE', city: 'Gent', agentLanguage: 'nl', onboardingData: { timezone: 'Europe/Brussels' } };
const prefs = { clientId: 'c1', remindersEnabled: true, reminderHour: 18, reviewsEnabled: true, reviewUrl: 'https://g.page/r/ann/review', reviewCooldownDays: 90 };
const booking = { id: 'b1', clientId: 'c1', status: 'completed', customerName: 'Ann Peeters', customerPhone: '0470111222', bookingDate: new Date('2026-10-20T12:00:00Z'), bookingTime: '10:00', client };
const afternoon = new Date('2026-10-20T13:00:00Z'); // 15 h à Gand

beforeEach(() => {
  vi.clearAllMocks();
  h.settingsMany.mockImplementation(({ where }: any) => (where.reviewsEnabled ? [{ clientId: 'c1' }] : [prefs]));
  h.bookings.mockResolvedValue([booking]);
  h.calls.mockResolvedValue([]);
  h.rrFindFirst.mockResolvedValue(null);
  h.rrCreate.mockResolvedValue({ id: 'r1' });
  h.rrUpdateMany.mockResolvedValue({ count: 1 });
  h.optOut.mockResolvedValue(null);
  h.send.mockResolvedValue({ success: true });
});

describe('processReviewRequests', () => {
  it('envoie une demande en néerlandais, avec un lien de suivi et STOP', async () => {
    expect(await processReviewRequests(afternoon)).toBe(1);
    const [to, body, meta] = h.send.mock.calls[0];
    expect(to).toBe('0470111222');
    expect(body).toMatch(/^Dag Ann, bedankt voor uw bezoek aan Salon Ann/);
    expect(body).toContain('https://api.example.be/api/public/review/');
    expect(body).toContain('STOP');
    expect(meta).toEqual({ messageType: 'review_request', clientId: 'c1' });
    expect(h.rrCreate.mock.calls[0][0].data).toMatchObject({ clientId: 'c1', phone: '32470111222', bookingId: 'b1', status: 'pending' });
  });

  it('une seule demande par rendez-vous', async () => {
    h.rrFindFirst.mockResolvedValueOnce({ id: 'existing' });
    expect(await processReviewRequests(afternoon)).toBe(0);
    expect(h.send).not.toHaveBeenCalled();
  });

  it('une seule demande par numéro sur la période choisie', async () => {
    h.rrFindFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'recent' });
    expect(await processReviewRequests(afternoon)).toBe(0);
    const cooldown = h.rrFindFirst.mock.calls[1][0].where.createdAt.gte;
    expect(afternoon.getTime() - cooldown.getTime()).toBe(90 * 86400e3);
  });

  it('respecte STOP', async () => {
    h.optOut.mockResolvedValue({ id: 'o' });
    expect(await processReviewRequests(afternoon)).toBe(0);
    expect(h.rrCreate).not.toHaveBeenCalled();
  });

  it('jamais la nuit', async () => {
    expect(await processReviewRequests(new Date('2026-10-20T21:00:00Z'))).toBe(0);
  });

  it('une autre instance a pris la ligne: rien n\'est envoyé', async () => {
    const { Prisma } = await import('@prisma/client');
    h.rrCreate.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }));
    expect(await processReviewRequests(afternoon)).toBe(0);
    expect(h.send).not.toHaveBeenCalled();
  });

  /* « 1B » (13/12/2026): venu par défaut, le commerce clique « Absent ». */
  it('lit les rendez-vous venus ET ceux restés confirmés, jamais les absents', async () => {
    await processReviewRequests(afternoon);
    expect(h.bookings.mock.calls[0][0].where.status).toEqual({ in: ['completed', 'confirmed'] });
  });

  /* 14/12/2026: le récapitulatif du soir demande les absences entre 19 h et
     23 h; un rendez-vous resté confirmé attend donc le LENDEMAIN 10 h. */
  it('un rendez-vous resté confirmé n\'a pas de demande le jour même', async () => {
    h.bookings.mockResolvedValue([{ ...booking, status: 'confirmed' }]);
    // 15 h puis 19 h 30 à Gand, le jour du rendez-vous.
    expect(await processReviewRequests(new Date('2026-10-20T13:00:00Z'))).toBe(0);
    expect(await processReviewRequests(new Date('2026-10-20T17:30:00Z'))).toBe(0);
  });

  it('un rendez-vous resté confirmé part le lendemain à partir de 10 h', async () => {
    h.bookings.mockResolvedValue([{ ...booking, status: 'confirmed' }]);
    // 9 h 30 à Gand le lendemain: trop tôt. 10 h 30: c'est parti.
    expect(await processReviewRequests(new Date('2026-10-21T07:30:00Z'))).toBe(0);
    expect(await processReviewRequests(new Date('2026-10-21T08:30:00Z'))).toBe(1);
  });

  it('un rendez-vous marqué venu part dès une heure', async () => {
    h.bookings.mockResolvedValue([{ ...booking, status: 'completed' }]);
    expect(await processReviewRequests(new Date('2026-10-20T09:00:00Z'))).toBe(1);
  });
});

describe('resolveReviewClick', () => {
  it('compte le clic et redirige vers le lien actuel', async () => {
    h.rrFindUnique.mockResolvedValue({ id: 'r1', clientId: 'c1', clickedAt: null });
    h.settingsOne.mockResolvedValue({ reviewUrl: 'https://g.page/r/ann/review' });
    expect(await resolveReviewClick('abcdefghijklmnopqrstuv', afternoon)).toBe('https://g.page/r/ann/review');
    expect(h.rrUpdateMany.mock.calls[0][0]).toMatchObject({ where: { id: 'r1', clientId: 'c1' }, data: { clickCount: { increment: 1 }, clickedAt: afternoon } });
  });

  it('un jeton mal formé ne lit rien', async () => {
    expect(await resolveReviewClick('../etc')).toBeNull();
    expect(h.rrFindUnique).not.toHaveBeenCalled();
  });
});
