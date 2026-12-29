import React from 'react';
import { AbsoluteFill, continueRender, delayRender, Img, staticFile } from 'remotion';
import { loadFont } from '@remotion/fonts';
import { mix } from '../motion/kit';
import { Brand, C, type Cue, face, type Film, go, type Noise, Noises, type Sound, Sounds, spoken, Talk, Voices } from './base';

/**
 * « La pile de notes » : du papier filmé image par image, douze images par seconde. Les
 * pense-bêtes s'empilent, illisibles ; puis une seule fiche, claire, se colle par-dessus la pile.
 */
export const NOTES_S = 14.2;
const CUES: Cue[] = [['n1', 0.3], ['n2', 1.85], ['n3', 5.1], ['fin-notes', 9.35]];
const say = spoken(CUES);
const FPS12 = 12, SWEEP = CUES[2][1] - 0.62, LAND = SWEEP + 0.36, BIG = CUES[3][1] - 0.16, THROW = say('fin-notes', 4) + 0.95;
const rnd = (n: number) => { const x = Math.sin(n * 91.7 + 17.3) * 43758.5453; return x - Math.floor(x); };
let loaded = false;
function useHand() {
  if (loaded) return;
  loaded = true;
  const h = delayRender('Caveat Brush');
  loadFont({ family: 'Main', url: staticFile('fonts/caveat-brush-latin-400-normal.woff2') }).then(() => continueRender(h));
}
const Paper = ({ o = 1 }: { o?: number }) => <div style={{ position: 'absolute', inset: 0, backgroundImage: `url(${staticFile('etsi/papier.png')})`, opacity: o }} />;
const YELLOW = '#FFD84D', PINK = '#FF9CC2', BLUE = '#8FD3FF', GREEN = '#B9EC8A';
/** [texte (lignes), instant, x, y (fraction de l'écran), taille, angle, couleur] */
type Note = [string[], number, number, number, number, number, string];
const NOTES: Note[] = [
  [['Rappeler', 'Marie'], CUES[0][1] - 0.05, 0.5, 0.4, 820, -4, YELLOW],
  [['Quelle', 'Marie ?'], say('n2', 0), 0.36, 0.3, 600, 7, PINK],
  [['Pour', 'quoi ?'], say('n2', 3), 0.66, 0.5, 580, -8, BLUE],
  [['Et', 'quand ?'], say('n2', 6), 0.38, 0.69, 600, 5, GREEN],
  ...([[['urgent !'], 0.72, 0.24], [['04… ?'], 0.24, 0.5], [['voir Luc'], 0.74, 0.74], [['devis ??'], 0.5, 0.36], [['lundi ?', 'mardi ?'], 0.27, 0.24], [['la dame', 'du 12'], 0.7, 0.62], [['rappeler', '!!!'], 0.45, 0.55], [['Marie', 'encore'], 0.6, 0.42]] as [string[], number, number][]).map(([s, x, y], i): Note => [s, say('n2', 7) + 0.5 + i * 0.085, x, y, 430 + rnd(i) * 90, (rnd(i + 9) - 0.5) * 34, [YELLOW, PINK, BLUE, GREEN][(i * 3 + 1) % 4]]),
];

/** Jeté : le papier se décolle, bascule et tombe hors de l'écran. */
const thrown = (t: number, i: number, h: number) => { const u = Math.max(0, t - THROW - (i % 5) * 0.05), side = i % 2 ? 1 : -1; return u > 0 ? `translate(${side * u * (260 + rnd(i) * 420)}px, ${(-900 * u + 5200 * u * u) * (h / 1920)}px) rotate(${side * u * (90 + rnd(i + 4) * 120)}deg)` : ''; };
function PostIt({ note: [lines, at, x, y, size, rot, color], t, w, h, i, step, count }: Film & { note: Note; i: number; step: number; count?: number }) {
  const u = t - at;
  if (u < 0) return null;
  const S = size * (h > 1500 ? 1 : 0.76), drop = u < 1 / FPS12 ? 1.22 : u < 2 / FPS12 ? 0.96 : 1;
  // le papier bouge d'un cheveu à chaque image, comme sous un banc-titre
  const jx = (rnd(step * 3 + i) - 0.5) * 3, jr = (rnd(step * 5 + i) - 0.5) * 0.7;
  const big = Math.min(S * 0.34, (S * 1.72) / Math.max(...lines.map((l) => l.length)));
  const written = count ?? Math.floor(Math.max(0, u - 0.04) * 34); // le texte s'écrit à la main, lettre à lettre
  let n = 0;
  return (
    <div style={{ position: 'absolute', left: w * x - S / 2 + jx, top: h * y - S / 2, width: S, height: S, transform: `${thrown(t, i, h)} rotate(${rot + jr}deg) scale(${drop})`, filter: `drop-shadow(${6 * drop}px ${14 * drop}px ${10 * drop}px rgba(30,10,60,0.32))` }}>
      <div style={{ position: 'absolute', inset: 0, background: color, clipPath: 'polygon(0 0, 100% 0, 100% 88%, 88% 100%, 0 100%)' }}><Paper /><div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '15%', background: 'rgba(0,0,0,0.05)' }} /></div>
      <svg viewBox="0 0 100 100" style={{ position: 'absolute', inset: 0 }}><polygon points="88,100 100,88 89,89" fill="rgba(0,0,0,0.2)" /></svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center', fontFamily: 'Main, cursive', fontSize: big, lineHeight: 0.98, color: '#1B1236' }}>
        {lines.map((l) => <div key={l}>{l.split('').map((c, j) => <span key={j} style={{ opacity: n++ < written ? 1 : 0, whiteSpace: 'pre' }}>{c}</span>)}</div>)}
      </div>
    </div>
  );
}

const FIN: Note = [['Vous pouvez', 'jeter vos', 'post-it.'], BIG, 0.5, 0.6, 960, 3, YELLOW];
const FIN_WORDS = ([4, 7, 5, 4, 8].map((c, i) => [c, say('fin-notes', i)])) as [number, number][];
const CARD: [string, string, number][] = [['Pour qui', 'Sophie', say('n3', 2)], ['Pourquoi', 'Devis salle de bain', say('n3', 4)], ['Quand rappeler', 'Après 17 h', say('n3', 6)]];
export function Notes({ t: real, w, h }: Film) {
  useHand();
  const step = Math.floor(real * FPS12 + 1e-6), t = step / FPS12 + 0.5 / FPS12, tall = h > 1500, j = (n: number) => (rnd(step * 7 + n) - 0.5) * 2.4;
  const land = t - LAND, drop = land < 1 / FPS12 ? 1.25 : land < 2 / FPS12 ? 0.96 : 1, back = go(t, SWEEP, 0.4), cw = w * 0.84, ch = tall ? 850 : 700, cy = h * (tall ? 0.6 : 0.625);
  return (
    <AbsoluteFill style={{ background: '#C9BBFF', overflow: 'hidden' }}>
      <Paper o={0.8} />
      {/* la pile recule et laisse la place à la phrase ; la fiche tombe dessus */}
      <AbsoluteFill style={{ transformOrigin: '50% 47%', transform: `translateY(${back * (cy - h * 0.47)}px) scale(${mix(1, tall ? 0.76 : 0.72, back)})` }}>
        {NOTES.map((note, i) => <PostIt key={i} note={note} i={i} t={t} w={w} h={h} step={step} />)}
      </AbsoluteFill>
      {land >= 0 && <div style={{ position: 'absolute', left: (w - cw) / 2 + j(1), top: cy - ch / 2 + j(2), width: cw, height: ch, transform: `rotate(${-1.4 + j(3) * 0.12}deg) scale(${drop})`, filter: `drop-shadow(${8 * drop}px ${20 * drop}px ${16 * drop}px rgba(30,10,60,0.4))` }}><div style={{ position: 'absolute', inset: 0, background: '#fff', clipPath: 'polygon(0 0, 100% 0, 100% 90.5%, 91% 100%, 0 100%)' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: ch * 0.24, background: C.deep, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 54px', boxSizing: 'border-box', ...face, fontSize: 74, fontWeight: 600 }}>Marie Claes<Img src={staticFile('logo-qwillio.png')} style={{ width: 92, height: 92, objectFit: 'contain', background: '#fff', borderRadius: 99, padding: 8 }} /></div>
        {CARD.map(([a, b, at], i) => {
          const u = t - at + 0.08, s = u < 0 ? 0 : u < 1 / FPS12 ? 1.12 : u < 2 / FPS12 ? 0.97 : 1;
          return <div key={a} style={{ position: 'absolute', left: 54, right: 54, top: ch * (0.285 + i * 0.235), height: ch * 0.225, borderBottom: i < 2 ? '4px solid #E9E4FF' : undefined, ...face, color: C.ink }}><div style={{ fontSize: 40, letterSpacing: 0, color: '#6B5BA8' }}>{a}</div>{s > 0 && <div style={{ fontSize: 80, fontWeight: 600, lineHeight: 1.1, transformOrigin: '0 50%', transform: `scale(${s})` }}>{b}</div>}</div>;
        })}
        <Paper o={0.55} />
        </div><svg viewBox={`0 0 ${cw} ${ch}`} style={{ position: 'absolute', inset: 0 }}><polygon points={`${cw * 0.91},${ch} ${cw},${ch * 0.905} ${cw * 0.918},${ch * 0.915}`} fill="#D9D0F5" /></svg>
      </div>}
      {/* la fin : un dernier post-it, qu'on jette avec toute la pile ; il ne reste que la fiche */}
      <PostIt note={FIN} i={1} t={t} w={w} h={h} step={step} count={FIN_WORDS.reduce((n, [c, at]) => n + Math.max(0, Math.min(c, Math.floor((t - at + 0.05) * 40))), 0)} />
      {t > THROW + 0.42 && <Brand t={t} at={THROW + 0.45} w={w} y={h * (tall ? 0.15 : 0.09)} ink={C.ink} size={tall ? 150 : 124} />}
      <Talk t={t} cues={CUES} id="n3" b={BIG} size={tall ? 104 : 88} y={h * (tall ? 0.125 : 0.07)} color={C.ink} tint={C.deep} lines={['*Qwillio* note pour qui,', 'pourquoi, et quand', 'rappeler.']} />
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
      <Noises list={NOISES} />
    </AbsoluteFill>
  );
}
/** Du vrai papier : le crayon tant qu'on écrit, la feuille qui se pose, puis la pile qu'on froisse. */
const NOISES: Noise[] = [
  ...NOTES.map(([, at], i): Noise => ({ id: 'papier', at: at - 0.03, to: at + 0.22, v: i < 4 ? 0.55 : 0.4, head: 0.31 })),
  ...NOTES.slice(0, 4).map(([, at], i): Noise => ({ id: 'crayon', at: at + 0.08, to: at + 0.62, v: 0.3, head: [0, 0.4, 0.9, 1.1][i] })),
  { id: 'feuille', at: SWEEP, to: SWEEP + 0.6, v: 0.5, head: 0.2 }, { id: 'papier', at: LAND, to: LAND + 0.3, v: 0.7, head: 0.31 },
  { id: 'papier', at: BIG, to: BIG + 0.3, v: 0.6, head: 0.31 }, { id: 'crayon', at: BIG + 0.1, to: say('fin-notes', 4) + 0.4, v: 0.25, head: 0.05, fadeOut: 0.3 },
  { id: 'froisse', at: THROW - 0.05, to: THROW + 0.7, v: 0.8 }, { id: 'froisse2', at: THROW + 0.1, to: THROW + 1.3, v: 0.5, head: 0.45, fadeOut: 0.6 },
];
const SOUNDS: Sound[] = [...NOTES.map(([, at], i): Sound => ['pop', at + 0.04, i < 4 ? 0.7 : 0.4]), ['swoosh', SWEEP + 0.1, 0.55], ['long', LAND + 0.03, 0.65], ...CARD.map(([, , at]): Sound => ['pop', at, 0.6]), ['long', BIG + 0.04, 0.6], ['swoosh', THROW + 0.12, 0.7], ['confirm', THROW + 0.5, 0.6]];
