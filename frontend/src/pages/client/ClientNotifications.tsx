import { useEffect, useState } from 'react';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';
import api from '../../services/api';
import { usePortalT, type PortalKey } from '../../locales/portal';
import { useAuthStore } from '../../stores/authStore';
import AlertSettings from '../../components/client/settings/AlertSettings';

/* Préférences de notification PAR MEMBRE: chaque ligne de la matrice est un
   événement, chaque colonne un canal. Le serveur fait la même lecture pour
   décider qui reçoit quoi (notification-center.service). */

export const EVENTS = ['lead', 'booking', 'cancellation', 'callbackPromise', 'call', 'quota80', 'quota100', 'weeklySummary', 'monthlyReport', 'attendanceRecap'] as const;
export const EMAIL_ONLY = new Set<string>(['weeklySummary', 'monthlyReport', 'quota80', 'quota100']);
type Channel = { email: boolean; sms: boolean };
type Prefs = Record<string, Channel>;

const C = { panel: 'rgba(255,255,255,0.03)', border: 'rgba(255,255,255,0.07)', text: '#F5F5F7', textSec: '#A1A1A8', textTer: '#6B6B75' };

function Box({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={e => onChange(e.target.checked)}
      className="h-4 w-4 accent-[#7A5FFF] disabled:opacity-30"
    />
  );
}

export default function ClientNotifications() {
  const { t } = usePortalT();
  const user = useAuthStore((st) => st.user);
  const canManage = ((user as unknown as Record<string, unknown> | null)?.memberRole as string | undefined) !== 'member';
  const { toasts, add: addToast, remove: removeToast } = useToast();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [smsPhone, setSmsPhone] = useState('');
  const [defaultPhone, setDefaultPhone] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/my-dashboard/notification-prefs')
      .then(({ data }) => { setPrefs(data.prefs); setSmsPhone(data.smsPhone ?? ''); setDefaultPhone(data.defaultPhone ?? null); })
      .catch(() => setFailed(true));
  }, []);

  const set = (ev: string, ch: keyof Channel, v: boolean) =>
    setPrefs(p => (p ? { ...p, [ev]: { ...p[ev], [ch]: v } } : p));

  const save = async () => {
    if (!prefs) return;
    setBusy(true);
    try {
      const { data } = await api.put('/my-dashboard/notification-prefs', { prefs, smsPhone });
      setPrefs(data.prefs);
      setSmsPhone(data.smsPhone ?? '');
      addToast(t('notify.saved'), 'success');
    } catch (err: any) {
      addToast(t(err?.response?.data?.error === 'invalid_phone' ? 'notify.err.phone' : 'notify.err.save'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-[760px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight" style={{ color: C.text }}>{t('notify.title')}</h1>
        <p className="text-[13px] mt-1" style={{ color: C.textSec }}>{t('notify.subtitle')}</p>
      </div>
      {/* Toutes les notifications au même endroit: d'abord comment le commerce
          est prévenu (canal, urgence), puis qui reçoit quoi, événement par événement. */}
      <section>
        <h2 className="text-[12px] font-medium mb-3 px-1" style={{ color: C.textSec }}>{t('notify.section.alerts')}</h2>
        <div className="rounded-2xl border overflow-hidden" style={{ background: C.panel, borderColor: C.border }}>
          <AlertSettings canManage={canManage} />
        </div>
      </section>
      <h2 className="text-[12px] font-medium -mb-3 px-1" style={{ color: C.textSec }}>{t('notify.section.events')}</h2>
      {failed && <p className="text-[12.5px]" style={{ color: C.textTer }}>{t('notify.err.load')}</p>}
      {prefs && (
        <>
          <div className="rounded-2xl border overflow-hidden" style={{ background: C.panel, borderColor: C.border }}>
            <table className="w-full text-[13px]">
              <thead>
                <tr style={{ color: C.textTer }} className="text-[12px]">
                  <th className="text-left font-medium px-5 py-3">{t('notify.col.event')}</th>
                  <th className="font-medium px-3 py-3 w-20">{t('notify.col.email')}</th>
                  <th className="font-medium px-3 py-3 w-20">{t('notify.col.sms')}</th>
                </tr>
              </thead>
              <tbody>
                {EVENTS.map(ev => {
                  const label = t(`notify.ev.${ev}` as PortalKey);
                  const c = prefs[ev] ?? { email: false, sms: false };
                  return (
                    <tr key={ev} className="border-t" style={{ borderColor: C.border }}>
                      <td className="px-5 py-3" style={{ color: C.text }}>{label}</td>
                      <td className="px-3 py-3 text-center"><Box label={`${label}: ${t('notify.col.email')}`} checked={c.email} onChange={v => set(ev, 'email', v)} /></td>
                      <td className="px-3 py-3 text-center">
                        {EMAIL_ONLY.has(ev)
                          ? <span className="text-[11px]" style={{ color: C.textTer }}>{t('notify.emailOnly')}</span>
                          : <Box label={`${label}: ${t('notify.col.sms')}`} checked={c.sms} onChange={v => set(ev, 'sms', v)} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sms-phone" className="text-[12px] font-medium" style={{ color: C.textSec }}>{t('notify.smsPhone')}</label>
            <input
              id="sms-phone"
              type="tel"
              value={smsPhone}
              onChange={e => setSmsPhone(e.target.value)}
              placeholder={defaultPhone ?? '+32 4xx xx xx xx'}
              className="w-full max-w-[320px] px-3.5 py-2.5 text-[13px] rounded-xl border bg-q2-carbon text-[#F5F5F7] placeholder-[#6B6B75] focus:outline-none transition-colors"
              style={{ borderColor: C.border }}
            />
            <p className="text-[12px]" style={{ color: C.textTer }}>
              {defaultPhone ? t('notify.smsPhoneHint', { phone: defaultPhone }) : t('notify.smsPhoneNone')}
            </p>
          </div>
          <button type="button" onClick={save} disabled={busy} className="px-4 h-9 text-[12.5px] font-medium rounded-full transition-opacity disabled:opacity-40 active:scale-[0.97]" style={{ background: C.text, color: '#0B0B0D' }}>
            {t('notify.save')}
          </button>
        </>
      )}
      <ToastContainer toasts={toasts} remove={removeToast} />
    </div>
  );
}
