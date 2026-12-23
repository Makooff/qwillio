import type { Lang } from '../i18n';

/**
 * Locale helpers for the public site (marketing + auth).
 *
 * The V2 pages keep their copy inline, next to the markup, rather than in a
 * key table: a sentence is read with the layout it sits in. Dutch is added as
 * a third argument to that same inline mechanism, never as a second system.
 */

export const SITE_ORIGIN = 'https://qwillio.com';

/** Locales that own a URL prefix. English keeps the un-prefixed URLs. */
export const PREFIXED_LOCALES = ['fr', 'nl'] as const;
export type PrefixedLocale = (typeof PREFIXED_LOCALES)[number];

export function isPrefixedLocale(v: string | null | undefined): v is PrefixedLocale {
  return v === 'fr' || v === 'nl';
}

/** Picks the copy for `lang`. Kept generic so it also carries JSX and arrays. */
export function pick<T>(lang: Lang, fr: T, en: T, nl: T): T {
  if (lang === 'nl') return nl;
  if (lang === 'en') return en;
  return fr;
}

/** BCP 47 tag used for `<html lang>`, hreflang and `Intl`. */
export function htmlLangOf(lang: Lang): string {
  if (lang === 'nl') return 'nl-BE';
  if (lang === 'en') return 'en';
  return 'fr-BE';
}

/** Intl locale for numbers, currency and dates. */
export function intlLocaleOf(lang: Lang): string {
  if (lang === 'nl') return 'nl-BE';
  if (lang === 'en') return 'en-IE';
  return 'fr-BE';
}

/** A euro amount the way a Belgian reader of `lang` writes it. */
export function formatEuro(amount: number, lang: Lang, fractionDigits?: number): string {
  const digits = fractionDigits ?? (Number.isInteger(amount) ? 0 : 2);
  return new Intl.NumberFormat(intlLocaleOf(lang), {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
}

/** A plain number (minutes, counts) with the locale's grouping. */
export function formatNumber(n: number, lang: Lang): string {
  return new Intl.NumberFormat(intlLocaleOf(lang)).format(n);
}
