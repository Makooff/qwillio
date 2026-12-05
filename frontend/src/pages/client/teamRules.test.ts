import { describe, it, expect, vi } from 'vitest';

vi.mock('../../services/api', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

const { canActOn } = await import('./ClientTeam');
const { auditLabel } = await import('./ClientSecurity');

describe('Équipe: même règle de rôles que le serveur', () => {
  it('personne n’agit sur le propriétaire', () => {
    expect(canActOn('owner', 'owner')).toBe(false);
    expect(canActOn('admin', 'owner')).toBe(false);
  });
  it('le propriétaire agit sur les administrateurs et les membres', () => {
    expect(canActOn('owner', 'admin')).toBe(true);
    expect(canActOn('owner', 'member')).toBe(true);
  });
  it('un administrateur agit seulement sur les membres', () => {
    expect(canActOn('admin', 'admin')).toBe(false);
    expect(canActOn('admin', 'member')).toBe(true);
  });
  it('un membre n’agit sur personne', () => {
    expect(canActOn('member', 'member')).toBe(false);
    expect(canActOn(undefined, 'member')).toBe(false);
  });
});

describe('Journal: libellés français', () => {
  it('traduit les actions connues et garde les autres', () => {
    expect(auditLabel('auth.mfa_enabled')).toBe('Double authentification activée');
    expect(auditLabel('team.member_invited')).toBe('Membre invité');
    expect(auditLabel('custom.thing')).toBe('custom.thing');
  });
});
