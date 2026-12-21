import { useEffect, useState } from 'react';
import api from '../../services/api';
import { usePortalT, type PortalLang, type PortalKey } from '../../locales/portal';
import { useAuthStore } from '../../stores/authStore';
import { planAllows } from '../../lib/planCapabilities';
import PlanLock from './PlanLock';

/**
 * Rappels la veille et demandes d'avis Google (Paramètres).
 *
 * Les aperçus viennent du serveur, construits par les gabarits qui partent
 * vraiment: l'écran ne peut pas annoncer un texte que le client ne recevra
 * pas. Les compteurs sont lus en base, sur 30 jours, sans estimation.
 */
export interface SmsAutomationSettings {
  remindersEnabled: boolean;
  reminderHour: number;
  reviewsEnabled: boolean;
  reviewUrl: string | null;
  reviewCooldownDays: number;
  recallEnabled: boolean;
  recallWeeks: number | null;
  slotOffersEnabled: boolean;
  followUpEnabled: boolean;
}

export interface SmsAutomationStats {
  days: number;
  remindersSent: number;
  confirmedBySms: number;
  cancelledBySms: number;
  reviewsSent: number;
  reviewsClicked: number;
  recallsSent?: number;
  slotOffersSent?: number;
  followUpsSent?: number;
}

interface Payload {
  settings: SmsAutomationSettings;
  stats: SmsAutomationStats;
  cooldownChoices: number[];
  smsReady: boolean;
  repliesEnabled: boolean;
  recallWeekChoices?: number[];
  recallDefaultWeeks?: number | null;
  hasBusinessPhone?: boolean;
  previews: {
    reminder: Record<PortalLang, string>;
    review: Record<PortalLang, string>;
    recall?: Record<PortalLang, string>;
    slotOffer?: Record<PortalLang, string>;
    followUp?: Record<PortalLang, string>;
  };
}

const ERRORS: Record<string, PortalKey> = {
  invalid_review_url: 'sa.link.invalid',
  review_url_required: 'sa.link.required',
  recall_weeks_required: 'sa.recall.weeksRequired',
  invalid_recall_weeks: 'sa.error',
};

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const LANGS: PortalLang[] = ['fr', 'nl', 'en'];

export function isHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' && u.hostname.includes('.');
  } catch {
    return false;
  }
}

const fieldCls =
  'rounded-xl border border-portal-line-strong bg-portal-field px-3 py-2 text-[13px] text-portal-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 disabled:opacity-50';

function Switch({ checked, label, onChange, disabled }: { checked: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex h-11 w-12 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span aria-hidden="true" className={`relative h-6 w-11 rounded-full border ${checked ? 'border-portal-ink bg-portal-ink' : 'border-portal-ter bg-portal-card'}`}>
        <span className={`absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full transition-transform duration-200 ${checked ? 'translate-x-5 bg-portal-field' : 'bg-portal-ter'}`} />
      </span>
    </button>
  );
}

function Preview({ texts }: { texts: Record<PortalLang, string> }) {
  const { t, lang } = usePortalT();
  const [shown, setShown] = useState<PortalLang>(lang);
  return (
    <div className="mt-3 rounded-xl border border-portal-line bg-portal-card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] uppercase tracking-wide text-portal-ter">{t('sa.preview')}</span>
        <div role="tablist" className="flex gap-1">
          {LANGS.map((l) => (
            <button
              key={l}
              type="button"
              role="tab"
              aria-selected={shown === l}
              onClick={() => setShown(l)}
              className={`rounded-lg px-2 py-0.5 text-[11px] uppercase transition-colors ${shown === l ? 'bg-portal-raise text-portal-ink' : 'text-portal-ter hover:text-portal-ink'}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-portal-ink" data-testid="sms-preview">{texts[shown]}</p>
    </div>
  );
}

export default function SmsAutomationSection() {
  const { t } = usePortalT();
  const { user } = useAuthStore();
  const plan = (user as unknown as Record<string, unknown> | undefined)?.planType;
  /* Forfait encore inconnu: on montre, le serveur tranche de toute façon. */
  const growthAllowed = typeof plan !== 'string' || planAllows(plan, 'growthAutomations');
  const [data, setData] = useState<Payload | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [link, setLink] = useState('');
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api.get<Payload>('/my-dashboard/sms-automation')
      .then(({ data: d }) => {
        if (!alive) return;
        setData(d);
        setLink(d.settings.reviewUrl ?? '');
      })
      .catch(() => alive && setLoadError(true));
    return () => { alive = false; };
  }, []);

  if (loadError) return <p className="px-4 py-3 text-[13px] text-portal-ter">{t('sa.loadError')}</p>;
  if (!data) return <div className="h-24 animate-pulse" aria-hidden="true" />;

  const s = data.settings;

  const save = async (patch: Partial<SmsAutomationSettings>) => {
    setBusy(true);
    setStatus(null);
    try {
      const { data: res } = await api.put<{ settings: SmsAutomationSettings }>('/my-dashboard/sms-automation', patch);
      setData({ ...data, settings: res.settings });
      setStatus({ kind: 'ok', text: t('sa.saved') });
    } catch (err: any) {
      const code = err?.response?.data?.error;
      setStatus({ kind: 'error', text: t(ERRORS[code] ?? 'sa.error') });
    } finally {
      setBusy(false);
    }
  };

  const linkInvalid = link.trim() !== '' && !isHttpsUrl(link);
  const st = data.stats;
  const counts: Array<[string, number]> = [
    [t('sa.stat.reminders'), st.remindersSent],
    [t('sa.stat.confirmed'), st.confirmedBySms],
    [t('sa.stat.cancelled'), st.cancelledBySms],
    [t('sa.stat.reviews'), st.reviewsSent],
    [t('sa.stat.clicked'), st.reviewsClicked],
    [t('sa.stat.recalls'), st.recallsSent ?? 0],
    [t('sa.stat.slotOffers'), st.slotOffersSent ?? 0],
    [t('sa.stat.followUps'), st.followUpsSent ?? 0],
  ];
  const weekChoices = data.recallWeekChoices ?? [4, 6, 8, 12, 26, 52];
  const defaultWeeks = data.recallDefaultWeeks ?? null;

  return (
    <div className="divide-y divide-portal-line">
      {!data.smsReady && <p className="px-4 py-3 text-[12px] text-portal-ter">{t('sa.smsOff')}</p>}

      <div className="px-4 py-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[14px] text-portal-ink">{t('sa.reminders')}</p>
            <p className="mt-0.5 text-[12px] text-portal-ter">{t('sa.reminders.d')}</p>
          </div>
          <Switch checked={s.remindersEnabled} label={t('sa.reminders')} disabled={busy} onChange={(v) => void save({ remindersEnabled: v })} />
        </div>
        {s.remindersEnabled && (
          <>
            <label className="mt-3 flex flex-wrap items-center gap-3 text-[13px] text-portal-ink">
              {t('sa.hour')}
              <select
                className={fieldCls}
                value={s.reminderHour}
                disabled={busy}
                onChange={(e) => void save({ reminderHour: Number(e.target.value) })}
              >
                {HOURS.map((h) => <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>)}
              </select>
              <span className="text-[12px] text-portal-ter">{t('sa.hour.d')}</span>
            </label>
            <p className="mt-2 text-[12px] text-portal-ter">{data.repliesEnabled ? t('sa.replies.on') : t('sa.replies.off')}</p>
            <Preview texts={data.previews.reminder} />
          </>
        )}
      </div>

      <div className="px-4 py-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[14px] text-portal-ink">{t('sa.reviews')}</p>
            <p className="mt-0.5 text-[12px] text-portal-ter">{t('sa.reviews.d')}</p>
          </div>
          <Switch checked={s.reviewsEnabled} label={t('sa.reviews')} disabled={busy} onChange={(v) => void save({ reviewsEnabled: v })} />
        </div>
        <label className="mt-3 block text-[13px] text-portal-ink" htmlFor="sa-review-url">{t('sa.link')}</label>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <input
            id="sa-review-url"
            type="url"
            inputMode="url"
            className={`${fieldCls} min-w-0 flex-1`}
            placeholder={t('sa.link.ph')}
            value={link}
            aria-invalid={linkInvalid || undefined}
            onChange={(e) => setLink(e.target.value)}
          />
          <button
            type="button"
            disabled={busy || linkInvalid || link.trim() === (s.reviewUrl ?? '')}
            onClick={() => void save({ reviewUrl: link.trim() || null })}
            className="rounded-xl border border-portal-line-strong px-4 py-2 text-[13px] text-portal-ink transition-colors hover:bg-portal-raise active:scale-[0.97] disabled:opacity-50"
          >
            {t('sa.save')}
          </button>
        </div>
        {linkInvalid && <p className="mt-1.5 text-[12px] text-[#EF4444]">{t('sa.link.invalid')}</p>}
        <label className="mt-3 flex flex-wrap items-center gap-3 text-[13px] text-portal-ink">
          {t('sa.cooldown')}
          <select
            className={fieldCls}
            value={s.reviewCooldownDays}
            disabled={busy}
            onChange={(e) => void save({ reviewCooldownDays: Number(e.target.value) })}
          >
            {data.cooldownChoices.map((d) => <option key={d} value={d}>{t('sa.days', { n: d })}</option>)}
          </select>
        </label>
        <Preview texts={data.previews.review} />
      </div>

      <div className="px-4 py-4">
        <p className="text-[12px] uppercase tracking-wide text-portal-ter">{t('sa.growth')}</p>
        <p className="mt-1 text-[12px] text-portal-ter">{t('sa.growth.d')}</p>
        {data.hasBusinessPhone === false && <p className="mt-2 text-[12px] text-portal-ter">{t('sa.growth.noPhone')}</p>}
      </div>

      {growthAllowed ? (
        <>
          <div className="px-4 py-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[14px] text-portal-ink">{t('sa.recall')}</p>
                <p className="mt-0.5 text-[12px] text-portal-ter">{t('sa.recall.d')}</p>
              </div>
              <Switch checked={s.recallEnabled} label={t('sa.recall')} disabled={busy} onChange={(v) => void save({ recallEnabled: v })} />
            </div>
            <label className="mt-3 flex flex-wrap items-center gap-3 text-[13px] text-portal-ink">
              {t('sa.recall.after')}
              <select
                className={fieldCls}
                value={s.recallWeeks ?? ''}
                disabled={busy}
                onChange={(e) => void save({ recallWeeks: e.target.value === '' ? null : Number(e.target.value) })}
              >
                <option value="">
                  {defaultWeeks ? t('sa.recall.default', { n: defaultWeeks }) : t('sa.recall.choose')}
                </option>
                {weekChoices.map((w) => <option key={w} value={w}>{t('sa.weeks', { n: w })}</option>)}
              </select>
            </label>
            {s.recallEnabled && data.previews.recall && <Preview texts={data.previews.recall} />}
          </div>

          <div className="px-4 py-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[14px] text-portal-ink">{t('sa.slotOffers')}</p>
                <p className="mt-0.5 text-[12px] text-portal-ter">{t('sa.slotOffers.d')}</p>
              </div>
              <Switch checked={s.slotOffersEnabled} label={t('sa.slotOffers')} disabled={busy} onChange={(v) => void save({ slotOffersEnabled: v })} />
            </div>
            {s.slotOffersEnabled && data.previews.slotOffer && <Preview texts={data.previews.slotOffer} />}
          </div>

          <div className="px-4 py-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[14px] text-portal-ink">{t('sa.followUp')}</p>
                <p className="mt-0.5 text-[12px] text-portal-ter">{t('sa.followUp.d')}</p>
              </div>
              <Switch checked={s.followUpEnabled} label={t('sa.followUp')} disabled={busy} onChange={(v) => void save({ followUpEnabled: v })} />
            </div>
            {s.followUpEnabled && data.previews.followUp && <Preview texts={data.previews.followUp} />}
          </div>
        </>
      ) : (
        <PlanLock text={t('plan.lock.pro')} cta={t('plan.lock.cta')} />
      )}

      <div className="px-4 py-4">
        <p className="mb-2 text-[12px] text-portal-ter">{t('sa.stats')}</p>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
          {counts.map(([label, n]) => (
            <div key={label} className="flex items-baseline justify-between gap-2">
              <dt className="text-[12px] text-portal-ter">{label}</dt>
              <dd className="text-[14px] tabular-nums text-portal-ink">{n}</dd>
            </div>
          ))}
        </dl>
      </div>

      {status && (
        <p role="status" className={`px-4 py-2 text-[12px] ${status.kind === 'ok' ? 'text-portal-ter' : 'text-[#EF4444]'}`}>{status.text}</p>
      )}
    </div>
  );
}

/**
 * La ligne de la vue d'ensemble: les compteurs RÉELS des 30 derniers jours.
 * Rien ne s'affiche tant que rien n'est parti: zéro partout n'apprend rien.
 */
export function SmsAutomationStrip() {
  const { t } = usePortalT();
  const [stats, setStats] = useState<SmsAutomationStats | null>(null);

  useEffect(() => {
    let alive = true;
    api.get<Payload>('/my-dashboard/sms-automation')
      .then(({ data }) => alive && setStats(data.stats))
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  if (!stats) return null;
  const items: Array<[string, number]> = [
    [t('sa.stat.reminders'), stats.remindersSent],
    [t('sa.stat.confirmed'), stats.confirmedBySms],
    [t('sa.stat.cancelled'), stats.cancelledBySms],
    [t('sa.stat.reviews'), stats.reviewsSent],
    [t('sa.stat.clicked'), stats.reviewsClicked],
    [t('sa.stat.recalls'), stats.recallsSent ?? 0],
    [t('sa.stat.slotOffers'), stats.slotOffersSent ?? 0],
    [t('sa.stat.followUps'), stats.followUpsSent ?? 0],
  ];
  if (items.every(([, n]) => n === 0)) return null;

  return (
    <section aria-label={t('sa.section')} className="py-5 border-t border-portal-line" data-testid="sms-automation-strip">
      <p className="mb-2 text-[11px] text-white/45">{t('sa.section')} · {t('sa.stats')}</p>
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        {items.map(([label, n]) => (
          <div key={label} className="flex items-baseline gap-2">
            <dd className="text-[15px] font-medium tabular-nums text-portal-ink">{n}</dd>
            <dt className="text-[12px] text-portal-ter">{label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
