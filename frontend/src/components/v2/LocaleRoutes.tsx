import { useLayoutEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useLang } from '../../stores/langStore';
import type { PrefixedLocale } from '../../lib/locale';
import { prefixRedirectTarget } from '../../lib/locale-routing';

/**
 * `/fr/...` and `/nl/...`: the prefix decides the language of the page.
 * The store already reads the prefix at boot; this only follows it when a
 * visitor moves between prefixes inside the app.
 */
export function LocaleScope({ locale }: { locale: PrefixedLocale }) {
  const adoptLang = useLang((s) => s.adoptLang);
  useLayoutEffect(() => {
    adoptLang(locale);
  }, [locale, adoptLang]);
  return <Outlet />;
}

/**
 * Un-prefixed marketing URLs. Old links, ads and bookmarks still work: a
 * French or Dutch reader is sent to the prefixed page, an English reader is
 * served here. Nothing that existed before ends on a 404.
 */
export function LocaleGate() {
  const { pathname, search, hash } = useLocation();
  const lang = useLang((s) => s.lang);
  const target = prefixRedirectTarget(pathname, lang);
  if (target) return <Navigate to={`${target}${search}${hash}`} replace />;
  return <Outlet />;
}
