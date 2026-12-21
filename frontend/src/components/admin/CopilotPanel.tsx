import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import api from '../../services/api';
import { pro } from '../../styles/pro-theme';
import SlideSheet from '../ui/SlideSheet';
import ToastContainer from '../ui/Toast';
import { useToast } from '../../hooks/useToast';
import OutreachSheet, { loadSender, type OutreachPreset, type OutreachTarget } from './OutreachSheet';
import { ArrowUp, Calendar, Check, ChevronRight, CreditCard, Mail, MessageSquare, Phone, RotateCcw, Search, Sparkles, UserPlus, Users, X } from '../icons';
import LoadingDots from '../ui/LoadingDots';

/**
 * L'agent du tableau de bord admin.
 *
 * On lui écrit ce qu'on veut, comme à un collègue : « envoie un mail de
 * présentation au cabinet Dupont », « où en est le client Leroy ? », « mets-moi
 * la liste du jour par mail ». Il cherche la fiche, la lit, et AGIT : il envoie,
 * note, change un statut. Les refus d'envoi (désinscription, adresse en échec,
 * accord du destinataire) sont tenus par le serveur, pas par cet écran. Un
 * brouillon, quand il en prépare un, s'ouvre dans la fiche d'envoi habituelle.
 * Les gestes qui engagent (conversion, ligne, recherche payante) arrivent
 * en carte « Confirmer » : c'est ce clic, pas le modèle, qui les exécute.
 */

export interface CopilotDraft {
  kind: 'outreach';
  channel: 'email' | 'sms';
  templateId: string;
  prospectId: string | null;
  businessName: string | null;
  to: string | null;
  vars: Record<string, string>;
  subject: string | null;
  excerpt: string;
  from: string | null;
  recipientProblem: string | null;
  consentRequired: boolean;
  status: 'draft' | 'sent';
}

interface Activity { tool: string; label: string; ok: boolean; prospectId?: string }

/** Un geste que l'agent propose et que SEUL le clic du fondateur exécute. */
export interface CopilotPending {
  tool: string;
  label: string;
  details: string[];
  token: string;
  /** Ce que le clic a donné, une fois tranché. */
  state?: 'done' | 'failed' | 'cancelled';
  result?: string;
}

export interface CopilotTurn {
  role: 'user' | 'assistant';
  content: string;
  drafts?: CopilotDraft[];
  activity?: Activity[];
  pending?: CopilotPending[];
  /** Vrai quand la réponse est un message d'erreur, pas une réponse du modèle. */
  failed?: boolean;
}

const STORE_KEY = 'qwillio.admin.copilot';

type Suggestion = { label: string; text: string; icon: typeof Sparkles; complete?: boolean };

/* Trois familles, dans l'ordre où la journée les pose. Une suggestion
   « complète » part telle quelle ; les autres remplissent la saisie et
   attendent le nom. */
const SUGGESTION_GROUPS: { title: string; items: Suggestion[] }[] = [
  { title: 'Aujourd’hui', items: [
    { label: 'Je fais quoi aujourd’hui ?', text: 'Je fais quoi aujourd’hui ? Donne-moi les priorités.', icon: Calendar, complete: true },
    { label: 'Envoie-moi le post du jour', text: 'Envoie-moi le post à poster aujourd’hui.', icon: Sparkles, complete: true },
    { label: 'Envoie-moi la liste du jour', text: 'Envoie-moi par mail la liste des prospects à appeler aujourd’hui, avec leur numéro.', icon: Phone, complete: true },
  ] },
  { title: 'Prospects', items: [
    { label: 'Ajoute un nouveau contact', text: 'Ajoute ce nouveau contact et fais les recherches (colle son mail en dessous) :\n', icon: UserPlus },
    { label: 'Fais des recherches sur…', text: 'Fais des recherches sur ', icon: Search },
    { label: 'Mail de présentation à…', text: 'Envoie un mail de présentation à ', icon: Mail },
    { label: 'Trouve des prospects…', text: 'Trouve-moi de nouveaux prospects : ', icon: Users },
  ] },
  { title: 'Clients', items: [
    { label: 'Où en est le client…', text: 'Fais-moi le point sur le client ', icon: Users },
    { label: 'Mon MRR et les impayés', text: 'Où en est la facturation ? MRR, impayés, essais qui finissent.', icon: CreditCard, complete: true },
    { label: 'Appels reçus cette semaine', text: 'Résume les appels reçus par mes clients cette semaine, leads d’abord.', icon: MessageSquare, complete: true },
  ] },
];

const EASE = [0.16, 1, 0.3, 1] as const;

/** L'avatar de l'agent : une marque, pas un bouton. */
function AgentMark({ size = 32 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="shrink-0 grid place-items-center rounded-full"
      style={{
        width: size, height: size,
        background: `linear-gradient(135deg, ${pro.accent}, ${pro.violet})`,
        color: '#0B0B0D',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.25)',
      }}
    >
      <Sparkles style={{ width: size * 0.45, height: size * 0.45 }} />
    </span>
  );
}

/** **gras** dans une ligne, en nœuds React : jamais de HTML injecté. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4
      ? <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>
      : <Fragment key={i}>{part}</Fragment>);
}

/** Paragraphes et listes à puces, tels que le modèle les écrit. */
export function RichText({ text, color }: { text: string; color: string }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  let para: string[] = [];
  const flushPara = () => {
    if (!para.length) return;
    blocks.push(<p key={blocks.length} className="whitespace-pre-wrap">{inline(para.join('\n'))}</p>);
    para = [];
  };
  const flushList = () => {
    if (!bullets.length) return;
    blocks.push(
      <ul key={blocks.length} className="flex flex-col gap-1">
        {bullets.map((b, i) => (
          <li key={i} className="flex gap-2">
            <span aria-hidden="true" className="mt-[0.6em] h-1 w-1 shrink-0 rounded-full" style={{ background: pro.textTer }} />
            <span className="min-w-0">{inline(b)}</span>
          </li>
        ))}
      </ul>,
    );
    bullets = [];
  };
  for (const line of text.split('\n')) {
    const m = /^\s*(?:[-•*]|\d+[.)])\s+(.*)$/.exec(line);
    if (m) { flushPara(); bullets.push(m[1]); }
    else if (!line.trim()) { flushPara(); flushList(); }
    else { flushList(); para.push(line); }
  }
  flushPara(); flushList();
  return <div className="flex flex-col gap-2.5 text-[14px] leading-relaxed break-words" style={{ color }}>{blocks}</div>;
}

const PROBLEM: Record<string, string> = {
  missing_recipient: 'Pas de destinataire sur la fiche.',
  invalid_email: 'Adresse invalide.',
  invalid_phone: 'Numéro illisible.',
  opted_out: 'Ce contact s’est désinscrit. Rien ne partira.',
  bounced: 'Cette adresse a déjà rejeté un mail.',
};

function loadTurns(): CopilotTurn[] {
  try {
    const raw = window.sessionStorage.getItem(STORE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(-40) : [];
  } catch { return []; }
}
function saveTurns(turns: CopilotTurn[]) {
  try { window.sessionStorage.setItem(STORE_KEY, JSON.stringify(turns.slice(-40))); } catch { /* sans stockage, la conversation vit le temps de la page */ }
}

/** Le brouillon en carte : à qui, de quoi, et le geste suivant. */
function DraftCard({ draft, onOpen }: { draft: CopilotDraft; onOpen: (d: CopilotDraft) => void }) {
  const Icon = draft.channel === 'sms' ? MessageSquare : Mail;
  const sent = draft.status === 'sent';
  const problem = !sent && draft.recipientProblem ? PROBLEM[draft.recipientProblem] ?? 'Le destinataire pose problème.' : null;
  return (
    <div className="mt-3 rounded-2xl p-4" style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${pro.border}` }}>
      <div className="flex items-center gap-2 text-[12px]" style={{ color: pro.textSec }}>
        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{sent ? 'Envoyé' : 'Brouillon'} {draft.channel === 'sms' ? 'SMS' : 'mail'}{draft.businessName ? ` · ${draft.businessName}` : ''}</span>
        {sent && <Check className="w-3.5 h-3.5 ml-auto" style={{ color: pro.ok }} aria-hidden="true" />}
      </div>
      {draft.subject && <p className="mt-2 text-[14px] font-medium" style={{ color: pro.text }}>{draft.subject}</p>}
      <p className="mt-1 text-[13px] leading-relaxed line-clamp-4 whitespace-pre-line" style={{ color: pro.textSec }}>{draft.excerpt}</p>
      <p className="mt-2 text-[12px] truncate" style={{ color: pro.textTer }}>
        À : {draft.to || 'aucun destinataire'}{draft.from ? ` · De : ${draft.from}` : ''}
      </p>
      {problem && <p className="mt-2 text-[12.5px]" style={{ color: pro.warn }}>{problem}</p>}
      {!sent && <button
        type="button"
        onClick={() => onOpen(draft)}
        className="mt-3 w-full h-10 rounded-xl text-[13.5px] font-medium transition-transform active:scale-[0.97]"
        style={{ background: '#fff', color: '#0a0a0a' }}
      >
        Relire et envoyer
      </button>}
    </div>
  );
}

/** Le geste proposé : ce qu'il fera, et le bouton qui le fait. */
function PendingCard({ item, busy, onConfirm, onCancel }: {
  item: CopilotPending; busy: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const settled = item.state === 'done' || item.state === 'failed' || item.state === 'cancelled';
  return (
    <div className="mt-3 rounded-2xl p-4" style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${pro.border}` }}>
      <p className="text-[14px] font-medium" style={{ color: pro.text }}>{item.label}</p>
      {!!item.details.length && (
        <ul className="mt-1.5 flex flex-col gap-0.5">
          {item.details.map((d, i) => <li key={i} className="text-[12.5px]" style={{ color: pro.textSec }}>{d}</li>)}
        </ul>
      )}
      {settled ? (
        <p className="mt-3 flex items-center gap-1.5 text-[13px]" style={{ color: item.state === 'done' ? pro.ok : pro.textSec }}>
          {item.state === 'done' ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <X className="w-3.5 h-3.5" aria-hidden="true" />}
          {item.state === 'cancelled' ? 'Annulé.' : item.result}
        </p>
      ) : (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="flex-1 h-10 rounded-xl text-[13.5px] font-medium transition-[transform,opacity] active:scale-[0.97] disabled:opacity-50"
            style={{ background: '#fff', color: '#0a0a0a' }}
          >
            {busy ? 'En cours…' : 'Confirmer'}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-10 px-4 rounded-xl text-[13.5px] transition-colors hover:bg-white/[0.08] disabled:opacity-50"
            style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${pro.border}`, color: pro.text }}
          >
            Annuler
          </button>
        </div>
      )}
    </div>
  );
}

interface Props { open: boolean; onClose: () => void }

export default function CopilotPanel({ open, onClose }: Props) {
  const [turns, setTurns] = useState<CopilotTurn[]>(loadTurns);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [outreach, setOutreach] = useState<{ target: OutreachTarget | null; channel: 'email' | 'sms'; preset: OutreachPreset } | null>(null);
  const { toasts, add: toast, remove } = useToast();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { saveTurns(turns); }, [turns]);
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'end' }); }, [turns, pending]);
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 250);
    return () => window.clearTimeout(id);
  }, [open]);

  const ask = useCallback(async (text: string) => {
    const content = text.trim();
    if (!content || pending) return;
    const history = [...turns, { role: 'user' as const, content }];
    setTurns(history);
    setInput('');
    setPending(true);
    try {
      const { data } = await api.post('/admin/copilot', {
        messages: history.filter(t => !t.failed).map(t => ({ role: t.role, content: t.content })),
        sender: loadSender(),
      });
      setTurns(prev => [...prev, {
        role: 'assistant',
        content: String(data?.reply ?? ''),
        drafts: Array.isArray(data?.drafts) ? data.drafts : [],
        activity: Array.isArray(data?.activity) ? data.activity : [],
        pending: Array.isArray(data?.pending) ? data.pending : [],
      }]);
    } catch (err: any) {
      /* La cause d'abord : « ne répond pas » ne dit pas s'il faut attendre,
         recharger le crédit OpenAI ou corriger une clé. */
      const reason = typeof err?.response?.data?.reason === 'string' ? err.response.data.reason : null;
      const content = reason
        ?? (err?.response ? 'L’assistant ne répond pas pour le moment. Réessaie dans un instant.'
          : 'Le serveur ne répond pas (réseau, ou serveur en train de démarrer). Réessaie dans une minute.');
      setTurns(prev => [...prev, { role: 'assistant', content, failed: true }]);
    } finally {
      setPending(false);
      inputRef.current?.focus();
    }
  }, [turns, pending]);

  const settle = (token: string, patch: Partial<CopilotPending>) => {
    setTurns(prev => prev.map(t => t.pending?.some(p => p.token === token)
      ? { ...t, pending: t.pending.map(p => p.token === token ? { ...p, ...patch } : p) }
      : t));
  };

  const confirm = async (item: CopilotPending) => {
    if (confirming) return;
    setConfirming(item.token);
    try {
      const { data } = await api.post('/admin/copilot/confirm', { token: item.token });
      const message = String(data?.message ?? 'C’est fait.');
      settle(item.token, { state: 'done', result: message });
      setTurns(prev => [...prev, { role: 'assistant', content: `Fait : ${message}` }]);
    } catch (err: any) {
      const data = err?.response?.data;
      const message = data?.error === 'invalid_or_expired'
        ? 'Cette confirmation a expiré. Redemande-le à l’agent.'
        : String(data?.message ?? 'L’action n’a pas abouti.');
      settle(item.token, { state: 'failed', result: message });
      toast(message, 'error');
    } finally {
      setConfirming(null);
    }
  };

  const openDraft = (draft: CopilotDraft) => {
    const target: OutreachTarget | null = draft.prospectId
      ? { id: draft.prospectId, businessName: draft.businessName ?? '', email: draft.channel === 'email' ? draft.to ?? undefined : undefined, phone: draft.channel === 'sms' ? draft.to ?? undefined : undefined }
      : null;
    setOutreach({ target, channel: draft.channel, preset: { templateId: draft.templateId, vars: draft.vars, to: draft.to } });
  };

  const suggest = (s: Suggestion) => {
    if (s.complete) { void ask(s.text); return; }
    setInput(s.text);
    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    });
  };

  const reduce = useReducedMotion();
  const enter = reduce
    ? { initial: false as const }
    : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.2, ease: EASE } };

  const footer = (
    <form
      className="w-full"
      onSubmit={e => { e.preventDefault(); void ask(input); }}
    >
      <div
        className="flex items-end gap-2 rounded-2xl p-1.5 pl-3.5 transition-colors focus-within:border-white/25"
        style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${pro.border}` }}
      >
        <label htmlFor="copilot-input" className="sr-only">Votre demande</label>
        <textarea
          id="copilot-input"
          ref={inputRef}
          value={input}
          rows={1}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(input); }
          }}
          placeholder="Une demande, ou colle le mail d’un nouveau contact"
          className="flex-1 min-h-9 max-h-40 resize-none bg-transparent py-2 text-[14px] leading-snug outline-none focus-visible:outline-none placeholder:text-white/35"
          style={{ color: pro.text, fieldSizing: 'content' } as React.CSSProperties}
        />
        <button
          type="submit"
          disabled={!input.trim() || pending}
          aria-label="Envoyer la demande"
          className="w-9 h-9 shrink-0 grid place-items-center rounded-xl transition-[transform,opacity] duration-150 active:scale-[0.97] disabled:opacity-30"
          style={{ background: '#fff', color: '#0a0a0a' }}
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      </div>
      <p className="mt-2 hidden sm:block text-[11.5px]" style={{ color: pro.textTer }}>
        Entrée pour envoyer, Maj+Entrée pour aller à la ligne.
      </p>
    </form>
  );

  const newConversation = turns.length > 0 ? (
    <button
      type="button"
      onClick={() => setTurns([])}
      aria-label="Nouvelle conversation"
      title="Nouvelle conversation"
      className="w-8 h-8 grid place-items-center rounded-lg transition-colors hover:bg-white/[0.06] active:scale-[0.97]"
      style={{ color: pro.textSec }}
    >
      <RotateCcw className="w-4 h-4" aria-hidden="true" />
    </button>
  ) : null;

  return (
    <>
      <SlideSheet
        open={open}
        onClose={onClose}
        title="Agent Qwillio"
        subtitle={pending ? 'Je regarde…' : 'Prospects, clients, appels, facturation.'}
        width="w-[480px]"
        footer={footer}
        leading={<AgentMark size={36} />}
        headerAction={newConversation}
      >
        {turns.length === 0 ? (
          <div className="flex flex-col gap-6">
            <div>
              <p className="text-[20px] font-semibold tracking-[-0.01em]" style={{ color: pro.text }}>
                Qu’est-ce qu’on fait ?
              </p>
              <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: pro.textSec }}>
                Écris comme à un collègue. Je lis, je fais le point, j’envoie, je note. Pour changer une ligne,
                créer un client ou lancer une recherche payante, je te montre un bouton Confirmer.
              </p>
            </div>
            {SUGGESTION_GROUPS.map(group => (
              <section key={group.title} aria-label={group.title}>
                <h3 className="mb-1.5 px-1 text-[11.5px] font-medium uppercase tracking-[0.06em]" style={{ color: pro.textTer }}>
                  {group.title}
                </h3>
                <ul className="flex flex-col rounded-2xl overflow-hidden" style={{ border: `1px solid ${pro.border}` }}>
                  {group.items.map((s, i) => {
                    const Icon = s.icon;
                    return (
                      <li key={s.label} style={i ? { borderTop: `1px solid ${pro.border}` } : undefined}>
                        <button
                          type="button"
                          onClick={() => suggest(s)}
                          className="group flex w-full items-center gap-3 px-3.5 h-11 text-left text-[13.5px] transition-colors hover:bg-white/[0.04] active:bg-white/[0.06]"
                          style={{ color: pro.text }}
                        >
                          <Icon className="w-4 h-4 shrink-0" style={{ color: pro.textSec }} aria-hidden="true" />
                          <span className="flex-1 truncate">{s.label}</span>
                          <ChevronRight
                            className="w-4 h-4 shrink-0 transition-transform duration-150 [@media(hover:hover)]:group-hover:translate-x-0.5"
                            style={{ color: pro.textTer }}
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-5" aria-live="polite">
            {turns.map((turn, i) => turn.role === 'user' ? (
              <motion.div
                key={i}
                {...enter}
                className="self-end max-w-[85%] rounded-[20px] rounded-br-md px-3.5 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap break-words"
                style={{ background: 'rgba(255,255,255,0.09)', color: pro.text }}
              >
                {turn.content}
              </motion.div>
            ) : (
              <motion.div key={i} {...enter} className="flex gap-2.5 max-w-full">
                <span className="pt-0.5"><AgentMark size={24} /></span>
                <div className="min-w-0 flex-1">
                  {!!turn.activity?.length && (
                    <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Ce que l’agent a fait">
                      {turn.activity.map((a, j) => (
                        <li
                          key={j}
                          className="inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px]"
                          style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${pro.border}`, color: a.ok ? pro.textSec : pro.bad }}
                        >
                          {a.ok ? <Check className="w-3 h-3 shrink-0" aria-hidden="true" /> : <X className="w-3 h-3 shrink-0" aria-hidden="true" />}
                          <span className="truncate">{a.label}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {turn.failed ? (
                    <div
                      className="rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed"
                      style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${pro.border}`, color: pro.textSec }}
                      role="alert"
                    >
                      {turn.content}
                    </div>
                  ) : (
                    <RichText text={turn.content} color={pro.text} />
                  )}
                  {turn.drafts?.map((d, j) => <DraftCard key={j} draft={d} onOpen={openDraft} />)}
                  {turn.pending?.map(p => (
                    <PendingCard
                      key={p.token}
                      item={p}
                      busy={confirming === p.token}
                      onConfirm={() => void confirm(p)}
                      onCancel={() => settle(p.token, { state: 'cancelled' })}
                    />
                  ))}
                </div>
              </motion.div>
            ))}
            {pending && (
              <div className="flex items-center gap-2.5" role="status">
                <AgentMark size={24} />
                <span className="inline-flex items-center rounded-full px-2.5 py-1" style={{ background: 'rgba(255,255,255,0.05)', color: pro.textSec }}>
                  <LoadingDots size={20} aria-hidden="true" />
                  <span className="sr-only">Je regarde…</span>
                </span>
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}
      </SlideSheet>

      <OutreachSheet
        open={!!outreach}
        onClose={() => setOutreach(null)}
        target={outreach?.target ?? null}
        channel={outreach?.channel ?? 'email'}
        preset={outreach?.preset ?? null}
        onSent={({ to }) => {
          toast(`Envoyé à ${to}.`, 'success');
          setTurns(prev => [...prev, { role: 'assistant', content: `Envoyé à ${to}.` }]);
        }}
        onError={message => toast(message, 'error')}
      />
      <ToastContainer toasts={toasts} remove={remove} />
    </>
  );
}
