import { useState } from 'react';
import api from '../../services/api';
import { usePortalT } from '../../locales/portal';

/**
 * « Effacer les données de cet appelant » (droit à l'effacement de la personne
 * qui a appelé, pas du titulaire du compte).
 *
 * La route existait (`DELETE /my-dashboard/callers/:number`) sans aucun bouton:
 * un gérant à qui un appelant demandait d'être oublié devait nous écrire. Le
 * texte de confirmation dit ce que le serveur fait vraiment: transcriptions,
 * résumés, enregistrements et mémoire effacés, sauf une opposition (« ne me
 * rappelez plus »), dont le numéro est conservé pour pouvoir l'honorer.
 */
export interface ErasureResult {
  calls: number;
  memoryDeleted: boolean;
  optOutKept: boolean;
}

export default function CallerErasure({ number, onErased }: { number: string; onErased?: (r: ErasureResult) => void }) {
  const { t } = usePortalT();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ErasureResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const erase = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.delete(`/my-dashboard/callers/${encodeURIComponent(number)}`);
      const result: ErasureResult = {
        calls: Number(data?.calls) || 0,
        memoryDeleted: !!data?.memoryDeleted,
        optOutKept: !!data?.optOutKept,
      };
      setDone(result);
      setConfirming(false);
      onErased?.(result);
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      setError(status === 429
        ? t('erase.tooMany')
        : t('erase.failed'));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-2xl border border-portal-line bg-portal-card p-4" role="status">
        <p className="text-[13px] font-medium text-portal-ink">{t('erase.done')}</p>
        <p className="mt-1 text-[12px] leading-relaxed text-portal-sec">
          {done.calls === 1 ? t('erase.anonOne') : t('erase.anonMany', { n: done.calls })}
          {done.optOutKept ? ` ${t('erase.optOutKept')}` : ''}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-portal-line p-4">
      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="text-[12.5px] text-[#f87171] hover:text-[#fca5a5] transition-colors"
        >
          {t('erase.cta')}
        </button>
      ) : (
        <div role="alertdialog" aria-label={t('erase.cta')}>
          <p className="text-[13px] font-medium text-portal-ink">{t('erase.confirmTitle', { number })}</p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-portal-sec">
            {t('erase.confirmBody')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { void erase(); }}
              disabled={busy}
              className="rounded-full bg-[#ef4444] px-3.5 py-2 text-[12.5px] font-medium text-white disabled:opacity-50 active:scale-[0.97] transition-colors"
            >
              {busy ? t('erase.erasing') : t('erase.go')}
            </button>
            <button
              type="button"
              onClick={() => { setConfirming(false); setError(null); }}
              className="rounded-full px-3 py-2 text-[12.5px] text-portal-sec hover:text-portal-ink transition-colors"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
      {error && <p className="mt-2 text-[12px] text-[#f87171]" role="alert">{error}</p>}
    </div>
  );
}
