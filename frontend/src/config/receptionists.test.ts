import { describe, expect, it } from 'vitest';
import { DEFAULT_RECEPTIONIST, RECEPTIONISTS, RECEPTIONIST_NAME_EXAMPLES, receptionistName } from './receptionists';

describe('les réceptionnistes vendues sur le site', () => {
  it('en compte dix, aux identifiants uniques', () => {
    expect(RECEPTIONISTS).toHaveLength(10);
    expect(new Set(RECEPTIONISTS.map(r => r.id)).size).toBe(10);
  });

  it("ne connaît ni Ashley ni Sophie, qui n'ont jamais été vendues", () => {
    const names = RECEPTIONISTS.map(r => r.name);
    expect(names).not.toContain('Ashley');
    expect(names).not.toContain('Sophie');
    expect(RECEPTIONIST_NAME_EXAMPLES).not.toMatch(/Ashley|Sophie/);
  });

  it('nomme un personnage par son identifiant, et retombe sur le premier sinon', () => {
    expect(receptionistName('theo')).toBe('Théo');
    expect(receptionistName('inconnu')).toBe(DEFAULT_RECEPTIONIST.name);
    expect(receptionistName(undefined)).toBe('Marie');
  });
});
