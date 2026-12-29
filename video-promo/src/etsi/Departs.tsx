import React from 'react';
import { AbsoluteFill } from 'remotion';
import { glide } from '../motion/kit';
import { Brand, C, face, type Film, go, type Cue, type Noise, Noises, type Sound, Sounds, spoken, Talk, Voices } from './base';

/**
 * « Départs » : l'agenda d'un salon est un panneau de gare à palettes, et une annonce de
 * quai dit ce qui arrive. Une seule prise : la caméra cherche la ligne dont on parle.
 * La question de fin s'écrit sur les palettes.
 */
export const DEPARTS_S = 18.2;
const CUES: Cue[] = [['d1', 0.12], ['d2', 2.85], ['d3', 5.75], ['d4', 9], ['d5', 11], ['sig', 14.2]];
const say = spoken(CUES);
const COLS = 24, ROWS = 9, CW = 62, CH = 104, RH = 128, HEAD = 190;
const row = (time: string, who: string, state: string) => `${time.padEnd(6)}${who.padEnd(8)}${state.padStart(10)}`;
const BLANK = ' '.repeat(COLS);
/** Ce que chaque ligne affiche, et à partir de quand. */
const BOARD: [number, string][][] = [
  [[0.05, row('09:00', 'PEETERS', 'TERMINÉ')]],
  [[0.12, row('10:30', 'LAMBERT', 'TERMINÉ')]],
  [[0.19, row('11:15', 'JANSSEN', 'EN COURS')]],
  [[0.26, row('13:30', 'NOËL', 'CONFIRMÉ')]],
  [[0.33, row('14:30', 'CLAES', 'CONFIRMÉ')], [say('d2', 7) - 0.12, row('14:30', 'CLAES', 'ANNULÉ')], [CUES[2][1] - 0.1, row('14:30', '', 'LIBRE')], [say('d4', 1), row('14:30', 'BENALI', 'CONFIRMÉ')]],
  [[0.4, row('16:00', 'MERTENS', 'CONFIRMÉ')], [say('d3', 3), row('16:00', 'MERTENS', 'SMS ENVOYÉ')], [CUES[4][1] - 0.4, row('16:00', 'MERTENS', 'CONFIRMÉ')]],
  [[0.47, row('17:15', 'DUBOIS', 'CONFIRMÉ')], [say('d3', 3) + 0.22, row('17:15', 'DUBOIS', 'SMS ENVOYÉ')], [CUES[4][1] - 0.3, row('17:15', 'DUBOIS', 'CONFIRMÉ')]],
  [[0.54, row('18:00', 'BENALI', 'CONFIRMÉ')], [say('d3', 3) + 0.44, row('18:00', 'BENALI', 'SMS ENVOYÉ')], [say('d4', 3) + 0.15, row('18:00', '', 'FERMETURE')]],
  [[0, BLANK]],
];
const mid = (s: string) => s.padStart(Math.floor((COLS + s.length) / 2)).padEnd(COLS);
const FLIP = CUES[5][1] - 0.55;
const LAST = [BLANK, BLANK, mid('ET SI ÇA'), mid('SONNE ?'), BLANK, mid('ELLE'), mid('RÉPOND.'), BLANK, BLANK];
const lines = BOARD.map((r, i): [number, string][] => [[-1, BLANK], ...r, ...(i > 4 ? [[FLIP + i * 0.03, BLANK] as [number, string]] : []), [FLIP + i * 0.03 + (i > 4 ? 1.15 : 0), LAST[i]]]);
const DRUM = ' ABCDEÉFGHIJKLMNOPQRSTUVWXYZ0123456789:.?';
const rnd = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const STEP = 0.045; // une palette

/** La lettre d'une case à l'instant t, et où en est la palette qui tombe (0 à 1). */
function flap(list: [number, string][], col: number, r: number, t: number): [string, string, number] {
  let i = list.length - 1;
  while (i > 0 && list[i][0] > t) i--;
  const to = list[i][1][col] ?? ' ', from = i ? list[i - 1][1][col] ?? ' ' : ' ', n = to === from ? 0 : 3 + Math.floor(rnd(col * 7 + r * 31 + i) * 6);
  const u = (t - list[i][0] - (col % 14) * 0.012) / STEP, k = Math.floor(u);
  if (!n || u >= n) return [to, to, 1];
  const at = (q: number) => (q <= 0 ? from : q >= n ? to : DRUM[Math.floor(rnd(col * 13 + r * 5 + i * 3 + q) * DRUM.length)]);
  return u < 0 ? [from, from, 1] : [at(k), at(k + 1), u - k];
}
const TONE: Record<string, string> = { ANNULÉ: '#FF6B6B', LIBRE: C.lift, CONFIRMÉ: '#F5F5F7', 'SMS ENVOYÉ': C.lift, FERMETURE: '#8E8E93', TERMINÉ: '#8E8E93', 'EN COURS': '#5BE584' };

function Cell({ a, b, k, color }: { a: string; b: string; k: number; color: string }) {
  const half = (c: string, top: boolean, style?: React.CSSProperties) => (
    <div style={{ position: 'absolute', left: 0, right: 0, top: top ? 0 : CH / 2, height: CH / 2, overflow: 'hidden', borderRadius: top ? '9px 9px 0 0' : '0 0 9px 9px', background: top ? '#24242B' : '#1D1D23', ...style }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: top ? 0 : -CH / 2, height: CH, lineHeight: `${CH}px`, textAlign: 'center' }}>{c}</div>
    </div>
  );
  return (
    <div style={{ position: 'relative', width: CW - 6, height: CH, color }}>
      {half(b, true)}{half(k < 1 ? a : b, false)}
      {k < 0.5 && half(a, true, { transformOrigin: '50% 100%', transform: `scaleY(${1 - 2 * k})`, filter: `brightness(${1 - k})` })}
      {k >= 0.5 && k < 1 && half(b, false, { transformOrigin: '50% 0', transform: `scaleY(${2 * k - 1})`, filter: `brightness(${0.6 + 0.4 * k})` })}
      <div style={{ position: 'absolute', left: 0, right: 0, top: CH / 2 - 1.5, height: 3, background: '#0A0A0D' }} />
    </div>
  );
}

export function Departs({ t, w, h }: Film) {
  const tall = h > 1500, BW = COLS * CW + 110, BH = HEAD + ROWS * RH + 40, fit = (w / BW) * 1.0;
  // la caméra : [instant, zoom, ligne visée, colonne visée, hauteur à l'écran]
  const cy = tall ? 0.63 : 0.66, band = h * 0.3, near = fit * 1.62;
  const CAM: [number, number, number, number][] = [[0, fit, 3.6, 12], [CUES[1][1] + 0.1, near, 4, 7.4], [say('d2', 6), near, 4, 16.6], [CUES[2][1] + 0.2, fit * 1.52, 5.7, 16.2], [CUES[3][1] - 0.05, near, 4, 9], [say('d4', 3), near, 4, 15.6], [CUES[4][1] - 0.2, fit, 3.6, 12], [FLIP - 0.1, fit * 1.5, 4, 12]];
  const cam = (i: number) => CAM.slice(1).reduce((v, s, k) => v + (s[i] - CAM[k][i]) * go(t, s[0] - 0.2, 0.85, glide), CAM[0][i]);
  const z = cam(1) * (1 + 0.01 * Math.sin(t * 0.7)), x = 55 + cam(3) * CW, y = HEAD + cam(2) * RH + RH / 2;
  const end = t > FLIP - 0.1, lit = go(t, say('d4', 3), 0.3) * (1 - go(t, FLIP - 0.15, 0.2));
  const now = 11 * 60 + 20, tx = { t, cues: CUES, color: '#fff', tint: '#DCD3FF', size: tall ? 104 : 88, y: h * (tall ? 0.115 : 0.075) };
  return (
    <AbsoluteFill style={{ background: '#0A0A0D', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: w / 2, top: h * cy, transform: `scale(${z}) translate(${-x}px, ${-y}px) rotate(${0.25 * Math.sin(t * 0.9)}deg)`, transformOrigin: '0 0', width: BW, height: BH }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 40, background: '#121217', boxShadow: '0 0 0 3px #26262E, 0 60px 120px rgba(0,0,0,0.8)' }} />
        <div style={{ position: 'absolute', left: 55, right: 55, top: 0, height: HEAD, display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#fff', ...face, letterSpacing: 0, fontSize: 82, fontWeight: 600 }}>
          <span>Rendez-vous</span>
          <svg width="122" height="122" viewBox="-50 -50 100 100"><circle r="48" fill="#F5F5F7" />{Array.from({ length: 12 }, (_, i) => <rect key={i} x="-2" y="-43" width="4" height="9" fill="#111" transform={`rotate(${i * 30})`} />)}<rect x="-3" y="-24" width="6" height="28" rx="3" fill="#111" transform={`rotate(${(now / 720) * 360})`} /><rect x="-2" y="-38" width="4" height="42" rx="2" fill="#111" transform={`rotate(${(now % 60) * 6})`} /><rect x="-1" y="-40" width="2" height="48" fill={C.deep} transform={`rotate(${Math.floor(t * 2) * 3})`} /></svg>
        </div>
        {lines.map((list, r) => {
          const cur = list.filter(([a]) => a <= t).pop()![1], state = cur.slice(14).trim(), dim = state === 'TERMINÉ' || state === 'FERMETURE';
          return (
            <div key={r} style={{ position: 'absolute', left: 55, top: HEAD + r * RH, display: 'flex', gap: 6, ...face, letterSpacing: 0, fontSize: 80, fontWeight: 600, borderRadius: 14, boxShadow: r === 4 && lit ? `0 0 0 ${8 * lit}px ${C.deep}` : undefined }}>
              {Array.from({ length: COLS }, (_, c) => { const [a, b, k] = flap(list, c, r, t); return <Cell key={c} a={a} b={b} k={k} color={end ? (r > 4 ? C.lift : '#fff') : c >= 14 ? TONE[state] ?? '#F5F5F7' : dim ? '#8E8E93' : '#F5F5F7'} />; })}
            </div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: band, background: C.deep }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: band, background: C.cream, transform: `translateY(${(go(t, say('sig', 6) + 0.35, 0.45, glide) - 1) * 100}%)` }} />
      <Talk {...tx} id="d1" b={CUES[1][1] - 0.1} lines={['Votre attention,', 's’il vous plaît.']} />
      <Talk {...tx} id="d2" b={CUES[2][1] - 0.1} lines={['Le rendez-vous de', '*14* *h* *30* est annulé.']} map={[0, 1, 2, 3, 4, 5, 6, 7]} />
      <Talk {...tx} id="d3" b={CUES[3][1] - 0.1} size={tall ? 96 : 80} lines={['La place est *proposée*', 'aux clients qui', 'viennent plus tard.']} />
      <Talk {...tx} id="d4" b={CUES[4][1] - 0.1} lines={['Monsieur Benali', '*la* *prend.*']} />
      <Talk {...tx} id="d5" b={FLIP + 0.1} size={tall ? 96 : 80} lines={['Une annulation', 'ne laisse *plus* *de* *trou*', 'dans votre journée.']} />
      <Brand t={t} at={say('sig', 6) + 0.6} w={w} y={h * (tall ? 0.145 : 0.1)} ink={C.ink} />
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
      <Noises list={NOISES} />
    </AbsoluteFill>
  );
}
/** Une salve de palettes : quelques pops très légers, serrés. */
/** Les palettes qui tombent, de `at` à `to` : deux rangées décalées, comme un vrai panneau. */
const clatter = (at: number, to: number, v = 0.65): Noise[] => [0.4, 4.63].map((head, i) => ({ id: 'palettes', at: at + i * 0.03, to, v: v * (i ? 0.7 : 1), head, fadeOut: 0.15 }));
/** Le hall de gare tout du long, le carillon avant l'annonce, et le panneau qui claque. */
const NOISES: Noise[] = [
  { id: 'hall', at: 0, to: DEPARTS_S, v: 0.36, head: 5.2, fadeIn: 0.2, fadeOut: 1.4 }, { id: 'annonce', at: 0, to: 2.6, v: 0.12, head: 0.19, fadeOut: 0.8 },
  ...clatter(0.05, 1.1, 0.45), ...clatter(say('d2', 7) - 0.12, say('d2', 7) + 0.5), ...clatter(CUES[2][1] - 0.1, CUES[2][1] + 0.45), ...clatter(say('d3', 3), say('d3', 3) + 1), ...clatter(say('d4', 1), say('d4', 1) + 0.55),
  ...clatter(CUES[4][1] - 0.4, CUES[4][1] + 0.25), ...clatter(FLIP, FLIP + 0.8, 0.85), ...clatter(FLIP + 1.15, FLIP + 1.95, 0.85),
];
const SOUNDS: Sound[] = [...[0, 0.22, 0.44].map((d): Sound => ['notif', say('d3', 3) + 0.25 + d, 0.4]), ['confirm', say('d4', 3) + 0.1, 0.7], ['confirm', say('sig', 6) + 0.6, 0.6]];
