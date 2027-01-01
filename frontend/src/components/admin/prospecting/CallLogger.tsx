import { useEffect, useState } from 'react';
import api from '../../../services/api';
import { pro } from '../../../styles/pro-theme';
import { ChoicePill } from '../../pro/ProBlocks';
import { Loader2 } from '../../icons';
import CallDebrief, { type DebriefResult } from './CallDebrief';
import { INTEREST_LABEL, type CallInsights } from './call-words';
import AppointmentFields, { emptyMeeting, type MeetingDraft } from './AppointmentFields';
import { ago, explain, fieldStyle } from './shared';

/** Noter ce qu'un appel a donné. Partagé par « À appeler » et par la fiche d'un prospect. */

export type Outcome = 'no_answer' | 'voicemail' | 'callback' | 'refused' | 'interested' | 'meeting' | 'wrong_number' | 'do_not_call';
type PillColor = 'neutral' | 'ok' | 'warn' | 'bad' | 'info' | 'accent';
export interface CallLog { id?: string; outcome: Outcome; objection: string | null; note: string | null; callbackAt: string | null; createdAt: string }
/** `datetime-local` veut l'heure de l'appareil, sans fuseau. */
const localInput = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

const OUTCOMES: Array<{ key: Outcome; label: string; color: PillColor }> = [
  { key: 'no_answer', label: 'Pas de réponse', color: 'neutral' },
  { key: 'voicemail', label: 'Répondeur', color: 'neutral' },
  { key: 'callback', label: 'À rappeler', color: 'info' },
  { key: 'interested', label: 'Intéressé', color: 'ok' },
  { key: 'meeting', label: 'Rendez-vous', color: 'accent' },
  { key: 'refused', label: 'Refus', color: 'warn' },
  { key: 'wrong_number', label: 'Mauvais numéro', color: 'neutral' },
  { key: 'do_not_call', label: 'Ne plus appeler', color: 'bad' },
];
/* Les deux issues les plus fréquentes, et les seules qui n'ont rien à
   raconter : elles se notent d'un geste, sans passer par « Consigner ». Sur
   vingt appels, quinze finissent ainsi, et deux pressions par appel au lieu
   d'une, c'est ce qui fait sauter la saisie en fin de séance. */
const QUICK_OUTCOMES = new Set<Outcome>(['no_answer', 'voicemail']);
export const OUTCOME_LABEL = Object.fromEntries(OUTCOMES.map(o => [o.key, o.label])) as Record<string, string>;
export const OUTCOME_COLOR = Object.fromEntries(OUTCOMES.map(o => [o.key, o.color])) as Record<string, PillColor>;

const OBJECTIONS: Array<{ key: string; label: string }> = [
  { key: 'already_handled', label: 'Gère déjà ses appels' },
  { key: 'anti_ai', label: 'Contre l’IA' },
  { key: 'too_expensive', label: 'Trop cher' },
  { key: 'no_time', label: 'Pas le temps' },
  { key: 'not_interested', label: 'Pas intéressé' },
  { key: 'other', label: 'Autre' },
];
export const OBJECTION_LABEL = Object.fromEntries(OBJECTIONS.map(o => [o.key, o.label])) as Record<string, string>;

interface Props {
  prospect: { id: string; businessName: string; contactName?: string | null; email?: string | null; address?: string | null };
  onLogged: (result: { log: CallLog; outcome: Outcome; removedFromList: boolean }) => void;
  onError: (message: string) => void;
  /** L'historique est déjà affiché ailleurs sur la fiche. */
  hideHistory?: boolean;
  /** Un enregistrement est en cours : fermer l'écran le perdrait. */
  onBusy?: (busy: boolean) => void;
}

export default function CallLogger({ prospect, onLogged, onError, hideHistory = false, onBusy }: Props) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [objection, setObjection] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [callbackAt, setCallbackAt] = useState('');
  const [meeting, setMeeting] = useState<MeetingDraft>(() => emptyMeeting(prospect));
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<CallLog[]>([]);
  const [heard, setHeard] = useState<{ source: DebriefResult['kind']; transcript: string; understood: boolean; insights: CallInsights | null; undo: { before: string; filled: string } } | null>(null);

  /** Remplit la fiche. Rien n'est consigné : une issue mal comprise se corrige avant. */
  const fill = ({ kind, transcript, draft }: DebriefResult) => {
    const words = draft ? draft.note : transcript;
    const filled = [note.trim(), words].filter(Boolean).join('\n');
    setHeard({ source: kind, transcript, understood: !!draft?.outcome, insights: draft?.insights ?? null, undo: { before: note, filled } });
    setNote(filled);
    if (!draft) return;
    setOutcome(draft.outcome && draft.outcome in OUTCOME_LABEL ? draft.outcome as Outcome : null);
    setObjection(draft.objection);
    setCallbackAt(draft.callbackAt ? localInput(draft.callbackAt) : '');
    if (draft.meeting) setMeeting(m => ({ ...m, day: draft.meeting!.day, slot: draft.meeting!.time ?? '' }));
  };
  /** Mal compris : on retire ce qui a été rempli, jamais ce qui a été corrigé à la main. */
  const again = () => {
    if (heard && note === heard.undo.filled) setNote(heard.undo.before);
    setOutcome(null);
    setObjection(null);
    setCallbackAt('');
    setHeard(null);
  };

  useEffect(() => {
    if (hideHistory) return;
    let alive = true;
    api.get(`/prospects/${prospect.id}/call-logs`)
      .then(({ data }) => { if (alive) setHistory(Array.isArray(data?.data) ? data.data : []); })
      .catch(() => { /* l'historique est un confort : la saisie reste possible sans lui */ });
    return () => { alive = false; };
  }, [prospect.id, hideHistory]);

  const save = async (forced?: Outcome) => {
    const chosen = forced ?? outcome;
    if (!chosen || saving) return;
    const withMeeting = chosen === 'meeting' && meeting.day;
    if (withMeeting && !meeting.slot) { onError('Choisissez une heure pour le rendez-vous.'); return; }
    setSaving(true);
    try {
      const { data } = await api.post(`/prospects/${prospect.id}/call-logs`, {
        outcome: chosen,
        objection: chosen === 'refused' ? objection : null,
        note: note.trim() || null,
        callbackAt: chosen === 'callback' && callbackAt ? new Date(callbackAt).toISOString() : null,
        ...(withMeeting ? { meeting } : {}),
        ...(heard ? { source: heard.source, insights: heard.insights } : {}),
      });
      if (!data?.removedFromList) {
        setHistory(h => [data.log, ...h]);
        setOutcome(null);
        setObjection(null);
        setNote('');
        setCallbackAt('');
        setHeard(null);
      }
      onLogged({ log: data.log, outcome: chosen, removedFromList: Boolean(data?.removedFromList) });
    } catch (e) {
      const code = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
      onError(code === 'invalid_callback' ? 'La date de rappel n’est pas lisible.' : explain(e, 'L’appel n’a pas pu être consigné.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {heard ? (
        <div className="rounded-xl p-4 space-y-3 text-[13px] leading-relaxed" role="status" style={{ background: 'rgba(255,255,255,0.04)', color: pro.textSec }}>
          <p className="text-[13.5px] font-medium" style={{ color: pro.text }}>
            {heard.understood ? 'Voilà ce que j’ai compris. Relisez, corrigez, consignez.' : heard.insights || note ? 'Choisissez l’issue vous-même. Le reste est dans la note.' : 'Choisissez l’issue vous-même.'}
          </p>
          {heard.insights && heard.insights.questions.length > 0 && (
            <div><span style={{ color: pro.textTer }}>Ses questions</span><ul>{heard.insights.questions.map(q => <li key={q.text} style={{ color: pro.text }}>« {q.text} »</li>)}</ul></div>
          )}
          {heard.insights && heard.insights.brakes.length > 0 && <p><span style={{ color: pro.textTer }}>Ce qui freine : </span>{heard.insights.brakes.join(', ')}</p>}
          {heard.insights?.interest && <p><span style={{ color: pro.textTer }}>Intérêt : </span>{INTEREST_LABEL[heard.insights.interest]}</p>}
          {heard.insights?.better && <p><span style={{ color: pro.textTer }}>La prochaine fois, dites : </span><span style={{ color: pro.text }}>« {heard.insights.better} »</span></p>}
          <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
            {heard.transcript && <details className="min-w-0"><summary className="cursor-pointer py-1" style={{ color: pro.textSec }}>Tout le texte</summary><p className="whitespace-pre-wrap pt-2 max-h-64 overflow-y-auto">{heard.transcript}</p></details>}
            <button type="button" onClick={again} className="py-1 leading-relaxed underline underline-offset-4">Recommencer</button>
          </div>
        </div>
      ) : <CallDebrief prospectId={prospect.id} onResult={fill} onBusy={onBusy} />}

      <div>
        <p className="text-[12px] mb-2" style={{ color: pro.textSec }}>
          Qu’a donné l’appel ? <span style={{ color: pro.textTer }}>« Pas de réponse » et « Répondeur » se notent d’un geste.</span>
        </p>
        <div className="flex flex-wrap gap-1.5">
          {OUTCOMES.map(o => (
            <ChoicePill
              key={o.key} active={outcome === o.key} disabled={saving}
              onClick={() => (QUICK_OUTCOMES.has(o.key) && !note.trim() ? void save(o.key) : setOutcome(outcome === o.key ? null : o.key))}
            >
              {o.label}
            </ChoicePill>
          ))}
        </div>
      </div>

      {outcome === 'refused' && (
        <div>
          <p className="text-[12px] mb-2" style={{ color: pro.textSec }}>Pour quelle raison ?</p>
          <div className="flex flex-wrap gap-1.5">
            {OBJECTIONS.map(o => <ChoicePill key={o.key} active={objection === o.key} onClick={() => setObjection(objection === o.key ? null : o.key)}>{o.label}</ChoicePill>)}
          </div>
        </div>
      )}

      {outcome === 'callback' && (
        <div>
          <label htmlFor={`callback-${prospect.id}`} className="block text-[12px] mb-1.5" style={{ color: pro.textSec }}>Quand rappeler</label>
          <input id={`callback-${prospect.id}`} type="datetime-local" value={callbackAt} onChange={e => setCallbackAt(e.target.value)} className="h-10 px-3 rounded-xl text-[13.5px] outline-none" style={fieldStyle} />
        </div>
      )}

      {outcome === 'meeting' && <AppointmentFields value={meeting} onChange={setMeeting} />}

      {outcome === 'do_not_call' && (
        <p className="text-[12.5px] leading-relaxed" style={{ color: pro.textSec }}>
          Cette fiche ne sera plus jamais appelée ni écrite, y compris par les envois automatiques.
        </p>
      )}

      <div>
        <label htmlFor={`note-${prospect.id}`} className="block text-[12px] mb-1.5" style={{ color: pro.textSec }}>
          Note <span style={{ color: pro.textTer }}>(ses mots, ce qui a accroché, ce qui a bloqué)</span>
        </label>
        <textarea id={`note-${prospect.id}`} value={note} onChange={e => setNote(e.target.value)} rows={3} className="w-full px-3 py-2.5 rounded-xl text-[13.5px] leading-relaxed outline-none resize-y" style={fieldStyle} />
      </div>

      <button
        type="button"
        onClick={() => void save()}
        disabled={!outcome || saving}
        className="w-full sm:w-auto justify-center inline-flex items-center gap-2 h-11 sm:h-9 px-4 rounded-full text-[12.5px] font-medium transition-[transform,opacity] duration-150 ease-out active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100"
        style={{ background: pro.accent, color: '#0A0A0A' }}
      >
        {saving && <Loader2 size={13} className="animate-spin" />}
        {outcome ? 'Consigner l’appel' : 'Choisissez une issue'}
      </button>

      {!hideHistory && history.length > 0 && (
        <div className="pt-1">
          <p className="text-[12px] font-medium mb-2" style={{ color: pro.textTer }}>Historique</p>
          <ul className="space-y-2.5">
            {history.map((h, i) => (
              <li key={h.id ?? i} className="text-[12.5px] leading-relaxed">
                <span style={{ color: pro.text }}>{OUTCOME_LABEL[h.outcome] ?? h.outcome}</span>
                {h.objection && <span style={{ color: pro.textSec }}> · {OBJECTION_LABEL[h.objection] ?? h.objection}</span>}
                <span style={{ color: pro.textTer }}> · {ago(h.createdAt)}</span>
                {h.note && <span className="block whitespace-pre-wrap" style={{ color: pro.textSec }}>{h.note}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
