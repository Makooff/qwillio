import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Les chemins d'argent de l'essai SANS carte et de l'installation par nos
 * soins: un seul abonnement à la conversion, jours d'essai conservés,
 * installation enregistrée UNE fois, jamais comptée en récurrent ni
 * commissionnée.
 */
const h = vi.hoisted(() => ({
  pricesList: vi.fn(),
  pricesCreate: vi.fn(),
  pricesRetrieve: vi.fn(),
  sessionsCreate: vi.fn(),
  subsCancel: vi.fn(),
  clientFindUnique: vi.fn(),
  clientFindFirst: vi.fn(),
  clientUpdate: vi.fn(),
  paymentFindFirst: vi.fn(),
  paymentCreate: vi.fn(),
  analyticsUpsert: vi.fn(),
  commission: vi.fn(),
  notify: vi.fn(),
  adminEmail: vi.fn(),
  setup: { price: 150 },
}));

vi.mock('../../config/setup-service', () => ({
  SETUP_SERVICE_LOOKUP_KEY: 'qwillio_setup_eur',
  get SETUP_SERVICE_PRICE_EUR() { return h.setup.price; },
  setupServiceOffered: () => h.setup.price > 0,
}));
vi.mock('../../config/database', () => ({
  prisma: {
    client: { findUnique: h.clientFindUnique, findFirst: h.clientFindFirst, update: h.clientUpdate, create: vi.fn() },
    payment: { findFirst: h.paymentFindFirst, create: h.paymentCreate },
    user: { findUnique: vi.fn() },
    analyticsDaily: { upsert: h.analyticsUpsert },
    reminder: { updateMany: vi.fn() },
  },
}));
vi.mock('../../config/stripe', () => ({
  stripe: {
    prices: { retrieve: h.pricesRetrieve, list: h.pricesList, create: h.pricesCreate },
    checkout: { sessions: { create: h.sessionsCreate } },
    subscriptions: { create: vi.fn(), retrieve: vi.fn(), update: vi.fn(), cancel: h.subsCancel },
  },
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../discord.service', () => ({ discordService: { notify: h.notify } }));
vi.mock('../email.service', () => ({ emailService: { sendAdminSetupTaskEmail: h.adminEmail } }));
vi.mock('../onboarding.service', () => ({ onboardingService: {} }));
vi.mock('../affiliate.service', () => ({ affiliateService: { recordCommission: h.commission } }));
vi.mock('../voice/phone-setup.service', () => ({ phoneSetupService: { ensureLine: vi.fn().mockResolvedValue({ state: 'active', number: '+32460000000' }) } }));
vi.mock('../../config/env', async () => {
  const actual = await vi.importActual<Record<string, any>>('../../config/env');
  return { env: { ...actual.env, FRONTEND_URL: 'https://qwillio.com', STRIPE_PRICE_PRO_MONTHLY: 'price_pro', STRIPE_TAX_ENABLED: false } };
});

import { stripeService, setupServiceCents, noCardTrialEndToKeep } from '../stripe.service';

const DAY = 86_400_000;
const noCardClient = (over: Record<string, unknown> = {}) => ({
  id: 'c1', businessName: 'Cabinet', planType: 'pro', isTrial: true, stripeSubscriptionId: null,
  stripeCustomerId: null, contactEmail: 'a@b.be', subscriptionStatus: 'trialing',
  vapiConfig: { trialNoCard: true }, trialEndDate: new Date(Date.now() + 5 * DAY), ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.setup.price = 150;
  (stripeService as any).priceIdCache.clear();
  h.pricesRetrieve.mockResolvedValue({ unit_amount: 59900, currency: 'eur', recurring: { interval: 'month' } });
  h.sessionsCreate.mockResolvedValue({ id: 'cs_1', url: 'https://checkout.stripe.com/x' });
  h.pricesList.mockResolvedValue({ data: [] });
  h.pricesCreate.mockResolvedValue({ id: 'price_setup' });
  h.paymentFindFirst.mockResolvedValue(null);
});

describe('noCardTrialEndToKeep', () => {
  it('garde les jours restants d’un essai sans carte (48 h au moins)', () => {
    const end = new Date(Date.now() + 3 * DAY);
    expect(noCardTrialEndToKeep(noCardClient({ trialEndDate: end }))).toEqual(end);
  });
  it('rien sous 48 h, ni pour un essai avec carte', () => {
    expect(noCardTrialEndToKeep(noCardClient({ trialEndDate: new Date(Date.now() + 47 * 3_600_000) }))).toBeNull();
    expect(noCardTrialEndToKeep(noCardClient({ stripeSubscriptionId: 'sub_1' }))).toBeNull();
    expect(noCardTrialEndToKeep(noCardClient({ vapiConfig: {} }))).toBeNull();
  });
});

describe('conversion d’un essai sans carte', () => {
  it('ouvre UNE caisse d’abonnement qui reporte la fin d’essai, sans annuler quoi que ce soit', async () => {
    const client = noCardClient();
    await stripeService.createUpgradeCheckout(client, 'pro');
    const arg = h.sessionsCreate.mock.calls[0][0];
    expect(arg.mode).toBe('subscription');
    expect(arg.customer_email).toBe('a@b.be');
    expect(arg.subscription_data.trial_end).toBe(Math.floor(client.trialEndDate.getTime() / 1000));
    expect(arg.metadata).toMatchObject({ source: 'plan-upgrade', clientId: 'c1', keepsTrial: 'true' });
  });

  it('le webhook rattache l’abonnement en essai, sans rien annuler (aucun ancien abonnement)', async () => {
    h.clientFindUnique.mockResolvedValue(noCardClient());
    await stripeService.handleCheckoutCompleted({
      id: 'cs_1', subscription: 'sub_new', customer: 'cus_1',
      metadata: { source: 'plan-upgrade', clientId: 'c1', planType: 'pro', keepsTrial: 'true' },
    });
    const data = h.clientUpdate.mock.calls[0][0].data;
    expect(data).toMatchObject({ isTrial: false, subscriptionStatus: 'trialing', stripeSubscriptionId: 'sub_new' });
    expect(h.subsCancel).not.toHaveBeenCalled();
  });

  it('essai expiré: prélevé tout de suite, statut actif', async () => {
    const client = noCardClient({ trialEndDate: new Date(Date.now() - DAY), subscriptionStatus: 'trial_expired' });
    await stripeService.createUpgradeCheckout(client, 'pro');
    const arg = h.sessionsCreate.mock.calls[0][0];
    expect(arg.subscription_data).toBeUndefined();
    expect(arg.metadata.keepsTrial).toBeUndefined();
  });
});

describe('installation par nos soins', () => {
  it('crée le prix unique depuis la config, avec la clé de recherche', async () => {
    await stripeService.resolveSetupPriceId();
    expect(h.pricesCreate).toHaveBeenCalledWith(expect.objectContaining({
      unit_amount: 15000, currency: 'eur', lookup_key: 'qwillio_setup_eur', transfer_lookup_key: true,
    }));
    expect(h.pricesCreate.mock.calls[0][0].recurring).toBeUndefined();
  });

  it('remplace un prix retrouvé qui ne vaut plus le montant du code', async () => {
    h.pricesList.mockResolvedValue({ data: [{ id: 'price_old', unit_amount: 9900, currency: 'eur', recurring: null }] });
    expect(await stripeService.resolveSetupPriceId()).toBe('price_setup');
    h.pricesList.mockResolvedValue({ data: [{ id: 'price_ok', unit_amount: 15000, currency: 'eur', recurring: null }] });
    (stripeService as any).priceIdCache.clear();
    expect(await stripeService.resolveSetupPriceId()).toBe('price_ok');
  });

  it('offre fermée (0 €): la caisse d’inscription ne porte pas la ligne, ni la métadonnée', async () => {
    h.setup.price = 0;
    await stripeService.createSelfOnboardingCheckout({ id: 'u1', email: 'a@b.be' }, 'pro', 'Cabinet', null, 'monthly', 'fr', 'BE', true);
    const arg = h.sessionsCreate.mock.calls[0][0];
    expect(arg.line_items).toHaveLength(1);
    expect(arg.metadata.setupService).toBeUndefined();
  });

  it('offre ouverte: la caisse d’inscription ajoute la ligne unique', async () => {
    await stripeService.createSelfOnboardingCheckout({ id: 'u1', email: 'a@b.be' }, 'pro', 'Cabinet', null, 'monthly', 'fr', 'BE', true);
    const arg = h.sessionsCreate.mock.calls[0][0];
    expect(arg.line_items).toEqual([{ price: 'price_pro', quantity: 1 }, { price: 'price_setup', quantity: 1 }]);
    expect(arg.metadata.setupService).toBe('true');
  });

  it('refuse de revendre une installation déjà payée', async () => {
    h.paymentFindFirst.mockResolvedValue({ id: 'p1' });
    await expect(stripeService.createSetupServiceCheckout({ id: 'c1', stripeCustomerId: null, contactEmail: 'a@b.be' }))
      .rejects.toThrow('setup_service_already_purchased');
  });

  it('achat seul: enregistre une fois, en revenu unique, et prévient l’équipe', async () => {
    h.clientFindUnique.mockResolvedValue(noCardClient());
    const session = { id: 'cs_s', payment_intent: 'pi_1', payment_status: 'paid', amount_total: 15000,
      metadata: { source: 'setup-service', clientId: 'c1' } };
    await stripeService.handleCheckoutCompleted(session);
    expect(h.paymentCreate).toHaveBeenCalledWith({ data: expect.objectContaining({
      paymentType: 'setup_service', amount: 150, stripePaymentIntentId: 'pi_1' }) });
    expect(h.analyticsUpsert.mock.calls[0][0].update).toEqual({ revenueSetupFees: { increment: 150 } });
    expect(h.notify).toHaveBeenCalledWith(expect.stringContaining('INSTALLATION'));
    expect(h.adminEmail).toHaveBeenCalled();

    // Rejeu: la ligne existe, rien n'est réécrit, personne n'est re-prévenu.
    vi.clearAllMocks();
    h.paymentFindFirst.mockResolvedValue({ id: 'p1' });
    await stripeService.handleCheckoutCompleted(session);
    expect(h.paymentCreate).not.toHaveBeenCalled();
    expect(h.notify).not.toHaveBeenCalled();
  });

  it('livraisons simultanées: l’unicité tranche, sans double alerte', async () => {
    h.clientFindUnique.mockResolvedValue(noCardClient());
    h.paymentCreate.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 'P2002' }));
    await stripeService.handleCheckoutCompleted({ id: 'cs_s', payment_intent: 'pi_1', payment_status: 'paid',
      amount_total: 15000, metadata: { source: 'setup-service', clientId: 'c1' } });
    expect(h.notify).not.toHaveBeenCalled();
  });

  it('paiement non abouti: rien n’est enregistré', async () => {
    await stripeService.handleCheckoutCompleted({ id: 'cs_s', payment_intent: 'pi_2', payment_status: 'unpaid',
      amount_total: 15000, metadata: { source: 'setup-service', clientId: 'c1' } });
    expect(h.paymentCreate).not.toHaveBeenCalled();
  });
});

describe('invoice.paid et l’installation', () => {
  const lineSetup = { amount: 15000, price: { lookup_key: 'qwillio_setup_eur', metadata: {} } };
  const linePlan = { amount: 59900, price: { lookup_key: 'qwillio_pro_monthly_eur', metadata: {} } };

  it('setupServiceCents lit les lignes du prix unique', () => {
    expect(setupServiceCents({ lines: { data: [lineSetup, linePlan] } })).toBe(15000);
    expect(setupServiceCents({ lines: { data: [linePlan] } })).toBe(0);
  });

  it('facture d’essai portant seulement l’installation: aucun paiement récurrent, aucune commission', async () => {
    h.clientFindFirst.mockResolvedValue(noCardClient({ stripeSubscriptionId: 'sub_1' }));
    await stripeService.handleInvoicePaid({ id: 'in_1', subscription: 'sub_1', amount_paid: 15000,
      lines: { data: [lineSetup, { amount: 0, price: linePlan.price }] } });
    expect(h.paymentCreate).not.toHaveBeenCalled();
    expect(h.commission).not.toHaveBeenCalled();
  });

  it('facture mixte: seule la part récurrente est comptée et commissionnée', async () => {
    h.clientFindFirst.mockResolvedValue(noCardClient({ stripeSubscriptionId: 'sub_1' }));
    await stripeService.handleInvoicePaid({ id: 'in_2', subscription: 'sub_1', amount_paid: 74900,
      lines: { data: [lineSetup, linePlan] } });
    expect(h.paymentCreate.mock.calls[0][0].data.amount).toBe(599);
    expect(h.commission).toHaveBeenCalledWith('c1', 'in_2', 599);
  });
});
