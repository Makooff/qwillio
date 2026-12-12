import { describe, it, expect, vi, beforeEach } from 'vitest';

const { notifyAlerts, upsert, findMany } = vi.hoisted(() => ({
  notifyAlerts: vi.fn(), upsert: vi.fn(), findMany: vi.fn(),
}));
vi.mock('../../discord.service', () => ({ discordService: { notifyAlerts } }));
vi.mock('../../../config/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../../config/database', () => ({ prisma: { voiceCoreHeartbeat: { upsert, findMany } } }));

const { WorkerHeartbeatService, HEARTBEAT_STALE_MS, normaliserPouls } = await import('../worker-heartbeat.service');

const T0 = 1_800_000_000_000;
let svc: InstanceType<typeof WorkerHeartbeatService>;

beforeEach(() => {
  vi.clearAllMocks();
  notifyAlerts.mockResolvedValue(undefined);
  upsert.mockResolvedValue({});
  findMany.mockResolvedValue([]);
  svc = new WorkerHeartbeatService();
});

describe('le pouls du worker', () => {
  it('un pouls mal formé reste un pouls, borné', () => {
    const b = normaliserPouls({ workerId: 42, activeCalls: -1, agentName: 'x'.repeat(500) }, T0);
    expect(b.workerId).toBe('default');
    expect(b.activeCalls).toBeNull();
    expect(b.agentName?.length).toBe(128);
  });

  it('écrit le pouls en base sans attendre', () => {
    svc.record({ workerId: 'w1', activeCalls: 3 }, T0);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { workerId: 'w1' } }));
  });

  it('ne crie PAS tant qu\'aucun pouls n\'a jamais été vu (worker sans pouls)', () => {
    expect(svc.check(T0 + 60 * 60_000, { force: true })).toBe(false);
    expect(notifyAlerts).not.toHaveBeenCalled();
  });

  it('crie après 5 minutes de silence, une seule fois, puis annonce la levée', () => {
    svc.record({ workerId: 'w1' }, T0);
    expect(svc.check(T0 + HEARTBEAT_STALE_MS - 1, { force: true })).toBe(false);
    expect(svc.check(T0 + HEARTBEAT_STALE_MS, { force: true })).toBe(true);
    expect(String(notifyAlerts.mock.calls[0][0])).toContain('WORKER VOIX MUET');
    expect(String(notifyAlerts.mock.calls[0][0])).toMatch(/LiveKit/);
    // Pas de répétition pendant la même panne.
    expect(svc.check(T0 + HEARTBEAT_STALE_MS + 10 * 60_000, { force: true })).toBe(false);
    expect(notifyAlerts).toHaveBeenCalledTimes(1);

    svc.record({ workerId: 'w1' }, T0 + 20 * 60_000);
    expect(notifyAlerts).toHaveBeenCalledTimes(2);
    expect(String(notifyAlerts.mock.calls[1][0])).toContain('bat de nouveau');
    expect(svc.summary(T0 + 20 * 60_000).alerting).toBe(false);
  });

  it('un pouls lu en base au démarrage arme la veille', async () => {
    findMany.mockResolvedValue([{ workerId: 'w1', agentName: null, version: null, region: null,
      activeCalls: null, lastSeenAt: new Date(T0) }]);
    await svc.hydrate();
    expect(svc.check(T0 + HEARTBEAT_STALE_MS + 1, { force: true })).toBe(true);
  });

  it('se tait hors production (pas de force)', () => {
    svc.record({ workerId: 'w1' }, T0);
    expect(svc.check(T0 + HEARTBEAT_STALE_MS * 3)).toBe(false);
  });
});
