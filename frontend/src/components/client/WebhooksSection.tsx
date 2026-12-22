import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Check, Copy, Loader2, Plus, RotateCcw, Send, X } from '../icons';
import api from '../../services/api';
import { WEBHOOK_EVENT_TYPES, webhooksCopy, type WebhookEventType } from './webhooks-copy';
import { usePortalT } from '../../locales/portal';

/**
 * Les webhooks sortants du client, section de la page Intégrations, sous les
 * clés d'API (même public, même forfait).
 *
 * Le serveur décide de tout ce qui compte: l'adresse refusée (http, réseau
 * privé), le secret montré une seule fois, la désactivation après des échecs
 * répétés. L'écran ne fait que le dire, inline, sans fenêtre modale.
 */

export interface WebhookEndpointRow {
  id: string;
  url: string;
  description: string | null;
  events: string[];
  secretHint: string;
  enabled: boolean;
  disabledReason: string | null;
  lastSuccessAt: string | null;
  createdAt: string;
}

export interface WebhookDeliveryRow {
  id: string;
  endpointId: string;
  eventId: string;
  eventType: string;
  status: string;
  attempts: number;
  nextAttemptAt: string | null;
  responseStatus: number | null;
  error: string | null;
  createdAt: string;
}

type State =
  | { kind: 'loading' }
  | { kind: 'locked'; message: string }
  | { kind: 'error' }
  | { kind: 'ready'; endpoints: WebhookEndpointRow[]; deliveries: WebhookDeliveryRow[] };

type Draft = { url: string; description: string; events: WebhookEventType[] };
const EMPTY_DRAFT: Draft = { url: '', description: '', events: ['call.completed', 'lead.created', 'booking.created'] };

/* La langue du portail est une seule valeur pour toute la page: le
   composant racine la pose ici avant que ses enfants ne rendent. */
let t = webhooksCopy('fr');
let locale = 'fr-BE';

function fmtDateTime(v?: string | null): string {
  if (!v) return t.never;
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? t.never
    : d.toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function serverMessage(e: unknown): string {
  const data = (e as { response?: { data?: { message?: string } } })?.response?.data;
  return data?.message || t.genericError;
}

const STATUS_TONE: Record<string, string> = {
  succeeded: 'text-[#4ade80]',
  failed: 'text-[#f87171]',
  retrying: 'text-[#fbbf24]',
  pending: 'text-portal-sec',
  cancelled: 'text-portal-ter',
};

const inputCls =
  'w-full rounded-xl border border-portal-line bg-portal-card px-3 py-2 text-[13px] text-portal-ink placeholder:text-portal-ter focus:outline-none focus:border-portal-focus transition-colors';
const linkBtn = 'text-[12px] font-medium text-portal-ink hover:text-portal-ink disabled:opacity-40 transition-colors';

function EndpointForm({
  initial, busy, onSubmit, onCancel,
}: { initial: Draft; busy: boolean; onSubmit: (d: Draft) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<Draft>(initial);
  const toggle = (ev: WebhookEventType) =>
    setDraft(d => ({ ...d, events: d.events.includes(ev) ? d.events.filter(x => x !== ev) : [...d.events, ev] }));
  return (
    <form
      className="space-y-3 rounded-2xl border border-portal-line p-4"
      onSubmit={e => { e.preventDefault(); onSubmit(draft); }}
    >
      <label className="block text-[12px] text-portal-sec">
        {t.urlLabel}
        <input
          className={`mt-1 ${inputCls}`}
          value={draft.url}
          onChange={e => setDraft(d => ({ ...d, url: e.target.value }))}
          placeholder={t.urlPlaceholder}
          inputMode="url"
          maxLength={2048}
          required
        />
      </label>
      <label className="block text-[12px] text-portal-sec">
        {t.descriptionLabel}
        <input
          className={`mt-1 ${inputCls}`}
          value={draft.description}
          onChange={e => setDraft(d => ({ ...d, description: e.target.value }))}
          placeholder={t.descriptionPlaceholder}
          maxLength={200}
        />
      </label>
      <fieldset>
        <legend className="text-[12px] text-portal-sec">{t.eventsLabel}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {WEBHOOK_EVENT_TYPES.map(ev => (
            <label
              key={ev}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors ${
                draft.events.includes(ev) ? 'border-portal-line-strong text-portal-ink' : 'border-portal-line text-portal-sec'
              }`}
            >
              <input type="checkbox" className="accent-[#F5F5F7]" checked={draft.events.includes(ev)} onChange={() => toggle(ev)} />
              {t.events[ev]}
              <code className="font-mono text-[10.5px] text-portal-ter">{ev}</code>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy || !draft.url.trim() || draft.events.length === 0}
          className="inline-flex items-center gap-1.5 rounded-full border border-portal-line-strong px-3.5 py-2 text-[13px] font-medium text-portal-ink hover:bg-portal-raise disabled:opacity-40 active:scale-[0.97] transition-colors"
        >
          {busy ? t.saving : t.save}
        </button>
        <button type="button" onClick={onCancel} className="text-[12px] text-portal-sec hover:text-portal-ink transition-colors">
          {t.cancel}
        </button>
      </div>
    </form>
  );
}

export default function WebhooksSection() {
  const portal = usePortalT();
  t = webhooksCopy(portal.lang);
  locale = portal.locale;
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [secret, setSecret] = useState<{ endpointId: string; value: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState<{ id: string; action: 'remove' | 'rotate' } | null>(null);
  const [notice, setNotice] = useState<{ id: string; text: string; tone: 'ok' | 'bad' } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [{ data: e }, { data: d }] = await Promise.all([
        api.get('/my-dashboard/webhook-endpoints'),
        api.get('/my-dashboard/webhook-endpoints/deliveries', { params: { limit: 20 } }),
      ]);
      setState({
        kind: 'ready',
        endpoints: Array.isArray(e?.endpoints) ? e.endpoints : [],
        deliveries: Array.isArray(d?.deliveries) ? d.deliveries : [],
      });
    } catch (err: unknown) {
      const res = (err as { response?: { status?: number; data?: { message?: string } } })?.response;
      if (res?.status === 403) setState({ kind: 'locked', message: res.data?.message || t.lockedFallback });
      else setState({ kind: 'error' });
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setProblem(null);
    try {
      await fn();
    } catch (e) {
      setProblem(serverMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const create = (d: Draft) => run('create', async () => {
    const { data } = await api.post('/my-dashboard/webhook-endpoints', {
      url: d.url.trim(), description: d.description.trim(), events: d.events,
    });
    setSecret({ endpointId: data.endpoint.id, value: data.secret });
    setCopied(false);
    setAdding(false);
    await load();
  });

  const update = (id: string, body: Record<string, unknown>) => run(id, async () => {
    await api.patch(`/my-dashboard/webhook-endpoints/${id}`, body);
    setEditing(null);
    await load();
  });

  const remove = (id: string) => run(id, async () => {
    await api.delete(`/my-dashboard/webhook-endpoints/${id}`);
    setConfirm(null);
    if (secret?.endpointId === id) setSecret(null);
    await load();
  });

  const rotate = (id: string) => run(id, async () => {
    const { data } = await api.post(`/my-dashboard/webhook-endpoints/${id}/rotate-secret`);
    setSecret({ endpointId: id, value: data.secret });
    setCopied(false);
    setConfirm(null);
  });

  const test = (id: string) => run(`test-${id}`, async () => {
    const { data } = await api.post(`/my-dashboard/webhook-endpoints/${id}/test`);
    const d = data.delivery as WebhookDeliveryRow;
    const ok = d.status === 'succeeded';
    setNotice({
      id,
      tone: ok ? 'ok' : 'bad',
      text: ok ? t.testOk(d.responseStatus ?? 200) : t.testFailed(d.error || (d.responseStatus ? `HTTP ${d.responseStatus}` : '?')),
    });
    await load();
  });

  const resend = (deliveryId: string) => run(`resend-${deliveryId}`, async () => {
    await api.post(`/my-dashboard/webhook-endpoints/deliveries/${deliveryId}/resend`);
    setNotice({ id: deliveryId, tone: 'ok', text: t.resent });
    await load();
  });

  const copySecret = async () => {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret.value);
      setCopied(true);
    } catch {
      setProblem(t.copyFailed);
    }
  };

  return (
    <section aria-labelledby="webhooks-title" id="webhooks">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="webhooks-title" className="text-[15px] font-semibold text-portal-ink">{t.title}</h2>
        <Link to="/dashboard/developers" className={`inline-flex items-center gap-1.5 ${linkBtn}`}>
          <BookOpen className="w-3.5 h-3.5" /> {t.docsLink}
        </Link>
      </div>
      <p className="mt-1 text-[13px] leading-relaxed text-portal-sec">{t.intro}</p>

      {state.kind === 'loading' && (
        <p className="mt-4 flex items-center gap-2 text-[13px] text-portal-sec" aria-busy="true">
          <Loader2 className="w-4 h-4 animate-spin" /> {t.loading}
        </p>
      )}
      {state.kind === 'locked' && <p className="mt-4 text-[13px] text-portal-sec">{state.message}</p>}
      {state.kind === 'error' && (
        <p className="mt-4 text-[13px] text-[#f87171]" role="alert">
          {t.loadError}{' '}
          <button type="button" onClick={() => { void load(); }} className="underline">{t.retry}</button>
        </p>
      )}

      {state.kind === 'ready' && (
        <div className="mt-4 space-y-4">
          {secret && (
            <div className="rounded-2xl border border-[#4ade80]/25 bg-[#4ade80]/[0.05] p-4" role="status">
              <p className="text-[13px] font-medium text-portal-ink">{t.secretTitle}</p>
              <p className="mt-1 text-[12px] text-portal-sec">{t.secretOnce}</p>
              <div className="mt-3 flex items-center gap-2">
                <code className="min-w-0 flex-1 select-all break-all rounded-lg bg-black/30 px-3 py-2 font-mono text-[12px] text-portal-ink" data-testid="webhook-secret">
                  {secret.value}
                </code>
                <button
                  type="button"
                  onClick={() => { void copySecret(); }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-portal-line-strong px-3 py-2 text-[12px] text-portal-ink hover:bg-portal-raise active:scale-[0.97] transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? t.copied : t.copy}
                </button>
              </div>
              <button type="button" onClick={() => setSecret(null)} className="mt-3 text-[12px] text-portal-sec hover:text-portal-ink transition-colors">
                {t.secretDone}
              </button>
            </div>
          )}

          {problem && <p className="text-[12px] text-[#f87171]" role="alert">{problem}</p>}

          {adding ? (
            <EndpointForm initial={EMPTY_DRAFT} busy={busy === 'create'} onSubmit={create} onCancel={() => setAdding(false)} />
          ) : (
            <button
              type="button"
              onClick={() => { setAdding(true); setProblem(null); }}
              className="inline-flex items-center gap-1.5 rounded-full border border-portal-line-strong px-3.5 py-2 text-[13px] font-medium text-portal-ink hover:bg-portal-raise active:scale-[0.97] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> {t.add}
            </button>
          )}

          {state.endpoints.length === 0 ? (
            <p className="text-[13px] text-portal-sec">{t.empty}</p>
          ) : (
            <ul className="divide-y divide-portal-line rounded-2xl border border-portal-line">
              {state.endpoints.map(ep => (
                <li key={ep.id} className="px-4 py-3" data-testid="webhook-endpoint">
                  {editing === ep.id ? (
                    <EndpointForm
                      initial={{
                        url: ep.url,
                        description: ep.description ?? '',
                        events: ep.events.filter((e): e is WebhookEventType => (WEBHOOK_EVENT_TYPES as readonly string[]).includes(e)),
                      }}
                      busy={busy === ep.id}
                      onSubmit={d => { void update(ep.id, { url: d.url.trim(), description: d.description.trim(), events: d.events }); }}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <>
                      <div className="flex flex-wrap items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate tabular-nums text-[12.5px] text-portal-ink">{ep.url}</p>
                          <p className="mt-0.5 text-[11.5px] text-portal-sec">
                            <span className={ep.enabled ? 'text-[#4ade80]' : 'text-[#f87171]'}>{ep.enabled ? t.enabled : t.disabled}</span>
                            {ep.description ? ` · ${ep.description}` : ''}
                            {' · '}{t.secretHint} <span className="tabular-nums">{ep.secretHint}</span>
                            {' · '}{t.lastSuccess} : {fmtDateTime(ep.lastSuccessAt)}
                          </p>
                          <p className="mt-1 text-[11.5px] text-portal-ter">
                            {ep.events.map(e => t.events[e as WebhookEventType] ?? e).join(', ')}
                          </p>
                          {!ep.enabled && ep.disabledReason?.startsWith('auto') && (
                            <p className="mt-1 text-[11.5px] text-[#fbbf24]">{t.autoDisabled}</p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <button type="button" className={`inline-flex items-center gap-1 ${linkBtn}`} disabled={busy !== null || !ep.enabled} onClick={() => { void test(ep.id); }}>
                            <Send className="w-3 h-3" /> {busy === `test-${ep.id}` ? t.testing : t.test}
                          </button>
                          <button type="button" className={linkBtn} disabled={busy !== null} onClick={() => setEditing(ep.id)}>{t.edit}</button>
                          <button type="button" className={linkBtn} disabled={busy !== null} onClick={() => { void update(ep.id, { enabled: !ep.enabled }); }}>
                            {ep.enabled ? t.disable : t.enable}
                          </button>
                          <button type="button" className={`inline-flex items-center gap-1 ${linkBtn}`} disabled={busy !== null} onClick={() => setConfirm({ id: ep.id, action: 'rotate' })}>
                            <RotateCcw className="w-3 h-3" /> {t.rotate}
                          </button>
                          <button type="button" className="text-[12px] text-[#f87171] hover:text-[#fca5a5] disabled:opacity-40 transition-colors" disabled={busy !== null} onClick={() => setConfirm({ id: ep.id, action: 'remove' })}>
                            {t.remove}
                          </button>
                        </div>
                      </div>
                      {notice?.id === ep.id && (
                        <p className={`mt-2 text-[12px] ${notice.tone === 'ok' ? 'text-[#4ade80]' : 'text-[#f87171]'}`} role="status">{notice.text}</p>
                      )}
                      {confirm?.id === ep.id && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-red-500/[0.06] px-3 py-2.5" role="alertdialog" aria-label={confirm.action === 'remove' ? t.remove : t.rotate}>
                          <p className="flex-1 text-[12px] text-portal-ink">{confirm.action === 'remove' ? t.removeConfirm : t.rotateConfirm}</p>
                          <button
                            type="button"
                            disabled={busy === ep.id}
                            onClick={() => { void (confirm.action === 'remove' ? remove(ep.id) : rotate(ep.id)); }}
                            className="rounded-full bg-[#ef4444] px-3 py-1.5 text-[12px] font-medium text-white disabled:opacity-50 active:scale-[0.97] transition-colors"
                          >
                            {confirm.action === 'remove' ? t.removeGo : t.rotateGo}
                          </button>
                          <button type="button" onClick={() => setConfirm(null)} aria-label={t.cancel} className="rounded-full px-2 py-1.5 text-portal-sec hover:text-portal-ink transition-colors">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}

          {state.endpoints.length > 0 && (
            <div>
              <h3 className="text-[13px] font-medium text-portal-ink">{t.deliveriesTitle}</h3>
              {state.deliveries.length === 0 ? (
                <p className="mt-2 text-[12.5px] text-portal-sec">{t.deliveriesEmpty}</p>
              ) : (
                <ul className="mt-2 divide-y divide-portal-line rounded-2xl border border-portal-line">
                  {state.deliveries.map(d => (
                    <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[12px]" data-testid="webhook-delivery">
                      <code className="font-mono text-portal-ink">{d.eventType}</code>
                      <span className={STATUS_TONE[d.status] ?? 'text-portal-sec'}>{t.status[d.status] ?? d.status}</span>
                      <span className="text-portal-ter">
                        {d.responseStatus ? `HTTP ${d.responseStatus} · ` : ''}{t.attempts(d.attempts)}
                        {d.status === 'retrying' && d.nextAttemptAt ? ` · ${t.nextAttempt} ${fmtDateTime(d.nextAttemptAt)}` : ''}
                      </span>
                      <span className="ml-auto text-portal-ter">{fmtDateTime(d.createdAt)}</span>
                      {d.eventType !== 'ping' && (d.status === 'failed' || d.status === 'succeeded' || d.status === 'cancelled') && (
                        <button type="button" className={linkBtn} disabled={busy !== null} onClick={() => { void resend(d.id); }}>
                          {t.resend}
                        </button>
                      )}
                      {notice?.id === d.id && <span className="w-full text-[#4ade80]" role="status">{notice.text}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
