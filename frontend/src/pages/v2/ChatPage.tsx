import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { apiBaseUrl } from '../../services/api';
import { Send } from '../../components/icons';
import { inkOn, pickLang, type Lang } from '../../utils/public-page';

/**
 * `/chat/<clé>`: le réceptionniste écrit d'un commerce, sans une ligne de code.
 * Le lien se met derrière un bouton « Écrivez-nous », dans une bio Instagram
 * ou une signature de courriel. C'est le même moteur que le widget, par les
 * mêmes routes: le backend accepte l'origine de Qwillio en plus des domaines du
 * client, et seulement si le gérant a allumé le chat.
 *
 * `fetch` et pas l'instance axios: celle-ci ajoute le jeton d'un gérant
 * connecté, et un en-tête Authorization ferait échouer le contrôle CORS du
 * widget, qui n'autorise que Content-Type.
 */

const T: Record<Lang, Record<string, string>> = {
  fr: {
    title: 'Écrivez-nous', ai: 'Assistant IA', hi: 'Bonjour, comment puis-je vous aider ?', ph: 'Votre message',
    send: 'Envoyer', err: "Le message n'est pas parti. Réessayez dans un instant.", full: 'Cette conversation est terminée. Appelez-nous pour la suite.',
    off: "Ce chat n'est pas disponible pour le moment.", typing: 'Réponse en cours', note: 'Les réponses sont écrites par une IA.',
  },
  nl: {
    title: 'Schrijf ons', ai: 'AI-assistent', hi: 'Goedendag, hoe kan ik u helpen?', ph: 'Uw bericht',
    send: 'Versturen', err: 'Het bericht is niet verstuurd. Probeer het zo opnieuw.', full: 'Dit gesprek is afgelopen. Bel ons voor de rest.',
    off: 'Deze chat is momenteel niet beschikbaar.', typing: 'Antwoord wordt geschreven', note: 'De antwoorden worden door een AI geschreven.',
  },
  en: {
    title: 'Write to us', ai: 'AI assistant', hi: 'Hello, how can I help you?', ph: 'Your message',
    send: 'Send', err: 'The message was not sent. Please try again in a moment.', full: 'This conversation has ended. Please call us to continue.',
    off: 'This chat is not available right now.', typing: 'Writing a reply', note: 'Replies are written by an AI.',
  },
};

interface Config { color: string; businessName: string; agentName: string | null; greeting: string | null }
interface Msg { role: 'a' | 'v' | 'e'; text: string }

function store(k: string, v?: string): string | null {
  try {
    if (v === undefined) return localStorage.getItem(k);
    localStorage.setItem(k, v);
  } catch { /* navigation privée: la conversation vit le temps de la page */ }
  return null;
}

function visitorIdFor(key: string): string {
  const existing = store(`qwc_v_${key}`);
  if (existing && /^[A-Za-z0-9_-]{6,64}$/.test(existing)) return existing;
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  store(`qwc_v_${key}`, id);
  return id;
}

export default function ChatPage() {
  const { key = '' } = useParams();
  const [params] = useSearchParams();
  const lang = pickLang(params.get('lang'), typeof navigator !== 'undefined' ? navigator.language : undefined);
  const tr = (k: string) => T[lang][k];
  const base = `${apiBaseUrl}/chat-widget/${encodeURIComponent(key)}`;

  const [config, setConfig] = useState<Config | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'off'>('loading');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState(false);
  const conv = useRef<string>(store(`qwc_c_${key}`) || '');
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let alive = true;
    fetch(`${base}/config?lang=${lang}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((c: (Config & { enabled?: boolean }) | null) => {
        if (!alive) return;
        if (!c?.enabled) { setState('off'); return; }
        setConfig(c);
        setMessages([{ role: 'a', text: c.greeting || T[lang].hi }]);
        setState('ready');
      })
      .catch(() => alive && setState('off'));
    return () => { alive = false; };
  }, [base, lang]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const t = text.trim();
    if (!t || busy || ended) return;
    setText('');
    setMessages((m) => [...m, { role: 'v', text: t }]);
    setBusy(true);
    try {
      const r = await fetch(`${base}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId: visitorIdFor(key), conversationId: conv.current || undefined, text: t, lang, pageUrl: window.location.href.slice(0, 500) }),
      });
      const d = r.ok ? await r.json() : await r.json().catch(() => null);
      if (r.status === 429 && d?.error === 'conversation_full') {
        setEnded(true);
        setMessages((m) => [...m, { role: 'e', text: T[lang].full }]);
      } else if (!r.ok || !d?.reply) {
        setMessages((m) => [...m, { role: 'e', text: T[lang].err }]);
      } else {
        if (d.conversationId) { conv.current = d.conversationId; store(`qwc_c_${key}`, d.conversationId); }
        setMessages((m) => [...m, { role: 'a', text: d.reply }]);
      }
    } catch {
      setMessages((m) => [...m, { role: 'e', text: T[lang].err }]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  const shell = (children: ReactNode) => (
    <main lang={lang} className="flex min-h-[100dvh] flex-col bg-[#0B0B0D] font-outfit text-[#F5F5F7] antialiased">
      {children}
    </main>
  );

  if (state === 'loading') {
    return shell(
      <div className="mx-auto w-full max-w-[720px] space-y-4 px-4 py-8" aria-hidden="true">
        <div className="h-12 w-56 animate-pulse rounded-xl bg-white/[0.05]" />
        <div className="h-24 w-3/4 animate-pulse rounded-2xl bg-white/[0.04]" />
      </div>,
    );
  }
  if (state === 'off' || !config) {
    return shell(
      <div className="flex flex-1 items-center justify-center px-6">
        <p className="max-w-[360px] text-center text-[15px] text-white/70">{tr('off')}</p>
      </div>,
    );
  }

  const accent = config.color;
  const onAccent = inkOn(accent);
  const initial = (config.businessName || '?').trim().charAt(0).toUpperCase();

  return shell(
    <>
      <header className="border-b border-white/[0.07]">
        <div className="mx-auto flex w-full max-w-[720px] items-center gap-3.5 px-4 py-4">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-[18px] font-semibold"
            style={{ background: accent, color: onAccent }}
            aria-hidden="true"
          >
            {initial}
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-[18px] font-semibold leading-tight tracking-tight">{config.businessName}</h1>
            <p className="truncate text-[13px] text-white/55">
              {config.agentName ? `${config.agentName}, ${tr('ai').toLowerCase()}` : tr('ai')}
            </p>
          </div>
        </div>
      </header>

      <div ref={listRef} className="flex-1 overflow-y-auto" aria-live="polite" aria-label={tr('title')}>
        <ol className="mx-auto flex w-full max-w-[720px] flex-col gap-2.5 px-4 py-6">
          {messages.map((m, i) => (
            <li key={i} className={`flex ${m.role === 'v' ? 'justify-end' : 'justify-start'}`}>
              <p
                className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed ${
                  m.role === 'v'
                    ? 'rounded-br-md'
                    : m.role === 'e'
                      ? 'border border-white/[0.08] bg-white/[0.02] text-white/65'
                      : 'rounded-bl-md border border-white/[0.07] bg-white/[0.04] text-white/90'
                }`}
                style={m.role === 'v' ? { background: accent, color: onAccent } : undefined}
              >
                {m.text}
              </p>
            </li>
          ))}
          {busy && (
            <li className="flex justify-start" aria-label={tr('typing')}>
              <span className="flex items-center gap-1 rounded-2xl rounded-bl-md border border-white/[0.07] bg-white/[0.04] px-4 py-3.5" aria-hidden="true">
                {[0, 1, 2].map((d) => (
                  <span key={d} className="h-1.5 w-1.5 animate-pulse rounded-full bg-white/50" style={{ animationDelay: `${d * 160}ms` }} />
                ))}
              </span>
            </li>
          )}
        </ol>
      </div>

      <form onSubmit={(e) => void send(e)} className="border-t border-white/[0.07] bg-[#0B0B0D] pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex w-full max-w-[720px] items-end gap-2 px-4 py-3">
          <label className="sr-only" htmlFor="qw-chat-input">{tr('ph')}</label>
          <textarea
            id="qw-chat-input"
            ref={inputRef}
            rows={1}
            value={text}
            maxLength={1000}
            disabled={ended}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
            placeholder={tr('ph')}
            className="max-h-40 min-h-[46px] flex-1 resize-none rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-[16px] text-white placeholder:text-white/35 transition-colors focus:border-white/[0.22] focus:outline-none focus-visible:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!text.trim() || busy || ended}
            aria-label={tr('send')}
            className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl transition-[transform,opacity] active:scale-[0.97] disabled:opacity-35"
            style={{ background: accent, color: onAccent }}
          >
            <Send size={18} aria-hidden="true" />
          </button>
        </div>
        <p className="mx-auto w-full max-w-[720px] px-4 pb-3 text-[12px] text-white/40">{tr('note')}</p>
      </form>
    </>,
  );
}
