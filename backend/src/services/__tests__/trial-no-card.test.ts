import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  findUnique: vi.fn(),
  create: vi.fn(),
  createMany: vi.fn(),
  check: vi.fn(),
  record: vi.fn(),
  markUsed: vi.fn(),
}));

vi.mock('../../config/database', () => ({
  prisma: {
    client: { findUnique: h.findUnique, create: h.create },
    reminder: { createMany: h.createMany },
    clientCall: { aggregate: vi.fn() },
  },
}));
vi.mock('../trial-abuse.service', () => ({
  trialAbuseService: { checkSignals: h.check, recordSignals: h.record, markTrialUsed: h.markUsed },
}));
vi.mock('../discord.service', () => ({ discordService: { notify: vi.fn() } }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { isNoCardTrial, serviceState, suspendedMessage, startNoCardTrial } from '../trial-no-card.service';
import { renderNoCardTrialEmail } from '../email-trial-no-card';
import { PLANS } from '../../config/plans';

const DAY = 86_400_000;
const base = {
  isTrial: true, stripeSubscriptionId: null, vapiConfig: { trialNoCard: true },
  subscriptionStatus: 'trialing', trialEndDate: new Date(Date.now() + 3 * DAY), planType: 'solo',
};
const input = {
  user: { id: 'u1', email: 'gerant@cabinet.be', name: 'Anne' },
  planId: 'solo' as const, businessName: 'Cabinet', industry: 'dentist', businessPhone: '+32470000000',
  country: 'BE' as const, language: 'nl', signals: {},
};

beforeEach(() => {
  vi.clearAllMocks();
  h.findUnique.mockResolvedValue(null);
  h.check.mockResolvedValue({ allowed: true, blocked: false, matchedSignals: [] });
  h.create.mockResolvedValue({ id: 'c1' });
});

describe('isNoCardTrial', () => {
  it('exige l’essai, l’absence d’abonnement ET le marqueur', () => {
    expect(isNoCardTrial(base)).toBe(true);
    expect(isNoCardTrial({ ...base, stripeSubscriptionId: 'sub_1' })).toBe(false);
    expect(isNoCardTrial({ ...base, vapiConfig: {} })).toBe(false);
    expect(isNoCardTrial({ ...base, isTrial: false })).toBe(false);
  });
});

describe('serviceState', () => {
  it('répond tant que l’essai court et que le plafond n’est pas atteint', () => {
    expect(serviceState(base, PLANS.solo.trialMinutes - 1)).toEqual({ suspended: false });
  });
  it('suspend au plafond de minutes d’essai du plan', () => {
    expect(serviceState(base, PLANS.solo.trialMinutes)).toEqual({ suspended: true, reason: 'trial_minutes_exhausted' });
  });
  it('suspend à la fin de l’essai', () => {
    expect(serviceState({ ...base, trialEndDate: new Date(Date.now() - 1000) }, 0)).toEqual({ suspended: true, reason: 'trial_ended' });
  });
  it('ne suspend JAMAIS un client payant, même en impayé', () => {
    expect(serviceState({ ...base, isTrial: false, stripeSubscriptionId: 'sub_1', subscriptionStatus: 'past_due' }, 99999))
      .toEqual({ suspended: false });
  });
  it('n’applique pas le plafond à un essai avec carte', () => {
    expect(serviceState({ ...base, stripeSubscriptionId: 'sub_1' }, 99999)).toEqual({ suspended: false });
  });
});

describe('suspendedMessage', () => {
  it('parle la langue de la ligne, sans parler d’essai ni de paiement', () => {
    for (const lang of ['fr', 'nl', 'en']) {
      const m = suspendedMessage(lang, 'Cabinet');
      expect(m).toContain('Cabinet');
      expect(m).not.toMatch(/essai|trial|proef|paie|pay|betaal/i);
    }
    expect(suspendedMessage('fr', 'X')).toMatch(/^Bonjour/);
    expect(suspendedMessage('nl', 'X')).toMatch(/^Goeiedag/);
  });
});

describe('startNoCardTrial', () => {
  it('refuse sans rien créer quand l’anti-abus bloque', async () => {
    h.check.mockResolvedValue({ allowed: false, blocked: true, reason: 'déjà utilisé', matchedSignals: ['phone'] });
    const r = await startNoCardTrial(input);
    expect(r).toEqual({ ok: false, error: 'trial_blocked', reason: 'déjà utilisé' });
    expect(h.create).not.toHaveBeenCalled();
  });

  it('crée le client avec le plafond d’essai du plan et marque l’essai utilisé', async () => {
    const r = await startNoCardTrial(input);
    expect(r.ok).toBe(true);
    const data = h.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      isTrial: true, subscriptionStatus: 'trialing', monthlyMinutesQuota: PLANS.solo.trialMinutes,
      vapiConfig: { billingPeriod: 'monthly', trialNoCard: true }, planType: 'solo',
    });
    expect(data.stripeSubscriptionId).toBeUndefined();
    expect(data.trialEndDate.getTime() - data.trialStartDate.getTime()).toBe(PLANS.solo.trialDays * DAY);
    expect(h.record).toHaveBeenCalledWith('c1', expect.objectContaining({ phone: '+32470000000' }));
    expect(h.markUsed).toHaveBeenCalledWith('c1');
    const types = h.createMany.mock.calls[0][0].data.map((d: any) => d.reminderType);
    expect(types).toEqual(['trial_nocard_d3', 'trial_nocard_d0']);
  });

  it('rejeu: rend le client existant, jamais un second essai', async () => {
    h.findUnique.mockResolvedValue({ id: 'c0', planType: 'solo', trialEndDate: new Date() });
    const r = await startNoCardTrial(input);
    expect(r).toMatchObject({ ok: true, clientId: 'c0', created: false });
    expect(h.check).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });
});

describe('courriels J-3 / J0', () => {
  it('existent en français, néerlandais et anglais, avec le lien vers la facturation', () => {
    const d = { contactName: 'Anne', businessName: 'Cabinet', trialEndDate: new Date('2026-12-20T12:00:00Z') };
    const fr = renderNoCardTrialEmail({ ...d, stage: 'd3', lang: 'fr' });
    const nl = renderNoCardTrialEmail({ ...d, stage: 'd0', lang: 'nl' });
    const en = renderNoCardTrialEmail({ ...d, stage: 'd0', lang: 'en' });
    expect(fr.subject).toContain('3 jours');
    expect(fr.html).toContain('Ajouter un moyen de paiement');
    expect(nl.subject).toContain('vandaag');
    expect(nl.html).toContain('betaalmiddel');
    expect(en.html).toContain('/dashboard/billing');
    for (const m of [fr, nl, en]) expect(m.html).not.toContain('—');
  });
});
