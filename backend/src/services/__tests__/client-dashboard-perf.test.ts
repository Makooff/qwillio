import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Le portail lit l'aperçu et la liste des appels à CHAQUE ouverture de page.
 * Ce fichier verrouille deux choses qui ne se voient qu'en latence :
 *  - l'aperçu part en UNE vague de lectures (fiche, compteurs, série, lacunes),
 *    pas en trois allers-retours successifs ;
 *  - la liste des appels ne transporte pas `metadata`, le journal interne de
 *    l'appel, mais garde le transcript que la fiche affiche.
 */

const db = vi.hoisted(() => {
  const count = vi.fn(async () => 0);
  return {
    client: { findUnique: vi.fn() },
    clientCall: {
      count,
      findMany: vi.fn(async () => []),
      aggregate: vi.fn(async () => ({ _avg: { durationSeconds: 0 }, _sum: { durationSeconds: 0 } })),
      groupBy: vi.fn(async () => []),
    },
    clientBooking: { count: vi.fn(async () => 0) },
    knowledgeGap: { count: vi.fn(async () => 0) },
  };
});
const gaps = vi.hoisted(() => ({ openCount: vi.fn(async () => 0) }));

vi.mock('../../config/database', () => ({ prisma: db }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../config/env', () => ({ env: {} }));
vi.mock('../../config/plan-features', () => ({ planFeatures: () => [] }));
vi.mock('../setup-completeness', () => ({ setupCompleteness: () => ({ score: 0 }) }));
vi.mock('../voice/knowledge-gap.service', () => ({ knowledgeGapService: gaps }));

import { ClientDashboardService } from '../client-dashboard.service';

const CLIENT_ID = '11111111-1111-4111-8111-111111111111';

describe('aperçu du portail', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lance la fiche, la série et les lacunes avant que la fiche ne réponde', async () => {
    let rendreFiche: (v: unknown) => void = () => {};
    db.client.findUnique.mockImplementation(() => new Promise((r) => { rendreFiche = r; }));

    const pending = new ClientDashboardService().getClientOverview(CLIENT_ID);
    await vi.waitFor(() => expect(db.client.findUnique).toHaveBeenCalledTimes(1));
    /* La fiche n'a pas encore répondu: tout le reste doit déjà être parti. */
    expect(db.clientCall.findMany).toHaveBeenCalledTimes(1);
    expect(gaps.openCount).toHaveBeenCalledWith(CLIENT_ID);
    expect(db.clientCall.count).toHaveBeenCalled();

    rendreFiche({ id: CLIENT_ID, businessName: 'Chez Marie', vapiConfig: {}, monthlyMinutesQuota: 500, planType: 'solo' });
    const res = await pending;
    expect(res.client.businessName).toBe('Chez Marie');
    expect(res.dailyCalls).toHaveLength(30);
  });

  it('rejette toujours un client inconnu', async () => {
    db.client.findUnique.mockResolvedValue(null);
    await expect(new ClientDashboardService().getClientOverview(CLIENT_ID)).rejects.toThrow('Client not found');
  });
});

describe('liste des appels du portail', () => {
  beforeEach(() => vi.clearAllMocks());

  it('omet metadata et garde le transcript', async () => {
    await new ClientDashboardService().getClientCalls(CLIENT_ID, 1, 20);
    const args = db.clientCall.findMany.mock.calls[0][0] as { omit?: Record<string, boolean>; select?: unknown; where: { clientId: string } };
    expect(args.omit).toEqual({ metadata: true });
    expect(args.select).toBeUndefined();
    expect(args.where.clientId).toBe(CLIENT_ID);
  });
});
