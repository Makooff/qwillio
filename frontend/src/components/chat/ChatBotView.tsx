import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, Bot, Mic, Plus, RefreshCw, X } from '../icons';

/**
 * Le chat tel que le VISITEUR le voit: en-tête au nom du commerce, bulles,
 * propositions en un geste, zone de saisie à la manière de l'assistant du
 * portail. Une seule vue pour l'aperçu du portail et la page publique, sinon
 * l'aperçu montre au gérant un chat qui n'est pas celui de ses clients.
 *
 * Elle n'appelle rien: le parent envoie, elle affiche.
 */

export interface ChatBotMessage { role: 'a' | 'v' | 'e'; text: string; image?: string }

export interface ChatBotTexts {
  ai: string;
  online: string;
  placeholder: string;
  send: string;
  typing: string;
  note: string;
  reset?: string;
  attach?: string;
  dictate?: string;
  removeImage?: string;
}

interface Props {
  businessName: string;
  /** Le portrait de l'agent, le même que dans le portail. */
  avatar?: string | null;
  agentName: string | null;
  color: string;
  texts: ChatBotTexts;
  messages: ChatBotMessage[];
  busy: boolean;
  disabled?: boolean;
  /** Propositions en un geste, montrées tant que le visiteur n'a rien écrit. */
  suggestions?: string[];
  onSend: (text: string, image?: string) => void;
  onReset?: () => void;
  /** Chat boosté: photo jointe et dictée. */
  allowImage?: boolean;
  allowVoice?: boolean;
  /** `frame`: carte posée dans une page. `page`: plein écran. */
  variant?: 'frame' | 'page';
  lang?: string;
  footer?: ReactNode;
}

const MAX_SIDE = 1280;

/** Réduit la photo avant l'envoi: un cliché de téléphone pèse plusieurs Mo. */
export async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('image illisible'));
      i.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function speechCtor(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

export default function ChatBotView({
  businessName, avatar, agentName, color: _color, texts, messages, busy, disabled, suggestions = [], onSend, onReset,
  allowImage, allowVoice, variant = 'frame', lang = 'fr', footer,
}: Props) {
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<any>(null);
  const initial = (businessName || '?').trim().charAt(0).toUpperCase();
  const voiceOk = Boolean(allowVoice && speechCtor());
  const visitorSpoke = messages.some((m) => m.role === 'v');
  const hasContent = Boolean(text.trim() || image);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  useEffect(() => () => recRef.current?.abort?.(), []);

  const submit = (value = text) => {
    const t = value.trim();
    if ((!t && !image) || busy || disabled) return;
    onSend(t, image ?? undefined);
    setText('');
    setImage(null);
    if (taRef.current) taRef.current.style.height = 'auto';
  };

  const dictate = () => {
    if (listening) { recRef.current?.stop?.(); return; }
    const Ctor = speechCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = lang === 'nl' ? 'nl-BE' : lang === 'en' ? 'en-GB' : 'fr-BE';
    rec.interimResults = true;
    rec.continuous = false;
    const before = text ? `${text.trim()} ` : '';
    rec.onresult = (e: any) => {
      let said = '';
      for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript;
      setText(before + said);
    };
    rec.onend = () => { setListening(false); recRef.current = null; };
    rec.onerror = () => { setListening(false); recRef.current = null; };
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const page = variant === 'page';
  const wrap = page ? 'mx-auto w-full max-w-[720px]' : '';

  /* Le design de l'assistant du portail, au pixel près: portrait de l'agent,
     réponses en texte nu (pas de carte), carte claire pour ce que le visiteur
     écrit, saisie en deux rangées. Aucune couleur de marque ici: la page est
     dans la DA de Qwillio, et le gris est le même partout. */
  return (
    <div
      className={page
        ? 'flex h-[100dvh] flex-col bg-portal-bg font-outfit text-portal-ink'
        : 'flex flex-col overflow-hidden rounded-[24px] border border-portal-line bg-portal-bg font-outfit text-portal-ink'}
      data-testid="chatbot-view"
    >
      <header className="border-b border-portal-line px-4 py-3">
        <div className={`flex items-center gap-3 ${wrap}`}>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-portal-field">
            {avatar
              ? <img src={avatar} alt="" aria-hidden="true" className="h-full w-full object-cover"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
              : <Bot size={18} className="text-portal-ink" aria-hidden="true" />}
          </div>
          <div className="min-w-0 flex-1">
            {page
              ? <h1 className="truncate text-[16px] font-semibold tracking-tight text-portal-ink">{businessName}</h1>
              : <p className="truncate text-[15px] font-semibold tracking-tight text-portal-ink">{businessName}</p>}
            <p className="flex items-center gap-1.5 truncate text-[12.5px] text-portal-sec">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#34C759]" aria-hidden="true" />
              <span className="truncate">{agentName ? `${agentName} · ${texts.ai}` : texts.ai}</span>
            </p>
          </div>
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              aria-label={texts.reset}
              title={texts.reset}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-portal-raise text-portal-ink transition-colors hover:bg-portal-strong active:scale-[0.97]"
            >
              <RefreshCw size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      <div
        ref={listRef}
        className={`overflow-y-auto ${page ? 'min-h-0 flex-1' : 'h-[380px]'}`}
        aria-live="polite"
        data-testid="chat-preview-lines"
      >
        <ol className={`flex flex-col gap-3 px-4 py-5 ${wrap}`}>
          {messages.map((m, i) => (
            <li key={i} className={`flex ${m.role === 'v' ? 'justify-end' : m.role === 'e' ? 'justify-center' : 'justify-start'}`}>
              {m.role === 'e' ? (
                <p className="max-w-[90%] text-center text-[12.5px] leading-snug text-portal-ter">{m.text}</p>
              ) : m.role === 'v' ? (
                <div className="max-w-[82%] overflow-hidden rounded-[20px] bg-portal-ink text-[15px] leading-[1.38] text-portal-bg">
                  {m.image && <img src={m.image} alt="" className="block max-h-56 w-full object-cover" />}
                  {m.text && <p className="whitespace-pre-wrap break-words px-4 py-2.5">{m.text}</p>}
                </div>
              ) : (
                <p className="max-w-[88%] whitespace-pre-wrap break-words py-1 pl-0.5 pr-2 text-[16px] font-light leading-[1.42] text-portal-ink">{m.text}</p>
              )}
            </li>
          ))}
          {busy && (
            <li className="flex justify-start" aria-label={texts.typing}>
              <span className="flex items-center gap-1 py-2 pl-0.5" aria-hidden="true">
                {[0, 1, 2].map((d) => (
                  <span key={d} className="h-1.5 w-1.5 animate-pulse rounded-full bg-portal-sec" style={{ animationDelay: `${d * 160}ms` }} />
                ))}
              </span>
            </li>
          )}
        </ol>
      </div>

      <div className={page ? 'pb-[env(safe-area-inset-bottom)]' : ''}>
        <div className={`px-3 pb-3 ${wrap}`}>
          {!visitorSpoke && suggestions.length > 0 && !disabled && (
            <div className="-mx-3 mb-2 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]" data-testid="chat-suggestions">
              {suggestions.map((sg) => (
                <button
                  key={sg}
                  type="button"
                  onClick={() => submit(sg)}
                  disabled={busy}
                  className="shrink-0 whitespace-nowrap rounded-full bg-portal-raise px-3.5 py-2 text-[13.5px] text-portal-ink transition-colors hover:bg-portal-strong active:scale-[0.97] disabled:opacity-40"
                >
                  {sg}
                </button>
              ))}
            </div>
          )}

          <div
            className="rounded-3xl border p-2 transition-colors"
            style={{ background: '#111111', borderColor: listening ? 'rgba(239,68,68,0.6)' : 'rgba(255,255,255,0.07)' }}
          >
            {image && (
              <div className="relative m-1.5 inline-block">
                <img src={image} alt="" className="h-16 w-16 rounded-xl object-cover" />
                <button
                  type="button"
                  onClick={() => setImage(null)}
                  aria-label={texts.removeImage}
                  className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-portal-bg text-portal-ink ring-1 ring-white/[0.12]"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            )}
            <label className="sr-only" htmlFor={`qw-chat-${variant}`}>{texts.placeholder}</label>
            <textarea
              id={`qw-chat-${variant}`}
              ref={taRef}
              rows={1}
              value={text}
              maxLength={1000}
              disabled={disabled}
              onChange={(e) => {
                setText(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
              }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
              placeholder={texts.placeholder}
              className="flex min-h-[40px] w-full resize-none bg-transparent px-3 py-2 text-[16px] text-portal-ink placeholder:text-portal-ter focus:outline-none focus-visible:outline-none disabled:opacity-50 sm:text-[15px]"
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1">
                {allowImage && (
                  <>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f && f.type.startsWith('image/')) setImage(await shrinkImage(f).catch(() => null));
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={disabled}
                      aria-label={texts.attach}
                      className="grid h-9 w-9 place-items-center rounded-full text-portal-sec transition-colors hover:bg-portal-raise hover:text-portal-ink active:scale-[0.97] disabled:opacity-40"
                    >
                      <Plus size={18} aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {voiceOk && (
                  <button
                    type="button"
                    onClick={dictate}
                    disabled={disabled}
                    aria-label={texts.dictate}
                    aria-pressed={listening}
                    className="grid h-9 w-9 place-items-center rounded-full text-portal-sec transition-colors hover:bg-portal-raise hover:text-portal-ink active:scale-[0.97] disabled:opacity-40"
                  >
                    <Mic size={17} aria-hidden="true" style={listening ? { color: '#F87171' } : undefined} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => submit()}
                  disabled={!hasContent || busy || disabled}
                  aria-label={texts.send}
                  className="grid h-10 w-10 place-items-center rounded-full transition-[transform,background-color,color] duration-150 active:scale-[0.97] disabled:cursor-default"
                  style={{
                    background: hasContent ? '#EDEDF2' : 'rgba(255,255,255,0.06)',
                    color: hasContent ? '#141417' : '#A1A1A8',
                  }}
                >
                  <ArrowUp size={17} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
          <p className="mt-2 text-center text-[11.5px] text-portal-ter">{texts.note}</p>
          {footer}
        </div>
      </div>
    </div>
  );
}
