import { describe, it, expect } from 'vitest';
import {
  hreflangLinks,
  isMarketingPath,
  localizedCanonical,
  localizedPath,
  prefixRedirectTarget,
  splitLocale,
  switchLocalePath,
} from './locale-routing';
import { formatEuro, pick } from './locale';

describe('splitLocale', () => {
  it('reads the prefix and the rest', () => {
    expect(splitLocale('/nl/pricing')).toEqual({ locale: 'nl', rest: '/pricing' });
    expect(splitLocale('/fr')).toEqual({ locale: 'fr', rest: '/' });
    expect(splitLocale('/fr/')).toEqual({ locale: 'fr', rest: '/' });
    expect(splitLocale('/pricing')).toEqual({ locale: null, rest: '/pricing' });
  });

  it('does not read a word that merely starts like a locale', () => {
    expect(splitLocale('/frais')).toEqual({ locale: null, rest: '/frais' });
  });
});

describe('isMarketingPath', () => {
  it('accepts public pages, prefixed or not', () => {
    for (const p of ['/', '/pricing', '/nl/dentiste', '/fr/blog/un-article', '/ville/liege', '/fr']) {
      expect(isMarketingPath(p)).toBe(true);
    }
  });

  it('never prefixes the portal, admin, auth or the affiliate dashboard', () => {
    for (const p of ['/dashboard', '/dashboard/calls', '/admin', '/login', '/register', '/onboard', '/affiliate/dashboard']) {
      expect(isMarketingPath(p)).toBe(false);
    }
  });
});

describe('localizedPath', () => {
  it('prefixes marketing paths for fr and nl, keeps English un-prefixed', () => {
    expect(localizedPath('/pricing', 'nl')).toBe('/nl/pricing');
    expect(localizedPath('/', 'fr')).toBe('/fr');
    expect(localizedPath('/nl/pricing', 'en')).toBe('/pricing');
    expect(localizedPath('/fr/pricing', 'nl')).toBe('/nl/pricing');
  });

  it('keeps query and hash', () => {
    expect(localizedPath('/pricing?plan=pro#faq', 'nl')).toBe('/nl/pricing?plan=pro#faq');
  });

  it('leaves non-marketing paths alone', () => {
    expect(localizedPath('/dashboard', 'nl')).toBe('/dashboard');
    expect(localizedPath('/login', 'fr')).toBe('/login');
  });
});

describe('switchLocalePath (language switcher)', () => {
  it('keeps the visitor on the equivalent page', () => {
    expect(switchLocalePath('/fr/dentiste', '', '', 'nl')).toBe('/nl/dentiste');
    expect(switchLocalePath('/nl/pricing', '?x=1', '#y', 'fr')).toBe('/fr/pricing?x=1#y');
    expect(switchLocalePath('/nl', '', '', 'en')).toBe('/');
  });

  it('does not move a page that has no locale URL', () => {
    expect(switchLocalePath('/login', '', '', 'nl')).toBe('/login');
  });
});

describe('prefixRedirectTarget (old un-prefixed links)', () => {
  it('sends French and Dutch readers to the prefixed page', () => {
    expect(prefixRedirectTarget('/pricing', 'nl')).toBe('/nl/pricing');
    expect(prefixRedirectTarget('/', 'fr')).toBe('/fr');
  });

  it('serves English un-prefixed, and never redirects other pages', () => {
    expect(prefixRedirectTarget('/pricing', 'en')).toBeNull();
    expect(prefixRedirectTarget('/dashboard', 'nl')).toBeNull();
    expect(prefixRedirectTarget('/nl/pricing', 'fr')).toBeNull();
  });
});

describe('hreflangLinks', () => {
  it('lists fr-BE, nl-BE and x-default for a marketing page', () => {
    expect(hreflangLinks('/nl/pricing')).toEqual([
      { hreflang: 'fr-BE', href: 'https://qwillio.com/fr/pricing' },
      { hreflang: 'nl-BE', href: 'https://qwillio.com/nl/pricing' },
      { hreflang: 'x-default', href: 'https://qwillio.com/pricing' },
    ]);
    expect(hreflangLinks('/')[2]).toEqual({ hreflang: 'x-default', href: 'https://qwillio.com/' });
  });

  it('does not announce a Dutch version of an article or a comparison', () => {
    expect(hreflangLinks('/nl/blog/x').map((l) => l.hreflang)).toEqual(['fr-BE', 'x-default']);
    expect(hreflangLinks('/vs/sylen').map((l) => l.hreflang)).toEqual(['fr-BE', 'x-default']);
    expect(hreflangLinks('/nl/blog').map((l) => l.hreflang)).toContain('nl-BE');
    expect(localizedCanonical('/nl/blog/x', 'https://qwillio.com/blog/x')).toBe('https://qwillio.com/fr/blog/x');
  });

  it('emits nothing for pages without locale URLs', () => {
    expect(hreflangLinks('/dashboard')).toEqual([]);
  });
});

describe('localizedCanonical', () => {
  it('points a Dutch page at itself, not at the un-prefixed canonical', () => {
    expect(localizedCanonical('/nl/pricing', 'https://qwillio.com/pricing')).toBe('https://qwillio.com/nl/pricing');
  });

  it('falls back to the current URL and keeps un-prefixed pages as given', () => {
    expect(localizedCanonical('/fr/faq')).toBe('https://qwillio.com/fr/faq');
    expect(localizedCanonical('/pricing', 'https://qwillio.com/pricing')).toBe('https://qwillio.com/pricing');
  });
});

describe('locale formatting', () => {
  it('picks the copy of each language', () => {
    expect(pick('nl', 'a', 'b', 'c')).toBe('c');
    expect(pick('en', 'a', 'b', 'c')).toBe('b');
    expect(pick('fr', 'a', 'b', 'c')).toBe('a');
  });

  it('writes euros the Belgian way in both national languages', () => {
    const norm = (s: string) => s.replace(/\s/g, ' ');
    expect(norm(formatEuro(99, 'nl'))).toBe('€ 99');
    expect(norm(formatEuro(99, 'fr'))).toBe('99 €');
    expect(norm(formatEuro(0.29, 'nl'))).toBe('€ 0,29');
  });
});
