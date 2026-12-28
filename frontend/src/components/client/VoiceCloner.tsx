import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2, Upload, Loader2 } from '../icons';
import api from '../../services/api';
import { prepareCaptureSession } from './useVoicePreview';

export interface CustomVoice {
  voiceId: string;
  name: string;
  /** Set by the server. Absent on a voice just picked from the list. */
  createdAt?: string;
  /** Cloned from the owner's recording, which drops style at call time. */
  cloned?: boolean;
  /**
   * Le catalogue d'où vient l'identifiant. Absent = ElevenLabs.
   *
   * Enregistré avec la voix parce qu'un identifiant Cartesia ne désigne rien
   * chez ElevenLabs: le choix doit se souvenir d'où il vient, y compris si le
   * réglage global change après.
   */
  provider?: 'cartesia';
}

/** ElevenLabs wants a real sample; under this a clone sounds like a stranger. */
const MIN_SECONDS = 20;
/** Past a minute the clone stops improving and the upload starts to hurt. */
const MAX_SECONDS = 90;

const ERRORS: Record<string, string> = {
  consent_required: "Il faut confirmer que la voix enregistrée est bien la vôtre.",
  elevenlabs_key_missing: "Le clonage n'est pas disponible : la clé ElevenLabs n'est pas configurée sur le serveur.",
  elevenlabs_plan_required: "Le clonage de voix n'est pas inclus dans votre abonnement ElevenLabs. Passez à un forfait payant (Starter ou supérieur), puis réessayez.",
  sample_too_short: "Enregistrement trop court. Parlez au moins 20 secondes d'affilée.",
  sample_too_large: "Enregistrement trop long. Une minute suffit largement.",
  sample_not_audio: "Ce fichier n'est pas un enregistrement audio. Choisissez un fichier WebM, MP3, M4A, WAV, OGG ou FLAC.",
  voice_clone_failed: "Le clonage a échoué. Réessayez dans un instant.",
};

/**
 * Record once, and the receptionist answers in the owner's own voice.
 *
 * Deliberately not a modal: it lives in the voice menu, under the « Clonées »
 * tab, because a cloned voice is one more choice among the others, not a
 * separate ceremony.
 */
export default function VoiceCloner({
  voice, onChange, isFr = true,
}: {
  voice: CustomVoice | null;
  onChange: (v: CustomVoice | null) => void;
  isFr?: boolean;
}) {
  const [consent, setConsent] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // The counter drives the stop button's own label, so it has to keep ticking
  // even while the user is not looking at the tab.
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);

  useEffect(() => {
    if (recording && seconds >= MAX_SECONDS) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, recording]);

  // A live microphone left open after unmount keeps the browser's recording
  // indicator on, which reads as spyware.
  useEffect(() => () => {
    recorderRef.current?.stream.getTracks().forEach(t => t.stop());
  }, []);

  const upload = async (blob: Blob, mimeType: string) => {
    setBusy(true);
    setError(null);
    try {
      const buf = await blob.arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(buf);
      // Chunked: String.fromCharCode(...) on a megabyte-long array overflows
      // the argument stack and throws.
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      const { data } = await api.post('/my-dashboard/voice-clone', {
        audio: btoa(binary),
        mimeType,
        label: isFr ? 'Ma voix' : 'My voice',
        consent: true,
      });
      onChange(data.voice);
      setConsent(false);
    } catch (err) {
      const res = (err as { response?: { status?: number; data?: { error?: string; upstream?: number } } }).response;
      const code = res?.data?.error || '';
      // A 401 from ElevenLabs on this endpoint is almost always a free plan:
      // the same key works for the voice previews on the cards above.
      setError(
        res?.data?.upstream === 401
          ? "ElevenLabs refuse le clonage sur ce compte. Le clonage instantané demande un plan payant."
          : ERRORS[code] || "Le clonage a échoué. Réessayez dans un instant."
      );
    } finally {
      setBusy(false);
      setSeconds(0);
    }
  };

  const start = async () => {
    setError(null);
    try {
      prepareCaptureSession();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = e => { if (e.data.size) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        void upload(blob, rec.mimeType || 'audio/webm');
      };
      recorderRef.current = rec;
      rec.start();
      setSeconds(0);
      setRecording(true);
    } catch {
      setError("Micro inaccessible. Autorisez le microphone dans votre navigateur.");
    }
  };

  const stop = () => {
    setRecording(false);
    if (seconds < MIN_SECONDS) {
      // Discard rather than send: the server would reject it anyway, and a
      // round-trip to be told "too short" is a worse way to learn it.
      recorderRef.current?.stream.getTracks().forEach(t => t.stop());
      recorderRef.current = null;
      setSeconds(0);
      setError(ERRORS.sample_too_short);
      return;
    }
    recorderRef.current?.stop();
    recorderRef.current = null;
  };

  /* Le clone ne se refait pas sans réenregistrer: la suppression se confirme. */
  const [confirmRemove, setConfirmRemove] = useState(false);
  const remove = async () => {
    setConfirmRemove(false);
    setBusy(true);
    try {
      await api.delete('/my-dashboard/voice-clone');
      onChange(null);
    } catch {
      setError("Suppression impossible. Réessayez.");
    } finally {
      setBusy(false);
    }
  };

  if (voice) {
    return (
      <div className="mt-3 rounded-2xl border border-portal-line-strong bg-portal-field px-3 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-portal-ink">Votre voix est clonée</p>
            <p className="text-[12px] text-portal-sec mt-0.5">
              Elle est sélectionnée pour vos appels. Le personnage, lui, ne change pas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmRemove(true)}
            disabled={busy || confirmRemove}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-full border border-portal-line-strong px-2.5 py-1.5 text-[12px] text-portal-sec transition-colors hover:text-portal-ink disabled:opacity-50 active:scale-[0.97]"
          >
            {busy ? <Loader2 size={13} /> : <Trash2 size={13} />}
            Supprimer
          </button>
        </div>
        {confirmRemove && (
          <div role="alertdialog" aria-label="Supprimer la voix clonée" className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-red-500/[0.06] px-3 py-2.5">
            <p className="flex-1 text-[12px] text-portal-ink">
              Supprimer votre voix clonée ? Vos appels reprendront la voix du personnage, et il faudra réenregistrer pour la retrouver.
            </p>
            <button type="button" onClick={() => { void remove(); }}
              className="rounded-full bg-[#ef4444] px-3 py-1.5 text-[12px] font-medium text-white active:scale-[0.97] transition-colors">
              Supprimer
            </button>
            <button type="button" onClick={() => setConfirmRemove(false)}
              className="rounded-full px-2.5 py-1.5 text-[12px] text-portal-sec hover:text-portal-ink transition-colors">
              Annuler
            </button>
          </div>
        )}
        {error && <p role="status" className="mt-2 text-[12px] text-[#f0a0a0]">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-2xl border border-portal-line px-3 py-3">
      <p className="text-[13px] font-semibold text-portal-ink">Ou clonez votre propre voix</p>
      <p className="text-[12px] text-portal-sec mt-0.5 leading-relaxed">
        Lisez un texte à voix haute pendant {MIN_SECONDS} à {MAX_SECONDS} secondes, dans un endroit calme.
        La réceptionniste répondra avec votre voix.
      </p>

      <label className="mt-3 flex items-start gap-2 text-[12px] leading-snug text-portal-sec">
        <input
          type="checkbox"
          checked={consent}
          onChange={e => setConsent(e.target.checked)}
          className="mt-0.5 accent-[#F5F5F7]"
        />
        <span>
          Je confirme que cette voix est la mienne, ou que j'ai l'accord écrit de la personne enregistrée.
        </span>
      </label>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!recording ? (
          <button
            type="button"
            onClick={start}
            disabled={!consent || busy}
            className="inline-flex items-center gap-2 rounded-full bg-portal-strong px-3 py-2 text-[12px] font-semibold text-portal-ink transition-opacity disabled:opacity-40 active:scale-[0.97]"
          >
            {busy ? <Loader2 size={14} /> : <Mic size={14} />}
            {busy ? 'Clonage en cours…' : 'Enregistrer ma voix'}
          </button>
        ) : (
          <button
            type="button"
            onClick={stop}
            className="inline-flex items-center gap-2 rounded-full bg-[rgba(255,90,90,0.14)] px-3 py-2 text-[12px] font-semibold text-[#ffb0b0] transition-colors active:scale-[0.97]"
          >
            <Square size={13} />
            Arrêter ({seconds} s)
            <span
              aria-hidden
              className="ml-1 inline-block h-2 w-2 rounded-full bg-[#ff6b6b] motion-safe:animate-pulse"
            />
          </button>
        )}

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={!consent || busy || recording}
          className="inline-flex items-center gap-1.5 rounded-full border border-portal-line-strong px-2.5 py-2 text-[12px] text-portal-sec transition-colors hover:text-portal-ink disabled:opacity-40 active:scale-[0.97]"
        >
          <Upload size={13} />
          Importer un fichier
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="audio/*"
          hidden
          onChange={e => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void upload(f, f.type || 'audio/mpeg');
          }}
        />
      </div>

      {recording && seconds < MIN_SECONDS && (
        <p className="mt-2 text-[12px] text-portal-sec">
          Encore {MIN_SECONDS - seconds}s avant que l'enregistrement soit utilisable.
        </p>
      )}
      {error && <p role="status" className="mt-2 text-[12px] text-[#f0a0a0]">{error}</p>}
    </div>
  );
}
