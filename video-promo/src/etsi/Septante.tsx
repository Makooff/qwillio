import React, { useEffect, useState } from 'react';
import { AbsoluteFill, continueRender, delayRender } from 'remotion';
import { Brand, C, face, type Film, type Cue, type Sound, Sounds, spoken, spring, Voices } from './base';

/**
 * « Septante-cinq » : rien que de la typographie. Chaque ligne prend toute la largeur,
 * chaque nombre prend tout l'écran, et le fond change sans transition sur le mot dit.
 */
export const SEPTANTE_S = 16;
const CUES: Cue[] = [['s1', 0.1], ['s2', 3.15], ['s3', 5.3], ['s4', 9.55], ['sig', 12.6]];
const say = spoken(CUES);
const NIGHT = '#0B0B12';

/** La largeur d'un texte en Outfit, à 100 px ; `null` tant que la police n'est pas là. */
function useMeasure() {
  const [ctx, set] = useState<CanvasRenderingContext2D | null>(null);
  const [hold] = useState(() => delayRender('mesure Outfit'));
  useEffect(() => { document.fonts.load('700 100px Outfit').then(() => { const c = document.createElement('canvas').getContext('2d')!; c.font = '700 100px Outfit'; set(c); requestAnimationFrame(() => continueRender(hold)); }); }, [hold]);
  return ctx && ((s: string) => ctx.measureText(s).width - s.length * 3);
}
type Row = [text: string, at: number, color?: string];

/** Une affiche : des lignes justifiées bord à bord, qui se déplient sur leur mot. */
function Poster({ t, w, h, rows, measure, ink, cy = 0.5, max = 420 }: Film & { rows: Row[]; measure: (s: string) => number; ink: string; cy?: number; max?: number }) {
  const W = w * 0.86, sizes = rows.map(([s]) => Math.min(max, (W / measure(s)) * 100)), H = sizes.map((s) => s * 0.92);
  const grown = rows.map(([, at]) => spring(t - at + 0.07, 15, 0.7)), total = H.reduce((a, x, i) => a + x * Math.min(1, grown[i]), 0);
  let y = h * cy - total / 2;
  return <>{rows.map(([s, , color], i) => {
    const k = grown[i], top = y;
    y += H[i] * Math.min(1, k);
    return k > 0 && <div key={i} style={{ position: 'absolute', left: 0, width: w, top, height: H[i], textAlign: 'center', ...face, letterSpacing: '-0.03em', fontWeight: 700, fontSize: sizes[i], lineHeight: `${H[i]}px`, whiteSpace: 'nowrap', color: color ?? ink, transformOrigin: '50% 0', transform: `scaleY(${k})` }}>{s}</div>;
  })}</>;
}
/** Un nombre qui prend tout l'écran : deux chiffres qui tombent chacun de leur côté, puis respirent. */
function Huge({ t, at, w, h, n, ink, cy }: Film & { at: number; n: string; ink: string; cy: number }) {
  const size = Math.min(w * 0.84, h * 0.58);
  return <>{n.split('').map((c, i) => {
    const k = spring(t - at + 0.06 - i * 0.07, 14, 0.62), live = Math.sin((t - at) * 2.1 + i * 2) * 0.012;
    return <div key={i} style={{ position: 'absolute', left: w / 2 + (i - 1) * size * 0.54, width: size * 0.54, top: h * cy - size * 0.62, height: size * 1.24, textAlign: 'center', ...face, letterSpacing: 0, fontWeight: 700, fontSize: size, lineHeight: `${size * 1.24}px`, color: ink, transform: `translateY(${(1 - k) * (i ? 1 : -1) * h}px) scale(${1 + live + 0.012 * (t - at)})` }}>{c}</div>;
  })}</>;
}
function Who({ t, at, w, h, name, ink, bg }: Film & { at: number; name: string; ink: string; bg: string }) {
  const k = spring(t - at + 0.05, 13, 0.72);
  return k > 0 && <div style={{ position: 'absolute', left: 0, width: w, top: h * (h > 1500 ? 0.115 : 0.06), textAlign: 'center' }}><span style={{ display: 'inline-block', padding: '14px 38px 16px', borderRadius: 99, background: ink, color: bg, ...face, letterSpacing: 0, fontSize: 44, fontWeight: 500, transform: `scale(${k})` }}>{name}</span></div>;
}

export function Septante({ t, w, h }: Film) {
  const measure = useMeasure(), f = { t, w, h };
  if (!measure) return null;
  const A = say('s1', 5) - 0.05, B = CUES[1][1] - 0.05, D = say('s2', 1) - 0.05, E = CUES[2][1] - 0.05, N = say('s3', 6) - 0.05, G = CUES[3][1] - 0.05, L = say('s4', 4) - 0.05, Z = CUES[4][1] - 0.12;
  const low = h > 1500 ? 0.79 : 0.85, up = h > 1500 ? 0.44 : 0.43;
  // du plus récent au plus ancien : [début, fond, ce qu'on voit]
  const SHOTS: [number, string, React.ReactNode][] = [
    [Z, NIGHT, <><Poster {...f} measure={measure} ink="#fff" cy={0.4} max={300} rows={[['Et si ça', say('sig', 0)], ['sonne\u00A0?', say('sig', 3)], ['Elle répond.', say('sig', 5), C.lift]]} /><Brand t={t} at={say('sig', 6) + 0.5} w={w} y={h * 0.74} ink="#fff" /></>],
    [L, C.deep, <Poster {...f} measure={measure} ink="#fff" rows={[['Elle', say('s4', 4)], ['aussi.', say('s4', 5)]]} />],
    [G, C.cream, <Poster {...f} measure={measure} ink={NIGHT} rows={[['Ici,', say('s4', 0)], ['on dit', say('s4', 1)], ['septante.', say('s4', 3), C.deep]]} />],
    [N, C.deep, <><Who {...f} at={-1} name="Qwillio" ink="#fff" bg={C.deep} /><Poster {...f} measure={measure} ink="#fff" rows={[['Je', say('s3', 6)], ['note\u00A0!', say('s3', 7)]]} /></>],
    [E, C.cream, <><Who {...f} at={E} name="Qwillio" ink={C.deep} bg="#fff" /><Poster {...f} measure={measure} ink={NIGHT} rows={[['Septante-cinq', say('s3', 0), C.deep], ['personnes,', say('s3', 1)], ['au nonante-deux,', say('s3', 2), C.deep], ['rue Haute.', say('s3', 4)]]} /></>],
    [D, C.violet, <><Who {...f} at={-1} name="Un client" ink={NIGHT} bg={C.violet} /><Huge {...f} at={D} n="92" ink={NIGHT} cy={up} /><Poster {...f} measure={measure} ink={NIGHT} cy={low} rows={[['rue Haute.', say('s2', 2)]]} /></>],
    [B, NIGHT, <><Who {...f} at={-1} name="Un client" ink="#fff" bg={NIGHT} /><Poster {...f} measure={measure} ink="#fff" max={620} rows={[['Au', say('s2', 0)]]} /></>],
    [A, C.deep, <><Who {...f} at={-1} name="Un client" ink="#fff" bg={C.deep} /><Huge {...f} at={A} n="75" ink="#fff" cy={up} /><Poster {...f} measure={measure} ink="#fff" cy={low} rows={[['personnes.', say('s1', 6)]]} /></>],
    [-1, C.cream, <><Who {...f} at={0} name="Un client" ink={NIGHT} bg="#fff" /><Poster {...f} measure={measure} ink={NIGHT} rows={[['Bonjour\u00A0!', -1], ['Un buffet', say('s1', 2)], ['pour', say('s1', 4)]]} /></>],
  ];
  const [, bg, shot] = SHOTS.find(([at]) => t >= at)!;
  return (
    <AbsoluteFill style={{ background: bg, overflow: 'hidden' }}>
      {shot}
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
    </AbsoluteFill>
  );
}
const SOUNDS: Sound[] = [['pop', 0.08, 0.6], ['long', say('s1', 5), 0.6], ['pop', say('s1', 6), 0.45], ['pop', CUES[1][1], 0.45], ['long', say('s2', 1), 0.6], ['pop', say('s2', 2), 0.45], ['swoosh', CUES[2][1], 0.35], ['pop', say('s3', 1), 0.4], ['pop', say('s3', 2), 0.4], ['pop', say('s3', 4), 0.4], ['confirm', say('s3', 6), 0.75], ['pop', say('s4', 0), 0.4], ['pop', say('s4', 1), 0.4], ['pop', say('s4', 3), 0.55], ['long', say('s4', 4), 0.6], ['swoosh', CUES[4][1] - 0.1, 0.35], ['confirm', say('sig', 6) + 0.5, 0.6]];
