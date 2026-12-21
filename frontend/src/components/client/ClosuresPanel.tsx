import { useEffect, useState } from 'react';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../ui/Toast';
import { Plus, Trash2, CalendarDays } from '../icons';
import api from '../../services/api';
import { usePortalT, type PortalKey } from '../../locales/portal';

/* Fermetures exceptionnelles et mode congé, dans le panneau « Fermetures et
   congés » de la page Réceptionniste (21/12/2026: c'était une page à part,
   loin des horaires qu'elles corrigent). Le serveur valide (dates, ordre,
   nombre) et l'agent les lit au décroché suivant.

   Les champs de date: Safari iOS donne à `input[type=date]` une largeur
   minimale INTRINSÈQUE, qui ignore `w-full` et faisait déborder la carte.
   `appearance-none` + `min-w-0` la retire; `color-scheme: dark` garde le
   sélecteur natif dans le thème. */

interface Closure { from: string; to: string; message: string | null }
interface Vacation { enabled: boolean; message: string | null; until: string | null }

const field = 'block w-full min-w-0 h-11 px-3.5 text-[14px] rounded-xl border border-white/[0.08] bg-white/[0.03] text-portal-ink placeholder:text-portal-ter focus:outline-none focus:border-white/[0.24] transition-colors';
const dateField = `${field} appearance-none [color-scheme:dark] [&::-webkit-date-and-time-value]:text-left`;
const label = 'block mb-1.5 text-[12px] font-medium text-portal-sec';
const primary = 'inline-flex items-center justify-center gap-1.5 h-11 px-5 rounded-full text-[13.5px] font-medium bg-[#F5F5F7] text-[#0B0B0D] transition-opacity active:scale-[0.97] disabled:opacity-40';

export function Switch({ checked, onChange, label: aria, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={aria}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex-shrink-0 rounded-full disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
    >
      {/* La forme des autres interrupteurs du portail (`SmsAutomationSection`):
          piste claire et pastille sombre allumé, l'inverse éteint. */}
      <span aria-hidden="true" className={`relative block h-6 w-11 rounded-full border transition-colors ${checked ? 'border-portal-ink bg-portal-ink' : 'border-portal-ter bg-white/[0.03]'}`}>
        <span className={`absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full transition-transform duration-200 ${checked ? 'translate-x-5 bg-white/[0.04]' : 'bg-portal-ter'}`} />
      </span>
    </button>
  );
}

export default function ClosuresPanel() {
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

  if (failed) return <p className="text-[13px] text-portal-sec">{t('closures.err.load')}</p>;
  if (!closures) return <div className="h-40 rounded-2xl bg-white/[0.03] animate-pulse" aria-hidden="true" />;

  return (
    <div className="space-y-6">
      <p className="text-[13px] leading-relaxed text-portal-sec">{t('closures.subtitle')}</p>

      {/* Mode congé: un interrupteur, et ses deux champs seulement quand il
          est allumé. Éteint, il n'y a rien d'autre à lire. */}
      <section className="rounded-2xl border border-white/[0.07] bg-white/[0.03]">
        <div className="flex items-center gap-4 p-4">
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-medium text-portal-ink">{t('closures.vacation')}</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-portal-sec">{t('closures.vacationHint')}</p>
          </div>
          <Switch
            checked={vacation.enabled}
            disabled={busy}
            label={t('closures.vacation')}
            onChange={v => persist({ vacation: { ...vacation, enabled: v } })}
          />
        </div>
        {vacation.enabled && (
          <div className="space-y-4 border-t border-white/[0.06] p-4">
            <div>
              <label htmlFor="vac-until" className={label}>{t('closures.until')}</label>
              <input id="vac-until" type="date" className={dateField} value={vacation.until ?? ''}
                onChange={e => setVacation(v => ({ ...v, until: e.target.value || null }))} />
            </div>
            <div>
              <label htmlFor="vac-msg" className={label}>{t('closures.message')}</label>
              <input id="vac-msg" maxLength={300} className={field} placeholder={t('closures.messagePh')}
                value={vacation.message ?? ''} onChange={e => setVacation(v => ({ ...v, message: e.target.value || null }))} />
            </div>
            <button type="button" disabled={busy} onClick={() => persist({ vacation })} className={`${primary} w-full sm:w-auto`}>
              {t('notify.save')}
            </button>
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-2 px-1 text-[12px] font-medium text-portal-sec">{t('closures.list')}</h3>
        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] overflow-hidden">
          {closures.length > 0 && (
            <ul className="divide-y divide-white/[0.05]">
              {closures.map((c, i) => (
                <li key={`${c.from}-${c.to}-${i}`} className="flex items-center gap-3 px-4 py-3">
                  <span className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl bg-white/[0.05]">
                    <CalendarDays size={15} className="text-portal-ink" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] text-portal-ink">
                      {c.from === c.to ? fmt(c.from) : t('closures.range', { from: fmt(c.from), to: fmt(c.to) })}
                    </p>
                    {c.message && <p className="truncate text-[12px] text-portal-sec">{c.message}</p>}
                  </div>
                  <button
                    type="button"
                    aria-label={t('closures.remove')}
                    disabled={busy}
                    onClick={() => persist({ closures: closures.filter((_, j) => j !== i) })}
                    className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-full text-portal-sec transition-colors active:bg-white/[0.06] sm:hover:text-portal-ink disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* L'ajout vit DANS la carte, sous la liste: on lit ce qui est prévu
              et on complète au même endroit. */}
          <div className={`space-y-4 p-4 ${closures.length > 0 ? 'border-t border-white/[0.06]' : ''}`}>
            {closures.length === 0 && <p className="text-[13px] text-portal-sec">{t('closures.empty')}</p>}
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="cl-from" className={label}>{t('closures.from')}</label>
                <input id="cl-from" type="date" className={dateField} value={draft.from}
                  onChange={e => setDraft(d => ({ ...d, from: e.target.value }))} />
              </div>
              <div className="min-w-0">
                <label htmlFor="cl-to" className={label}>{t('closures.to')}</label>
                <input id="cl-to" type="date" className={dateField} value={draft.to} min={draft.from || undefined}
                  onChange={e => setDraft(d => ({ ...d, to: e.target.value }))} />
              </div>
            </div>
            <div>
              <label htmlFor="cl-msg" className={label}>{t('closures.message')}</label>
              <input id="cl-msg" maxLength={300} className={field} placeholder={t('closures.messagePh')}
                value={draft.message ?? ''} onChange={e => setDraft(d => ({ ...d, message: e.target.value }))} />
            </div>
            <button type="button" disabled={busy || !draft.from} onClick={add} className={`${primary} w-full sm:w-auto`}>
              <Plus className="h-4 w-4" />{t('closures.add')}
            </button>
          </div>
        </div>
      </section>
      <ToastContainer toasts={toasts} remove={removeToast} />
    </div>
  );
}
