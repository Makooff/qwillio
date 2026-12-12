import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Alerte de consommation à 80 % / 95 % / 100 % des minutes incluses: un mail
 * par seuil et par mois, jamais deux, et l'état écrit AVANT l'envoi.
 */
const h = vi.hoisted(() => ({
  findMany: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  aggregate: vi.fn(),
  send: vi.fn(),
  notify: vi.fn(),
  order: [] as string[],
}));

vi.mock('../../config/database', () => ({
  prisma: {
    client: { findMany: h.findMany, findUnique: h.findUnique, update: h.update },
    clientCall: { aggregate: h.aggregate },
  },
}));
vi.mock('../email.service', () => ({ emailService: { send: h.send } }));
vi.mock('../discord.service', () => ({ discordService: { notify: h.notify } }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { quotaAlertService } from '../quota-alert.service';

const NOW = new Date('2026-12-15T10:00:00Z');

/** Client Solo (500 min) avec un état persistant simulé. */
let stored: any;
function client() {
  return {
    id: 'c1', businessName: 'Dentixa', contactEmail: 'a@b.be', contactName: 'Anne',
    planType: 'solo', agentLanguage: 'fr', country: 'BE', monthlyMinutesQuota: 500,
    vapiConfig: stored,
  };
}
function useMinutes(min: number) {
  h.aggregate.mockResolvedValue({ _sum: { durationSeconds: min * 60 } });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.order.length = 0;
  stored = { other: 'kept' };
  h.findMany.mockImplementation(async () => [client()]);
  h.findUnique.mockImplementation(async () => ({ vapiConfig: stored }));
  h.update.mockImplementation(async ({ data }: any) => {
    h.order.push('write');
    stored = data.vapiConfig;
  });
  h.send.mockImplementation(async () => { h.order.push('send'); });
});

describe('quota-alert', () => {
  it('sous 80 %: ni mail ni écriture', async () => {
    useMinutes(300);
    await quotaAlertService.runOnce(NOW);
    expect(h.send).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
  });

  it('80 %: un mail, puis plus rien au passage suivant du même mois', async () => {
    useMinutes(410);
    await quotaAlertService.runOnce(NOW);
    await quotaAlertService.runOnce(NOW);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.send.mock.calls[0][0].subject).toContain('80%');
    expect(stored.other).toBe('kept');
  });

  it('écrit l’état AVANT d’envoyer', async () => {
    useMinutes(410);
    await quotaAlertService.runOnce(NOW);
    expect(h.order).toEqual(['write', 'send']);
  });

  it('un saut direct à 100 % envoie UN mail « quota atteint », pas trois', async () => {
    useMinutes(520);
    await quotaAlertService.runOnce(NOW);
    expect(h.send).toHaveBeenCalledTimes(1);
    const mail = h.send.mock.calls[0][0];
    expect(mail.subject).toContain('Quota de minutes atteint');
    expect(mail.html).toMatch(/0,29\s€/);
    expect(mail.html).not.toContain('$');
    expect(mail.html).not.toContain('—');
    expect(mail.html).toContain('/dashboard/billing');
    expect(Object.keys(stored.quotaAlert.firedAt).sort()).toEqual(['100', '80', '95']);
  });

  it('nouveau mois: les seuils repartent de zéro', async () => {
    useMinutes(410);
    await quotaAlertService.runOnce(NOW);
    await quotaAlertService.runOnce(new Date('2027-01-20T10:00:00Z'));
    expect(h.send).toHaveBeenCalledTimes(2);
  });
});
