import { describe, it, expect } from 'vitest';
import sitemap from '../../public/sitemap.xml?raw';
import { ARTICLE_PATHS, PRERENDER_PATHS } from './public-paths';
import { SITEMAP_PATHS, hasDutchVersion, hreflangLinks, localizedPath } from './locale-routing';

const ORIGIN = 'https://qwillio.com';

describe('sitemap.xml', () => {
  it('lists every marketing page in the languages it is written in, with its alternates', () => {
    for (const path of SITEMAP_PATHS) {
      expect(sitemap).toContain(`<loc>${ORIGIN}${localizedPath(path, 'fr')}</loc>`);
      const dutch = `<loc>${ORIGIN}${localizedPath(path, 'nl')}</loc>`;
      if (hasDutchVersion(path)) expect(sitemap).toContain(dutch);
      else expect(sitemap).not.toContain(dutch);
      for (const alt of hreflangLinks(path)) {
        expect(sitemap).toContain(`hreflang="${alt.hreflang}" href="${alt.href}"`);
      }
    }
  });

  it('lists every article and comparison in French and English, never as Dutch', () => {
    for (const path of ARTICLE_PATHS) {
      expect(sitemap).toContain(`<loc>${ORIGIN}${path}</loc>`);
      expect(sitemap).toContain(`<loc>${ORIGIN}/fr${path}</loc>`);
      expect(sitemap).not.toContain(`${ORIGIN}/nl${path}`);
    }
  });

  it('only lists pages that are written as HTML at build time', () => {
    const locs = [...sitemap.matchAll(/<loc>https:\/\/qwillio\.com([^<]*)<\/loc>/g)].map((m) => m[1]);
    expect(locs.filter((l) => !PRERENDER_PATHS.includes(l))).toEqual([]);
    expect(new Set(locs).size).toBe(locs.length);
  });

  it('no longer lists the unrouted /agent page', () => {
    expect(sitemap).not.toContain(`<loc>${ORIGIN}/agent</loc>`);
  });
});
