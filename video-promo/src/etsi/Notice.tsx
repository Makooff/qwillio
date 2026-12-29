import React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { glide, mix } from '../motion/kit';
import { C, type Cue, face, type Film, go, leave, type Sound, Sounds, Speaking, spoken, spring, Talk, voiced, Voices } from './base';

/**
 * « Notice de montage » : la mise en route, comme un meuble à monter. Quatre plaques en
 * volume, vues en isométrie ; chacune se tourne vers nous, puis s'emboîte sur la pile.
 * Les étapes sont celles du site (pages/v2/HowItWorks).
 */
export const NOTICE_S = 16.2;
const CUES: Cue[] = [['m1', 0.2], ['m2', 2.75], ['m3', 5.2], ['m4', 7.3], ['m5', 9.85], ['fin-notice', 12.55]];
const say = spoken(CUES);
const INK = '#141418', PAPER = '#F1ECE1', YELLOW = '#FFC91F';
const BURST = 0.18, CLEAR = CUES[1][1] - 0.5, END = CUES[5][1] - 0.45, NAME = say('fin-notice', 4) + 0.6;
/** Chaque plaque : [le dessus, la tranche, le moment où elle nous fait face, celui où elle se pose]. */
const FACE_AT = [1, 2, 3, 4].map((i) => CUES[i][1] - 0.35), LOCK = [say('m2', 5) + 0.62, say('m3', 2) + 0.62, say('m4', 4) + 0.66, say('m5', 4) + 0.62];
const COLORS = [['#FFFFFF', '#CFC6B4'], [C.violet, '#9B45C6'], [C.deep, '#4A26BE'], [YELLOW, '#D79B00']];
const A = 57, B = -40, SIZE = 640, THICK = 92, LAYERS = 16;

function Slab({ x, y, s, a, b, z, colors, children }: { x: number; y: number; s: number; a: number; b: number; z: number; colors: string[]; children: React.ReactNode }) {
  return (
    <div style={{ position: 'absolute', left: -SIZE / 2, top: -SIZE / 2, width: SIZE, height: SIZE, transformStyle: 'preserve-3d', transform: `translate(${x}px, ${y}px) scale3d(${s}, ${s}, ${s}) rotateX(${a}deg) rotateZ(${b}deg) translateZ(${z}px)` }}>
      {Array.from({ length: LAYERS }, (_, i) => { const top = i === LAYERS - 1; return <div key={i} style={{ position: 'absolute', inset: 0, borderRadius: 92, background: colors[top ? 0 : 1], transform: `translateZ(${(i * THICK) / (LAYERS - 1)}px)`, overflow: 'hidden' }}>{top && children}</div>; })}
    </div>
  );
}
const Line = ({ a, b, k, ink = INK }: { a: string; b: string; k: number; ink?: string }) => <div style={{ display: 'flex', justifyContent: 'space-between', height: 78, alignItems: 'center', opacity: Math.min(1, k * 1.6), transform: `translateX(${(1 - k) * 60}px)`, color: ink }}><span>{a}</span><span style={{ fontWeight: 600 }}>{b}</span></div>;

/** Ce qui est écrit sur chaque plaque. */
function Face({ i, t }: { i: number; t: number }) {
  const at = (id: string, n: number, z = 0) => spring(t - say(id, n) + 0.08 - z, 12, 0.72), base: React.CSSProperties = { position: 'absolute', inset: 58, ...face, letterSpacing: 0, fontSize: 48 };
  if (i === 0) return <div style={base}>
    {([['Lun. au ven.', '9 h à 18 h'], ['Samedi', '9 h à 13 h'], ['Dimanche', 'Fermé']] as const).map(([a, b], n) => <Line key={a} a={a} b={b} k={at('m2', 2, n * 0.08)} />)}
    <div style={{ height: 4, background: '#E5DFD2', margin: '22px 0' }} />
    {([['Coupe', '28 €'], ['Couleur', '62 €'], ['Barbe', '15 €']] as const).map(([a, b], n) => <Line key={a} a={a} b={b} ink={C.deep} k={at('m2', 5, n * 0.07 - 0.05)} />)}
  </div>;
  if (i === 1) {
    const busy = [[0, 0, 2], [1, 1, 1], [2, 0, 1], [2, 3, 2], [3, 2, 2], [4, 1, 1], [4, 4, 1], [0, 3, 1], [1, 3, 2]];
    return <div style={{ ...base, display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 }}>{['L', 'M', 'M', 'J', 'V'].map((d, c) => <div key={c} style={{ position: 'relative', textAlign: 'center', fontWeight: 600, color: INK }}>{d}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 74, bottom: 0, borderRadius: 22, background: 'rgba(255,255,255,0.42)' }}>{busy.filter(([col]) => col === c).map(([, row, len], n) => { const k = at('m3', 2, (c + row) * 0.045 - 0.12); return <div key={n} style={{ position: 'absolute', left: 8, right: 8, top: 8 + row * 88, height: len * 88 - 10, borderRadius: 16, background: (c + row) % 3 ? INK : '#fff', transform: `scale(${Math.max(0, k)})` }} />; })}</div>
    </div>)}</div>;
  }
  if (i === 2) return <div style={{ ...base, color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 54 }}>
    <div style={{ height: 230, display: 'flex', alignItems: 'center', gap: 15, transform: 'scale(0.72)' }}><Speaking t={t} level={voiced(CUES, 'm4', t)} /></div>
    <div style={{ fontSize: 58, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 22, transform: `scale(${at('m4', 2)})` }}><span style={{ width: 26, height: 26, borderRadius: 99, background: C.green }} />Appel test</div>
  </div>;
  const done = at('m5', 4, 0.05), logo = go(t, END + 0.45, 0.35);
  return <div style={{ position: 'absolute', inset: 0, ...face, letterSpacing: 0, color: INK }}>
    <div style={{ position: 'absolute', inset: 0, opacity: 1 - logo }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 176, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 16, fontSize: 118, fontWeight: 600 }}>{['*', '21', '*', '', '#'].map((c, n) => <span key={n} style={{ display: 'inline-block', transform: `scale(${Math.max(0, at('m5', 2, n * 0.09 - 0.1))})` }}>{c || <Img src={staticFile('logo-qwillio.png')} style={{ width: 128, display: 'block' }} />}</span>)}</div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 386, textAlign: 'center' }}><span style={{ display: 'inline-block', background: INK, color: '#fff', borderRadius: 99, padding: '16px 44px 20px', fontSize: 52, fontWeight: 600, transform: `scale(${Math.max(0, done)})` }}>Ligne renvoyée</span></div>
    </div>
    <div style={{ position: 'absolute', inset: 0, background: '#fff', opacity: logo, display: 'grid', placeItems: 'center' }}><Img src={staticFile('logo-qwillio.png')} style={{ width: 430 }} /></div>
  </div>;
}

export function Notice({ t, w, h }: Film) {
  const tall = h > 1500, S = tall ? 1 : 0.72, sin = Math.sin((A * Math.PI) / 180);
  const end = go(t, END, 0.8, glide), ground = h * mix(tall ? 0.81 : 0.83, tall ? 0.62 : 0.66, end), faceY = h * (tall ? 0.505 : 0.575), faceS = tall ? 1.3 : 0.98;
  // la pile s'écrase un peu à chaque plaque qui se pose
  const press = LOCK.reduce((a, at) => { const v = t - at - 0.42; return v > 0 && v < 0.35 ? a + Math.sin(v * 24) * 20 * (1 - v / 0.35) : a; }, 0);
  const turn = B + end * 360 * 1, text = { t, cues: CUES, size: tall ? 132 : 104, y: h * (tall ? 0.115 : 0.06), color: INK, tint: C.deep };
  const name = spring(t - NAME, 11, 0.62), sub = go(t, NAME + 0.3, 0.5);
  const gapZ = tall ? 178 : 128;
  return (
    <AbsoluteFill style={{ background: PAPER, overflow: 'hidden' }}>
      {(() => { const n = LOCK.filter((at) => t > at + 0.38).length, k = t < CLEAR + 0.4 ? 1 - go(t, CLEAR, 0.3) : n ? 1 : go(t, LOCK[0], 0.4); return <div style={{ position: 'absolute', left: w / 2 - SIZE / 2, top: (t < CLEAR + 0.4 ? h * (tall ? 0.79 : 0.825) : ground) - SIZE / 2 + 26, width: SIZE, height: SIZE, borderRadius: 100, background: '#DDD4C2', opacity: k, transform: `scale(${S * 1.12}) rotateX(${A}deg) rotateZ(${turn}deg)` }} />; })()}
      {COLORS.map((colors, i) => {
        const f = go(t, FACE_AT[i], 0.55, glide), lock = go(t, LOCK[i], 0.42, (x) => x * x * (3 - 2 * x)), facing = f * (1 - lock);
        // l'ouverture : la pile fermée éclate, plane, puis les plaques du dessus s'en vont
        if (t < FACE_AT[i] + (i ? 0 : 0.55)) {
          const open = spring(t - BURST - (3 - i) * 0.05, 7, 0.55), away = i ? go(t, CLEAR + (3 - i) * 0.05, 0.42, leave) : 0;
          if (away >= 1) return null;
          const z = i * THICK * 1.02 + open * i * gapZ, b0 = B - 14 + t * 11, y0 = h * (tall ? 0.79 : 0.825) - away * h * 1.2;
          return <Slab key={i} x={w / 2} y={mix(y0, faceY, i ? 0 : f)} s={mix(S, faceS, i ? 0 : f)} a={mix(A, 0, i ? 0 : f)} b={mix(b0, 0, i ? 0 : f)} z={z * (i ? 1 : 1 - f)} colors={colors}><Face i={i} t={i ? 99 : t} /></Slab>;
        }
        const x = w / 2, zz = i * THICK * 1.02, hop = Math.sin(lock * Math.PI) * -h * 0.05;
        const y = lock > 0 ? mix(faceY, ground + press * (1 - i * 0.12), lock) + hop : mix(-h * 0.35, faceY, i ? f : 1);
        return <Slab key={i} x={x} y={y} s={mix(faceS, S, 1 - facing === 1 ? 1 : lock)} a={A * lock} b={lock > 0 ? turn * lock : (1 - (i ? f : 1)) * 24} z={zz * lock} colors={colors}><Face i={i} t={t} /></Slab>;
      })}
      <Talk {...text} id="m1" size={tall ? 150 : 116} b={CUES[1][1] - 0.05} lines={['Quatre pièces,', '*aucun* *outil.*']} />
      <Talk {...text} id="m2" b={CUES[2][1] - 0.02} lines={['Un, vos horaires', 'et vos *prix.*']} />
      <Talk {...text} id="m3" b={CUES[3][1] - 0.02} lines={['Deux, votre', '*agenda.*']} />
      <Talk {...text} id="m4" b={CUES[4][1] - 0.02} lines={['Trois, un appel', 'pour *l’essayer.*']} />
      <Talk {...text} id="m5" size={tall ? 108 : 98} b={END + 0.2} lines={['Quatre, vous', 'renvoyez *votre* *ligne.*']} />
      <Talk {...text} id="fin-notice" size={tall ? 158 : 124} lines={['Et aucune vis', '*en* *trop.*']} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: h * (tall ? 0.79 : 0.845), textAlign: 'center', ...face, color: INK, fontSize: tall ? 150 : 100, lineHeight: 1, fontWeight: 600, transform: `scale(${Math.max(0, name)})`, opacity: Math.min(1, Math.max(0, name) * 2) }}>Qwillio</div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: h * (tall ? 0.882 : 0.935), textAlign: 'center', ...face, letterSpacing: 0, color: INK, fontSize: tall ? 46 : 38, opacity: sub * 0.8, transform: `translateY(${(1 - sub) * 20}px)` }}>7 jours gratuits sur qwillio.com</div>
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
    </AbsoluteFill>
  );
}
const SOUNDS: Sound[] = [...[0, 1, 2, 3].map((i): Sound => ['pop', BURST + 0.05 + i * 0.09, 0.6]), ['swoosh', CLEAR + 0.2, 0.5], ...LOCK.flatMap((at, i): Sound[] => [['swoosh', FACE_AT[i] + 0.25, 0.3], ['long', at + 0.42, 0.75]]), ['swoosh', END + 0.35, 0.5], ['confirm', NAME, 0.65]];
