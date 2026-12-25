import { describe, expect, it } from 'vitest';

/* « Enlève les contours des champs quand ils sont sélectionnés, partout »
   (25/12/2026). `focus:border-*` et `focus:ring-*` ne servaient qu'aux champs:
   un bouton porte `focus-visible:`, qui reste permis. */
const sources = import.meta.glob('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('contour des champs au focus', () => {
  it('aucun composant ne repose un contour de focus sur un champ', () => {
    const offenders = Object.entries(sources)
      .filter(([path]) => !path.includes('.test.'))
      .filter(([, source]) => /(?<![\w-])focus(-within)?:(border|ring)-/.test(source))
      .map(([path]) => path);
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    expect(offenders).toEqual([]);
  });
});
