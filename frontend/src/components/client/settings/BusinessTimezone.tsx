import { useEffect, useMemo, useState } from 'react';
import api from '../../../services/api';
import { usePortalT } from '../../../locales/portal';

/* Le fuseau de l'entreprise: celui des créneaux, des rappels et des
   récapitulatifs. Il est rangé avec l'entreprise, pas avec la sécurité. */

export const TIMEZONES = [
  'Europe/Brussels', 'Europe/Paris', 'Europe/Amsterdam', 'Europe/Luxembourg',
  'Europe/London', 'Europe/Lisbon', 'Europe/Madrid', 'Europe/Berlin', 'Europe/Zurich',
  'America/Montreal', 'America/New_York', 'Africa/Casablanca',
];

const C = { text: '#F5F5F7', textTer: '#A1A1A8', border: 'rgba(255,255,255,0.07)' };
const inputCls =
  'w-full px-3.5 py-2.5 text-[13px] rounded-xl border bg-white/[0.04] text-portal-ink focus:outline-none focus:border-white/[0.16] transition-colors disabled:opacity-50';

export default function BusinessTimezone({ onSaved, onError }: { onSaved: () => void; onError: (msg: string) => void }) {
  const { t } = usePortalT();
  const [timezone, setTimezone] = useState('');
  const [saved, setSaved] = useState('');

  useEffect(() => {
    api.get('/auth/me').then(({ data }) => {
      const tz = data?.user?.timezone ?? data?.timezone ?? 'Europe/Brussels';
      setTimezone(tz); setSaved(tz);
    }).catch(() => { setTimezone('Europe/Brussels'); setSaved('Europe/Brussels'); });
  }, []);

  const options = useMemo(() => (saved && !TIMEZONES.includes(saved) ? [saved, ...TIMEZONES] : TIMEZONES), [saved]);

  const save = async () => {
    try {
      await api.put('/my-dashboard/profile', { timezone });
      setSaved(timezone);
      onSaved();
    } catch (err) {
      onError((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? t('sec.err.save'));
    }
  };

  return (
    <div className="p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <label htmlFor="client-timezone" className="sr-only">{t('sec.timezone')}</label>
        <select id="client-timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)} className={inputCls} style={{ borderColor: C.border }}>
          {options.map((tz) => <option key={tz} value={tz}>{tz.replace('_', ' ')}</option>)}
        </select>
        <button type="button" disabled={!timezone || timezone === saved} onClick={() => void save()}
          className="px-4 h-9 shrink-0 text-[12.5px] font-medium rounded-full transition-opacity disabled:opacity-40 active:scale-[0.97]"
          style={{ background: C.text, color: '#0B0B0D' }}>
          {t('sec.save')}
        </button>
      </div>
      <p className="text-[12px]" style={{ color: C.textTer }}>{t('sec.tzHint')}</p>
    </div>
  );
}
