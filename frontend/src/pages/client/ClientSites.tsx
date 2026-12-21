import { useCallback, useEffect, useState } from 'react';
import { MapPin, Phone, Plus, Pencil, Trash2 } from '../../components/icons';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';
import api from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { planAllows } from '../../lib/planCapabilities';
import { usePortalT, type PortalKey } from '../../locales/portal';
import { DEFAULT_HOURS, type WeekDay, type WeekHours } from '../../utils/week-hours';
import { loadLocations } from '../../components/client-dashboard/LocationFilter';

/* Sites (Enterprise, multi-sites): chaque site a sa ligne, ses horaires et son
   transfert. Même langage visuel que Équipe et Compte (registre produit). */

const C = {
  panel: 'rgba(255,255,255,0.03)',
  border: 'rgba(255,255,255,0.07)',
  text: '#F5F5F7',
  textSec: '#A1A1A8',
  textTer: '#8E8E93',
  ok: '#22C55E',
};

const inputCls =
  'w-full px-3.5 py-2.5 text-[13px] rounded-xl border bg-portal-field text-portal-ink placeholder:text-portal-ter focus:outline-none focus:border-portal-focus transition-colors disabled:opacity-50';
const primaryBtn =
  'inline-flex items-center gap-1.5 px-4 h-9 text-[12.5px] font-medium rounded-full bg-portal-ink text-portal-bg transition-opacity disabled:opacity-40 active:scale-[0.97]';
const ghostBtn =
  'inline-flex items-center gap-1.5 px-3 h-8 text-[12px] rounded-full border border-portal-line-strong text-portal-sec transition-colors hover:bg-portal-field disabled:opacity-40 active:scale-[0.97]';

const WEEK: WeekDay[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY_NAMES = {
  fr: ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'],
  nl: ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'],
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
};
const FORWARDING = ['', 'unconditional', 'busy', 'no_answer'] as const;

export interface Site {
  id: string;
  name: string;
  address: string | null;
  timezone: string | null;
  weekHours: WeekHours | null;
  transferNumber: string | null;
  forwardingType: string | null;
  isActive: boolean;
  phoneNumbers: Array<{ id: string; number: string; label: string | null }>;
}

interface Draft {
  name: string;
  address: string;
  transferNumber: string;
  forwardingType: string;
  ownHours: boolean;
  weekHours: WeekHours;
  isActive: boolean;
}

const emptyDraft = (): Draft => ({
  name: '', address: '', transferNumber: '', forwardingType: '', ownHours: false,
  weekHours: { ...DEFAULT_HOURS }, isActive: true,
});

export function draftFrom(s: Site): Draft {
  return {
    name: s.name,
    address: s.address ?? '',
    transferNumber: s.transferNumber ?? '',
    forwardingType: s.forwardingType ?? '',
    ownHours: Boolean(s.weekHours),
    weekHours: { ...DEFAULT_HOURS, ...(s.weekHours ?? {}) },
    isActive: s.isActive,
  };
}

/** Le corps envoyé: un champ vide part en `null`, le site reprend alors le réglage du compte. */
export function payloadFrom(d: Draft) {
  return {
    name: d.name.trim(),
    address: d.address.trim() || null,
    transferNumber: d.transferNumber.trim() || null,
    forwardingType: d.forwardingType || null,
    weekHours: d.ownHours ? d.weekHours : null,
    isActive: d.isActive,
  };
}

function errorKey(err: unknown): PortalKey {
  const code = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
  const known: Record<string, PortalKey> = {
    name_required: 'sites.err.name_required',
    invalid_transfer_number: 'sites.err.invalid_transfer_number',
    transfer_loop: 'sites.err.transfer_loop',
    stock_empty: 'sites.err.stock_empty',
  };
  return (code && known[code]) || 'sites.err.generic';
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border overflow-hidden" style={{ background: C.panel, borderColor: C.border }}>
      {children}
    </div>
  );
}

function SiteForm({ initial, onCancel, onSave, busy }: {
  initial: Draft; onCancel?: () => void; onSave: (d: Draft) => void; busy: boolean;
}) {
  const { t, lang } = usePortalT();
  const [d, setD] = useState<Draft>(initial);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD(prev => ({ ...prev, [k]: v }));
  const setDay = (day: WeekDay, patch: Partial<WeekHours[WeekDay]>) =>
    setD(prev => ({ ...prev, weekHours: { ...prev.weekHours, [day]: { ...prev.weekHours[day], ...patch } } }));

  return (
    <form
      className="px-5 py-4 space-y-3"
      onSubmit={e => { e.preventDefault(); onSave(d); }}
    >
      <label className="block text-[12px]" style={{ color: C.textSec }}>
        {t('sites.name')}
        <input className={`${inputCls} mt-1`} style={{ borderColor: C.border }} value={d.name}
          placeholder={t('sites.namePlaceholder')} onChange={e => set('name', e.target.value)} required maxLength={120} />
      </label>
      <label className="block text-[12px]" style={{ color: C.textSec }}>
        {t('sites.address')}
        <input className={`${inputCls} mt-1`} style={{ borderColor: C.border }} value={d.address}
          onChange={e => set('address', e.target.value)} maxLength={500} />
      </label>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block text-[12px]" style={{ color: C.textSec }}>
          {t('sites.transfer')}
          <input className={`${inputCls} mt-1`} style={{ borderColor: C.border }} value={d.transferNumber}
            inputMode="tel" onChange={e => set('transferNumber', e.target.value)} maxLength={50} />
          <span className="block mt-1 text-[11.5px]" style={{ color: C.textTer }}>{t('sites.transferHint')}</span>
        </label>
        <label className="block text-[12px]" style={{ color: C.textSec }}>
          {t('sites.forwarding')}
          <select className={`${inputCls} mt-1`} style={{ borderColor: C.border }} value={d.forwardingType}
            onChange={e => set('forwardingType', e.target.value)}>
            {FORWARDING.map(f => (
              <option key={f} value={f}>{t(f ? (`sites.forwarding.${f}` as PortalKey) : 'sites.forwarding.default')}</option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-[12px] mb-1" style={{ color: C.textSec }}>{t('sites.hours')}</legend>
        <label className="flex items-center gap-2 text-[12.5px]" style={{ color: C.text }}>
          <input type="checkbox" checked={d.ownHours} onChange={e => set('ownHours', e.target.checked)} />
          {d.ownHours ? t('sites.hoursOwn') : t('sites.hoursInherit')}
        </label>
        {d.ownHours && (
          <div className="space-y-1.5">
            {WEEK.map((day, i) => (
              <div key={day} className="flex items-center gap-2 text-[12.5px]" style={{ color: C.text }}>
                <label className="flex items-center gap-2 w-32 shrink-0">
                  <input type="checkbox" checked={d.weekHours[day].open}
                    onChange={e => setDay(day, { open: e.target.checked })} />
                  {DAY_NAMES[lang][i]}
                </label>
                {d.weekHours[day].open ? (
                  <>
                    <input type="time" aria-label={`${DAY_NAMES[lang][i]} 1`} className={`${inputCls} !w-28 !py-1.5`} style={{ borderColor: C.border }}
                      value={d.weekHours[day].from} onChange={e => setDay(day, { from: e.target.value })} />
                    <input type="time" aria-label={`${DAY_NAMES[lang][i]} 2`} className={`${inputCls} !w-28 !py-1.5`} style={{ borderColor: C.border }}
                      value={d.weekHours[day].to} onChange={e => setDay(day, { to: e.target.value })} />
                  </>
                ) : (
                  <span style={{ color: C.textTer }}>{t('sites.closed')}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </fieldset>

      <label className="flex items-center gap-2 text-[12.5px]" style={{ color: C.text }}>
        <input type="checkbox" checked={d.isActive} onChange={e => set('isActive', e.target.checked)} />
        {t('sites.active')}
      </label>

      <div className="flex gap-2 pt-1">
        <button type="submit" className={primaryBtn} disabled={busy || !d.name.trim()}>{t('sites.save')}</button>
        {onCancel && <button type="button" className={ghostBtn} onClick={onCancel}>{t('sites.cancel')}</button>}
      </div>
    </form>
  );
}

export default function ClientSites() {
  const { t } = usePortalT();
  const { user } = useAuthStore();
  const plan = (user as unknown as Record<string, unknown> | undefined)?.planType;
  const allowed = planAllows(typeof plan === 'string' ? plan : null, 'multiSite');
  const { toasts, add: addToast, remove: removeToast } = useToast();
  const [sites, setSites] = useState<Site[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/my-dashboard/locations');
      setSites(Array.isArray(data?.data) ? data.data : []);
      setLoadError(false);
      void loadLocations(true);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => { if (allowed) void load(); }, [allowed, load]);

  async function run<R>(action: () => Promise<R>, success: string | ((r: R) => string)) {
    setBusy(true);
    try {
      const r = await action();
      addToast(typeof success === 'function' ? success(r) : success, 'success');
      setEditing(null);
      setAdding(false);
      await load();
    } catch (err) {
      addToast(t(errorKey(err)), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) {
    return (
      <div className="max-w-[720px] space-y-4">
        <h1 className="max-md:sr-only text-[22px] font-semibold tracking-tight" style={{ color: C.text }}>{t('sites.title')}</h1>
        <Card><p className="px-5 py-4 text-[13px]" style={{ color: C.textSec }}>{t('sites.locked')}</p></Card>
      </div>
    );
  }

  return (
    <div className="max-w-[720px] space-y-6">
      <div>
        <h1 className="max-md:sr-only text-[22px] font-semibold tracking-tight" style={{ color: C.text }}>{t('sites.title')}</h1>
        <p className="text-[13px] mt-1" style={{ color: C.textSec }}>{t('sites.subtitle')}</p>
      </div>

      {loadError && <Card><p className="px-5 py-4 text-[12.5px]" style={{ color: C.textTer }}>{t('sites.loadError')}</p></Card>}

      {sites && sites.length === 0 && !adding && (
        <Card><p className="px-5 py-4 text-[12.5px]" style={{ color: C.textTer }}>{t('sites.empty')}</p></Card>
      )}

      {sites?.map(site => (
        <Card key={site.id}>
          {editing === site.id ? (
            <SiteForm
              initial={draftFrom(site)}
              busy={busy}
              onCancel={() => setEditing(null)}
              onSave={d => run(() => api.put(`/my-dashboard/locations/${site.id}`, payloadFrom(d)), t('sites.toast.saved'))}
            />
          ) : (
            <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-start gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-[14px] font-medium" style={{ color: C.text }}>
                  {site.name}
                  {!site.isActive && <span className="ml-2 text-[11.5px]" style={{ color: C.textTer }}>{t('sites.inactive')}</span>}
                </p>
                {site.address && (
                  <p className="text-[12.5px] flex items-center gap-1.5" style={{ color: C.textSec }}>
                    <MapPin size={13} aria-hidden /> {site.address}
                  </p>
                )}
                <p className="text-[12.5px] flex items-center gap-1.5" style={{ color: C.textSec }}>
                  <Phone size={13} aria-hidden />
                  {site.phoneNumbers.length
                    ? site.phoneNumbers.map(p => p.number).join(', ')
                    : <span style={{ color: C.textTer }}>{t('sites.noLine')}</span>}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {site.phoneNumbers.length === 0 && (
                  <button type="button" className={ghostBtn} disabled={busy}
                    onClick={() => run(
                      async () => (await api.post(`/my-dashboard/locations/${site.id}/line`)).data as { number: string },
                      r => t('sites.toast.line', { number: r.number }),
                    )}>
                    <Phone size={13} aria-hidden /> {t('sites.assignLine')}
                  </button>
                )}
                <button type="button" className={ghostBtn} onClick={() => setEditing(site.id)}>
                  <Pencil size={13} aria-hidden /> {t('sites.edit')}
                </button>
                <button type="button" className={ghostBtn} disabled={busy}
                  onClick={() => {
                    if (!window.confirm(t('sites.confirm.delete', { name: site.name }))) return;
                    void run(() => api.delete(`/my-dashboard/locations/${site.id}`), t('sites.toast.deleted'));
                  }}>
                  <Trash2 size={13} aria-hidden /> {t('sites.delete')}
                </button>
              </div>
            </div>
          )}
        </Card>
      ))}

      {adding ? (
        <Card>
          <SiteForm
            initial={emptyDraft()}
            busy={busy}
            onCancel={() => setAdding(false)}
            onSave={d => run(() => api.post('/my-dashboard/locations', payloadFrom(d)), t('sites.toast.saved'))}
          />
        </Card>
      ) : (
        <button type="button" className={primaryBtn} onClick={() => setAdding(true)}>
          <Plus size={14} aria-hidden /> {t('sites.add')}
        </button>
      )}

      <ToastContainer toasts={toasts} remove={removeToast} />
    </div>
  );
}
