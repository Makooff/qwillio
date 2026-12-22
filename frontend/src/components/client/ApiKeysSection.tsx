import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Loader2, Plus, X } from '../icons';
import api from '../../services/api';
import { usePortalT, type PortalI18n } from '../../locales/portal';

/**
 * Les clés d'API du client, section « Développeurs » de la page Intégrations.
 *
 * Les routes existaient (`/my-dashboard/api-keys`) et rien ne les servait: un
 * client Enterprise payait l'API sans pouvoir créer de clé autrement qu'en nous
 * écrivant. Trois gestes, et le serveur décide de chacun:
 * - la liste ne montre jamais la clé, seulement son nom et son usage;
 * - la clé complète n'apparaît qu'UNE fois, à la création, avec de quoi la copier;
 * - la révocation se demande deux fois, inline: une intégration qui l'utilise
 *   cesse de marcher à l'instant.
 */
export interface ApiKeyRow {
  id: string;
  name: string;
  permissions?: string[];
  lastUsedAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
}

type State =
  | { kind: 'loading' }
  | { kind: 'locked'; message: string }
  | { kind: 'error' }
  | { kind: 'ready'; keys: ApiKeyRow[] };

/** Le préfixe de toutes les clés (`qw_…`), suivi de points: la clé elle-même n'est jamais relue. */
export const MASKED_KEY = 'qw_••••••••••••••••';

function fmtDate(v: string | null | undefined, { t, locale }: Pick<PortalI18n, 't' | 'locale'>): string {
  if (!v) return t('api.never');
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? t('api.never') : d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
}

function serverMessage(e: unknown, fallback: string): string {
  const data = (e as { response?: { data?: { error?: string; message?: string } } })?.response?.data;
  return data?.message || (data?.error && !/^[a-z_]+$/.test(data.error) ? data.error : '') || fallback;
}

export default function ApiKeysSection() {
  const i18n = usePortalT();
  const { t, lang } = i18n;
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ id: string; name: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/my-dashboard/api-keys');
      setState({ kind: 'ready', keys: Array.isArray(data?.keys) ? data.keys : [] });
    } catch (e: unknown) {
      const res = (e as { response?: { status?: number; data?: { message?: string } } })?.response;
      if (res?.status === 403) {
        setState({ kind: 'locked', message: (lang === 'fr' && res.data?.message) || t('api.locked') });
      } else {
        setState({ kind: 'error' });
      }
    }
  }, [t, lang]);

  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    setCreating(true);
    setProblem(null);
    try {
      const { data } = await api.post('/my-dashboard/api-keys', { name: name.trim() });
      setCreated({ id: data.id, name: data.name, key: data.key });
      setCopied(false);
      setName('');
      await load();
    } catch (e) {
      setProblem(serverMessage(e, t('api.createFailed')));
    } finally {
      setCreating(false);
    }
  };

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.key);
      setCopied(true);
    } catch {
      setProblem(t('api.copyFailed'));
    }
  };

  const revoke = async (id: string) => {
    setRevoking(id);
    setProblem(null);
    try {
      await api.delete(`/my-dashboard/api-keys/${id}`);
      setConfirming(null);
      if (created?.id === id) setCreated(null);
      await load();
    } catch (e) {
      setProblem(serverMessage(e, t('api.revokeFailed')));
    } finally {
      setRevoking(null);
    }
  };

  return (
    <section aria-labelledby="dev-title">
      <h2 id="dev-title" className="text-[15px] font-semibold text-portal-ink">{t('api.title')}</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-portal-sec">
        {t('api.intro')}
      </p>

      {state.kind === 'loading' && (
        <p className="mt-4 flex items-center gap-2 text-[13px] text-portal-sec" aria-busy="true">
          <Loader2 className="w-4 h-4 animate-spin" /> {t('api.loading')}
        </p>
      )}
      {state.kind === 'locked' && <p className="mt-4 text-[13px] text-portal-sec">{state.message}</p>}
      {state.kind === 'error' && (
        <p className="mt-4 text-[13px] text-[#f87171]" role="alert">
          {t('api.loadFailed')}{' '}
          <button type="button" onClick={() => { void load(); }} className="underline">{t('common.retry')}</button>
        </p>
      )}

      {state.kind === 'ready' && (
        <div className="mt-4 space-y-4">
          {created && (
            <div className="rounded-2xl border border-[#4ade80]/25 bg-[#4ade80]/[0.05] p-4" role="status">
              <p className="text-[13px] font-medium text-portal-ink">{t('api.created', { name: created.name })}</p>
              <p className="mt-1 text-[12px] text-portal-sec">
                {t('api.copyNow')}
              </p>
              <div className="mt-3 flex items-center gap-2">
                <code className="min-w-0 flex-1 select-all break-all rounded-lg bg-black/30 px-3 py-2 font-mono text-[12px] text-portal-ink" data-testid="api-key-secret">
                  {created.key}
                </code>
                <button
                  type="button"
                  onClick={() => { void copy(); }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-portal-line-strong px-3 py-2 text-[12px] text-portal-ink hover:bg-portal-raise active:scale-[0.97] transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? t('api.copied') : t('api.copy')}
                </button>
              </div>
              <button type="button" onClick={() => setCreated(null)} className="mt-3 text-[12px] text-portal-sec hover:text-portal-ink transition-colors">
                {t('api.didCopy')}
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder={t('api.namePh')}
              aria-label={t('api.nameAria')}
              maxLength={120}
              className="h-10 min-w-0 flex-1 rounded-xl border border-portal-line bg-portal-card px-3 text-[13px] text-portal-ink placeholder:text-portal-ter focus:outline-none focus:border-portal-focus transition-colors"
            />
            <button
              type="button"
              onClick={() => { void create(); }}
              disabled={creating}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-portal-line-strong px-3.5 text-[13px] font-medium text-portal-ink hover:bg-portal-raise disabled:opacity-40 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> {creating ? t('api.creating') : t('api.create')}
            </button>
          </div>

          {problem && <p className="text-[12px] text-[#f87171]" role="alert">{problem}</p>}

          {state.keys.length === 0 ? (
            <p className="text-[13px] text-portal-sec">{t('api.none')}</p>
          ) : (
            <ul className="divide-y divide-portal-line rounded-2xl border border-portal-line">
              {state.keys.map(k => (
                <li key={k.id} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-portal-ink">{k.name}</p>
                      <p className="mt-0.5 text-[11.5px] text-portal-sec">
                        <span className="tabular-nums">{MASKED_KEY}</span>
                        {' · '}{t('api.createdOn', { date: fmtDate(k.createdAt, i18n) })}
                        {' · '}{t('api.lastUsed', { date: fmtDate(k.lastUsedAt, i18n) })}
                      </p>
                    </div>
                    {confirming !== k.id && (
                      <button
                        type="button"
                        onClick={() => setConfirming(k.id)}
                        className="shrink-0 rounded-full px-3 py-1.5 text-[12px] text-[#f87171] hover:bg-red-500/[0.08] transition-colors"
                      >
                        {t('api.revoke')}
                      </button>
                    )}
                  </div>
                  {confirming === k.id && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-red-500/[0.06] px-3 py-2.5" role="alertdialog" aria-label={t('api.revokeAria', { name: k.name })}>
                      <p className="flex-1 text-[12px] text-portal-ink">
                        {t('api.revokeConfirm', { name: k.name })}
                      </p>
                      <button
                        type="button"
                        onClick={() => { void revoke(k.id); }}
                        disabled={revoking === k.id}
                        className="rounded-full bg-[#ef4444] px-3 py-1.5 text-[12px] font-medium text-white disabled:opacity-50 active:scale-[0.97] transition-colors"
                      >
                        {revoking === k.id ? t('api.revoking') : t('api.revokeGo')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirming(null)}
                        aria-label={t('api.revokeCancel')}
                        className="rounded-full px-2 py-1.5 text-portal-sec hover:text-portal-ink transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
