import { useEffect, useState } from 'react';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';
import { Plus, Trash2 } from '../../components/icons';
import api from '../../services/api';
import { usePortalT, type PortalKey } from '../../locales/portal';

/* Fermetures exceptionnelles et mode congé. Le serveur valide (dates, ordre,
   nombre) et l'agent les lit au décroché suivant: profil d'appel et
   `dayWindow` (utils/opening-hours.ts). */

interface Closure { from: string; to: string; message: string | null }
interface Vacation { enabled: boolean; message: string | null; until: string | null }

const C = { panel: 'rgba(255,255,255,0.03)', border: 'rgba(255,255,255,0.07)', text: '#F5F5F7', textSec: '#A1A1A8', textTer: '#6B6B75' };
const inputCls = 'w-full px-3.5 py-2.5 text-[13px] rounded-xl border bg-q2-carbon text-[#F5F5F7] placeholder-[#6B6B75] focus:outline-none transition-colors';
const btn = 'px-4 h-9 text-[12.5px] font-medium rounded-full transition-opacity disabled:opacity-40 active:scale-[0.97] inline-flex items-center gap-1.5';

export default function ClientClosures() {
  const { t, date } = usePortalT();
  const { toasts, add: addToast, remove: removeToast } = useToast();
  const [closures, setClosures] = useState<Closure[] | null>(null);
  const [vacation, setVacation] = useState<Vacation>({ enabled: false, message: null, until: null });
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Closure>({ from: '', to: '', message: '' });

  useEffect(() => {
    api.get('/my-dashboard/closures')
      .then(({ data }) => { setClosures(data.closures ?? []); setVacation(data.vacation); })
      .catch(() => setFailed(true));
  }, []);

  const persist = async (body: { closures?: Closure[]; vacation?: Vacation }) => {
    setBusy(true);
    try {
      const { data } = await api.put('/my-dashboard/closures', body);
      setClosures(data.closures ?? []);
      setVacation(data.vacation);
      addToast(t('closures.saved'), 'success');
      return true;
    } catch (err: any) {
      const code = err?.response?.data?.error;
      const key = ['range_reversed', 'invalid_date', 'too_many'].includes(code) ? `closures.err.${code}` : 'closures.err.save';
      addToast(t(key as PortalKey), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    if (!draft.from || !closures) return;
    const next = [...closures, { from: draft.from, to: draft.to || draft.from, message: draft.message?.trim() || null }];
    if (await persist({ closures: next })) setDraft({ from: '', to: '', message: '' });
  };

  const fmt = (ymd: string) => date(`${ymd}T12:00:00`, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="max-w-[760px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight" style={{ color: C.text }}>{t('closures.title')}</h1>
        <p className="text-[13px] mt-1" style={{ color: C.textSec }}>{t('closures.subtitle')}</p>
      </div>
      {failed && <p className="text-[12.5px]" style={{ color: C.textTer }}>{t('closures.err.load')}</p>}
      {closures && (
        <>
          <section className="rounded-2xl border p-5 space-y-4" style={{ background: C.panel, borderColor: C.border }}>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={vacation.enabled}
                disabled={busy}
                onChange={e => persist({ vacation: { ...vacation, enabled: e.target.checked } })}
                className="mt-0.5 h-4 w-4 accent-[#7A5FFF]"
              />
              <span>
                <span className="block text-[13px] font-medium" style={{ color: C.text }}>{t('closures.vacation')}</span>
                <span className="block text-[12px] mt-0.5" style={{ color: C.textTer }}>{t('closures.vacationHint')}</span>
              </span>
            </label>
            <div className="grid sm:grid-cols-[180px_1fr] gap-3">
              <div className="space-y-1.5">
                <label htmlFor="vac-until" className="text-[12px]" style={{ color: C.textSec }}>{t('closures.until')}</label>
                <input id="vac-until" type="date" className={inputCls} style={{ borderColor: C.border }} value={vacation.until ?? ''} onChange={e => setVacation(v => ({ ...v, until: e.target.value || null }))} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="vac-msg" className="text-[12px]" style={{ color: C.textSec }}>{t('closures.message')}</label>
                <input id="vac-msg" maxLength={300} className={inputCls} style={{ borderColor: C.border }} placeholder={t('closures.messagePh')} value={vacation.message ?? ''} onChange={e => setVacation(v => ({ ...v, message: e.target.value || null }))} />
              </div>
            </div>
            <button type="button" disabled={busy} onClick={() => persist({ vacation })} className={btn} style={{ background: C.text, color: '#0B0B0D' }}>{t('notify.save')}</button>
          </section>

          <section className="space-y-3">
            <h2 className="text-[12px] font-medium px-1" style={{ color: C.textSec }}>{t('closures.list')}</h2>
            <div className="rounded-2xl border overflow-hidden" style={{ background: C.panel, borderColor: C.border }}>
              {closures.length === 0 && <p className="px-5 py-4 text-[12.5px]" style={{ color: C.textTer }}>{t('closures.empty')}</p>}
              <ul>
                {closures.map((c, i) => (
                  <li key={`${c.from}-${c.to}-${i}`} className="flex items-center gap-3 px-5 py-3.5 border-t first:border-t-0" style={{ borderColor: C.border }}>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px]" style={{ color: C.text }}>
                        {c.from === c.to ? fmt(c.from) : t('closures.range', { from: fmt(c.from), to: fmt(c.to) })}
                      </p>
                      {c.message && <p className="text-[12px] truncate" style={{ color: C.textTer }}>{c.message}</p>}
                    </div>
                    <button
                      type="button"
                      aria-label={t('closures.remove')}
                      disabled={busy}
                      onClick={() => persist({ closures: closures.filter((_, j) => j !== i) })}
                      className="h-8 w-8 inline-flex items-center justify-center rounded-full border transition-colors hover:bg-white/[0.04] disabled:opacity-40"
                      style={{ borderColor: C.border, color: C.textSec }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid sm:grid-cols-[160px_160px_1fr_auto] gap-3 items-end">
              <div className="space-y-1.5">
                <label htmlFor="cl-from" className="text-[12px]" style={{ color: C.textSec }}>{t('closures.from')}</label>
                <input id="cl-from" type="date" className={inputCls} style={{ borderColor: C.border }} value={draft.from} onChange={e => setDraft(d => ({ ...d, from: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="cl-to" className="text-[12px]" style={{ color: C.textSec }}>{t('closures.to')}</label>
                <input id="cl-to" type="date" className={inputCls} style={{ borderColor: C.border }} value={draft.to} min={draft.from || undefined} onChange={e => setDraft(d => ({ ...d, to: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="cl-msg" className="text-[12px]" style={{ color: C.textSec }}>{t('closures.message')}</label>
                <input id="cl-msg" maxLength={300} className={inputCls} style={{ borderColor: C.border }} placeholder={t('closures.messagePh')} value={draft.message ?? ''} onChange={e => setDraft(d => ({ ...d, message: e.target.value }))} />
              </div>
              <button type="button" disabled={busy || !draft.from} onClick={add} className={btn} style={{ background: C.text, color: '#0B0B0D' }}>
                <Plus className="w-4 h-4" />{t('closures.add')}
              </button>
            </div>
          </section>
        </>
      )}
      <ToastContainer toasts={toasts} remove={removeToast} />
    </div>
  );
}
