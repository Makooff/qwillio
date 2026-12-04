import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * TVA à la caisse: adresse et numéro de TVA toujours collectés, calcul
 * automatique seulement derrière `STRIPE_TAX_ENABLED`, et les DEUX caisses
 * portent exactement les mêmes paramètres (sinon deux factures de forme
 * différente pour le même client).
 */
const h = vi.hoisted(() => ({
  pricesRetrieve: vi.fn(),
  sessionsCreate: vi.fn(),
  subsCreate: vi.fn(),
  clientCreate: vi.fn(),
  clientUpdate: vi.fn(),
  env: { taxEnabled: false },
}));

vi.mock('../../config/database', () => ({
  prisma: {
    client: { findUnique: vi.fn(), update: h.clientUpdate, create: h.clientCreate },
    payment: { findFirst: vi.fn() },
    user: { findUnique: vi.fn() },
    analyticsDaily: { upsert: vi.fn() },
    reminder: { updateMany: vi.fn() },
  },
}));
vi.mock('../../config/stripe', () => ({
  stripe: {
    prices: { retrieve: h.pricesRetrieve, list: vi.fn(), create: vi.fn() },
    checkout: { sessions: { create: h.sessionsCreate } },
    subscriptions: { create: h.subsCreate, retrieve: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  },
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../discord.service', () => ({ discordService: { notify: vi.fn() } }));
vi.mock('../email.service', () => ({ emailService: {} }));
vi.mock('../onboarding.service', () => ({ onboardingService: {} }));
vi.mock('../../config/env', async () => {
  const actual = await vi.importActual<Record<string, any>>('../../config/env');
  return {
    env: new Proxy(
      {
        ...actual.env,
        STRIPE_PRICE_PRO_MONTHLY: 'price_pro',
        FRONTEND_URL: 'https://qwillio.com',
        STRIPE_SECRET_KEY: 'sk_test_x',
      },
      {
        get(target, prop) {
          if (prop === 'STRIPE_TAX_ENABLED') return h.env.taxEnabled;
          return (target as any)[prop];
        },
      },
    ),
  };
});

import { checkoutTaxParams, subscriptionTaxParams, vatNumberFromSession } from '../stripe-tax';
import { stripeService } from '../stripe.service';

const PRO = { unit_amount: 59900, currency: 'eur', recurring: { interval: 'month' }, active: true };

beforeEach(() => {
  vi.clearAllMocks();
  h.env.taxEnabled = false;
  h.pricesRetrieve.mockResolvedValue(PRO);
  h.sessionsCreate.mockResolvedValue({ id: 'cs_1', url: 'https://checkout.stripe.com/x' });
});

describe('checkoutTaxParams', () => {
  it('collecte toujours adresse et numéro de TVA, sans calcul quand Stripe Tax est éteint', () => {
    expect(checkoutTaxParams({ existingCustomer: false, taxEnabled: false })).toEqual({
      billing_address_collection: 'required',
      tax_id_collection: { enabled: true },
    });
  });

  it('allume automatic_tax seulement derrière le drapeau', () => {
    expect(checkoutTaxParams({ existingCustomer: false, taxEnabled: true }).automatic_tax).toEqual({ enabled: true });
  });

  it('autorise l’écriture du nom et de l’adresse sur un Customer existant, jamais sans', () => {
    expect(checkoutTaxParams({ existingCustomer: true, taxEnabled: false }).customer_update)
      .toEqual({ address: 'auto', name: 'auto' });
    expect(checkoutTaxParams({ existingCustomer: false, taxEnabled: true })).not.toHaveProperty('customer_update');
  });

  it('abonnement hors caisse: rien quand éteint, automatic_tax quand allumé', () => {
    expect(subscriptionTaxParams(false)).toEqual({});
    expect(subscriptionTaxParams(true)).toEqual({ automatic_tax: { enabled: true } });
  });
});

describe('vatNumberFromSession', () => {
  it('rend le numéro eu_vat compact', () => {
    expect(vatNumberFromSession({ customer_details: { tax_ids: [{ type: 'eu_vat', value: 'BE 0123.456.789' }] } }))
      .toBe('BE0123456789');
  });
  it('ignore les autres types et l’absence', () => {
    expect(vatNumberFromSession({ customer_details: { tax_ids: [{ type: 'gb_vat', value: 'GB123456789' }] } })).toBeNull();
    expect(vatNumberFromSession({})).toBeNull();
    expect(vatNumberFromSession({ customer_details: { tax_ids: null } })).toBeNull();
  });
});

describe('les caisses du service portent les paramètres de TVA', () => {
  it('inscription: adresse + TVA, pas de customer_update (customer_email)', async () => {
    await stripeService.createSelfOnboardingCheckout({ id: 'u1', email: 'a@b.be' }, 'pro', 'Dentixa');
    const params = h.sessionsCreate.mock.calls[0][0];
    expect(params.billing_address_collection).toBe('required');
    expect(params.tax_id_collection).toEqual({ enabled: true });
    expect(params).not.toHaveProperty('automatic_tax');
    expect(params).not.toHaveProperty('customer_update');
  });

  it('inscription avec STRIPE_TAX_ENABLED=true: automatic_tax posé', async () => {
    h.env.taxEnabled = true;
    await stripeService.createSelfOnboardingCheckout({ id: 'u1', email: 'a@b.be' }, 'pro', 'Dentixa');
    expect(h.sessionsCreate.mock.calls[0][0].automatic_tax).toEqual({ enabled: true });
  });

  it('changement d’offre d’un essai avec Customer: mêmes paramètres + customer_update', async () => {
    h.env.taxEnabled = true;
    await stripeService.createUpgradeCheckout(
      { id: 'c1', isTrial: true, stripeCustomerId: 'cus_1', planType: 'solo', vapiConfig: {} },
      'pro',
    );
    const params = h.sessionsCreate.mock.calls[0][0];
    expect(params.customer).toBe('cus_1');
    expect(params.customer_update).toEqual({ address: 'auto', name: 'auto' });
    expect(params.automatic_tax).toEqual({ enabled: true });
    expect(params.tax_id_collection).toEqual({ enabled: true });
    expect(params.billing_address_collection).toBe('required');
  });
});
