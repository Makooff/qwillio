import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Prisma } from '@prisma/client';

const h = vi.hoisted(() => ({
  settingsMany: vi.fn(),
  settingsOne: vi.fn(),
  settingsUpsert: vi.fn(),
  clients: vi.fn(),
  clientOne: vi.fn(),
  bookings: vi.fn(),
  bookingFirst: vi.fn(),
  calls: vi.fn(),
  optOut: vi.fn(),
  sendFirst: vi.fn(),
  sendCreate: vi.fn(),
  sendUpdate: vi.fn(),
  sms: vi.fn(),
}));

vi.mock('../../../config/database', () => ({
  prisma: {
    smsAutomationSettings: { findMany: h.settingsMany, findUnique: h.settingsOne, upsert: h.settingsUpsert },
    client: { findMany: h.clients, findUnique: h.clientOne },
    clientBooking: { findMany: h.bookings, findFirst: h.bookingFirst },
    clientCall: { findMany: h.calls },
    smsOptOut: { findUnique: h.optOut },
    automationSend: { findFirst: h.sendFirst, create: h.sendCreate, updateMany: h.sendUpdate },
  },
}));
vi.mock('../../../config/env', () => ({ env: { API_BASE_URL: 'https://api.example.be', JWT_SECRET: 's' } }));
vi.mock('../../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../sms.service', () => ({ smsService: { sendSMS: h.sms } }));
vi.mock('../../email.service', () => ({ emailService: {} }));
vi.mock('../../discord.service', () => ({ discordService: {} }));

import { claimAndSend } from '../automation-send';
import { processRecalls } from '../recall.service';
import { offerFreedSlot } from '../slot-offer.service';
import { processCallFollowUps } from '../follow-up.service';
import { effectiveRecallWeeks, updateSettings } from '../settings';
import { smsTemplates } from '../../sms-templates';

const C = '11111111-1111-1111-1111-111111111111';
const client = {
  id: C, businessName: 'Cabinet Dent', businessType: 'cabinet dentaire', country: 'BE', city: 'Liège',
  agentLanguage: 'fr', onboardingData: null, contactPhone: '+3242223344', vapiPhoneNumber: null, subscriptionStatus: 'active', planType: 'pro',
};
const DAY = 86_400_000;
/** 11 h 30 à Bruxelles. */
const morning = new Date('2026-12-14T10:30:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  h.optOut.mockResolvedValue(null);
  h.sendFirst.mockResolvedValue(null);
  h.sendCreate.mockResolvedValue({ id: 's1' });
  h.sendUpdate.mockResolvedValue({ count: 1 });
  h.sms.mockResolvedValue({ success: true });
});

describe('claimAndSend, le chemin commun', () => {
  const base = { clientId: C, kind: 'recall' as const, refId: 'b1', rawPhone: '+32470111222', country: 'BE', body: 'x', cooldownDays: 30, now: morning };

  it('envoie, puis écrit le statut réel', async () => {
    expect(await claimAndSend(base)).toBe('sent');
    expect(h.sendCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ phone: '32470111222', kind: 'recall' }) }));
    expect(h.sendUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'sent' }) }));
  });

  it('respecte STOP', async () => {
    h.optOut.mockResolvedValue({ id: 'o' });
    expect(await claimAndSend(base)).toBe('skipped');
    expect(h.sms).not.toHaveBeenCalled();
  });

  it('respecte le délai par numéro', async () => {
    h.sendFirst.mockResolvedValue({ id: 'prev' });
    expect(await claimAndSend(base)).toBe('skipped');
    expect(h.sendCreate).not.toHaveBeenCalled();
  });

  it('une ligne déjà réclamée (P2002) ne double pas le SMS', async () => {
    h.sendCreate.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }));
    expect(await claimAndSend(base)).toBe('skipped');
    expect(h.sms).not.toHaveBeenCalled();
  });

  it('un échec Twilio est écrit « failed », jamais « sent »', async () => {
    h.sms.mockResolvedValue({ success: false });
    expect(await claimAndSend(base)).toBe('failed');
    expect(h.sendUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'failed' } }));
  });
});

describe('rappel de retour', () => {
  const sixMonthsAgo = new Date(morning.getTime() - 26 * 7 * DAY - 2 * DAY);

  beforeEach(() => {
    h.settingsMany.mockResolvedValue([{ clientId: C, recallEnabled: true, recallWeeks: null }]);
    h.clients.mockResolvedValue([client]);
  });

  it('le défaut du métier : six mois pour un dentiste, rien pour un restaurant', () => {
    expect(effectiveRecallWeeks({ recallWeeks: null }, 'Cabinet dentaire')).toBe(26);
    expect(effectiveRecallWeeks({ recallWeeks: null }, 'Restaurant')).toBeNull();
    expect(effectiveRecallWeeks({ recallWeeks: 8 }, 'Restaurant')).toBe(8);
  });

  it('écrit au client venu il y a six mois, sans rendez-vous depuis', async () => {
    h.bookings
      .mockResolvedValueOnce([{ id: 'b1', customerName: 'Marie Dupont', customerPhone: '0470111222', bookingDate: sixMonthsAgo }])
      .mockResolvedValueOnce([{ customerPhone: '0470111222', bookingDate: sixMonthsAgo }]);
    expect(await processRecalls(morning)).toBe(1);
    expect(h.sms.mock.calls[0][1]).toContain('Bonjour Marie');
    expect(h.sms.mock.calls[0][1]).toContain('+3242223344');
    expect(h.sms.mock.calls[0][1]).toContain('STOP');
  });

  it("n'écrit pas à qui a déjà repris rendez-vous (même sous une autre écriture du numéro)", async () => {
    h.bookings
      .mockResolvedValueOnce([{ id: 'b1', customerName: 'Marie', customerPhone: '0470111222', bookingDate: sixMonthsAgo }])
      .mockResolvedValueOnce([{ customerPhone: '+32470111222', bookingDate: new Date(morning.getTime() + 10 * DAY) }]);
    expect(await processRecalls(morning)).toBe(0);
    expect(h.sms).not.toHaveBeenCalled();
  });

  it('jamais le soir', async () => {
    h.bookings.mockResolvedValue([{ id: 'b1', customerName: 'Marie', customerPhone: '0470111222', bookingDate: sixMonthsAgo }]);
    expect(await processRecalls(new Date('2026-12-14T19:30:00Z'))).toBe(0);
    expect(h.bookings).not.toHaveBeenCalled();
  });

  it('allumer le rappel sans délai pour un métier sans rythme connu est refusé', async () => {
    h.settingsOne.mockResolvedValue(null);
    h.clientOne.mockResolvedValue({ businessType: 'restaurant' });
    expect(await updateSettings(C, { recallEnabled: true })).toEqual({ ok: false, error: 'recall_weeks_required' });
    expect(await updateSettings(C, { recallEnabled: true, recallWeeks: 7 })).toEqual({ ok: false, error: 'invalid_recall_weeks' });
    const ok = await updateSettings(C, { recallEnabled: true, recallWeeks: 8 });
    expect(ok.ok).toBe(true);
    expect(h.settingsUpsert).toHaveBeenCalled();
  });
});

describe('créneau libéré', () => {
  const freedDay = new Date('2026-12-16T12:00:00Z');
  const freed = { id: 'cx', bookingDate: freedDay, bookingTime: '10:00', locationId: null, customerPhone: '+32470000001', client };

  beforeEach(() => {
    h.settingsOne.mockResolvedValue({ slotOffersEnabled: true });
    h.bookingFirst.mockResolvedValue(freed);
  });

  it('est proposé aux trois rendez-vous suivants, sans doublon ni la personne qui a annulé', async () => {
    h.bookings.mockResolvedValue([
      { id: '1', customerName: 'Ann', customerPhone: '0470000001', bookingDate: new Date('2026-12-17T12:00:00Z') },
      { id: '2', customerName: 'Bob', customerPhone: '+32470000002', bookingDate: new Date('2026-12-17T12:00:00Z') },
      { id: '3', customerName: 'Bob', customerPhone: '0470000002', bookingDate: new Date('2026-12-18T12:00:00Z') },
      { id: '4', customerName: 'Chloé', customerPhone: '+32470000003', bookingDate: new Date('2026-12-19T12:00:00Z') },
      { id: '5', customerName: 'Dan', customerPhone: '+32470000004', bookingDate: new Date('2026-12-20T12:00:00Z') },
      { id: '6', customerName: 'Eve', customerPhone: '+32470000005', bookingDate: new Date('2026-12-21T12:00:00Z') },
    ]);
    expect(await offerFreedSlot(C, 'cx', morning)).toBe(3);
    const to = h.sms.mock.calls.map((c) => c[0]);
    expect(to).toEqual(['+32470000002', '+32470000003', '+32470000004']);
    expect(h.sms.mock.calls[0][1]).toContain('10:00');
    expect(h.bookings).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: 'confirmed', locationId: null }) }));
  });

  it('éteint par défaut', async () => {
    h.settingsOne.mockResolvedValue(null);
    expect(await offerFreedSlot(C, 'cx', morning)).toBe(0);
    expect(h.bookingFirst).not.toHaveBeenCalled();
  });

  it("pas pour un créneau dans moins de trois heures, personne n'aurait le temps de venir", async () => {
    h.bookingFirst.mockResolvedValue({ ...freed, bookingDate: new Date('2026-12-14T12:00:00Z'), bookingTime: '13:00' });
    expect(await offerFreedSlot(C, 'cx', morning)).toBe(0);
    expect(h.bookings).not.toHaveBeenCalled();
  });
});

describe("relance d'un appel sans rendez-vous", () => {
  const call = {
    id: 'call1', clientId: C, callerName: null, nameCollected: 'Luc Martin', callerNumber: '+32470555666',
    startedAt: new Date('2026-12-13T15:00:00Z'), client,
  };

  beforeEach(() => {
    h.settingsMany.mockResolvedValue([{ clientId: C, followUpEnabled: true }]);
    h.bookingFirst.mockResolvedValue(null);
  });

  it('part le lendemain matin', async () => {
    h.calls.mockResolvedValue([call]);
    expect(await processCallFollowUps(morning)).toBe(1);
    expect(h.sms.mock.calls[0][1]).toContain('Bonjour Luc');
    expect(h.calls).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ bookingRequested: true, isLead: false, isSpam: false, clientBookings: { none: {} } }),
    }));
  });

  it("pas si un rappel a été promis pendant l'appel, même sans lead sur la ligne", async () => {
    h.calls.mockResolvedValue([{ ...call, metadata: { completionLifecycle: { promise: { callbackPromised: true } } } }]);
    expect(await processCallFollowUps(morning)).toBe(0);
    expect(h.sms).not.toHaveBeenCalled();
  });

  it('pas le jour même', async () => {
    h.calls.mockResolvedValue([{ ...call, startedAt: new Date('2026-12-14T08:00:00Z') }]);
    expect(await processCallFollowUps(morning)).toBe(0);
  });

  it("pas si un rendez-vous de ce numéro a bougé depuis l'appel (pris, déplacé ou annulé)", async () => {
    h.calls.mockResolvedValue([call]);
    h.bookingFirst.mockResolvedValue({ id: 'b' });
    expect(await processCallFollowUps(morning)).toBe(0);
    expect(h.sms).not.toHaveBeenCalled();
  });
});

describe('les gabarits', () => {
  it('portent tous STOP, dans les trois langues', () => {
    for (const lang of ['fr', 'nl', 'en'] as const) {
      const p = { firstName: 'A', businessName: 'B', businessPhone: '+32', lang };
      expect(smsTemplates.recall(p)).toMatch(/STOP/);
      expect(smsTemplates.callFollowUp(p)).toMatch(/STOP/);
      expect(smsTemplates.slotOffer({ ...p, date: new Date('2026-12-16T12:00:00Z'), time: '10:00' })).toMatch(/STOP/);
    }
  });
});
