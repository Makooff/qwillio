import { describe, it, expect } from 'vitest';
import { formatEur } from '../money';

/* Intl insère des espaces insécables: on les normalise pour lire le test. */
const plain = (s: string) => s.replace(/[  ]/g, ' ');

describe('formatEur', () => {
  it('écrit les euros à la belge, symbole après le nombre, sans centimes inutiles', () => {
    expect(plain(formatEur(599))).toBe('599 €');
    expect(plain(formatEur(1290))).toBe('1 290 €');
  });
  it('garde les centimes quand ils existent, avec une virgule', () => {
    expect(plain(formatEur(0.29))).toBe('0,29 €');
    expect(plain(formatEur(99.5))).toBe('99,50 €');
  });
  it('ne contient jamais de dollar', () => {
    expect(formatEur(249)).not.toContain('$');
  });
  it('un montant illisible rend 0 € au lieu de NaN', () => {
    expect(plain(formatEur(Number.NaN))).toBe('0 €');
  });
});
