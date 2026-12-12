import { describe, it, expect } from 'vitest';
import { renderWeeklySummary, unsubscribeToken, verifyUnsubscribeToken } from '../weekly-summary.service';

const n = { calls: 12, leads: 4, bookings: 3, unanswered: 2, minutesUsed: 250, minutesIncluded: 500 };

describe('récapitulatif hebdomadaire', () => {
  it('dit les chiffres comptés, dans les trois langues, sans valeur inventée', () => {
    for (const lang of ['fr', 'nl', 'en'] as const) {
      const { subject, html } = renderWeeklySummary({ lang, businessName: 'Cabinet Dupont', n, portalUrl: 'https://x/dashboard', optOutUrl: 'https://x/unsub' });
      expect(subject).toContain('12');
      expect(html).toContain('250');
      expect(html).toContain('500');
      expect(html).toContain('https://x/unsub');
      expect(html).not.toMatch(/€|pipeline/i);
      expect(subject).not.toMatch(/—|[\u{1F300}-\u{1FAFF}]/u);
    }
    expect(renderWeeklySummary({ lang: 'nl', businessName: 'B', n, portalUrl: 'u', optOutUrl: null }).subject).toContain('Uw week');
  });

  it('le jeton de désinscription est lié au client et au membre', () => {
    const t = unsubscribeToken('c1', 'u1');
    expect(verifyUnsubscribeToken('c1', 'u1', t)).toBe(true);
    expect(verifyUnsubscribeToken('c1', 'u2', t)).toBe(false);
    expect(verifyUnsubscribeToken('c1', 'u1', 'x')).toBe(false);
  });
});
