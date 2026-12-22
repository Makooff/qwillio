import type { Lang } from '../i18n';
import { PREFIXED_LOCALES, SITE_ORIGIN, isPrefixedLocale, type PrefixedLocale } from './locale';

/**
 * Locale URLs for the public site.
 *
 * Only marketing pages carry a `/fr` or `/nl` prefix. The client portal
 * (`/dashboard`), admin, closer, onboarding and the sign-in funnel keep their
 * URLs: they are behind an account and have nothing to index.
 */

/** First path segment of every public marketing route (empty = home). */
const MARKETING_ROOTS = new Set([
  '',
  'pricing',
  'about',
  'how-it-works',
  'press',
  'changelog',
  'contact',
  'faq',
  'sla',
  'securite',
  'security',
  'dpa',
  'mentions-legales',
  'cookies',
  'sous-traitants',
  'accessibilite',
  'divulgation-responsable',
  'transparence-ia',
  'confiance',
  'trust',
  'privacy',
  'terms',
  'gdpr',
  'blog',
  'vs',
  'affiliate',
  'receptionist',
  'ville',
  'partenaires-fiduciaires',
  'plombier',
  'dentiste',
  'notaire',
  'garagiste',
  'kine',
  'avocat',
  'restaurant',
  'immobilier',
  'coiffeur',
  'fiduciaire',
]);

/** Marketing paths that are not public pages even though their root is. */
const NOT_MARKETING = new Set(['/affiliate/dashboard']);

/** Marketing pages listed in the sitemap, in every language they are written in. */
export const SITEMAP_PATHS = [
  '/',
  '/pricing',
  '/receptionist',
  '/about',
  '/how-it-works',
  '/press',
  '/changelog',
  '/contact',
  '/faq',
  '/sla',
  '/securite',
  '/dpa',
  '/mentions-legales',
  '/confiance',
  '/cookies',
  '/sous-traitants',
  '/accessibilite',
  '/divulgation-responsable',
  '/transparence-ia',
  '/privacy',
  '/terms',
  '/gdpr',
  '/blog',
  '/affiliate',
  '/partenaires-fiduciaires',
  '/plombier',
  '/dentiste',
  '/notaire',
  '/garagiste',
  '/kine',
  '/avocat',
  '/restaurant',
  '/immobilier',
  '/coiffeur',
  '/fiduciaire',
  '/ville/bruxelles',
  '/ville/namur',
  '/ville/liege',
  '/ville/anvers',
] as const;

function normalise(path: string): string {
  if (!path) return '/';
  const withSlash = path.startsWith('/') ? path : `/${path}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : withSlash;
}

/** Splits `/nl/pricing` into `{ locale: 'nl', rest: '/pricing' }`. */
export function splitLocale(pathname: string): { locale: PrefixedLocale | null; rest: string } {
  const path = normalise(pathname);
  const seg = path.split('/')[1] ?? '';
  if (isPrefixedLocale(seg)) {
    const rest = path.slice(seg.length + 1);
    return { locale: seg, rest: normalise(rest) };
  }
  return { locale: null, rest: path };
}

/** True when the un-prefixed path is a public marketing page. */
export function isMarketingPath(pathname: string): boolean {
  const { rest } = splitLocale(pathname);
  if (NOT_MARKETING.has(rest)) return false;
  return MARKETING_ROOTS.has(rest.split('/')[1] ?? '');
}

/**
 * The URL of `pathname` in `lang`. Marketing paths get the locale prefix
 * (English stays un-prefixed); every other path is returned unchanged.
 */
export function localizedPath(pathname: string, lang: Lang): string {
  const [pathOnly, suffix = ''] = splitSuffix(pathname);
  if (!isMarketingPath(pathOnly)) return pathname;
  const { rest } = splitLocale(pathOnly);
  if (!isPrefixedLocale(lang)) return rest + suffix;
  return (rest === '/' ? `/${lang}` : `/${lang}${rest}`) + suffix;
}

/** Keeps `?query` and `#hash` apart from the path while it is rewritten. */
function splitSuffix(href: string): [string, string] {
  const i = href.search(/[?#]/);
  return i === -1 ? [href, ''] : [href.slice(0, i), href.slice(i)];
}

/** The equivalent page in `target`, for the language switcher. */
export function switchLocalePath(pathname: string, search: string, hash: string, target: Lang): string {
  return localizedPath(pathname, target) + (search || '') + (hash || '');
}

/**
 * Where an un-prefixed marketing URL should go for a visitor whose language
 * is `lang`. `null` means: serve it here (English, or not a marketing page).
 */
export function prefixRedirectTarget(pathname: string, lang: Lang): string | null {
  if (!isPrefixedLocale(lang)) return null;
  const { locale } = splitLocale(pathname);
  if (locale || !isMarketingPath(pathname)) return null;
  return localizedPath(pathname, lang);
}

export interface HreflangLink {
  hreflang: 'fr-BE' | 'nl-BE' | 'x-default';
  href: string;
}

/**
 * Pages whose copy is not written in Dutch yet. Take a page out of this list
 * the day it is translated, and add its `/nl` URL to the sitemap.
 */
const NOT_IN_DUTCH = new Set(['/receptionist', '/affiliate', '/partenaires-fiduciaires']);

/**
 * Those pages, and every article and comparison, show the French text under
 * `/nl`. That URL is neither announced as Dutch nor indexed on its own: its
 * canonical is the French page.
 */
export function hasDutchVersion(pathname: string): boolean {
  const { rest } = splitLocale(pathname);
  return !NOT_IN_DUTCH.has(rest) && !/^\/(blog|vs)\/./.test(rest);
}

/** hreflang alternates for a marketing page, or `[]` for any other page. */
export function hreflangLinks(pathname: string, origin: string = SITE_ORIGIN): HreflangLink[] {
  if (!isMarketingPath(pathname)) return [];
  const { rest } = splitLocale(pathname);
  return [
    ...PREFIXED_LOCALES.filter((l) => l !== 'nl' || hasDutchVersion(rest)).map((l) => ({
      hreflang: (l === 'fr' ? 'fr-BE' : 'nl-BE') as HreflangLink['hreflang'],
      href: origin + localizedPath(rest, l),
    })),
    { hreflang: 'x-default' as const, href: origin + rest },
  ];
}

/**
 * Canonical URL for the page being viewed. A canonical passed by a page is
 * written un-prefixed; on `/nl/...` it must point at the Dutch page, or Google
 * would fold the Dutch page into the French one.
 */
export function localizedCanonical(currentPath: string, canonical?: string, origin: string = SITE_ORIGIN): string {
  const { locale } = splitLocale(currentPath);
  if (!canonical) return origin + normalise(currentPath);
  if (!locale || !canonical.startsWith(origin)) return canonical;
  const path = canonical.slice(origin.length) || '/';
  if (splitLocale(path).locale) return canonical;
  return origin + localizedPath(path, locale === 'nl' && !hasDutchVersion(path) ? 'fr' : locale);
}
