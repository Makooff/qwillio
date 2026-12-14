import { describe, it, expect, vi } from 'vitest';

vi.mock('../../config/database', () => ({ prisma: {} }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn() } }));
vi.mock('../discord.service', () => ({ discordService: { notifyAlerts: vi.fn() } }));

import { alertMessage, classifyHealth } from '../client-health.service';

const now = new Date('2026-12-14T09:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

describe('client en danger', () => {
  it('une ligne qui recevait et ne reçoit plus depuis quatre jours', () => {
    expect(classifyHealth({ createdAt: daysAgo(90), lastCallAt: daysAgo(4), priorCalls: 12 }, now)).toEqual({ issue: 'silent', days: 4 });
  });

  it("un petit volume n'est pas un silence : quatre jours sans appel sont normaux chez lui", () => {
    expect(classifyHealth({ createdAt: daysAgo(90), lastCallAt: daysAgo(6), priorCalls: 2 }, now)).toBeNull();
  });

  it('trois jours, ce n\'est pas encore un signal', () => {
    expect(classifyHealth({ createdAt: daysAgo(90), lastCallAt: daysAgo(3), priorCalls: 40 }, now)).toBeNull();
  });

  it('jamais branché après une semaine', () => {
    expect(classifyHealth({ createdAt: daysAgo(7), lastCallAt: null, priorCalls: 0 }, now)).toEqual({ issue: 'never_connected', days: 7 });
    expect(classifyHealth({ createdAt: daysAgo(5), lastCallAt: null, priorCalls: 0 }, now)).toBeNull();
  });

  it("l'alerte dit quoi faire", () => {
    const msg = alertMessage({
      clientId: 'c', businessName: 'Salon Ann', planType: 'pro', subscriptionStatus: 'active',
      contactPhone: '+32470', issue: 'silent', days: 7, lastCallAt: daysAgo(7), priorCalls: 30,
    });
    expect(msg).toContain('Salon Ann');
    expect(msg).toContain('7 jours');
    expect(msg).toContain('+32470');
  });
});
