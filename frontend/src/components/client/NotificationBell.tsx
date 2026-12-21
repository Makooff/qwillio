import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check } from '../icons';
import api from '../../services/api';
import { usePortalT, type PortalI18n, type PortalKey } from '../../locales/portal';

export interface InboxItem {
  id: string;
  type: string;
  data: Record<string, unknown> | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

const POLL_MS = 60_000;

export function inboxTitle(i: InboxItem, t: PortalI18n['t'], date: PortalI18n['date']): string {
  const d = i.data ?? {};
  const s = (k: string) => (d[k] == null ? '' : String(d[k]));
  const who = s('caller') || s('name') || s('customerName') || t('inbox.unknownCaller');
  switch (i.type) {
    case 'lead': case 'booking': case 'callbackPromise':
      return t(`inbox.t.${i.type}` as PortalKey, { who });
    case 'cancellation':
      return t('inbox.t.cancellation', { who, date: s('date') ? date(new Date(`${s('date')}T12:00:00`)) : '', time: s('time') });
    case 'quota80': case 'quota100':
      return t(`inbox.t.${i.type}` as PortalKey, { used: s('used'), quota: s('quota') });
    case 'monthlyReport':
      return t('inbox.t.monthlyReport', { calls: s('calls') || '0', bookings: s('bookings') || '0' });
    case 'weeklySummary':
      return t('inbox.t.weeklySummary', { calls: s('calls') || '0', leads: s('leads') || '0', bookings: s('bookings') || '0' });
    default:
      return t('inbox.t.other');
  }
}

export default function NotificationBell() {
  const { t, date, time } = usePortalT();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<InboxItem[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/my-dashboard/inbox', { params: { limit: 20 } });
      setItems(data.items ?? []);
      setUnread(data.unread ?? 0);
    } catch { /* la cloche reste telle quelle: un échec de lecture n'est pas une notification */ }
  }, []);

  useEffect(() => {
    load();
    const id = window.setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const openItem = async (i: InboxItem) => {
    if (!i.readAt) {
      setItems(xs => xs.map(x => (x.id === i.id ? { ...x, readAt: new Date().toISOString() } : x)));
      setUnread(n => Math.max(0, n - 1));
      api.post(`/my-dashboard/inbox/${i.id}/read`).catch(() => {});
    }
    setOpen(false);
    if (i.link) navigate(i.link);
  };

  const readAll = async () => {
    setItems(xs => xs.map(x => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })));
    setUnread(0);
    api.post('/my-dashboard/inbox/read-all').catch(() => load());
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={t('inbox.open')}
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="relative h-8 w-8 inline-flex items-center justify-center rounded-full text-portal-sec hover:text-portal-ink hover:bg-portal-field transition-colors active:scale-[0.97]"
      >
        <Bell className="w-[18px] h-[18px]" />
        {unread > 0 && (
          <span data-testid="bell-count" className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-portal-ink text-portal-bg text-[10px] font-semibold leading-4 text-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div role="dialog" aria-label={t('inbox.title')} className="absolute right-0 mt-2 w-[340px] max-w-[calc(100vw-24px)] rounded-2xl border border-portal-line bg-portal-panel shadow-xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-portal-line">
            <p className="text-[13px] font-medium text-portal-ink">{t('inbox.title')}</p>
            <div className="flex items-center gap-3">
              {unread > 0 && (
                <button type="button" onClick={readAll} className="text-[12px] text-portal-sec hover:text-portal-ink transition-colors inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />{t('inbox.readAll')}
                </button>
              )}
              <button type="button" onClick={() => { setOpen(false); navigate('/dashboard/notifications'); }} className="text-[12px] text-portal-sec hover:text-portal-ink transition-colors">
                {t('inbox.settings')}
              </button>
            </div>
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-[12.5px] text-portal-ter">{t('inbox.empty')}</p>
          ) : (
            <ul className="max-h-[380px] overflow-y-auto">
              {items.map(i => {
                const at = new Date(i.createdAt);
                return (
                  <li key={i.id}>
                    <button type="button" onClick={() => openItem(i)} className="w-full text-left flex gap-3 px-4 py-3 border-t border-portal-line first:border-t-0 hover:bg-portal-field transition-colors">
                      <span className={`mt-1.5 h-1.5 w-1.5 rounded-full shrink-0 ${i.readAt ? 'bg-transparent' : 'bg-portal-ink'}`} />
                      <span className="min-w-0">
                        <span className={`block text-[12.5px] ${i.readAt ? 'text-portal-sec' : 'text-portal-ink'}`}>{inboxTitle(i, t, date)}</span>
                        <span className="block text-[11px] text-portal-ter mt-0.5">{date(at)} {time(at)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
