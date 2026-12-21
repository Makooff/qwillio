import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { apiBaseUrl } from '../../services/api';
import ChatBotView, { type ChatBotMessage } from '../../components/chat/ChatBotView';
import { pickLang, type Lang } from '../../utils/public-page';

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
    off: "Ce chat n'est pas disponible pour le moment.", typing: 'Réponse en cours', note: 'Les réponses sont écrites par une IA.', online: 'En ligne',
    attach: 'Joindre une photo', dictate: 'Dicter', remove: 'Retirer la photo',
    s1: 'Prendre rendez-vous', s2: 'Vos horaires ?', s3: 'Vos tarifs ?', s4: 'Être rappelé',
  },
  nl: {
    title: 'Schrijf ons', ai: 'AI-assistent', hi: 'Goedendag, hoe kan ik u helpen?', ph: 'Uw bericht',
    send: 'Versturen', err: 'Het bericht is niet verstuurd. Probeer het zo opnieuw.', full: 'Dit gesprek is afgelopen. Bel ons voor de rest.',
    off: 'Deze chat is momenteel niet beschikbaar.', typing: 'Antwoord wordt geschreven', note: 'De antwoorden worden door een AI geschreven.', online: 'Online',
    attach: 'Foto toevoegen', dictate: 'Dicteren', remove: 'Foto verwijderen',
    s1: 'Afspraak maken', s2: 'Uw openingsuren?', s3: 'Uw prijzen?', s4: 'Teruggebeld worden',
  },
  en: {
    title: 'Write to us', ai: 'AI assistant', hi: 'Hello, how can I help you?', ph: 'Your message',
    send: 'Send', err: 'The message was not sent. Please try again in a moment.', full: 'This conversation has ended. Please call us to continue.',
    off: 'This chat is not available right now.', typing: 'Writing a reply', note: 'Replies are written by an AI.', online: 'Online',
    attach: 'Attach a photo', dictate: 'Dictate', remove: 'Remove photo',
    s1: 'Book an appointment', s2: 'Your opening hours?', s3: 'Your prices?', s4: 'Get a call back',
  },
};

interface Config { color: string; businessName: string; agentName: string | null; greeting: string | null; boost?: boolean; avatar?: string | null }
type Msg = ChatBotMessage;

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

  async function send(t: string, image?: string) {
    if ((!t && !image) || busy || ended) return;
    setMessages((m) => [...m, { role: 'v', text: t, image }]);
    setBusy(true);
    try {
      const r = await fetch(`${base}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId: visitorIdFor(key), conversationId: conv.current || undefined, text: t, image, lang, pageUrl: window.location.href.slice(0, 500) }),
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
    }
  }

  const shell = (children: ReactNode) => (
    <main lang={lang} className="flex min-h-[100dvh] flex-col bg-portal-bg font-outfit text-portal-ink antialiased">
      {children}
    </main>
  );

  if (state === 'loading') {
    return shell(
      <div className="mx-auto w-full max-w-[720px] space-y-4 px-4 py-8" aria-hidden="true">
        <div className="h-12 w-56 animate-pulse rounded-xl bg-white/[0.06]" />
        <div className="h-24 w-3/4 animate-pulse rounded-2xl bg-white/[0.04]" />
      </div>,
    );
  }
  if (state === 'off' || !config) {
    return shell(
      <div className="flex flex-1 items-center justify-center px-6">
        <p className="max-w-[360px] text-center text-[15px] text-portal-sec">{tr('off')}</p>
      </div>,
    );
  }

  return shell(
    <ChatBotView
      variant="page"
      businessName={config.businessName}
      avatar={config.avatar ?? null}
      agentName={config.agentName}
      color={config.color}
      lang={lang}
      messages={messages}
      busy={busy}
      disabled={ended}
      suggestions={[tr('s1'), tr('s2'), tr('s3'), tr('s4')]}
      onSend={(t, image) => void send(t, image)}
      allowImage={Boolean(config.boost)}
      allowVoice={Boolean(config.boost)}
      texts={{
        ai: tr('ai'), online: tr('online'), placeholder: tr('ph'), send: tr('send'), typing: tr('typing'), note: tr('note'),
        attach: tr('attach'), dictate: tr('dictate'), removeImage: tr('remove'),
      }}
    />,
  );
}
