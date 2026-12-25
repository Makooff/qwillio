import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

const h = vi.hoisted(() => ({
  settings: vi.fn(), upsert: vi.fn(), update: vi.fn(), create: vi.fn(), find: vi.fn(), findFirst: vi.fn(), many: vi.fn(), updateMany: vi.fn(),
  account: vi.fn(), newAccount: vi.fn(), link: vi.fn(), session: vi.fn(), newSession: vi.fn(), expire: vi.fn(), sms: vi.fn(),
}));
vi.mock('../../config/database', () => ({ prisma: {
  depositSettings: { findUnique: h.settings, upsert: h.upsert, update: h.update },
  bookingDeposit: { create: h.create, findUnique: h.find, findFirst: h.findFirst, findMany: h.many, updateMany: h.updateMany },
} }));
vi.mock('../../config/stripe', () => ({ stripe: {
  accounts: { retrieve: h.account, create: h.newAccount }, accountLinks: { create: h.link },
  checkout: { sessions: { retrieve: h.session, create: h.newSession, expire: h.expire } },
} }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../sms.service', () => ({ smsService: { sendSMS: h.sms } }));
vi.mock('../booking-reminder.service', () => ({ bookingInstant: () => new Date('2027-01-10T09:00:00Z') }));
import { depositService, formatEuros } from '../deposit.service';

const NOW = new Date('2027-01-05T09:00:00Z');
const on = { enabled: true, amountCents: 2000, stripeAccountId: 'acct_1', client: { businessName: 'Salon Lys', planType: 'pro', subscriptionStatus: 'active' } };
const dep = {
  id: 'd1', clientId: 'c1', bookingId: 'b1', amountCents: 2000, stripeAccountId: 'acct_1', sessionId: null as string | null, status: 'pending',
  booking: { status: 'confirmed', bookingDate: new Date(), bookingTime: '10:00' }, client: { businessName: 'Salon Lys', country: 'BE' },
};

beforeEach(() => {
  vi.resetAllMocks();
  h.settings.mockResolvedValue(on); h.account.mockResolvedValue({ charges_enabled: true });
  h.create.mockResolvedValue({ id: 'd1' }); h.sms.mockResolvedValue({ success: true });
  h.find.mockResolvedValue(dep); h.findFirst.mockResolvedValue(dep);
  h.newSession.mockResolvedValue({ id: 'cs_1', url: 'https://checkout.stripe.com/x' });
});

describe('demander', () => {
  it('envoie le montant et le lien', async () => {
    expect(await depositService.request('c1', 'b1', '+32475000000', 'fr')).toBe(true);
    expect(h.sms.mock.calls[0][1]).toMatch(/Salon Lys : un acompte de 20 € .*\/api\/public\/deposit\/d1$/);
  });
  it.each([
    ['éteint', { ...on, enabled: false }], ['sans compte', { ...on, stripeAccountId: null }],
    ['forfait sans la fonction', { ...on, client: { ...on.client, planType: 'solo' } }],
    ['abonnement arrêté', { ...on, client: { ...on.client, subscriptionStatus: 'canceled' } }],
  ])('ne demande rien : %s', async (_n, row) => {
    h.settings.mockResolvedValue(row);
    expect(await depositService.request('c1', 'b1', '+32475000000', 'fr')).toBe(false);
    expect(h.create).not.toHaveBeenCalled();
  });
  it('ne demande rien si Stripe ne prend pas encore les paiements, ni deux fois', async () => {
    h.account.mockResolvedValue({ charges_enabled: false });
    expect(await depositService.request('c1', 'b1', '+32475000000', 'fr')).toBe(false);
    h.account.mockResolvedValue({ charges_enabled: true });
    h.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }));
    expect(await depositService.request('c1', 'b1', '+32475000000', 'fr')).toBe(false);
    expect(h.sms).not.toHaveBeenCalled();
  });
});

describe('ouvrir le lien', () => {
  it('encaisse sur le compte du commerce', async () => {
    expect(await depositService.open('d1', NOW)).toEqual({ kind: 'redirect', url: 'https://checkout.stripe.com/x' });
    expect(h.newSession.mock.calls[0][0].line_items[0].price_data.unit_amount).toBe(2000);
    expect(h.newSession.mock.calls[0][1]).toMatchObject({ stripeAccount: 'acct_1' });
  });
  it('rouvre la même page au lieu d’en créer une seconde', async () => {
    h.find.mockResolvedValue({ ...dep, sessionId: 'cs_1' });
    h.session.mockResolvedValue({ status: 'open', payment_status: 'unpaid', url: 'https://checkout.stripe.com/x' });
    expect(await depositService.open('d1', NOW)).toMatchObject({ kind: 'redirect' });
    expect(h.newSession).not.toHaveBeenCalled();
  });
  it('dit payé seulement quand Stripe le dit, et ne fait pas payer deux fois', async () => {
    h.find.mockResolvedValue({ ...dep, sessionId: 'cs_1' });
    h.session.mockResolvedValue({ status: 'complete', payment_status: 'paid' });
    expect(await depositService.open('d1', NOW)).toEqual({ kind: 'paid' });
    expect(h.updateMany.mock.calls[0][0].data.status).toBe('paid');
    h.updateMany.mockClear();
    h.session.mockResolvedValue({ status: 'complete', payment_status: 'unpaid' });
    await depositService.open('d1', NOW);
    expect(h.updateMany).not.toHaveBeenCalled();
    expect(h.newSession).not.toHaveBeenCalled();
  });
  it('n’encaisse rien pour un rendez-vous annulé ou passé', async () => {
    h.find.mockResolvedValue({ ...dep, booking: { ...dep.booking, status: 'cancelled' } });
    expect(await depositService.open('d1', NOW)).toEqual({ kind: 'closed' });
    h.find.mockResolvedValue(dep);
    expect(await depositService.open('d1', new Date('2027-01-11T00:00:00Z'))).toEqual({ kind: 'closed' });
    expect(h.newSession).not.toHaveBeenCalled();
  });
});

it('une annulation ferme la page de paiement ouverte', async () => {
  h.findFirst.mockResolvedValue({ ...dep, sessionId: 'cs_1' });
  h.session.mockResolvedValue({ status: 'open', payment_status: 'unpaid' });
  await depositService.close('c1', 'b1');
  expect(h.expire).toHaveBeenCalledWith('cs_1', {}, { stripeAccount: 'acct_1' });
  expect(h.updateMany.mock.calls[0][0].data).toEqual({ status: 'closed' });
});

it('ne s’allume pas sans compte prêt, et borne le montant', async () => {
  h.account.mockResolvedValue({ charges_enabled: false });
  expect(await depositService.update('c1', { enabled: true })).toEqual({ ok: false, error: 'stripe_not_ready' });
  expect(await depositService.update('c1', { amountCents: 50 })).toEqual({ ok: false, error: 'invalid_amount' });
  expect(h.upsert).not.toHaveBeenCalled();
});

it('écrit un montant sans espace insécable', () => {
  expect(formatEuros(1250, 'fr')).toBe('12,50 €');
  expect(formatEuros(2000, 'nl')).toBe('€ 20');
});
