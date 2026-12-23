import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useLang } from '../stores/langStore';

/**
 * La langue de la page, pour `<html lang>` (WCAG 3.1.1).
 *
 * `index.html` pose `lang="fr"` en dur: un lecteur d'écran lisait donc une page
 * anglaise, ou néerlandaise, avec la prononciation française. Le préfixe d'URL
 * l'emporte (`/nl`, `/fr`, `/en`), parce qu'une page publiée sous `/nl` est en
 * néerlandais quel que soit le choix mémorisé; sinon c'est la langue du site.
 */
export function documentLangFor(pathname: string, lang: string): string {
  const prefix = /^\/(nl|fr|en)(?:\/|$)/.exec(pathname)?.[1];
  if (prefix) return prefix;
  return lang === 'nl' || lang === 'en' ? lang : 'fr';
}

export function useDocumentLang(): void {
  const { pathname } = useLocation();
  const lang = useLang(s => s.lang) as string;
  useEffect(() => {
    document.documentElement.lang = documentLangFor(pathname, lang);
  }, [pathname, lang]);
}
