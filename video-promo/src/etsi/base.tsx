import React, { useLayoutEffect, useState } from 'react';
import { Audio, continueRender, delayRender, Img, Sequence, staticFile, useVideoConfig } from 'remotion';
import voix from './voix.json';
import { C, face, go, leave, Move, Say, settle, spring } from '../motion/kit';

/**
 * « Et si ça sonne ? » : la campagne du 16 janvier au 31 mars 2027. Chaque film a sa
 * propre idée, son décor et son montage ; ils ne partagent que ce fichier : la voix qui
 * commande l'image, les cinq sons du propriétaire et la question de la fin.
 */
export type Cue = [id: string, at: number];
export type Film = { t: number; w: number; h: number };
const V = voix as unknown as Record<string, { duration: number; words: [string, number, number][] }>;
/** L'instant où un mot est dit, en secondes de film. */
export const spoken = (cues: Cue[]) => (id: string, i: number) => cues.find(([x]) => x === id)![1] + V[id].words[i][1];
/** Un mot met ce temps à devenir lisible : il part d'autant plus tôt. */
export const LEAD = 0.09;

/** Ce que dit la voix, écrit à mesure. `map` : le rang de chaque mot écrit quand l'écrit et le dit ne se comptent pas pareil. */
export function Talk({ cues, id, from = 0, map, ...p }: Omit<React.ComponentProps<typeof Say>, 'a' | 'every' | 'times'> & { cues: Cue[]; id: string; from?: number; map?: number[] }) {
  const n = p.lines.join(' ').split(' ').length, at = Array.from({ length: n }, (_, i) => spoken(cues)(id, map?.[i] ?? from + i));
  return <Say {...p} a={at[0] - LEAD} times={at.map((x) => x - at[0])} />;
}
export function Voices({ cues, v = 1 }: { cues: Cue[]; v?: number }) {
  const { fps } = useVideoConfig();
  return <>{cues.map(([id, at]) => <Sequence key={id} from={Math.round(at * fps)} durationInFrames={Math.ceil((V[id].duration + 0.2) * fps)} layout="none"><Audio src={staticFile(`etsi/${id}.mp3`)} volume={v} /></Sequence>)}</>;
}

/** Les sons d'origine du propriétaire, entiers : [silence en tête (s), volume]. */
const SOURCE = { pop: [0.06, 1.1], confirm: [0.045, 0.6], long: [0.02, 1], swoosh: [0.12, 1.2], notif: [1.1, 1] } as const;
export type Sound = [id: keyof typeof SOURCE, at: number, v: number];
export function Sounds({ list }: { list: Sound[] }) {
  const { fps } = useVideoConfig();
  return <>{list.map(([id, at, v], i) => {
    const start = Math.round((at - SOURCE[id][0]) * fps);
    return <Sequence key={i} from={Math.max(0, start)} layout="none"><Audio src={staticFile(`signal/fx-${id}.wav`)} startFrom={Math.max(0, -start)} volume={SOURCE[id][1] * v} /></Sequence>;
  })}</>;
}

/** La largeur d'un texte en Outfit gras, à 100 px ; `null` tant que la police n'est pas là. */
export function useMeasure() {
  const [ctx, set] = useState<CanvasRenderingContext2D | null>(null);
  // l'attente se pose au moment du montage : prise pendant le rendu, un rendu abandonné par React ne la libérerait jamais
  useLayoutEffect(() => { const hold = delayRender('mesure Outfit'); document.fonts.load('700 100px Outfit').then(() => { const c = document.createElement('canvas').getContext('2d')!; c.font = '700 100px Outfit'; set(c); setTimeout(() => continueRender(hold), 30); }); }, []);
  return ctx && ((s: string) => ctx.measureText(s).width - s.length * 3);
}

/** Sa voix pendant l'appel : le logo, et des barres qui bougent quand elle parle (`level`, de 0 à 1). */
export const Speaking = ({ t, level, shut }: { t: number; level: number; shut?: (i: number) => number }) => (
  <>
    <div style={{ width: 150, height: 150, borderRadius: 99, background: '#fff', display: 'grid', placeItems: 'center', marginRight: 24, flex: 'none' }}><Img src={staticFile('logo-qwillio.png')} style={{ width: 106 }} /></div>
    {Array.from({ length: 15 }, (_, i) => <div key={i} style={{ width: 20, borderRadius: 20, background: '#fff', flex: 'none', opacity: 1 - (shut?.(i) ?? 0), height: 22 + level * 200 * Math.abs(Math.sin(t * 8.1 + i * 1.25) * Math.sin(t * 2.9 + i * 0.6)) }} />)}
  </>
);
/** 1 pendant qu'un mot de la phrase est dit, 0 dans les silences. */
export const voiced = (cues: Cue[], id: string, t: number) => Math.max(0, ...V[id].words.map(([, a, b]) => { const c = cues.find(([x]) => x === id)![1]; return go(t, c + a - 0.08, 0.1) * (1 - go(t, c + b, 0.16)); }));

/** Le nom, le site et l'essai : la dernière ligne des films, dans l'encre du décor. */
export function Brand({ t, at, w, y, ink, size = 92, sub = '7 jours gratuits sur qwillio.com' }: { t: number; at: number; w: number; y: number; ink: string; size?: number; sub?: string }) {
  if (t < at) return null;
  const k = spring(t - at, 10, 0.68), u = go(t, at + 0.25, 0.6);
  return (
    <div style={{ position: 'absolute', left: 0, width: w, top: y, textAlign: 'center', ...face, color: ink }}>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.2, fontSize: size, fontWeight: 600, lineHeight: 1, opacity: Math.min(1, k * 1.6), transform: `translateY(${(1 - k) * 70}px) scale(${0.8 + 0.2 * k})` }}>
        <Img src={staticFile('logo-qwillio.png')} style={{ width: size * 1.02, height: size * 1.02, objectFit: 'contain', transform: `rotate(${(1 - spring(t - at, 6, 0.6)) * -150}deg)` }} />Qwillio
      </div>
      <div style={{ marginTop: size * 0.34, fontSize: size * 0.42, letterSpacing: 0, opacity: u * 0.85, transform: `translateY(${(1 - u) * 24}px)` }}>{sub}</div>
    </div>
  );
}

/** « Et si ça sonne ? Elle répond. » : la question qui signe la campagne, dite et écrite. */
export function Signature({ t, w, h, cues, ink, tint }: Film & { cues: Cue[]; ink: string; tint: string }) {
  const tall = h > 1500, s = tall ? 168 : 146, y = h * (tall ? 0.28 : 0.2);
  return (
    <>
      <Talk t={t} cues={cues} id="sig" map={[0, 1, 2, 3]} size={s} y={y} color={ink} tint={tint} lines={['Et si ça', 'sonne\u00A0?']} />
      <Talk t={t} cues={cues} id="sig" map={[5, 6]} size={s} y={y + s * 2.3} color={tint} tint={tint} lines={['Elle répond.']} />
      <Brand t={t} at={spoken(cues)('sig', 6) + 0.5} w={w} y={h * (tall ? 0.72 : 0.74)} ink={ink} />
    </>
  );
}
export { C, face, go, leave, Move, settle, spring };

/** Un bruitage réel : public/media/b-<nom>.wav, posé par scripts/bruitages.sh. `head` : où on entre dans le son. */
export type Noise = { id: string; at: number; to?: number; v: number; head?: number; fadeIn?: number; fadeOut?: number };
export function Noises({ list }: { list: Noise[] }) {
  const { fps } = useVideoConfig();
  return <>{list.map(({ id, at, to = at + 3, v, head = 0, fadeIn = 0.015, fadeOut = 0.12 }, i) => <Sequence key={i} from={Math.round(at * fps)} durationInFrames={Math.ceil((to - at) * fps)} layout="none"><Audio src={staticFile(`media/b-${id}.wav`)} startFrom={Math.round(head * fps)} volume={(f) => { const s = f / fps; return v * Math.min(1, s / fadeIn + 0.02) * Math.max(0, Math.min(1, (to - at - s) / fadeOut)); }} /></Sequence>)}</>;
}
