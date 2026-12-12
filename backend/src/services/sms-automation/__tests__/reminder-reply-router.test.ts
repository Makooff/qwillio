import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  findMany: vi.fn(),
  updateMany: vi.fn(),
  stock: vi.fn(),
  logs: vi.fn(),
  optUpsert: vi.fn(),
  optDelete: vi.fn(),
  cancel: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock('../../../config/database', () => ({
  prisma: {
    clientBooking: { findMany: h.findMany, updateMany: h.updateMany },
    phoneNumberStock: { findMany: h.stock },
    smsLog: { findMany: h.logs },
    smsOptOut: { upsert: h.optUpsert, deleteMany: h.optDelete },
  },
}));
vi.mock('../../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../booking-cancel', () => ({ cancelBooking: h.cancel }));
vi.mock('../../voice/availability-speculator', () => ({ availabilitySpeculator: { invalidate: h.invalidate } }));

import { routeReminderReply, REPLY_WINDOW_MS } from '../reminder-reply-router';

const now = new Date('2026-10-24T18:00:00Z');
const client = { businessName: 'Cabinet Dentaire Lenoir', contactPhone: '+3221234567', vapiPhoneNumber: null, agentLanguage: 'nl', country: 'BE' };
const cand = (id: string, clientId = 'c1') => ({ id, clientId, bookingDate: new Date('2026-10-25T12:00:00Z'), client });

beforeEach(() => {
  vi.clearAllMocks();
  h.updateMany.mockResolvedValue({ count: 1 });
  h.cancel.mockResolvedValue({ ok: true, alreadyCancelled: false, calendarSync: 'removed' });
  h.stock.mockResolvedValue([]);
  h.logs.mockResolvedValue([]);
});

describe('routeReminderReply', () => {
  it('ne réclame pas un message qui n\'est pas une réponse de rappel', async () => {
    expect(await routeReminderReply({ from: '+32470111222', body: 'Bonjour, vous êtes ouverts samedi ?' }, now)).toEqual({ claimed: false });
    expect(h.findMany).not.toHaveBeenCalled();
  });

  it('ne réclame pas « 1 » sans rappel dans les 48 h (l\'autre gestionnaire le lira)', async () => {
    h.findMany.mockResolvedValue([]);
    expect((await routeReminderReply({ from: '+32470111222', body: '1' }, now)).claimed).toBe(false);
    const where = h.findMany.mock.calls[0][0].where;
    expect(where.reminderSmsSentAt.gte.getTime()).toBe(now.getTime() - REPLY_WINDOW_MS);
    expect(where.status).toBe('confirmed');
    expect(where.customerPhone.in).toContain('0470111222');
  });

  it('JA confirme, répond en néerlandais, et n\'annule rien', async () => {
    h.findMany.mockResolvedValue([cand('b1')]);
    const r = await routeReminderReply({ from: '+32470111222', body: 'Ja' }, now);
    expect(r).toMatchObject({ claimed: true, action: 'confirmed' });
    expect(r.reply).toContain('bevestigd');
    expect(h.updateMany.mock.calls[0][0].data).toEqual({ smsConfirmedAt: now, smsReplyAction: 'confirmed' });
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it('2 annule par la fonction partagée et libère le créneau', async () => {
    h.findMany.mockResolvedValue([cand('b1')]);
    const r = await routeReminderReply({ from: '+32470111222', body: '2' }, now);
    expect(r.action).toBe('cancelled');
    expect(h.cancel).toHaveBeenCalledWith('c1', 'b1');
    expect(h.invalidate).toHaveBeenCalledWith('c1', cand('b1').bookingDate);
    expect(h.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 'b1', clientId: 'c1' }, data: { smsReplyAction: 'cancelled' } });
  });

  it('deux rendez-vous possibles: NON n\'annule rien et le dit', async () => {
    h.findMany.mockResolvedValue([cand('b1'), cand('b2', 'c2')]);
    const r = await routeReminderReply({ from: '+32470111222', body: 'NON' }, now);
    expect(r.action).toBe('ambiguous');
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it('le numéro qui a reçu la réponse départage deux commerces', async () => {
    h.findMany.mockResolvedValue([cand('b1'), cand('b2', 'c2')]);
    h.stock.mockResolvedValue([{ clientId: 'c2' }]);
    const r = await routeReminderReply({ from: '+32470111222', to: '+32460000000', body: 'NON' }, now);
    expect(r.action).toBe('cancelled');
    expect(h.cancel).toHaveBeenCalledWith('c2', 'b2');
  });

  it('STOP est enregistré pour chaque commerce émetteur, sans être réclamé', async () => {
    h.logs.mockResolvedValue([{ clientId: 'c1' }, { clientId: 'c2' }]);
    const r = await routeReminderReply({ from: '+32470111222', body: 'STOP' }, now);
    expect(r).toEqual({ claimed: false, action: 'opt-out' });
    expect(h.optUpsert).toHaveBeenCalledTimes(2);
    expect(h.optUpsert.mock.calls[0][0].create).toMatchObject({ clientId: 'c1', phone: '32470111222' });
  });
});
