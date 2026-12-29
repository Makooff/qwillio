import React from 'react';
import { AbsoluteFill, Audio, interpolate, staticFile, useVideoConfig } from 'remotion';
import { glide, mix } from '../motion/kit';
import { C, face, type Film, go, type Cue, Signature, type Sound, Sounds, spoken, spring, Talk, Voices } from './base';

/**
 * « Le 14 février » : un appel devient deux, quatre, trente-deux. L'écran se dédouble sur
 * la musique jusqu'à déborder ; elle répond, chaque case se retourne, et les cases
 * deviennent les pixels d'un cœur.
 */
export const VALENTIN_S = 15.7;
const B = 60 / 116;
const CUES: Cue[] = [['v1', 0.2], ['v2', 3.35], ['v3', 6.35], ['sig', 11.85]];
const say = spoken(CUES);
/** Les dédoublements, en temps de musique. */
const SPLIT = [6 * B, 7 * B, 8 * B, 9 * B, 10 * B], N = 32;
const ANSWER = say('v3', 0), HEART = 9.35, OUT = 11.45;
const NAMES = ['Anne', 'Karim', 'Sofie', 'Thomas', 'Inès', 'Marc', 'Lotte', 'Hugo', 'Fatima', 'Jules', 'Emma', 'Bram', 'Chloé', 'Yanis', 'Léa', 'Pieter', 'Nora', 'Simon', 'Clara', 'Omar', 'Julie', 'Wout', 'Alice', 'Mehdi', 'Louise', 'Noah', 'Eva', 'Paul', 'Zoé', 'Luc', 'Mila', 'Jan'];
const TIMES = ['19:00', '19:30', '20:00', '20:30'];
const SKIN: [string, string][] = [[C.deep, '#fff'], ['#FF8FB8', '#3A0A1E'], ['#0F0F14', '#fff'], [C.violet, '#2B0638'], ['#FFD9E6', '#3A0A1E'], [C.lift, '#1B0F4D']];
type Rect = [number, number, number, number];
/** La case i : elle naît de sa mère à chaque dédoublement, dans le sens le plus long. */
function cell(i: number, t: number, w: number, h: number): Rect {
  let r: Rect = [0, 0, w, h];
  for (let l = 0; l < SPLIT.length; l++) {
    const k = go(t, SPLIT[l] - 0.05, 0.34), bit = (i >> (SPLIT.length - 1 - l)) & 1, tall = l % 2 === 0;
    const half: Rect = tall ? [r[0], r[1] + (bit * r[3]) / 2, r[2], r[3] / 2] : [r[0] + (bit * r[2]) / 2, r[1], r[2] / 2, r[3]];
    r = r.map((v, j) => mix(v, half[j], k)) as Rect;
  }
  return r;
}
const PIX = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'].flatMap((l, y) => l.split('').flatMap((c, x) => (c === 'X' ? [[x, y]] : [])));

export function Valentin({ t, w, h }: Film) {
  const { fps } = useVideoConfig();
  const tall = h > 1500, level = SPLIT.filter((s) => t >= s - 0.05).length, P = Math.min(w / 8.2, h / 9), hx = w / 2 - 3.5 * P, hy = h * 0.5 - 3 * P;
  const beat = (u: number) => 1 + 0.07 * Math.max(0, Math.sin(((u % B) / B) * Math.PI)) * (t < OUT ? 1 : 0), cover = go(t, OUT - 0.1, 0.55, glide);
  const order = Array.from({ length: N }, (_, i) => i).filter((i) => i % (N >> level) === 0);
  const text = { t, cues: CUES, size: tall ? 104 : 88 };
  const plate = (a: number, b: number, bg: string, n: number, children: React.ReactNode) => {
    const k = spring(t - a, 11, 0.72), q = go(t, b - 0.2, 0.2), H = text.size * 1.06 * n + 120;
    return t > a && q < 1 && <div style={{ position: 'absolute', left: 50, right: 50, top: h / 2 - H / 2, height: H, borderRadius: 64, background: bg, zIndex: 4, opacity: 1 - q, transform: `scale(${(0.7 + 0.3 * k) * (1 - 0.1 * q)})`, boxShadow: '0 50px 110px -30px rgba(20,0,30,0.55)' }}><div style={{ position: 'absolute', left: -50, right: -50, top: 0, bottom: 0 }}>{children}</div></div>;
  };
  return (
    <AbsoluteFill style={{ background: '#FFD9E6', overflow: 'hidden' }}>
      {order.map((i, n) => {
        const r = cell(i, t, w, h), d = Math.hypot(r[0] + r[2] / 2 - w / 2, r[1] + r[3] / 2 - h / 2) / Math.hypot(w / 2, h / 2);
        const flip = go(t, ANSWER + 0.1 + d * 1.25, 0.5, glide), done = flip > 0.5, k = go(t, HEART + d * 0.3, 0.75, glide), pix = PIX[(n * 11) % N];
        const box: Rect = pix ? [hx + pix[0] * P, hy + pix[1] * P, P, P] : [r[0] + r[2] / 2, r[1] + r[3] / 2, 0, 0];
        const [x, y, cw, ch] = r.map((v, j) => mix(v, box[j], k)) as Rect, [bg, ink] = SKIN[[16, 8, 4, 2, 1].reduce((v, b, j) => v + (i & b ? 1 << j : 0), 0) % 6];
        const s = Math.min(r[2], r[3] * 0.95), ring = Math.sin(t * 58 + i) * (Math.sin(t * 7 + i * 1.7) > 0 ? 1 : 0.15) * (1 - flip), born = spring(t - (level ? SPLIT[level - 1] : -1), 13, 0.6);
        const g = mix(level ? 7 : 0, 5, k), hb = k > 0.9 ? beat(t) : 1;
        return (
          <div key={i} style={{ position: 'absolute', left: w / 2 + (x + g - w / 2) * hb, top: h / 2 + (y + g - h / 2) * hb, width: Math.max(0, cw - 2 * g) * hb, height: Math.max(0, ch - 2 * g) * hb, borderRadius: mix(level ? Math.min(46, s * 0.16) : 0, P * 0.24, k), overflow: 'hidden', background: done ? mixHex('#FDFCFC', '#F0366F', k) : bg, color: done ? C.ink : ink, transform: `perspective(1400px) rotateY(${done ? (flip - 1) * 180 : flip * 180}deg) rotate(${level ? ring * 0.35 : 0}deg)`, ...face, letterSpacing: 0 }}>
            <div style={{ position: 'absolute', left: '50%', top: level ? '50%' : tall ? '70%' : '74%', width: s, marginLeft: -s / 2, transform: `translate(${ring * s * 0.004}px, -50%) scale(${0.9 + 0.1 * born})`, textAlign: 'center', opacity: 1 - go(t, HEART, 0.25) }}>
              {done ? <svg width={s * 0.27} height={s * 0.27} viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#22C55E" /><path d="M6.8 12.4l3.4 3.4 7-7.4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                : <svg width={s * 0.27} height={s * 0.27} viewBox="0 0 24 24" style={{ transform: `rotate(${ring * 14}deg)` }}><path fill="currentColor" d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.4 0 .8-.2 1l-2.3 2.2z" /></svg>}
              <div style={{ fontSize: s * 0.17, fontWeight: 600, lineHeight: 1.15, marginTop: s * 0.03 }}>{NAMES[i]}</div>
              <div style={{ fontSize: s * 0.105, fontWeight: 500, opacity: 0.85 }}>{done ? `2 pers. · ${TIMES[i % 4]}` : 'Table pour deux'}</div>
            </div>
          </div>
        );
      })}
      <Talk {...text} id="v1" b={SPLIT[0] - 0.02} size={tall ? 124 : 96} y={h * (tall ? 0.13 : 0.08)} color="#fff" tint="#FFB8D0" lines={['Le *14* *février,*', 'tout le monde', 'veut une table', 'pour *deux.*']} map={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]} />
      {plate(CUES[1][1] - 0.12, CUES[2][1] - 0.05, '#0F0F14', 3, <Talk {...text} id="v2" y={56} color="#fff" tint="#FFB8D0" lines={['Et tout le monde', 'appelle *pendant*', '*que* *vous* *cuisinez.*']} />)}
      {plate(CUES[2][1] - 0.1, HEART + 0.05, C.deep, 3, <Talk {...text} id="v3" y={56} color="#fff" tint="#FFD9E6" lines={['*Qwillio* *répond,*', 'et note chaque', 'réservation.']} />)}
      {cover > 0 && <AbsoluteFill style={{ background: '#F0366F', clipPath: `circle(${cover * 120}% at 50% 50%)`, zIndex: 5 }}><Signature t={t} w={w} h={h} cues={CUES} ink="#fff" tint="#FFE3EC" /></AbsoluteFill>}
      <Voices cues={CUES} />
      <Audio src={staticFile('signal/music-116.mp3')} startFrom={Math.round(24 * B * fps)} volume={(f) => { const s = f / fps, talk = Math.max(...CUES.map(([, a], i) => go(s, a - 0.1, 0.12) * (1 - go(s, a + [2.8, 2.2, 2.8, 2.1][i], 0.25)))); return 0.85 * (1 - 0.5 * talk) * interpolate(s, [VALENTIN_S - 1.3, VALENTIN_S - 0.1], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }); }} />
      <Sounds list={SOUNDS} />
    </AbsoluteFill>
  );
}
function mixHex(a: string, b: string, k: number) {
  const f = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), A = f(a), Z = f(b);
  return `rgb(${A.map((v, i) => Math.round(mix(v, Z[i], k))).join(',')})`;
}
const SOUNDS: Sound[] = [['long', 0.05, 0.5], ...SPLIT.map((s, i): Sound => ['pop', s, 0.55 + i * 0.07]), ['confirm', ANSWER + 0.2, 0.6], ...[0.45, 0.62, 0.79, 0.96, 1.13, 1.3].map((d): Sound => ['pop', ANSWER + d, 0.38]), ['swoosh', HEART, 0.45], ['long', HEART + 0.7, 0.5], ['confirm', say('sig', 6) + 0.5, 0.6]];
