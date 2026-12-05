import { useState } from 'react';
import api from '../../services/api';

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
        ? 'Trop de demandes en une minute. Réessayez dans un instant.'
        : "L'effacement n'a pas abouti et rien n'a été supprimé à moitié: réessayez dans un instant.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-4" role="status">
        <p className="text-[13px] font-medium text-[#F5F5F7]">Données de l'appelant effacées</p>
        <p className="mt-1 text-[12px] leading-relaxed text-[#A1A1A8]">
          {done.calls} appel{done.calls > 1 ? 's' : ''} anonymisé{done.calls > 1 ? 's' : ''}.
          {done.optOutKept
            ? ' Son opposition aux rappels est conservée (numéro seul), pour continuer à la respecter.'
            : ''}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-white/[0.07] p-4">
      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="text-[12.5px] text-[#f87171] hover:text-[#fca5a5] transition-colors"
        >
          Effacer les données de cet appelant
        </button>
      ) : (
        <div role="alertdialog" aria-label="Effacer les données de cet appelant">
          <p className="text-[13px] font-medium text-[#F5F5F7]">Effacer les données de {number} ?</p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[#A1A1A8]">
            Les transcriptions, résumés, enregistrements et ce que votre réceptionniste a retenu de cette
            personne seront effacés pour tous ses appels. C'est définitif. Si elle a demandé à ne plus être
            rappelée, son numéro reste sur la liste d'opposition, sans rien d'autre, pour que cette demande
            continue d'être respectée.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { void erase(); }}
              disabled={busy}
              className="rounded-lg bg-[#ef4444] px-3.5 py-2 text-[12.5px] font-medium text-white disabled:opacity-50 active:scale-[0.97] transition-colors"
            >
              {busy ? 'Effacement…' : 'Effacer définitivement'}
            </button>
            <button
              type="button"
              onClick={() => { setConfirming(false); setError(null); }}
              className="rounded-lg px-3 py-2 text-[12.5px] text-[#A1A1A8] hover:text-[#F5F5F7] transition-colors"
            >
              Annuler
            </button>
          </div>
        </div>
      )}
      {error && <p className="mt-2 text-[12px] text-[#f87171]" role="alert">{error}</p>}
    </div>
  );
}
