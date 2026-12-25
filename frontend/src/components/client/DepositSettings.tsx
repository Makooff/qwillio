import { useEffect, useState } from 'react';
import api from '../../services/api';
import { usePortalT } from '../../locales/portal';
import { ghostBtnCls, hintCls, inputCls, rowTitleCls } from './portal-classes';
import { Switch } from './SmsAutomationSection';

/** L'acompte demandé par SMS. Allumable seulement quand le compte Stripe du commerce accepte les paiements. */
interface Deposit {
  enabled: boolean;
  amountCents: number;
  state: 'not_connected' | 'incomplete' | 'ready';
  minCents: number;
  maxCents: number;
}

export default function DepositSettings() {
  const { t } = usePortalT();
  const [d, setD] = useState<Deposit | null>(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    /* Un simple membre n'a pas accès à l'argent : la ligne ne s'affiche pas. */
    api.get<Deposit>('/my-dashboard/deposit')
      .then(({ data }) => { if (alive) { setD(data); setAmount(String(data.amountCents / 100)); } })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  if (!d) return null;

  const cents = Math.round(Number(amount.replace(',', '.')) * 100);
  const valid = Number.isFinite(cents) && cents >= d.minCents && cents <= d.maxCents;

  const save = async (patch: { enabled?: boolean; amountCents?: number }) => {
    setBusy(true);
    setMessage(null);
    try {
      const { data } = await api.put<Deposit>('/my-dashboard/deposit', patch);
      setD(data);
      setMessage({ ok: true, text: t('sa.saved') });
    } catch {
      setMessage({ ok: false, text: t('sa.error') });
    } finally {
      setBusy(false);
    }
  };

  const connect = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { data } = await api.post<{ url: string }>('/my-dashboard/deposit/connect');
      window.location.assign(data.url);
    } catch (err) {
      const code = (err as { response?: { status?: number } })?.response?.status;
      setMessage({ ok: false, text: t(code === 403 ? 'dep.ownerOnly' : 'dep.connectError') });
      setBusy(false);
    }
  };

  return (
    <div className="px-4 py-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className={rowTitleCls}>{t('dep.title')}</p>
          <p className={`mt-0.5 ${hintCls}`}>{t('dep.d')}</p>
        </div>
        {(d.state === 'ready' || d.enabled) && (
          <Switch checked={d.enabled} label={t('dep.title')} disabled={busy} onChange={(v) => void save({ enabled: v })} />
        )}
      </div>
      {d.state !== 'ready' ? (
        <div className="mt-3">
          {d.state === 'incomplete' && <p className={`mb-2 ${hintCls}`}>{t('dep.incomplete')}</p>}
          <button type="button" className={ghostBtnCls} disabled={busy} onClick={() => void connect()}>
            {t(d.state === 'incomplete' ? 'dep.finish' : 'dep.connect')}
          </button>
        </div>
      ) : (
        <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (valid) void save({ amountCents: cents }); }}>
          <label htmlFor="dep-amount" className="text-[13px] text-portal-ink">{t('dep.amount')}</label>
          <input id="dep-amount" inputMode="decimal" className={`${inputCls} ml-auto !w-24`} value={amount} aria-invalid={!valid || undefined} onChange={(e) => setAmount(e.target.value)} />
          <button type="submit" className={ghostBtnCls} disabled={busy || !valid || cents === d.amountCents}>{t('sa.save')}</button>
          {!valid && <p className="w-full text-[12px] text-[#EF4444]">{t('dep.invalid', { min: d.minCents / 100, max: d.maxCents / 100 })}</p>}
        </form>
      )}
      {message && <p role="status" className={`mt-2 text-[12px] ${message.ok ? 'text-portal-sec' : 'text-[#EF4444]'}`}>{message.text}</p>}
    </div>
  );
}
