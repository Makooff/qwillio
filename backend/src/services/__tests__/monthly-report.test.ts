import { describe, it, expect, vi } from 'vitest';

vi.mock('../../config/database', () => ({ prisma: {} }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../config/env', () => ({ env: { API_BASE_URL: 'https://api.example.be', JWT_SECRET: 's', FRONTEND_URL: 'https://qwillio.com' } }));
vi.mock('../email.service', () => ({ emailService: {} }));
vi.mock('../notification-center.service', () => ({ notificationCenter: {}, inboxUsers: () => [] }));

import { isAfterHours, monthLabel, previousMonth, renderMonthlyReport, type MonthlyNumbers } from '../monthly-report.service';

const TZ = 'Europe/Brussels';
const n: MonthlyNumbers = {
  calls: 120, previousCalls: 100, afterHoursCalls: 31, bookings: 42, leads: 9,
  remindersConfirmed: 25, recalls: 0, slotOffers: 3, followUps: 0, reviewsClicked: 4,
};

describe('bilan du mois', () => {
  it('raconte le mois précédent', () => {
    const { start, end, prevStart } = previousMonth(new Date('2026-12-01T08:00:00Z'));
    expect(start.toISOString()).toBe('2026-11-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(prevStart.toISOString()).toBe('2026-10-01T00:00:00.000Z');
    expect(previousMonth(new Date('2027-01-01T08:00:00Z')).start.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(monthLabel(start, 'fr')).toBe('novembre 2026');
  });

  it("compte hors horaires : le soir, et un jour fermé (horaires par défaut : week-end fermé)", () => {
    expect(isAfterHours(new Date('2026-12-14T10:00:00Z'), null, TZ)).toBe(false); // lundi 11 h
    expect(isAfterHours(new Date('2026-12-14T18:30:00Z'), null, TZ)).toBe(true); // lundi 19 h 30
    expect(isAfterHours(new Date('2026-12-13T10:00:00Z'), null, TZ)).toBe(true); // dimanche
    expect(isAfterHours(new Date('2026-12-13T10:00:00Z'), { sunday: { open: true, from: '09:00', to: '12:00' } }, TZ)).toBe(false);
  });

  it("dit les chiffres comptés et tait une automatisation qui n'a rien fait", () => {
    const { subject, html } = renderMonthlyReport({ lang: 'fr', businessName: 'Salon Ann', month: 'novembre 2026', n, portalUrl: 'https://x', optOutUrl: null });
    expect(subject).toBe('novembre 2026 : 120 appels décrochés, 42 rendez-vous');
    expect(html).toContain('+20 %');
    expect(html).toContain('<strong>31</strong>');
    expect(html).toContain('Créneaux libérés proposés');
    expect(html).not.toContain('relancés pour revenir');
  });

  it('existe en néerlandais', () => {
    expect(renderMonthlyReport({ lang: 'nl', businessName: 'X', month: 'november 2026', n, portalUrl: 'https://x', optOutUrl: null }).html)
      .toContain('buiten uw openingsuren');
  });
});
