import { useEffect, useState } from 'react';
import { fetchLive } from '../../services/liveData';
import { usePortalT } from '../../locales/portal';

/**
 * Ce que deviennent les transferts, et pourquoi ils échouent (REL-7).
 *
 * Les compteurs existaient déjà, mais à l'échelle de la flotte, sur une route
 * de santé: utile à qui exploite la plateforme, muet pour le gérant qui
 * demande « pourquoi l'agent ne m'a pas passé l'appel ». La cause est ce qui
 * décide de la suite — « occupé » se rappelle dans dix minutes, « numéro
 * inexistant » se corrige dans les réglages, et les deux ressemblaient
 * jusqu'ici à la même absence de nouvelle.
 */

interface Funnel {
  days: number;
  attempted: number;
  completed: number;
  failed: number;
  pending: number;
  causes: Array<{ label: string; count: number }>;
}

export default function TransferFunnel() {
  const { t } = usePortalT();
  const [data, setData] = useState<Funnel | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetchLive<Funnel>('/my-dashboard/transfers?days=30')
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  // Aucun transfert tenté: il n'y a rien à raconter, et un encart vide sur une
  // page qui a chargé ressemble à une panne.
  if (failed || !data || data.attempted === 0) return null;

  const reached = Math.round((data.completed / data.attempted) * 100);

  return (
    <section className="rounded-2xl border border-portal-line bg-portal-card p-5 mb-6">
      <div className="flex items-baseline justify-between gap-3 mb-1">
        <h2 className="text-[14px] font-semibold text-portal-ink">{t('funnel.title')}</h2>
        <span className="text-[12px] text-portal-ter">{t('funnel.days', { n: data.days })}</span>
      </div>
      <p className="text-[12px] text-portal-ter mb-4 leading-relaxed">
        {t('funnel.summary', { done: data.completed, tried: data.attempted, pct: reached })}
      </p>

      <div className="flex gap-3 mb-1">
        {[
          { label: t('funnel.ok'), value: data.completed, color: '#34d399' },
          { label: t('funnel.failed'), value: data.failed, color: '#f87171' },
          { label: t('funnel.pending'), value: data.pending, color: '#8E8E99' },
        ].map(cell => (
          <div key={cell.label} className="flex-1 rounded-2xl border border-portal-line bg-portal-card px-3 py-2.5">
            <p className="text-[18px] font-semibold tabular-nums" style={{ color: cell.color }}>{cell.value}</p>
            <p className="text-[11px] text-portal-ter">{cell.label}</p>
          </div>
        ))}
      </div>

      {/* Pas d'étape « ça a sonné »: la ligne de transfert ne l'enregistre pas,
          et l'inventer rendrait le reste de l'encart suspect. La cause la
          remplace, et elle en dit plus. */}
      {data.causes.length > 0 && (
        <ul className="mt-4 pt-4 border-t border-portal-line space-y-1.5">
          {data.causes.map(c => (
            <li key={c.label} className="flex items-baseline justify-between gap-3 text-[12px]">
              <span className="text-portal-sec">{c.label}</span>
              <span className="tabular-nums text-portal-ter">{c.count}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
