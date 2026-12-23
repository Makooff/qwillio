import { describe, it, expect } from 'vitest';

/* Décision du 18/12/2026 : une phrase garde une seule fonte. Le mot en serif
   italique glissé dans les titres (« Votre agenda se remplit pendant
   l'appel ») est retiré de tout le site, et ne doit pas revenir. */
const sources = import.meta.glob(['../../**/*.{tsx,ts,css}', '!../../**/*.test.*'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('une seule fonte par phrase', () => {
  it('lit bien les sources', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
  });

  it("n'utilise plus SerifWord ni la classe q2-serif-word", () => {
    const offenders = Object.entries(sources)
      .filter(([, src]) => /\bSerifWord\b|q2-serif-word/.test(src))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });
});
