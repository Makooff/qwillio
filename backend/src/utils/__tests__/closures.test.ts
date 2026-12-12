import { describe, it, expect } from 'vitest';
import { parseClosureRules, validateClosureBody, closureOn, isYmd } from '../closures';
import { dayWindow, nextOpenDay } from '../opening-hours';

const TZ = 'Europe/Brussels';

describe('fermetures exceptionnelles', () => {
  it('refuse une date impossible ou une plage inversée', () => {
    expect(isYmd('2026-02-31')).toBe(false);
    expect(validateClosureBody({ closures: [{ from: '2026-08-20', to: '2026-08-10' }] })).toEqual({ ok: false, error: 'range_reversed' });
    expect(validateClosureBody({ closures: [{ from: 'demain' }] })).toEqual({ ok: false, error: 'invalid_date' });
  });

  it("une plage d'un jour se lit sans date de fin", () => {
    const v = validateClosureBody({ closures: [{ from: '2026-12-24', message: 'Réveillon' }] });
    expect(v.ok && v.rules.closures[0]).toEqual({ from: '2026-12-24', to: '2026-12-24', message: 'Réveillon' });
  });

  it('ferme un mardi normalement ouvert, et le dit', () => {
    const rules = parseClosureRules({ closures: [{ from: '2026-08-11', to: '2026-08-21', message: 'Congés' }] });
    const w = dayWindow(null, '2026-08-18', TZ, rules);
    expect(w).toEqual({ open: false, closure: { message: 'Congés', until: '2026-08-21' } });
    expect(dayWindow(null, '2026-08-24', TZ, rules).open).toBe(true);
    expect(nextOpenDay(null, '2026-08-11', TZ, rules)).toBe('2026-08-24');
  });

  it('le mode congés ferme tout jusqu\'à sa date de fin', () => {
    const rules = parseClosureRules({ vacation: { enabled: true, until: '2026-07-31', message: 'Retour le 1er août' } });
    expect(closureOn(rules, '2026-07-15')?.message).toBe('Retour le 1er août');
    expect(closureOn(rules, '2026-08-03')).toBeNull();
    expect(closureOn(parseClosureRules({ vacation: { enabled: false } }), '2026-07-15')).toBeNull();
  });

  it('sans règles, rien ne change', () => {
    expect(dayWindow(null, '2026-08-18', TZ).open).toBe(true);
  });
});
