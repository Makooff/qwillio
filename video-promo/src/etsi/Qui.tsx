import React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { glide, mix } from '../motion/kit';
import { C, type Cue, face, type Film, go, type Noise, Noises, type Sound, Sounds, spoken, spring, Talk, useMeasure, Voices } from './base';

/**
 * « Qui est-ce ? » : dix molettes de cadenas. Elles s'arrêtent sur un numéro ; pour elle,
 * chaque chiffre tourne encore d'un cran et devient une lettre : dix chiffres, dix signes.
 */
export const QUI_S = 15.6;
const CUES: Cue[] = [['q1', 0.2], ['q2', 2.45], ['q3', 4.65], ['q4', 7.2], ['fin-qui', 10.6]];
const say = spoken(CUES);
// 0400 n'est attribué à personne en Belgique : ce numéro ne sonne nulle part.
const NUMBER = '0400123456', NAME = 'Louis Maes', BRAND = 'Qwillio   ', NIGHT = '#0B0B12';
const TURN = say('q3', 3) - 0.35, HELLO = CUES[3][1] - 0.35, END = CUES[4][1] - 0.5, LAST = say('fin-qui', 4) - 0.1, NAMED = LAST + 1;
const WALL = 0.365;
const rnd = (n: number) => { const x = Math.sin(n * 91.7 + 17.3) * 43758.5453; return x - Math.floor(x); };
/** Où en est la molette `i`, en crans : elle file, puis s'arrête en tapant. */
const wheel = (t: number, i: number) => {
  const stop = 0.95 + i * 0.075, spin = 17 + rnd(i) * 7, before = (stop - 0.5) * spin;
  const first = t < stop - 0.5 ? t * spin : before + (Math.ceil(before + spin * 0.22) - before) * spring(t - stop + 0.5, 9, 0.78);
  return first + 12 * go(t, TURN + i * 0.05, 0.55, glide) + 12 * go(t, LAST + i * 0.05, 0.55, glide);
};
const REST = Array.from({ length: 10 }, (_, i) => { const spin = 17 + rnd(i) * 7; return Math.ceil((0.45 + i * 0.075) * spin + spin * 0.22); });
/** Ce qui est gravé au cran `n` de la molette `i`. */
const glyph = (i: number, n: number) => (n === REST[i] ? NUMBER[i] : n === REST[i] + 12 ? NAME[i] : n === REST[i] + 24 ? BRAND[i] : String(Math.floor(rnd(i * 13 + n * 7) * 10)));

export function Qui({ t, w, h }: Film) {
  const measure = useMeasure(), tall = h > 1500;
  if (!measure) return null;
  const band = h * (tall ? 0.6 : 0.63), size = 138, row = 188, wide = go(t, TURN + 0.95, 0.5, glide) * (1 - go(t, LAST - 0.35, 0.35, glide)) + go(t, NAMED, 0.5, glide), hello = go(t, HELLO, 0.5, glide) * (1 - go(t, END, 0.5, glide)), last = t > LAST;
  // des colonnes égales pour les chiffres, puis la vraie chasse des lettres pour le nom
  const real = (last ? BRAND : NAME).split('').map((c) => (c === ' ' ? (last ? 0.01 : 26) : measure(c))), sum = real.reduce((a, b) => a + b, 0), W = w * 0.9, zoom = 1 + wide * 0.02;
  const widths = real.map((x) => mix(W / 10, (x / sum) * W, wide)), big = mix(size, (W / sum) * 100, wide), bh = mix(row, big * 1.5, wide);
  const cardH = h * (tall ? 0.46 : 0.45), cardTop = mix(band - bh / 2, h * (tall ? 0.42 : 0.44), hello), rows: [string, string][] = [['Dernière visite', 'mardi 19 janvier'], ['Il vient pour', 'une coupe homme']];
  const text = { t, cues: CUES, size: tall ? 132 : 112, y: h * (tall ? 0.12 : 0.07), color: '#fff', tint: C.lift };
  let x = (w - W) / 2;
  const lefts = widths.map((v) => { const a = x; x += v; return a; });
  const dim = 1 - go(t, TURN + 0.8, 0.35);
  return (
    <AbsoluteFill style={{ background: C.deep, overflow: 'hidden' }}>
      {/* le mur de molettes, derrière la fenêtre */}
      {dim > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: WALL * h, bottom: 0, overflow: 'hidden', opacity: dim }}>
        {lefts.map((l, i) => { const p = wheel(t, i), n0 = Math.floor(p), off = WALL * h; return Array.from({ length: 13 }, (_, j) => { const n = n0 + j - 6; return <div key={`${i}-${n}`} style={{ position: 'absolute', left: l, width: widths[i], top: band - off - row / 2 + (p - n) * row, height: row, lineHeight: `${row}px`, textAlign: 'center', ...face, letterSpacing: 0, fontWeight: 700, fontSize: size, color: C.lift, opacity: 0.42 }}>{glyph(i, n)}</div>; }); })}
      </div>}
      {/* la fenêtre : un numéro, puis un nom, puis sa fiche */}
      <div style={{ position: 'absolute', left: mix(24, 54, hello), right: mix(24, 54, hello), top: cardTop, height: mix(bh, cardH, hello), borderRadius: mix(44, 64, hello), background: '#fff', overflow: 'hidden', transform: `scale(${zoom})` }}>
        <div style={{ position: 'absolute', inset: 0, transformOrigin: '0 0', transform: `translateX(${hello * 54}px) scale(${mix(1, 0.86, hello)})` }}>{lefts.map((l, i) => {
          const p = wheel(t, i), n0 = Math.floor(p), hop = Math.sin(Math.PI * Math.max(0, Math.min(1, (t - say('q2', 4) + 0.05 - i * 0.045) / 0.3))) * 34;
          return [-1, 0, 1, 2].map((d) => { const n = n0 + d; return <div key={`${i}-${n}`} style={{ position: 'absolute', left: l - mix(24, 54, hello), width: widths[i], top: mix(bh / 2, big * 0.74, hello) - row / 2 + (p - n) * mix(row, bh, wide) - hop, height: row, lineHeight: `${row}px`, textAlign: 'center', whiteSpace: 'pre', ...face, letterSpacing: 0, fontWeight: 700, fontSize: big, color: wide > 0.5 ? C.deep : NIGHT, opacity: d === 0 || wide < 0.01 ? 1 : 0 }}>{glyph(i, n)}</div>; });
        })}</div>
        {hello > 0 && rows.map(([a, b], i) => { const k = spring(t - HELLO - 0.3 - i * 0.14, 11, 0.75) * (t > END ? hello : 1); return <div key={a} style={{ position: 'absolute', left: 60, right: 60, top: cardH * (0.42 + i * 0.27), borderTop: '4px solid #E9E4FF', paddingTop: tall ? 26 : 14, ...face, letterSpacing: 0, opacity: Math.min(1, k * 1.5), transform: `translateY(${(1 - k) * 70}px)` }}><div style={{ fontSize: tall ? 44 : 38, color: '#6B5BA8' }}>{a}</div><div style={{ fontSize: tall ? 74 : 62, fontWeight: 600, lineHeight: 1.12, color: NIGHT }}>{b}</div></div>; })}
      </div>
      <Talk {...text} id="q1" b={CUES[1][1] - 0.1} map={[0, 1, 2, 3, 4]} lines={['Un numéro', 's’affiche.', '*Qui* *est-ce\u00A0?*']} />
      <Talk {...text} id="q2" b={CUES[2][1] - 0.1} lines={['Pour vous,', 'ce sont *dix*', '*chiffres.*']} />
      <Talk {...text} id="q3" b={HELLO + 0.1} lines={['Pour elle,', 'c’est *Louis*', '*Maes.*']} />
      <Talk {...text} id="q4" map={[0, 1, 3, 4, 5]} b={END + 0.15} lines={['Bonjour *Louis\u00A0!*', 'On reprend', 'rendez-vous\u00A0?']} />
      {/* la fin : la phrase, et les molettes tournent une dernière fois, jusqu'à son nom */}
      <Talk {...text} id="fin-qui" size={tall ? 128 : 104} map={[0, 1, 2, 3, 4, 5, 6]} lines={['Vos habitués', 'n’ont plus à', '*se* *présenter.*']} />
      {t > NAMED && <div style={{ position: 'absolute', left: 0, right: 0, top: band + (W / sum) * 75 + 60, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22, ...face, letterSpacing: 0, color: '#fff', fontSize: 46, opacity: go(t, NAMED + 0.3, 0.4), transform: `translateY(${(1 - go(t, NAMED + 0.3, 0.5)) * 30}px)` }}><span style={{ width: 84, height: 84, borderRadius: 99, background: '#fff', display: 'grid', placeItems: 'center' }}><Img src={staticFile('logo-qwillio.png')} style={{ width: 60 }} /></span>7 jours gratuits sur qwillio.com</div>}
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
      <Noises list={NOISES} />
    </AbsoluteFill>
  );
}
/** Des molettes de cadenas. Rien ne sonne sur « Qui est-ce ? » : tout s'est tu juste avant. */
const NOISES: Noise[] = [
  { id: 'palettes', at: 0, to: say('q1', 3) - 0.1, v: 0.5, head: 4.6, fadeOut: 0.45 },
  { id: 'palettes', at: TURN, to: TURN + 0.9, v: 0.28, head: 4.6, fadeOut: 0.35 }, { id: 'palettes', at: LAST, to: LAST + 0.95, v: 0.28, head: 4.6, fadeOut: 0.35 },
  { id: 'verrou', at: LAST + 0.95, to: LAST + 1.5, v: 0.3 },
];
const SOUNDS: Sound[] = [...Array.from({ length: 10 }, (_, i): Sound => ['pop', 0.72 + i * 0.075, 0.32]), ...[0, 3, 6, 9].map((i): Sound => ['pop', say('q2', 4) + i * 0.045, 0.4]), ...[0, 2, 4, 6, 8].map((i): Sound => ['pop', TURN + 0.35 + i * 0.05, 0.35]), ['confirm', TURN + 1, 0.75], ['swoosh', HELLO + 0.2, 0.4], ['pop', HELLO + 0.35, 0.5], ['pop', HELLO + 0.5, 0.5], ['swoosh', END + 0.15, 0.35], ...[0, 2, 4, 6, 8].map((i): Sound => ['pop', LAST + 0.35 + i * 0.05, 0.35]), ['confirm', NAMED + 0.1, 0.75]];
