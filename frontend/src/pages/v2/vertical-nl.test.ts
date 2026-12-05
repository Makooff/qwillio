import { describe, expect, it } from 'vitest';
import vertical from './Vertical.tsx?raw';
import { SECTORS_NL, OBJECTIONS_NL, INCLUDED_NL } from './vertical-nl';

/* Les secteurs vivent dans Vertical.tsx (non exportés): on les relit sur le
   source pour qu'un secteur ajouté sans version néerlandaise fasse tomber le
   test au lieu de retomber en français sans que personne le voie. */
function sectorsInSource(): Record<string, number> {
  const out: Record<string, number> = {};
  const blocks = vertical.split(/\n  (?=[a-z-]+: \{\n    slug:)/).slice(1);
  for (const block of blocks) {
    const slug = block.match(/slug: '([^']+)'/)?.[1];
    if (!slug) continue;
    out[slug] = (block.split('\n  },\n')[0].match(/titleFr:/g) ?? []).length;
  }
  return out;
}

describe('Vertical pages in Dutch', () => {
  const sectors = sectorsInSource();

  it('finds the sectors in the source', () => {
    expect(Object.keys(sectors).length).toBeGreaterThanOrEqual(10);
  });

  it('gives every sector a Dutch version with the same number of benefits', () => {
    for (const [slug, wins] of Object.entries(sectors)) {
      expect(SECTORS_NL[slug], slug).toBeDefined();
      expect(SECTORS_NL[slug].wins.length, slug).toBe(wins);
    }
  });

  it('mirrors the included list and the objections', () => {
    expect(INCLUDED_NL.length).toBe(8);
    expect(OBJECTIONS_NL.length).toBe(3);
  });

  it('uses the formal register and no em dash', () => {
    const all = JSON.stringify([SECTORS_NL, OBJECTIONS_NL, INCLUDED_NL]);
    expect(all).not.toMatch(/\b(je|jij|jouw|jullie)\b/i);
    expect(all).not.toContain('—');
  });
});
