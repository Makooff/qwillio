import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../services/api';
import { pro } from '../../styles/pro-theme';
import SlideSheet from '../ui/SlideSheet';
import ToastContainer from '../ui/Toast';
import { useToast } from '../../hooks/useToast';
import OutreachSheet, { loadSender, type OutreachPreset, type OutreachTarget } from './OutreachSheet';
import { ArrowUp, Check, Mail, MessageSquare, Plus, Sparkles, X } from '../icons';

/**
 * L'agent du tableau de bord admin.
 *
 * On lui écrit ce qu'on veut, comme à un collègue : « envoie un mail de
 * présentation au cabinet Dupont », « où en est le client Leroy ? », « mets-moi
 * la liste du jour par mail ». Il cherche la fiche, la lit, et AGIT : il envoie,
 * note, change un statut. Les refus d'envoi (désinscription, adresse en échec,
 * accord du destinataire) sont tenus par le serveur, pas par cet écran. Un
 * brouillon, quand il en prépare un, s'ouvre dans la fiche d'envoi habituelle.
 * Les gestes qui engagent (bot, conversion, ligne, recherche payante) arrivent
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

const SUGGESTIONS: { label: string; text: string; complete?: boolean }[] = [
  { label: 'Je fais quoi aujourd’hui ?', text: 'Je fais quoi aujourd’hui ? Donne-moi les priorités.', complete: true },
  { label: 'Envoie-moi le post du jour', text: 'Envoie-moi le post à poster aujourd’hui.', complete: true },
  { label: 'Ajoute un nouveau contact', text: 'Ajoute ce nouveau contact et fais les recherches (colle son mail en dessous) :\n' },
  { label: 'Fais des recherches sur…', text: 'Fais des recherches sur ' },
  { label: 'Mail de présentation à…', text: 'Envoie un mail de présentation à ' },
  { label: 'Où en est le client…', text: 'Fais-moi le point sur le client ' },
  { label: 'Mon MRR et les impayés', text: 'Où en est la facturation ? MRR, impayés, essais qui finissent.', complete: true },
  { label: 'Appels reçus cette semaine', text: 'Résume les appels reçus par mes clients cette semaine, leads d’abord.', complete: true },
  { label: 'Envoie-moi la liste du jour', text: 'Envoie-moi par mail la liste des prospects à appeler aujourd’hui, avec leur numéro.', complete: true },
  { label: 'Trouve des prospects…', text: 'Trouve-moi de nouveaux prospects : ' },
];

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

  const suggest = (s: typeof SUGGESTIONS[number]) => {
    if (s.complete) { void ask(s.text); return; }
    setInput(s.text);
    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    });
  };

  const footer = (
    <form
      className="flex w-full items-end gap-2"
      onSubmit={e => { e.preventDefault(); void ask(input); }}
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
        className="flex-1 min-h-10 max-h-40 resize-none rounded-xl px-3 py-2.5 text-[14px] leading-snug outline-none transition-colors focus:border-white/30"
        style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${pro.border}`, color: pro.text, fieldSizing: 'content' } as React.CSSProperties}
      />
      <button
        type="submit"
        disabled={!input.trim() || pending}
        aria-label="Envoyer la demande"
        className="w-10 h-10 shrink-0 grid place-items-center rounded-xl transition-[transform,opacity] active:scale-[0.97] disabled:opacity-40"
        style={{ background: '#fff', color: '#0a0a0a' }}
      >
        <ArrowUp className="w-4 h-4" />
      </button>
    </form>
  );

  return (
    <>
      <SlideSheet
        open={open}
        onClose={onClose}
        title="Agent"
        subtitle="Tout ton admin, en une phrase."
        width="w-[460px]"
        footer={footer}
      >
        {turns.length === 0 ? (
          <div className="flex flex-col gap-5">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 shrink-0 grid place-items-center rounded-xl" style={{ background: 'rgba(255,255,255,0.06)', color: pro.text }}>
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              </span>
              <p className="text-[14px] leading-relaxed" style={{ color: pro.textSec }}>
                Dis-moi ce que tu veux faire, comme à un collègue. Clients, appels, facturation, lignes, prospects :
                je lis, je fais le point, j’envoie, je note. Pour allumer le bot, créer un client ou lancer une
                recherche, je te montre un bouton Confirmer et rien ne part avant ton clic.
              </p>
            </div>
            <ul className="flex flex-wrap gap-2" aria-label="Exemples de demandes">
              {SUGGESTIONS.map(s => (
                <li key={s.label}>
                  <button
                    type="button"
                    onClick={() => suggest(s)}
                    className="h-10 px-3.5 rounded-full text-[13px] transition-colors hover:bg-white/[0.08] active:scale-[0.97]"
                    style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${pro.border}`, color: pro.text }}
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex flex-col gap-5" aria-live="polite">
            <div className="flex justify-end -mt-2 -mb-2">
              <button
                type="button"
                onClick={() => setTurns([])}
                className="inline-flex items-center gap-1.5 h-10 px-2 text-[12.5px] rounded-lg transition-colors hover:bg-white/[0.06]"
                style={{ color: pro.textSec }}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Nouvelle conversation
              </button>
            </div>
            {turns.map((turn, i) => turn.role === 'user' ? (
              <div key={i} className="self-end max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap"
                style={{ background: 'rgba(255,255,255,0.08)', color: pro.text }}>
                {turn.content}
              </div>
            ) : (
              <div key={i} className="max-w-full">
                {!!turn.activity?.length && (
                  <ul className="mb-2 flex flex-col gap-1">
                    {turn.activity.map((a, j) => (
                      <li key={j} className="flex items-center gap-1.5 text-[12px]" style={{ color: pro.textTer }}>
                        {a.ok ? <Check className="w-3 h-3" aria-hidden="true" /> : <X className="w-3 h-3" aria-hidden="true" />}
                        {a.label}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-[14px] leading-relaxed whitespace-pre-wrap" style={{ color: turn.failed ? pro.textSec : pro.text }}>{turn.content}</p>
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
            ))}
            {pending && (
              <p className="text-[13px] animate-pulse motion-reduce:animate-none" style={{ color: pro.textSec }} role="status">
                Je regarde…
              </p>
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
