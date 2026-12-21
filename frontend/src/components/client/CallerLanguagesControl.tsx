import { useEffect, useState } from 'react';
import api from '../../services/api';
import { invalidateLive } from '../../services/liveData';
import { usePortalT, type PortalKey } from '../../locales/portal';

/**
 * Langues que la réceptionniste parle sur UNE ligne : la langue de l'agent
 * (toujours cochée, c'est celle de l'accueil) plus celles que l'appelant
 * peut obtenir. Le réglage vit dans `vapiConfig`, que le PUT FUSIONNE
 * (6sexies) : on n'envoie donc que ces deux clés, jamais le reste.
 * Le changement automatique n'a de sens qu'avec deux langues au moins ;
 * le backend applique la même règle (`callerLanguageSettings`).
 */

export type CallerLang = 'fr' | 'nl' | 'en';
const ALL: CallerLang[] = ['fr', 'nl', 'en'];
const LABEL: Record<CallerLang, PortalKey> = { fr: 'lang.fr', nl: 'lang.nl', en: 'lang.en' };

export function normaliseLangs(primary: string, raw: unknown): CallerLang[] {
  const p = (ALL as string[]).includes(primary) ? (primary as CallerLang) : 'fr';
  const chosen = Array.isArray(raw) ? raw.filter((l): l is CallerLang => (ALL as unknown[]).includes(l)) : [];
  return ALL.filter((l) => l === p || chosen.includes(l));
}

interface Props {
  primary: string;
  initialLanguages: unknown;
  initialAuto: unknown;
}

export default function CallerLanguagesControl({ primary, initialLanguages, initialAuto }: Props) {
  const { t } = usePortalT();
  const [langs, setLangs] = useState<CallerLang[]>(() => normaliseLangs(primary, initialLanguages));
  const [auto, setAuto] = useState(initialAuto === true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'saved' | 'failed' | null>(null);

  useEffect(() => { setLangs((cur) => normaliseLangs(primary, cur)); }, [primary]);
  useEffect(() => { setLangs(normaliseLangs(primary, initialLanguages)); }, [initialLanguages]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAuto(initialAuto === true); }, [initialAuto]);

  const canAuto = langs.length >= 2;

  const save = async (nextLangs: CallerLang[], nextAuto: boolean) => {
    const prev = { langs, auto };
    setLangs(nextLangs);
    setAuto(nextAuto);
    setBusy(true);
    setStatus(null);
    try {
      await api.put('/my-dashboard/settings', {
        vapiConfig: { callerLanguages: nextLangs, autoLanguage: nextAuto && nextLangs.length >= 2 },
      });
      invalidateLive('/my-dashboard/');
      setStatus('saved');
    } catch {
      setLangs(prev.langs);
      setAuto(prev.auto);
      setStatus('failed');
    } finally {
      setBusy(false);
    }
  };

  const toggleLang = (l: CallerLang) => {
    if (l === primary) return;
    const next = langs.includes(l) ? langs.filter((x) => x !== l) : ALL.filter((x) => x === l || langs.includes(x));
    void save(next, next.length >= 2 ? auto : false);
  };

  return (
    <div className="mt-4 rounded-xl border border-portal-line p-3.5">
      <p className="text-[11px] font-medium text-portal-ter">{t('as.callerLangs')}</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={t('as.callerLangs')}>
        {ALL.map((l) => {
          const isPrimary = l === primary;
          const checked = langs.includes(l);
          return (
            <label
              key={l}
              className={`flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-[13px] text-portal-ink ${checked ? 'border-portal-focus' : 'border-portal-line'} ${isPrimary || busy ? 'opacity-70' : 'cursor-pointer'}`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={isPrimary || busy}
                onChange={() => toggleLang(l)}
                className="h-4 w-4 accent-[#F5F5F7]"
              />
              <span>{t(LABEL[l])}</span>
              {isPrimary && <span className="text-[11px] text-portal-ter">({t('as.callerLangsPrimary')})</span>}
            </label>
          );
        })}
      </div>
      <p className="mt-1 text-[11px] text-portal-ter">{t('as.callerLangsHint')}</p>

      <div className="mt-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-[13px] text-portal-ink">{t('as.autoLang')}</p>
          <p className="text-[11px] text-portal-ter">{t('as.autoLangHint')}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-label={t('as.autoLang')}
          aria-checked={auto && canAuto}
          disabled={!canAuto || busy}
          onClick={() => void save(langs, !auto)}
          className="flex h-11 w-12 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span aria-hidden="true" className={`relative h-6 w-11 rounded-full border ${auto && canAuto ? 'border-portal-ink bg-portal-ink' : 'border-portal-ter bg-portal-card'}`}>
            <span className={`absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full ${auto && canAuto ? 'translate-x-5 bg-portal-field' : 'bg-portal-ter'}`} />
          </span>
        </button>
      </div>
      <p aria-live="polite" className="mt-1 text-[11px] text-portal-sec">
        {busy ? t('as.saving') : status === 'saved' ? t('as.callerLangsSaved') : status === 'failed' ? t('as.callerLangsFailed') : ''}
      </p>
    </div>
  );
}
