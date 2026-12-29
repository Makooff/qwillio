import React from 'react';
import { AbsoluteFill, Img, OffthreadVideo, Sequence, staticFile, useVideoConfig } from 'remotion';
import { IncomingCall, Notification } from '../pub3/ios';
import { glide, mix } from '../motion/kit';
import { Brand, C, type Cue, face, type Film, go, leave, type Noise, Noises, type Sound, Sounds, spoken, spring, Talk, useMeasure, voiced, Voices } from './base';

/**
 * « Coup de feu » : midi en cuisine. Chaque ordre crié est une coupe, chaque mot un cran
 * de zoom. Le téléphone sonne par-dessus ; elle répond, et le logo rond devient l'assiette.
 * Plans Mixkit en licence libre : 3806, 12166, 12171, 43055.
 */
export const FEU_S = 18;
const CUES: Cue[] = [['g1', 0.12], ['g2', 1.32], ['g3', 3.0], ['g4', 5.55], ['g5', 7.2], ['fin-feu', 13.45]];
const say = spoken(CUES);
const NIGHT = '#0B0B12', YELLOW = '#FFC91F';
const RING = 4.85, ANSWER = 6.75, BOOKED = say('g5', 11) - 0.1, END = CUES[5][1] - 0.3, DISH = say('fin-feu', 5) - 0.05;
/** Chaque ordre : [début, plan, l'encre du mot qui compte, ses lignes et le mot qui les lance]. */
const SHOUTS: [at: number, clip: string, rows: [string, number, string?][]][] = [
  [0, 'boulettes', [['Chaud', say('g1', 0)], ['devant\u00A0!', say('g1', 1), YELLOW]]],
  [CUES[1][1] - 0.06, 'assiette', [['La quatre\u00A0!', say('g2', 0)], ['on envoie\u00A0!', say('g2', 3), YELLOW]]],
  [CUES[2][1] - 0.06, 'parmesan', [['Deux', say('g3', 0)], ['bolognaises\u00A0!', say('g3', 1)], ['vite\u00A0!', say('g3', 3), YELLOW]]],
  [RING - 0.08, 'ail', [['Et le', say('g4', 0)], ['téléphone\u00A0?', say('g4', 2), YELLOW]]],
];
/** Un mot crié tombe d'un coup, et tout le plan encaisse. */
const slam = (t: number, at: number) => go(t, at - 0.09, 0.1, leave);
const jolt = (t: number, at: number) => { const v = t - at; return v > 0 && v < 0.24 ? Math.sin(v * 66) * 16 * (1 - v / 0.24) : 0; };

export function Feu({ t, w, h }: Film) {
  const { fps } = useVideoConfig(), measure = useMeasure(), tall = h > 1500;
  if (!measure) return null;
  const n = SHOUTS.filter(([at]) => t >= at).length - 1, [from, clip, rows] = SHOUTS[Math.max(0, n)];
  const open = go(t, ANSWER, 0.5, glide), hits = rows.filter(([, at]) => t >= at), shake = rows.reduce((a, [, at]) => a + jolt(t, at), 0);
  const zoom = 1.06 + hits.length * 0.09 + (t - from) * 0.03, ring = spring(t - RING, 12, 0.68), beat = (t - RING) % 0.95, buzz = t > RING && t < ANSWER && beat < 0.5 ? Math.sin(t * 88) * 9 * (1 - beat / 0.6) : 0;
  const W = w * 0.88, sizes = rows.map(([s]) => Math.min(tall ? 330 : 250, (W / measure(s)) * 100)), H = sizes.reduce((a, s) => a + s * 0.98, 0), mid = n === 3 ? 0.6 : 0.5;
  let y = h * mid - H / 2;
  const cx = w / 2, cy = h * (tall ? 0.565 : 0.58), plate = spring(t - ANSWER - 0.22, 9, 0.7), flip = go(t, DISH - 0.12, 0.62, glide), grow = spring(t - DISH - 0.1, 8, 0.62);
  const r = mix(tall ? 236 : 172, tall ? 350 : 262, grow), talk = voiced(CUES, 'g5', t), shut = go(t, END, 0.35), py = cy;
  const note = spring(t - BOOKED - 0.15, 11, 0.7), away = go(t, DISH - 0.55, 0.3, leave), top = h * (tall ? 0.125 : 0.07), text = { t, cues: CUES, size: tall ? 128 : 104, y: top, color: '#fff', tint: C.lift };
  return (
    <AbsoluteFill style={{ background: NIGHT, overflow: 'hidden' }}>
      {t < ANSWER + 0.6 && <AbsoluteFill style={{ transform: `translate(${shake}px, ${shake * 0.6}px)` }}>
        <Sequence key={clip} from={Math.round(from * fps)} layout="none"><OffthreadVideo muted src={staticFile(`media/m-${clip}.mp4`)} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover', objectPosition: clip === 'assiette' ? '50% 82%' : clip === 'parmesan' ? '50% 90%' : '50% 50%', transform: `scale(${zoom})`, transformOrigin: clip === 'assiette' ? '53% 72%' : '50% 55%' }} /></Sequence>
        <AbsoluteFill style={{ background: 'rgba(11,11,18,0.34)' }} />
        {rows.map(([s, at, color], i) => { const k = slam(t, at), row = y; y += sizes[i] * 0.98; return k > 0 && <div key={s} style={{ position: 'absolute', left: 0, width: w, top: row, textAlign: 'center', fontSize: sizes[i], lineHeight: 0.98, ...face, letterSpacing: '-0.03em', fontWeight: 700, whiteSpace: 'nowrap', color: color ?? '#fff', opacity: Math.min(1, k * 1.5), transform: `rotate(${i % 2 ? 1.6 : -1.6}deg) scale(${mix(2.1, 1, k)})`, filter: k < 1 ? `blur(${(1 - k) * 18}px)` : undefined }}>{s}</div>; })}
        {ring > 0 && <div style={{ position: 'absolute', left: (w - 373) / 2, top: h * (tall ? 0.15 : 0.09), transform: `translate(${buzz}px, ${(1 - ring) * -420}px) scale(2.55)`, transformOrigin: '50% 0' }}><IncomingCall name="Nouveau client" initials="NC" /></div>}
      </AbsoluteFill>}
      {/* elle décroche : le violet part du bouton vert et couvre la cuisine */}
      {open > 0 && <AbsoluteFill style={{ background: C.deep, clipPath: `circle(${open * h * 1.25}px at ${w * 0.86}px ${h * (tall ? 0.19 : 0.15)}px)` }}>
        {/* la gauche est le miroir de la droite */}{Array.from({ length: 44 }, (_, i) => { const a = (i / 44) * 360, m = Math.min(i, 44 - i), len = (16 + talk * 58 * Math.abs(Math.sin(t * 7.2 + m * 0.92) * Math.sin(t * 2.6 + m * 0.4))) * plate * (1 - shut); return len > 1 && <div key={i} style={{ position: 'absolute', left: cx - 8, top: py, width: 16, height: len, borderRadius: 16, background: '#fff', transformOrigin: '50% 0', transform: `rotate(${a}deg) translateY(${r + 34}px)` }} />; })}
        {plate > 0 && <div style={{ position: 'absolute', left: cx - r, top: py - r, width: 2 * r, height: 2 * r, transform: `scale(${plate}) perspective(1600px) rotateY(${flip * 180}deg)` }}>
          {flip < 0.5
            ? <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#fff', boxShadow: `inset 0 0 0 ${r * 0.16}px #fff, inset 0 0 0 ${r * 0.175}px #E4DDFB`, display: 'grid', placeItems: 'center' }}><Img src={staticFile('logo-qwillio.png')} style={{ width: r * 1.15 }} /></div>
            : <Img src={staticFile('media/m-plat.png')} style={{ position: 'absolute', inset: 0, width: '100%', transform: `rotateY(180deg) rotate(${(t - DISH) * 5 - 8}deg)` }} />}
        </div>}
        {note > 0 && away < 1 && <div style={{ position: 'absolute', left: (w - 373) / 2, top: h * (tall ? 0.8 : 0.84), transform: `translateY(${(1 - note) * 300 + away * 420}px) scale(${tall ? 2.5 : 2.2})`, transformOrigin: '50% 0', borderRadius: 23, background: '#fff' }}><Notification kind="qwillio" title="Table réservée" desc="4 personnes, ce soir à 20 h" time="maint." /></div>}
        <Talk {...text} id="g5" map={[0, 1, 2]} b={say('g5', 4) - 0.02} lines={['Brasserie Leroy,', 'bonjour\u00A0!']} />
        <Talk {...text} id="g5" map={[4, 5, 6, 7, 8, 9]} b={say('g5', 11) - 0.02} lines={['Quatre personnes,', 'ce soir,', 'vingt heures\u00A0?']} />
        <Talk {...text} id="g5" map={[11, 12]} b={END + 0.18} size={tall ? 152 : 124} lines={['C’est', '*réservé.*']} />
        <Talk {...text} id="fin-feu" lines={['Le téléphone', 'ne refroidit plus', '*vos* *plats.*']} />
        <Brand t={t} at={say('fin-feu', 6) + 0.55} w={w} y={h * (tall ? 0.79 : 0.83)} ink="#fff" size={tall ? 104 : 84} />
      </AbsoluteFill>}
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
      <Noises list={NOISES} />
    </AbsoluteFill>
  );
}
/** La cuisine s'entend jusqu'à ce qu'elle décroche ; à la fin, c'est la salle qu'on entend. */
const NOISES: Noise[] = [
  { id: 'friture', at: 0, to: ANSWER + 0.3, v: 0.75, head: 1, fadeOut: 0.35 },
  { id: 'vaisselle', at: 0, to: ANSWER + 0.2, v: 0.5, head: 2.8, fadeOut: 0.3 },
  { id: 'assiette', at: 2.4, v: 0.4 }, { id: 'clochette', at: 2.62, v: 0.4 },
  { id: 'casseroles', at: CUES[2][1] - 0.08, v: 0.3 },
  { id: 'couteau', at: RING + 0.3, to: ANSWER + 0.1, v: 0.4, head: 0.75 },
  { id: 'salle', at: END, to: FEU_S, v: 0.6, head: 3, fadeIn: 0.7, fadeOut: 0.9 },
  { id: 'assiette', at: DISH + 0.4, v: 0.5 },
];
const SOUNDS: Sound[] = [/* sous « devant », le pop couvrait le mot : on entendait « de vin » */ ...SHOUTS.flatMap(([, , rows], i) => rows.map(([, at], j): Sound => ['pop', at, i === 0 && j === 1 ? 0.35 : 0.8])), ...SHOUTS.slice(1, 3).map(([at]): Sound => ['swoosh', at, 0.35]), ['notif', RING, 0.5], ['confirm', ANSWER, 0.7], ['notif', BOOKED + 0.15, 0.45], ['swoosh', DISH - 0.05, 0.5], ['long', DISH + 0.18, 0.7], ['confirm', say('fin-feu', 6) + 0.55, 0.55]];
