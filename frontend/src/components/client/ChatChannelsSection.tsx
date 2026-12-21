import { useEffect, useRef, useState } from 'react';
import api from '../../services/api';
import { usePortalT, type PortalKey } from '../../locales/portal';
import { Copy, Check, Send, RefreshCw } from '../icons';

/**
 * Réglages du réceptionniste écrit: widget du site et réponse aux SMS.
 * Tout est éteint au départ; le serveur crée la clé publique au premier accès.
 */
export interface ChatSettings {
  publicKey: string;
  widgetEnabled: boolean;
  allowedDomains: string[];
  brandColor: string;
  smsAutoReplyEnabled: boolean;
  smsLine: string | null;
  smsReady: boolean;
  scriptUrl: string;
  bookingPageEnabled?: boolean;
  bookingPageUrl?: string;
  bookingReady?: boolean;
  chatLinkUrl?: string;
  suggestedDomain?: string | null;
}

export const GUIDE_PLATFORMS = ['wordpress', 'wix', 'shopify', 'squarespace', 'webflow', 'jimdo', 'other'] as const;
type Platform = typeof GUIDE_PLATFORMS[number];
const PLATFORM_NAMES: Record<Exclude<Platform, 'other'>, string> = {
  wordpress: 'WordPress', wix: 'Wix', shopify: 'Shopify', squarespace: 'Squarespace', webflow: 'Webflow', jimdo: 'Jimdo',
};

export function widgetSnippet(s: Pick<ChatSettings, 'scriptUrl' | 'publicKey'>): string {
  return `<script src="${s.scriptUrl}" data-key="${s.publicKey}" async></script>`;
}

const fieldCls =
  'rounded-xl border border-white/[0.12] bg-q2-carbon px-3 py-2 text-[13px] text-q2-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 disabled:opacity-50';
const buttonCls =
  'inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] px-3 py-2 text-[13px] text-q2-mist transition-colors hover:bg-white/[0.06] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 disabled:opacity-50';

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
      <span aria-hidden="true" className={`relative h-6 w-11 rounded-full border ${checked ? 'border-q2-mist bg-q2-mist' : 'border-q2-fog bg-q2-obsidian'}`}>
        <span className={`absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full transition-transform duration-200 ${checked ? 'translate-x-5 bg-q2-carbon' : 'bg-q2-fog'}`} />
      </span>
    </button>
  );
}

function PreviewChat({ color }: { color: string }) {
  const { t, lang } = usePortalT();
  const [lines, setLines] = useState<Array<{ role: 'v' | 'a' | 'e'; text: string }>>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  const send = async () => {
    const msg = text.trim();
    if (!msg || busy) return;
    setLines((l) => [...l, { role: 'v', text: msg }]);
    setText('');
    setBusy(true);
    try {
      const { data } = await api.post<{ reply: string }>('/my-dashboard/chat/preview', { text: msg, lang, reset: fresh });
      setFresh(false);
      setLines((l) => [...l, { role: 'a', text: data.reply }]);
    } catch {
      setLines((l) => [...l, { role: 'e', text: t('chat.preview.error') }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-white/[0.07] bg-q2-obsidian">
      <div className="flex items-center justify-between gap-2 px-3 py-2" style={{ background: color }}>
        <span className="text-[13px] font-medium text-white">{t('chat.preview')}</span>
        <button
          type="button"
          onClick={() => { setLines([]); setFresh(true); }}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] text-portal-ink transition-colors hover:bg-black/10"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {t('chat.preview.reset')}
        </button>
      </div>
      <div ref={listRef} className="flex h-56 flex-col gap-2 overflow-y-auto p-3 text-[13px] leading-relaxed" aria-live="polite" data-testid="chat-preview-lines">
        {lines.map((l, i) => (
          <p
            key={i}
            className={`max-w-[85%] whitespace-pre-wrap rounded-xl px-3 py-2 ${l.role === 'v' ? 'self-end text-white' : l.role === 'a' ? 'self-start bg-white/[0.06] text-q2-mist' : 'self-center text-[12px] text-q2-fog'}`}
            style={l.role === 'v' ? { background: color } : undefined}
          >
            {l.text}
          </p>
        ))}
      </div>
      <form
        className="flex gap-2 border-t border-white/[0.07] p-2"
        onSubmit={(e) => { e.preventDefault(); void send(); }}
      >
        <input
          className={`${fieldCls} min-w-0 flex-1`}
          value={text}
          maxLength={1000}
          placeholder={t('chat.preview.ph')}
          aria-label={t('chat.preview.ph')}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className={buttonCls} disabled={busy || !text.trim()} aria-label={t('chat.preview.send')}>
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

export default function ChatChannelsSection() {
  const { t, lang } = usePortalT();
  const [s, setS] = useState<ChatSettings | null>(null);
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [webmaster, setWebmaster] = useState('');
  const [sendState, setSendState] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [suggested, setSuggested] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [domains, setDomains] = useState('');
  const [color, setColor] = useState('#F5F5F7');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState<'snippet' | 'link' | 'chat' | null>(null);

  useEffect(() => {
    let alive = true;
    api.get<ChatSettings>('/my-dashboard/chat/settings')
      .then(({ data }) => {
        if (!alive) return;
        setS(data);
        /* Le domaine d'office: celui du site déclaré ou d'un courriel pro, à valider d'un clic. */
        const fill = data.allowedDomains.length === 0 && data.suggestedDomain;
        setDomains(fill ? data.suggestedDomain! : data.allowedDomains.join('\n'));
        setSuggested(Boolean(fill));
        setColor(data.brandColor);
      })
      .catch(() => alive && setLoadError(true));
    return () => { alive = false; };
  }, []);

  if (loadError) return <p className="px-4 py-3 text-[13px] text-q2-fog">{t('chat.loadError')}</p>;
  if (!s) return <div className="h-24 animate-pulse" aria-hidden="true" />;

  const save = async (patch: Partial<ChatSettings>) => {
    setBusy(true);
    setStatus(null);
    try {
      const { data } = await api.put<ChatSettings>('/my-dashboard/chat/settings', patch);
      setS(data);
      if (data.allowedDomains.length) { setDomains(data.allowedDomains.join('\n')); setSuggested(false); }
      setColor(data.brandColor);
      setStatus({ kind: 'ok', text: t('chat.saved') });
    } catch (err: any) {
      const code = err?.response?.status;
      const reason = err?.response?.data?.error;
      setStatus({
        kind: 'error',
        text: code === 403 ? t('chat.managerOnly') : reason === 'no_calendar' ? t('chat.page.noCalendar') : t('chat.error'),
      });
    } finally {
      setBusy(false);
    }
  };

  const snippet = widgetSnippet(s);
  const domainList = () => domains.split(/[\s,]+/).filter(Boolean);

  const sendInstructions = async () => {
    const email = webmaster.trim();
    if (!email || sending) return;
    setSending(true);
    setSendState(null);
    try {
      await api.post('/my-dashboard/chat/send-instructions', { email, lang });
      setSendState({ kind: 'ok', text: t('chat.send.ok', { email }) });
      setWebmaster('');
    } catch (err: any) {
      const code = err?.response?.status;
      const reason = err?.response?.data?.error;
      setSendState({
        kind: 'error',
        text: code === 403 ? t('chat.managerOnly') : reason === 'bad_email' ? t('chat.send.bad') : code === 429 ? t('chat.send.limit') : t('chat.send.error'),
      });
    } finally {
      setSending(false);
    }
  };

  const copy = async (text: string = snippet, which: 'snippet' | 'link' | 'chat' = 'snippet') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      setCopied(null);
    }
  };

  return (
    <div className="divide-y divide-white/[0.07]">
      <div className="px-4 py-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[14px] text-q2-mist">{t('chat.widget')}</p>
            <p className="mt-0.5 text-[12px] text-q2-fog">{t('chat.widget.d')}</p>
          </div>
          <Switch
            checked={s.widgetEnabled}
            label={t('chat.widget')}
            disabled={busy}
            /* Allumer avec un domaine proposé l'enregistre du même geste: c'est ce qui évite un chat allumé qui ne s'affiche nulle part. */
            onChange={(v) => void save(v && s.allowedDomains.length === 0 && domainList().length ? { widgetEnabled: v, allowedDomains: domainList() } : { widgetEnabled: v })}
          />
        </div>

        <div className="mt-4 rounded-xl border border-white/[0.07] bg-q2-obsidian p-3.5">
          <p className="text-[13px] font-medium text-q2-mist">{t('chat.link')}</p>
          <p className="mt-0.5 text-[12px] text-q2-fog">{t('chat.link.d')}</p>
          {s.widgetEnabled && s.chatLinkUrl ? (
            <div className="mt-2.5 flex flex-wrap items-stretch gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-xl border border-white/[0.07] bg-q2-carbon px-3 py-2 text-[12px] text-q2-mist" data-testid="chat-link-url">
                {s.chatLinkUrl}
              </code>
              <button type="button" className={buttonCls} onClick={() => void copy(s.chatLinkUrl!, 'chat')}>
                {copied === 'chat' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                {copied === 'chat' ? t('chat.copied') : t('chat.copy')}
              </button>
              <a className={buttonCls} href={s.chatLinkUrl} target="_blank" rel="noreferrer">{t('chat.open')}</a>
            </div>
          ) : (
            <p className="mt-2 text-[12px] text-q2-fog">{t('chat.link.off')}</p>
          )}
        </div>

        <p className="mt-6 text-[14px] text-q2-mist">{t('chat.onSite')}</p>
        <p className="mt-0.5 text-[12px] text-q2-fog">{t('chat.onSite.d')}</p>

        <label className="mt-4 block text-[13px] text-q2-mist" htmlFor="chat-domains">{t('chat.domains')}</label>
        <p className="mt-0.5 text-[12px] text-q2-fog">{t('chat.domains.d')}</p>
        <textarea
          id="chat-domains"
          rows={3}
          className={`${fieldCls} mt-1.5 w-full font-mono`}
          value={domains}
          spellCheck={false}
          onChange={(e) => { setDomains(e.target.value); setSuggested(false); }}
        />
        {suggested && <p className="mt-1 text-[12px] text-q2-fog" data-testid="chat-domain-suggested">{t('chat.domains.suggested')}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-[13px] text-q2-mist">
            {t('chat.color')}
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded-lg border border-white/[0.12] bg-transparent"
            />
          </label>
          <button
            type="button"
            className={buttonCls}
            disabled={busy}
            onClick={() => void save({ allowedDomains: domainList(), brandColor: color })}
          >
            {t('chat.save')}
          </button>
          {status && (
            <span role="status" className={`text-[12px] ${status.kind === 'ok' ? 'text-q2-fog' : 'text-[#f2a7a7]'}`}>{status.text}</span>
          )}
        </div>

        <p className="mt-5 text-[13px] text-q2-mist">{t('chat.snippet')}</p>
        <p className="mt-0.5 text-[12px] text-q2-fog">{t('chat.snippet.d')}</p>
        <div className="mt-1.5 flex items-stretch gap-2">
          <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-xl border border-white/[0.07] bg-q2-obsidian px-3 py-2 text-[12px] text-q2-mist" data-testid="chat-snippet">
            {snippet}
          </code>
          <button type="button" className={buttonCls} onClick={() => void copy()}>
            {copied === 'snippet' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copied === 'snippet' ? t('chat.copied') : t('chat.copy')}
          </button>
        </div>

        <p className="mt-5 text-[13px] text-q2-mist" id="chat-guide-label">{t('chat.guide')}</p>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-labelledby="chat-guide-label">
          {GUIDE_PLATFORMS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={platform === p}
              onClick={() => setPlatform(platform === p ? null : p)}
              className={`rounded-full border px-3 py-1.5 text-[12px] transition-colors active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-q2-lift ${
                platform === p ? 'border-q2-mist bg-q2-mist text-q2-carbon' : 'border-white/[0.12] text-q2-mist hover:bg-white/[0.06]'
              }`}
            >
              {p === 'other' ? t('chat.guide.otherName') : PLATFORM_NAMES[p]}
            </button>
          ))}
        </div>
        {platform && (
          <p className="mt-2.5 rounded-xl border border-white/[0.07] bg-q2-obsidian px-3 py-2.5 text-[13px] leading-relaxed text-q2-mist" data-testid="chat-guide-steps">
            {t(`chat.guide.${platform}` as PortalKey)}
          </p>
        )}

        <div className="mt-5">
          <label className="block text-[13px] text-q2-mist" htmlFor="chat-webmaster">{t('chat.send.title')}</label>
          <p className="mt-0.5 text-[12px] text-q2-fog">{t('chat.send.d')}</p>
          <form className="mt-1.5 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void sendInstructions(); }}>
            <input
              id="chat-webmaster"
              type="email"
              autoComplete="off"
              className={`${fieldCls} min-w-0 flex-1`}
              placeholder={t('chat.send.ph')}
              value={webmaster}
              onChange={(e) => setWebmaster(e.target.value)}
            />
            <button type="submit" className={buttonCls} disabled={sending || !webmaster.trim()}>
              <Send className="h-4 w-4" aria-hidden="true" />
              {t('chat.send.cta')}
            </button>
          </form>
          {sendState && (
            <p role="status" className={`mt-1.5 text-[12px] ${sendState.kind === 'ok' ? 'text-q2-fog' : 'text-[#f2a7a7]'}`}>{sendState.text}</p>
          )}
        </div>

        <p className="mt-5 text-[12px] text-q2-fog">{t('chat.preview.d')}</p>
        <PreviewChat color={color} />
      </div>

      {s.bookingPageUrl && (
        <div className="px-4 py-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[14px] text-q2-mist">{t('chat.page.title')}</p>
              <p className="mt-0.5 text-[12px] text-q2-fog">{t('chat.page.d')}</p>
              {!s.bookingReady && <p className="mt-1 text-[12px] text-q2-fog">{t('chat.page.noCalendar')}</p>}
            </div>
            <Switch
              checked={Boolean(s.bookingPageEnabled)}
              label={t('chat.page.title')}
              disabled={busy || (!s.bookingReady && !s.bookingPageEnabled)}
              onChange={(v) => void save({ bookingPageEnabled: v })}
            />
          </div>
          {s.bookingPageEnabled && (
            <>
              <p className="mt-4 text-[13px] text-q2-mist">{t('chat.page.link')}</p>
              <div className="mt-1.5 flex flex-wrap items-stretch gap-2">
                <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-xl border border-white/[0.07] bg-q2-obsidian px-3 py-2 text-[12px] text-q2-mist" data-testid="booking-page-url">
                  {s.bookingPageUrl}
                </code>
                <button type="button" className={buttonCls} onClick={() => void copy(s.bookingPageUrl!, 'link')}>
                  {copied === 'link' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                  {copied === 'link' ? t('chat.copied') : t('chat.copy')}
                </button>
                <a className={buttonCls} href={s.bookingPageUrl} target="_blank" rel="noreferrer">{t('chat.page.open')}</a>
              </div>
            </>
          )}
        </div>
      )}

      <div className="px-4 py-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[14px] text-q2-mist">{t('chat.sms')}</p>
            <p className="mt-0.5 text-[12px] text-q2-fog">
              {s.smsLine ? t('chat.sms.d', { line: s.smsLine }) : t('chat.sms.noLine')}
            </p>
            {s.smsLine && !s.smsReady && <p className="mt-1 text-[12px] text-q2-fog">{t('chat.sms.notReady')}</p>}
          </div>
          <Switch
            checked={s.smsAutoReplyEnabled}
            label={t('chat.sms')}
            disabled={busy || !s.smsLine}
            onChange={(v) => void save({ smsAutoReplyEnabled: v })}
          />
        </div>
      </div>
    </div>
  );
}
