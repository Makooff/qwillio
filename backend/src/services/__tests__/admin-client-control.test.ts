import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn(), invalidate: vi.fn() }));
vi.mock('../../config/database', () => ({ prisma: { client: { findUnique: h.findUnique, update: h.update } } }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../voice/realtime-context.service', () => ({ realtimeContextService: { invalidateClient: h.invalidate } }));

import { updateClient, extendTrial, addClientNote } from '../admin-client-control';

beforeEach(() => {
  vi.clearAllMocks();
  h.findUnique.mockResolvedValue({ id: 'c1', notes: null, trialEndDate: null, stripeSubscriptionId: null, subscriptionStatus: 'trial_expired' });
  h.update.mockResolvedValue({});
});

describe('fiche client admin', () => {
  it('ne laisse passer que les champs sûrs : ni forfait, ni statut, ni e-mail', async () => {
    const out = await updateClient('c1', {
      contactName: ' Marie ', city: 'Namur', planType: 'enterprise', subscriptionStatus: 'active',
      contactEmail: 'pirate@x.be', monthlyFee: 0,
    });
    expect(out.ok).toBe(true);
    expect(h.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { contactName: 'Marie', city: 'Namur' } });
    expect(h.invalidate).toHaveBeenCalledWith('c1');
  });

  it('refuse un nom vide et une demande sans champ connu', async () => {
    expect((await updateClient('c1', { businessName: '  ' })).ok).toBe(false);
    expect((await updateClient('c1', { planType: 'pro' })).ok).toBe(false);
    expect(h.update).not.toHaveBeenCalled();
  });

  it('borne le quota de minutes', async () => {
    expect((await updateClient('c1', { monthlyMinutesQuota: -3 })).ok).toBe(false);
    expect((await updateClient('c1', { monthlyMinutesQuota: '1400' })).ok).toBe(true);
  });

  it('prolonge un essai sans Stripe, et rouvre un essai expiré', async () => {
    const out: any = await extendTrial('c1', 7);
    expect(out.ok).toBe(true);
    expect(h.update.mock.calls[0][0].data).toMatchObject({ isTrial: true, subscriptionStatus: 'trialing' });
  });

  it('refuse de prolonger quand Stripe porte l’abonnement', async () => {
    h.findUnique.mockResolvedValue({ trialEndDate: null, stripeSubscriptionId: 'sub_1', subscriptionStatus: 'trialing' });
    const out: any = await extendTrial('c1', 7);
    expect(out).toMatchObject({ ok: false, status: 409 });
    expect(h.update).not.toHaveBeenCalled();
  });

  it('ajoute une note datée sans effacer les précédentes', async () => {
    h.findUnique.mockResolvedValue({ notes: '[2026-12-01] Appelé' });
    const out: any = await addClientNote('c1', 'Veut la démo');
    expect(out.notes).toMatch(/^\[2026-12-01\] Appelé\n\[\d{4}-\d{2}-\d{2}\] Veut la démo$/);
  });
});
