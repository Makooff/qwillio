import { useCallback } from 'react';
import { useLang } from '../stores/langStore';
import { pick } from '../lib/locale';

/** `tr(fr, en, nl)`: the inline copy of the current language. */
export function useTr() {
  const lang = useLang((s) => s.lang);
  return useCallback(<T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl), [lang]);
}
