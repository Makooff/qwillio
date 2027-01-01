import { useEffect, useRef, useState } from 'react';
import api from '../../../services/api';
import { pro } from '../../../styles/pro-theme';
import { GhostBtn } from '../../pro/ProBlocks';
import { Loader2, Mic } from '../../icons';
import { canRecord, useAudioRecorder, type RecorderError } from '../../../hooks/useAudioRecorder';
import type { CallInsights } from './call-words';

/**
 * Raconter un appel, ou l'enregistrer, et recevoir la fiche remplie.
 *
 * Un téléphone ne laisse aucun site écouter l'appel qu'il passe. Deux chemins
 * restent : raconter après (marche partout, même après une visite), ou poser
 * le téléphone en haut-parleur à côté d'un AUTRE appareil ouvert ici.
 */

export type DebriefKind = 'dictated' | 'recorded';
export interface DebriefDraft {
  outcome: string | null; objection: string | null; note: string | null; callbackAt: string | null;
  meeting: { day: string; time: string | null } | null; insights: CallInsights | null;
}
export interface DebriefResult { kind: DebriefKind; transcript: string; draft: DebriefDraft | null }

/** Vingt-cinq minutes au plus : au-delà, la transcription n'est plus garantie. */
const MAX_SECONDS: Record<DebriefKind, number> = { dictated: 180, recorded: 24 * 60 };
const MAX_BYTES = 25 * 1024 * 1024;
const BY_NAME: Record<string, string> = { m4a: 'audio/mp4', mp4: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm', flac: 'audio/flac' };

const MIC: Record<RecorderError, string> = {
  denied: 'Le micro est refusé. Autorisez-le pour ce site dans les réglages du navigateur, puis réessayez.',
  unavailable: 'Le micro n’est pas disponible. Une autre application l’utilise peut-être, ou un appel est en cours sur cet appareil.',
  failed: 'L’enregistrement s’est arrêté. Réessayez.',
};
const SERVER: Record<string, string> = {
  nothing_heard: 'Je n’ai rien entendu. Rapprochez-vous du micro et recommencez.',
  empty_audio: 'Je n’ai rien entendu. Rapprochez-vous du micro et recommencez.',
  audio_unreadable: 'Ce format ne se lit pas. Envoyez un fichier M4A, MP3 ou WAV.',
  audio_too_large: 'Ce fichier est trop lourd. 25 Mo au plus.',
  transcription_unavailable: 'La transcription n’est pas branchée : il manque OPENAI_API_KEY dans Render.',
};
/** Recommencer ne changera rien : inutile de garder la prise. */
const FINAL = new Set(['nothing_heard', 'empty_audio', 'audio_unreadable', 'audio_too_large', 'transcription_unavailable']);

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const main = 'inline-flex items-center justify-center gap-2 h-11 px-5 rounded-full text-[13.5px] font-medium transition-transform duration-150 ease-out active:scale-[0.97]';

interface Props {
  prospectId: string;
  onResult: (result: DebriefResult) => void;
  /** Une prise est en cours ou pas encore lue : fermer l'écran la perdrait. */
  onBusy?: (busy: boolean) => void;
}

export default function CallDebrief({ prospectId, onResult, onBusy }: Props) {
  const [kind, setKind] = useState<DebriefKind>('dictated');
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kept, setKept] = useState<Blob | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const send = async (audio: Blob, as: DebriefKind) => {
    setError(null);
    setKept(audio);
    setSending(true);
    try {
      const { data } = await api.post<Omit<DebriefResult, 'kind'>>(`/prospection/prospects/${prospectId}/debrief`, audio, {
        params: { kind: as }, headers: { 'Content-Type': audio.type }, timeout: 240_000,
      });
      if (!alive.current) return;
      setKept(null);
      onResult({ ...data, kind: as });
    } catch (e) {
      if (!alive.current) return;
      const res = (e as { response?: { status?: number; data?: { error?: string } } })?.response;
      const code = res?.status === 413 ? 'audio_too_large' : String(res?.data?.error ?? '');
      if (FINAL.has(code)) setKept(null);
      setError(SERVER[code] ?? 'La lecture n’a pas abouti. Votre enregistrement est gardé, réessayez.');
    } finally { if (alive.current) setSending(false); }
  };

  const recorder = useAudioRecorder({ onDone: audio => void send(audio, kind), onError: e => setError(MIC[e]) });
  const { recording, seconds, meter, start, stop } = recorder;
  const record = (as: DebriefKind) => {
    setError(null);
    setAsking(false);
    setKind(as);
    void start({ maxSeconds: MAX_SECONDS[as], farVoice: as === 'recorded' });
  };

  const busy = recording || sending || !!kept;
  const tell = useRef(onBusy);
  tell.current = onBusy;
  useEffect(() => {
    tell.current?.(busy);
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); tell.current?.(false); };
  }, [busy]);

  const picked = (f: File | undefined) => {
    if (file.current) file.current.value = '';
    if (!f) return;
    const type = BY_NAME[f.name.split('.').pop()?.toLowerCase() ?? ''] ?? f.type.split(';')[0];
    if (!type.startsWith('audio/')) { setError(SERVER.audio_unreadable); return; }
    if (f.size > MAX_BYTES) { setError(SERVER.audio_too_large); return; }
    setKind('recorded');
    setAsking(false);
    void send(new Blob([f], { type }), 'recorded');
  };

  if (recording) return (
    <div className="rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.04)' }}>
      <div className="flex items-center gap-3">
        <span className="h-2.5 w-2.5 rounded-full shrink-0 motion-safe:animate-pulse" style={{ background: pro.bad }} aria-hidden="true" />
        <span className="text-[13.5px]" style={{ color: pro.text }}>{kind === 'dictated' ? 'Racontez, je vous écoute.' : 'L’appel s’enregistre.'}</span>
        <span className="ml-auto text-[13.5px] tabular-nums" style={{ color: pro.textSec }}>{clock(seconds)}</span>
      </div>
      <div className="h-1 mt-3 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }} title="Ce que le micro entend">
        <span ref={el => { meter.current = el; }} className="block h-full rounded-full origin-left" style={{ background: pro.text, transform: 'scaleX(0)' }} />
      </div>
      {kind === 'dictated' && <p className="text-[12.5px] leading-relaxed mt-3" style={{ color: pro.textSec }}>Qui a répondu, ce qui a été dit, les questions posées, et la suite.</p>}
      <div className="flex gap-2 mt-4">
        <button type="button" onClick={() => stop()} className={main} style={{ background: pro.accent, color: '#0A0A0A' }}>{kind === 'dictated' ? 'J’ai fini' : 'L’appel est fini'}</button>
        <button type="button" onClick={() => stop(true)} className="h-11 px-4 text-[13px]" style={{ color: pro.textSec }}>Jeter</button>
      </div>
    </div>
  );

  if (sending) return (
    <p className="flex items-center gap-3 rounded-xl p-4 text-[13.5px]" role="status" style={{ background: 'rgba(255,255,255,0.04)', color: pro.text }}>
      <Loader2 size={15} className="animate-spin shrink-0" /> {kind === 'dictated' ? 'Je remplis la fiche.' : 'Je lis l’appel. Une minute si l’appel était long.'}
    </p>
  );

  if (asking) return (
    <div className="rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.04)' }}>
      <p className="text-[13.5px] font-medium" style={{ color: pro.text }}>Il faut deux appareils</p>
      <ol className="mt-2 space-y-1.5 text-[13px] leading-relaxed list-decimal pl-4" style={{ color: pro.textSec }}>
        <li>Ouvrez cette page sur un ordinateur ou un autre téléphone.</li>
        <li>Appelez depuis votre téléphone, en haut-parleur, posé à côté.</li>
        <li>Demandez : <span style={{ color: pro.text }}>« J’enregistre pour mes notes, ça vous va ? »</span></li>
        <li>Si c’est oui, démarrez. Sinon, racontez l’appel après.</li>
      </ol>
      <div className="flex flex-wrap gap-2 mt-4">
        <button type="button" onClick={() => record('recorded')} className={main} style={{ background: pro.accent, color: '#0A0A0A' }}>C’est d’accord, démarrer</button>
        <button type="button" onClick={() => setAsking(false)} className="h-11 px-4 text-[13px]" style={{ color: pro.textSec }}>Retour</button>
      </div>
    </div>
  );

  return (
    <div>
      {canRecord() && (
        <button type="button" onClick={() => record('dictated')} className={`${main} w-full sm:w-auto`} style={{ background: pro.accent, color: '#0A0A0A' }}>
          <Mic size={15} /> Raconter l’appel
        </button>
      )}
      <p className="text-[12.5px] leading-relaxed mt-2.5" style={{ color: pro.textSec }}>Vingt secondes suffisent. L’issue, la note et les questions posées se remplissent, vous relisez.</p>
      <div className="flex flex-wrap gap-2 mt-3">
        {canRecord() && <GhostBtn onClick={() => { setError(null); setAsking(true); }}>Enregistrer pendant l’appel</GhostBtn>}
        <GhostBtn onClick={() => file.current?.click()}>Envoyer un enregistrement</GhostBtn>
        <input ref={file} type="file" accept="audio/*,.m4a,.mp3,.wav,.ogg,.opus,.webm" className="hidden" aria-label="Fichier audio de l’appel" onChange={e => picked(e.target.files?.[0])} />
      </div>
      {error && (
        <div className="mt-3" role="alert">
          <p className="text-[13px] leading-relaxed" style={{ color: pro.bad }}>{error}</p>
          {kept && (
            <div className="flex gap-2 mt-2">
              <GhostBtn onClick={() => void send(kept, kind)}>Réessayer</GhostBtn>
              <button type="button" onClick={() => { setKept(null); setError(null); }} className="h-9 px-3 text-[12.5px]" style={{ color: pro.textSec }}>Jeter</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
