import { useCallback, useEffect, useRef, useState } from 'react';
import { prepareCaptureSession } from '../components/client/useVoicePreview';

/**
 * Enregistrer le micro, du geste jusqu'au fichier.
 *
 * `start` doit partir d'un clic : Safari refuse un micro demandé après coup.
 * Le fichier est rendu à `onDone`, jamais gardé ici. Quitter l'écran jette la
 * prise, sans l'envoyer.
 */

const MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
const pickMime = () => MIMES.find(m => MediaRecorder.isTypeSupported?.(m)) ?? '';
export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

export type RecorderError = 'denied' | 'unavailable' | 'failed';
interface Options {
  onDone: (audio: Blob) => void;
  onError: (error: RecorderError) => void;
}
interface Take {
  /** Arrêt automatique. La prise est gardée, pas perdue. */
  maxSeconds: number;
  /** Une voix qui sort d'un haut-parleur : le réducteur de bruit la prendrait pour du bruit. */
  farVoice?: boolean;
}

export function useAudioRecorder({ onDone, onError }: Options) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  /** Le niveau du micro, de 0 à 1, écrit directement dans l'élément : trente fois par seconde, ça n'a rien à faire dans React. */
  const meter = useRef<HTMLElement | null>(null);
  const live = useRef<{ rec: MediaRecorder; release: () => void; discard: boolean } | null>(null);
  const starting = useRef(0);
  const handlers = useRef({ onDone, onError });
  handlers.current = { onDone, onError };

  const stop = useCallback((discard = false) => {
    starting.current += 1;
    const take = live.current;
    if (!take) return;
    take.discard = take.discard || discard;
    if (take.rec.state !== 'inactive') take.rec.stop();
  }, []);

  const start = useCallback(async ({ maxSeconds, farVoice = false }: Take) => {
    if (live.current) return;
    const mine = ++starting.current;
    prepareCaptureSession();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: farVoice ? { echoCancellation: false, noiseSuppression: false, autoGainControl: true } : true,
      });
    } catch (e) {
      const name = (e as Error)?.name;
      handlers.current.onError(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable');
      return;
    }
    // L'écran s'est fermé pendant la demande d'autorisation : on rend le micro.
    if (mine !== starting.current) { stream.getTracks().forEach(t => t.stop()); return; }

    const mime = pickMime();
    let rec: MediaRecorder;
    try { rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32_000 }); } catch {
      stream.getTracks().forEach(t => t.stop());
      handlers.current.onError('unavailable');
      return;
    }

    let ctx: AudioContext | null = null;
    let frame = 0;
    try {
      ctx = new AudioContext();
      const node = ctx.createAnalyser();
      node.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(node);
      const wave = new Uint8Array(node.fftSize);
      const draw = () => {
        node.getByteTimeDomainData(wave);
        let sum = 0;
        for (const v of wave) sum += ((v - 128) / 128) ** 2;
        if (meter.current) meter.current.style.transform = `scaleX(${Math.min(1, Math.sqrt(sum / wave.length) * 5).toFixed(3)})`;
        frame = requestAnimationFrame(draw);
      };
      draw();
    } catch { /* sans niveau, la prise marche quand même */ }

    let lock: { release: () => Promise<void> } | null = null;
    (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<typeof lock> } }).wakeLock?.request('screen')
      .then(l => { if (live.current) lock = l; else void l?.release(); }).catch(() => undefined);

    const began = Date.now();
    const clock = setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000);
      setSeconds(s);
      if (s >= maxSeconds) stop();
    }, 500);

    const take = {
      rec, discard: false,
      release: () => {
        clearInterval(clock);
        cancelAnimationFrame(frame);
        stream.getTracks().forEach(t => t.stop());
        void ctx?.close().catch(() => undefined);
        void lock?.release().catch(() => undefined);
        live.current = null;
      },
    };
    const parts: Blob[] = [];
    rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    rec.onerror = () => { take.discard = true; take.release(); setRecording(false); handlers.current.onError('failed'); };
    rec.onstop = () => {
      const audio = new Blob(parts, { type: (rec.mimeType || mime || 'audio/webm').split(';')[0] });
      take.release();
      setRecording(false);
      if (take.discard) return;
      if (audio.size) handlers.current.onDone(audio); else handlers.current.onError('failed');
    };
    live.current = take;
    setSeconds(0);
    setRecording(true);
    rec.start();
  }, [stop]);

  useEffect(() => () => stop(true), [stop]);

  return { recording, seconds, meter, start, stop };
}
