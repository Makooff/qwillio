import { describe, it, expect } from 'vitest';
import sitemap from '../../public/sitemap.xml?raw';
import { SITEMAP_PATHS, hreflangLinks, localizedPath } from './locale-routing';

const ORIGIN = 'https://qwillio.com';

describe('sitemap.xml', () => {
  it('lists every marketing page in French and in Dutch, with its alternates', () => {
    for (const path of SITEMAP_PATHS) {
      for (const lang of ['fr', 'nl'] as const) {
        expect(sitemap).toContain(`<loc>${ORIGIN}${localizedPath(path, lang)}</loc>`);
      }
      for (const alt of hreflangLinks(path)) {
        expect(sitemap).toContain(`hreflang="${alt.hreflang}" href="${alt.href}"`);
      }
    }
  });

  it('no longer lists the unrouted /agent page', () => {
    expect(sitemap).not.toContain(`<loc>${ORIGIN}/agent</loc>`);
  });
});
