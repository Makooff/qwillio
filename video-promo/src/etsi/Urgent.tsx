import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile, useVideoConfig } from 'remotion';
import { IncomingCall, Notification } from '../pub3/ios';
import { glide, mix } from '../motion/kit';
import { Brand, C, type Cue, type Film, go, type Noise, Noises, type Sound, Sounds, Speaking, spoken, spring, Talk, voiced, Voices } from './base';

/**
 * « C'est urgent » : l'écran est un empilement de panneaux dont les bords bougent avec
 * l'appel. La cliente en haut, l'eau qui monte, elle qui s'ouvre au milieu, Marc en bas ;
 * puis le devis, qui arrive sans un bruit. Plans Mixkit en licence libre : 39790, 10334.
 */
export const URGENT_S = 17;
const CUES: Cue[] = [['u1', 0.2], ['u2', 2.5], ['u3', 6.95], ['u4', 8.45], ['u5', 10.2], ['fin-urgent', 12.75]];
const say = spoken(CUES);
const YELLOW = '#FFC91F', NIGHT = '#0B0B12', INK = '#15131F';
const LEAK = say('u1', 2) - 0.12, FLOOD = say('u1', 4) - 0.08, ANSWER = CUES[1][1] - 0.22, PASS = say('u2', 7) - 0.1, PICK = CUES[2][1] - 0.1, QUIET = CUES[3][1] - 0.35, CARD = say('u4', 5) - 0.05, END = CUES[5][1] - 0.4, NAME = say('fin-urgent', 4) + 0.55;
/** Le téléphone de Marc vibre une fois la phrase finie, puis une dernière fois sur « sonne ». Un coup toutes les 0,9 s, comme le bruit. */
const RING = CUES[1][1] + 2.98, AGAIN = say('fin-urgent', 1) + 0.4;
/** Les bords, de haut en bas : [instant, bas du panneau de la cliente, haut du panneau du bas]. Entre les deux, c'est elle. */
const EDGES: [at: number, top: number, low: number][] = [[-1, 1, 1], [LEAK, 0.54, 0.54], [FLOOD, 0.36, 0.36], [ANSWER, 0.27, 0.72], [PASS, 0.22, 0.6], [PICK, 0.5, 0.5], [QUIET, 0, 1]];
/** En 4:5, la cliente garde un peu plus de place, sinon son visage est coupé. */
const SQUARE: typeof EDGES = EDGES.map(([at, top, low]) => (at === ANSWER ? [at, 0.3, 0.74] : at === PASS ? [at, 0.29, 0.66] : [at, top, low]));
/** Un bord qu'on pousse : il dépasse un peu et revient. */
const edge = (t: number, i: 1 | 2, sets = EDGES) => sets.reduce((v, e, n) => (n ? v + (e[i] - sets[n - 1][i]) * spring(t - e[0], 10, 0.74) : e[i]), 0);

export function Urgent({ t, w, h }: Film) {
  const { fps } = useVideoConfig(), tall = h > 1500;
  const sets = tall ? EDGES : SQUARE, a = Math.max(0, edge(t, 1, sets)) * h, b = Math.min(1, edge(t, 2, sets)) * h, mid = b - a, end = spring(t - END, 9, 0.78), name = go(t, NAME - 0.15, 0.5, glide);
  // la cliente : le plan se resserre avec son panneau, et suit son visage qui se déplace
  const s = Math.max(tall ? 0.47 : 0.65, 0.47 + 0.53 * (a / h - 0.22) / 0.78), vw = h * s * (1344 / 1080), fx = 0.355 + Math.min(8, t) * 0.036, vy = Math.min(0, Math.max(a - h * s, a * 0.52 - h * s * mix(0.42, 0.35, Math.min(1, t / 5))));
  const buzz = (from: number, to: number) => (t > from && t < to && (t - from) % 0.9 < 0.42 ? Math.sin(t * 92) * 10 : 0), ring = spring(t - PASS - 0.22, 12, 0.66), k = 2.6;
  const card = spring(t - CARD, 7, 0.86), noted = go(t, say('u5', 1) - 0.05, 0.4), half = h * 0.5, quiet = go(t, QUIET, 0.4);
  const big = tall ? 236 : 188, text = { t, cues: CUES, color: '#fff', tint: YELLOW };
  const hers = go(t, ANSWER + 0.1, 0.3) * (1 - go(t, PICK - 0.05, 0.16)), scale = tall ? 1 : 0.86;
  return (
    <AbsoluteFill style={{ background: C.deep, overflow: 'hidden' }}>
      {/* en haut : la cliente */}
      {a > 1 && <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: a, overflow: 'hidden', background: NIGHT }}>
        <OffthreadVideo muted src={staticFile('media/u-appel.mp4')} style={{ position: 'absolute', height: h * s, width: vw, left: Math.min(0, Math.max(w - vw, w / 2 - fx * vw)), top: vy }} />
        <AbsoluteFill style={{ background: NIGHT, opacity: 0.28 * (1 - go(t, LEAK, 0.3)) }} />
      </div>}
      {/* en bas : l'eau, puis le téléphone de Marc */}
      {b < h - 1 && <div style={{ position: 'absolute', left: 0, top: b, width: w, height: h - b + 2, overflow: 'hidden', background: YELLOW }}>
        {t < PASS + 0.5 && <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', transform: `translateY(${-go(t, PASS, 0.4, glide) * 102}%)`, background: '#B9CAD2' }}>
          <Sequence from={Math.round(LEAK * fps)} layout="none"><OffthreadVideo muted playbackRate={1.35} src={staticFile('media/u-eau.mp4')} style={{ position: 'absolute', left: 0, top: 0, width: w, height: Math.max(h - b, h * 0.64), objectFit: 'cover', objectPosition: '30% 40%', filter: 'contrast(1.45) saturate(1.7) brightness(0.82)' }} /></Sequence>
          <AbsoluteFill style={{ background: 'rgba(12,30,66,0.4)' }} />
        </div>}
        {ring > 0 && t < PICK + 0.3 && <div style={{ position: 'absolute', left: (w - 373 * k) / 2 + buzz(RING, PICK), top: (h - b) / 2 - 90, transformOrigin: '0 0', transform: `translateY(${(1 - ring) * 300 + go(t, PICK - 0.04, 0.2) * 500}px) scale(${k})` }}><IncomingCall name="Fuite, rue Haute" initials="QW" sub="urgent" /></div>}
      </div>}
      {/* au milieu : elle */}
      {hers > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: a, height: mid, overflow: 'hidden', opacity: hers }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: (tall ? 34 : 0) + (1 - hers) * 80, height: 260, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 20, transform: `scale(${tall ? 0.96 : 0.74})` }}><Speaking t={t} level={voiced(CUES, 'u2', t)} /></div>
      </div>}
      <Talk {...text} id="u1" map={[0]} b={LEAK + 0.1} size={big * 1.2} y={h * (tall ? 0.63 : 0.6)} lines={['Allô\u00A0?']} />
      <Talk {...text} id="u1" map={[2, 3, 4]} b={ANSWER + 0.04} size={big} y={h * (tall ? 0.55 : 0.53)} lines={['Ça coule', '*partout\u00A0!*']} />
      <Talk {...text} id="u2" map={[0, 1, 2]} b={say('u2', 4) - 0.06} size={106 * scale} y={h * (tall ? 0.51 : 0.52)} lines={['Plomberie Renard,', 'bonjour\u00A0!']} />
      <Talk {...text} id="u2" map={[4, 5, 6, 7, 8, 9, 10]} b={PICK - 0.05} size={106 * scale} y={a + h * (tall ? 0.18 : 0.172)} lines={['Je vous passe *Marc*', 'tout de suite.']} />
      <Talk {...text} id="u3" map={[0]} b={QUIET + 0.08} size={big * 0.98} y={h * 0.68} color={INK} tint={INK} lines={['J’arrive\u00A0!']} />
      {/* le devis : une notification, sans sonnerie */}
      <Talk {...text} id="u4" map={[0, 1, 2, 3, 4, 5]} b={CUES[4][1] + 0.05} size={tall ? 128 : 104} y={h * (tall ? 0.22 : 0.17)} lines={['Et celui qui', 'voulait un *devis\u00A0?*']} />
      <Talk {...text} id="u5" b={END + 0.12} size={tall ? 128 : 104} y={h * (tall ? 0.22 : 0.17)} lines={['C’est noté.', 'Vous le rappelez', '*demain.*']} />
      {/* la fin : deux moitiés, l'une sonne, l'autre non */}
      {end > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: half + (1 - end) * half, height: half + 60, background: NIGHT }} />}
      {end > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: (end - 1) * half - 40, height: half + 40, background: YELLOW, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: (w - 373 * k) / 2 + buzz(AGAIN, AGAIN + 0.44), bottom: tall ? 90 : 44, transformOrigin: '0 100%', transform: `scale(${k})` }}><IncomingCall name="Fuite, rue Haute" initials="QW" sub="urgent" /></div>
      </div>}
      {card > 0 && quiet > 0 && <div style={{ position: 'absolute', left: (w - 373 * k) / 2, top: mix(h * (tall ? 0.52 : 0.6), h * (tall ? 0.77 : 0.79), end), transformOrigin: '0 0', transform: `translateY(${(1 - card) * 700}px) scale(${k})`, borderRadius: 23, background: '#fff', opacity: 1 - name }}><Notification kind="qwillio" title="Devis salle de bain" desc={noted > 0 ? 'À rappeler demain' : 'Nouvelle demande'} time="maint." /></div>}
      <Talk {...text} id="fin-urgent" map={[0, 1]} size={tall ? 190 : 146} y={h * (tall ? 0.09 : 0.06)} color={INK} tint={INK} lines={['L’urgence', 'sonne.']} />
      <Talk {...text} id="fin-urgent" map={[2, 3, 4]} size={tall ? 170 : 132} y={h * (tall ? 0.545 : 0.535)} tint="#B9A8FF" lines={['Le reste', 'attend.']} />
      <Brand t={t} at={NAME} w={w} y={h * (tall ? 0.79 : 0.81)} ink="#fff" size={tall ? 96 : 80} />
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
      <Noises list={NOISES} />
    </AbsoluteFill>
  );
}
/** L'eau coule tant que Marc n'a pas répondu ; son téléphone vibre, le devis non. */
const NOISES: Noise[] = [
  { id: 'gicle', at: 0, to: ANSWER + 0.2, v: 0.2, head: 2.6, fadeIn: 0.25, fadeOut: 0.5 }, { id: 'gicle', at: ANSWER, to: PICK + 0.15, v: 0.07, head: 5, fadeIn: 0.3, fadeOut: 0.25 },
  { id: 'vibreur', at: RING, to: PICK, v: 0.2, head: 0.36, fadeOut: 0.05 },
  { id: 'vibreur', at: AGAIN, to: AGAIN + 0.44, v: 0.2, head: 0.36, fadeOut: 0.05 },
];
const SOUNDS: Sound[] = [['swoosh', LEAK + 0.05, 0.35], ['confirm', ANSWER + 0.05, 0.6], ['swoosh', PASS + 0.1, 0.22], ['confirm', PICK, 0.6], ['swoosh', QUIET + 0.1, 0.4], ['pop', CARD + 0.12, 0.35], ['pop', say('u5', 1), 0.5], ['swoosh', END + 0.1, 0.4], ['long', NAME, 0.6]];
