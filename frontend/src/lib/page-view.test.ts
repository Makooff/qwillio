import { describe, expect, it } from 'vitest';
import { countsAsView, tagOf } from './page-view';

describe('compteur de vues', () => {
  it('compte les pages du site, jamais les espaces privés', () => {
    for (const p of ['/', '/pricing', '/nl/pricing', '/fr', '/rdv', '/p/abc']) expect(countsAsView(p), p).toBe(true);
    for (const p of ['/admin', '/admin/leads', '/dashboard', '/nl/login', '/closer', '/reserver/qw_x', '/chat/x']) expect(countsAsView(p), p).toBe(false);
  });
  it('lit la campagne, et le canal d’une page personnelle seulement', () => {
    expect(tagOf('/', '?utm_source=carte')).toBe('carte');
    expect(tagOf('/p/abc', '?s=sms')).toBe('sms');
    expect(tagOf('/pricing', '?s=sms')).toBeNull();
  });
});
