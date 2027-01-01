import { describe, expect, it } from 'vitest';
import { clashes, freeSlots, openDays, realDay } from '../slots';
import { DEFAULT_CONFIG } from '../settings.service';
import { zonedInstant } from '../../../utils/zoned-time';

const cfg = { ...DEFAULT_CONFIG, bookingOpen: true, minNoticeHours: 2 };
// Mardi 5 janvier 2027, 8 h à Bruxelles.
const NOW = new Date('2027-01-05T07:00:00Z');
const at = (d: string, h: string) => zonedInstant(d, h, 'Europe/Brussels');

describe('freeSlots', () => {
  it('propose la journée, à partir du préavis', () => {
    const s = freeSlots(cfg, '2027-01-05', [], NOW);
    expect(s[0]).toBe('10:00');
    expect(s.at(-1)).toBe('17:30');
  });
  it('ferme le week-end, les jours bloqués, le passé et au-delà de l’horizon', () => {
    expect(freeSlots(cfg, '2027-01-09', [], NOW)).toEqual([]);
    expect(freeSlots({ ...cfg, blockedDays: ['2027-01-06'] }, '2027-01-06', [], NOW)).toEqual([]);
    expect(freeSlots(cfg, '2027-01-04', [], NOW)).toEqual([]);
    expect(freeSlots(cfg, '2027-03-01', [], NOW)).toEqual([]);
  });
  it('laisse le trajet avant et après un rendez-vous', () => {
    const s = freeSlots(cfg, '2027-01-06', [{ startsAt: at('2027-01-06', '11:00'), durationMinutes: 30 }], NOW);
    expect(s).toContain('10:00');
    for (const h of ['10:30', '11:00', '11:30']) expect(s).not.toContain(h);
    expect(s).toContain('12:00');
  });
  it('un jour plein est grisé', () => {
    const one = { ...cfg, weekHours: { ...cfg.weekHours, wednesday: { open: true, from: '09:00', to: '09:30' } } };
    const busy = [{ startsAt: at('2027-01-06', '09:00'), durationMinutes: 30 }];
    expect(openDays(one, busy, NOW).find(d => d.day === '2027-01-06')?.open).toBe(false);
    expect(openDays(one, [], NOW).find(d => d.day === '2027-01-06')?.open).toBe(true);
  });
  it('reste juste quand l’heure change (28 mars 2027)', () => {
    const now = new Date('2027-03-27T08:00:00Z');
    const sun = { ...cfg, weekHours: { ...cfg.weekHours, sunday: { open: true, from: '09:00', to: '10:00' } } };
    expect(freeSlots(sun, '2027-03-28', [], now)).toEqual(['09:00', '09:30']);
    expect(at('2027-03-28', '09:00').toISOString()).toBe('2027-03-28T07:00:00.000Z');
  });
});

describe('realDay et clashes', () => {
  it('refuse une date inexistante', () => {
    expect(realDay('2027-02-31')).toBeNull();
    expect(realDay('demain')).toBeNull();
    expect(realDay('2027-02-28')).toBe('2027-02-28');
  });
  it('deux rendez-vous bout à bout passent sans trajet', () => {
    const busy = [{ startsAt: at('2027-01-06', '11:00'), durationMinutes: 30 }];
    expect(clashes(at('2027-01-06', '11:30'), 30, busy, 0)).toBe(false);
    expect(clashes(at('2027-01-06', '11:30'), 30, busy, 15)).toBe(true);
  });
});
