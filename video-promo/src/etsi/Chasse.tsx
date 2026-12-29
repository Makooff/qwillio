import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile, useVideoConfig } from 'remotion';
import { IncomingCall, Notification } from '../pub3/ios';
import { glide, mix } from '../motion/kit';
import { Brand, C, type Cue, type Film, go, Move, type Noise, Noises, type Sound, Sounds, Speaking, spoken, spring, Talk, voiced, Voices } from './base';

/**
 * « La chasse » : Pâques, dans le jardin. Les plans tiennent tout l'écran et chaque coupe est
 * un œuf qui s'ouvre. Le téléphone sonne au milieu du jeu ; pendant qu'elle prend le
 * rendez-vous, une main trouve le chocolat caché dans l'herbe, sur le même mot.
 * Plans Mixkit en licence libre : 48600, 48602, 48604.
 */
export const CHASSE_S = 18.4;
const CUES: Cue[] = [['oeuf1', 0.25], ['oeuf2', 3.1], ['oeuf3', 5.75], ['oeuf4', 7.65], ['oeuf5', 9.5], ['oeuf6', 13.98]];
const say = spoken(CUES);
const LOOK = 2.45, ANSWER = 5.35, FOUND = say('oeuf5', 4), END = 13.4, NAME = say('oeuf6', 5) + 0.75;
/** Où s'ouvre chaque œuf, en fraction du cadre : là où est caché ce qu'on cherche. */
const OPENS: [at: number, x: number, y: number][] = [[LOOK, 0.6, 0.62], [ANSWER, 0.42, 0.82]];
/** Un œuf, la pointe en haut : `r` la moitié de sa hauteur. */
const egg = (cx: number, cy: number, r: number, turn = 0) => Array.from({ length: 48 }, (_, i) => {
  const a = (i / 48) * Math.PI * 2, x = Math.sin(a) * r * 0.76 * (1 - 0.13 * Math.cos(a)), y = -Math.cos(a) * r, c = Math.cos(turn), s = Math.sin(turn);
  return `${i ? 'L' : 'M'}${(cx + x * c - y * s).toFixed(1)} ${(cy + x * s + y * c).toFixed(1)}`;
}).join('') + 'Z';

export function Chasse({ t, w, h }: Film) {
  const { fps } = useVideoConfig(), tall = h > 1500, T = { t, cues: CUES, color: '#fff', tint: C.lift }, k = tall ? 2.6 : 2.45, x0 = (w - 373 * k) / 2;
  const clip = (src: string, from: number, to: number, start = 0, pos = '50% 50%', zoom = 0.02, rate = 1) => (
    <Sequence from={Math.round(from * fps)} durationInFrames={Math.round((to - from) * fps)} layout="none">
      <OffthreadVideo muted src={staticFile(`media/${src}.mp4`)} startFrom={Math.round(start * fps)} playbackRate={rate} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: pos, transform: `scale(${1.03 + zoom * (t - from)})` }} />
    </Sequence>
  );
  /** L'ouverture : il frémit une fois fermé, puis il grandit jusqu'à couvrir l'image. Le plan suivant y est déjà, en petit. */
  const open = (n: number): React.CSSProperties => {
    const [at, x, y] = OPENS[n], g = spring(t - at, 15, 0.5), q = go(t, at + 0.2, 0.62, glide), cx = mix(x, 0.5, q) * w, cy = mix(y, 0.5, q) * h, r = mix(150 * g, h * 1.15, q);
    if (q >= 1) return {};
    const s = Math.min(1, 1.06 * Math.max((0.8 * r) / Math.min(cx, w - cx), r / Math.min(cy, h - cy)));
    return { clipPath: `path('${egg(cx, cy, r / s, Math.sin((t - at) * 26) * 0.16 * (1 - q))}')`, transformOrigin: `${cx}px ${cy}px`, transform: `scale(${s})` };
  };
  const buzz = t < ANSWER && (t - LOOK - 0.35) % 1 < 0.6 && t > LOOK + 0.35 ? Math.sin(t * 90) * 7 : 0;
  const call = (u: number) => spring(u - LOOK - 0.35, 12, 0.66) * (1 - go(u, ANSWER - 0.02, 0.22)), pill = spring(t - ANSWER - 0.3, 11, 0.66), card = spring(t - FOUND, 11, 0.62);
  const end = go(t, END, 0.75, glide), EY = h * (tall ? 0.475 : 0.45), ER = tall ? 500 : 330, rock = Math.sin((t - END) * 2.3) * 0.07, cy = mix(h / 2, EY, end), half = mix(h * 1.15, ER, end), roof = Math.max(0, cy - half * 1.08);
  const top = tall ? 150 : 50;
  return (
    <AbsoluteFill style={{ background: C.lift, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, clipPath: end > 0 ? `path('${egg(w / 2, cy, half, rock * end)}')` : undefined }}>
        {t < LOOK + 0.9 && clip('p-jardin', 0, LOOK + 0.9, 0, '50% 8%')}
        {t >= LOOK && t < ANSWER + 0.9 && <div style={{ position: 'absolute', inset: 0, ...open(0) }}>{clip('p-cherche', LOOK, ANSWER + 0.9, 0, '50% 30%')}<AbsoluteFill style={{ background: 'rgba(12,8,30,0.26)', opacity: go(t, LOOK + 0.5, 0.4) }} /></div>}
        {t >= ANSWER && t < END + 0.45 && <div style={{ position: 'absolute', inset: 0, ...open(1) }}>{clip('p-herbe', ANSWER, END + 0.45, 0, '50% 88%', 0.012, 0.87)}<AbsoluteFill style={{ background: 'rgba(4,24,8,0.34)', opacity: go(t, ANSWER + 0.3, 0.5) }} /></div>}
        {t >= END && <div style={{ position: 'absolute', left: 0, right: 0, top: roof, height: Math.min(h, cy + half * 1.08) - roof, opacity: go(t, END + 0.14, 0.28) }}>{clip('p-rire', END, CHASSE_S, 0, '50% 40%', 0.012, 0.92)}</div>}
      </div>

      <Talk {...T} id="oeuf1" b={LOOK + 0.24} size={tall ? 146 : 118} y={h * (tall ? 0.11 : 0.06)} lines={['Dimanche,', 'c’est la *chasse*', '*aux* *œufs.*']} />
      <Move id="ca" t={t} size={373 * k} pose={(u) => ({ x: x0 + buzz, y: top - (1 - call(u)) * 420, s: k })} origin="0 0" style={{ left: 0, top: 0, width: 373 }}><IncomingCall name="Nouveau client" initials="NC" /></Move>
      <Talk {...T} id="oeuf2" b={ANSWER + 0.1} size={tall ? 128 : 112} y={h * (tall ? 0.73 : 0.7)} lines={['Et là, votre', '*téléphone* *sonne.*']} />

      {t > ANSWER && t < END + 0.3 && <div style={{ position: 'absolute', left: (w - 780) / 2, top: top - 10 - (1 - pill) * 420 - go(t, END - 0.1, 0.3) * 420, width: 780, height: 230, borderRadius: 120, background: 'rgba(10,6,30,0.9)', boxShadow: '0 50px 100px -30px rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, transform: `scale(${tall ? 1 : 0.84})` }}><Speaking t={t} level={Math.max(voiced(CUES, 'oeuf3', t), voiced(CUES, 'oeuf5', t))} /></div>}
      <Talk {...T} id="oeuf3" b={CUES[3][1] + 0.02} size={tall ? 150 : 122} y={h * (tall ? 0.27 : 0.25)} lines={['Salon Julie,', 'bonjour\u00A0!']} />
      <Talk {...T} id="oeuf4" b={CUES[4][1] + 0.02} size={tall ? 170 : 136} y={h * (tall ? 0.27 : 0.25)} lines={['Une coupe,', '*mardi\u00A0?*']} />
      <Talk {...T} id="oeuf5" map={[0, 1, 2]} b={say('oeuf5', 3) - 0.02} size={tall ? 170 : 136} y={h * (tall ? 0.27 : 0.25)} lines={['Mardi,', '*10* *heures.*']} />
      <Talk {...T} id="oeuf5" map={[3, 4]} b={END + 0.12} size={tall ? 170 : 136} y={h * (tall ? 0.27 : 0.25)} lines={['C’est', '*réservé\u00A0!*']} />
      {card > 0 && t < END + 0.4 && <div style={{ position: 'absolute', left: x0, top: h * (tall ? 0.55 : 0.56), transformOrigin: '50% 100%', transform: `translateY(${(1 - card) * 340 + go(t, END - 0.05, 0.3) * 200}px) scale(${0.4 + 0.6 * card})`, width: 373 * k, opacity: Math.min(1, card * 2) * (1 - go(t, END, 0.25)) }}><div style={{ width: 373, transformOrigin: '0 0', transform: `scale(${k})`, borderRadius: 23, background: '#fff', boxShadow: '0 14px 30px -8px rgba(0,0,0,0.5)' }}><Notification kind="qwillio" top="Salon Julie" title="Rendez-vous pris" desc="Mar. 30 mars · 10:00 · Coupe" time="maintenant" /></div></div>}

      <Talk {...T} id="oeuf6" map={[0, 1, 2]} color={C.ink} tint={C.deep} size={tall ? 108 : 100} y={h * (tall ? 0.1 : 0.055)} lines={['Cherchez les *œufs.*']} />
      <Talk {...T} id="oeuf6" map={[3, 4, 5]} color={C.ink} tint={C.deep} size={tall ? 108 : 100} y={h * (tall ? 0.765 : 0.735)} lines={['Pas votre *téléphone.*']} />
      <Brand t={t} at={NAME} w={w} y={h * (tall ? 0.86 : 0.855)} ink={C.ink} size={tall ? 92 : 78} />
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
      <Noises list={NOISES} />
    </AbsoluteFill>
  );
}
/** Le jardin tout du long, derrière la voix ; la sonnerie s'arrête quand elle décroche ; l'herbe quand la main fouille ; le rire une fois la phrase finie. */
const NOISES: Noise[] = [
  { id: 'oiseaux', at: 0, to: END + 0.6, v: 0.32, head: 5.7, fadeIn: 0.1, fadeOut: 0.7 }, { id: 'oiseaux', at: END + 0.2, to: CHASSE_S, v: 0.22, head: 1, fadeIn: 0.5, fadeOut: 1 },
  ...[0, 1, 2].map((n) => ({ id: 'sonnerie', at: LOOK + 0.3 + n, to: Math.min(ANSWER, LOOK + 1.3 + n), v: 0.42, fadeOut: 0.06 })),
  { id: 'herbe', at: FOUND - 0.55, to: FOUND + 0.9, v: 0.35, head: 1, fadeIn: 0.1, fadeOut: 0.3 },
  { id: 'rire', at: say('oeuf5', 5) + 0.45, to: END, v: 0.24, head: 0.35, fadeIn: 0.05, fadeOut: 0.2 }, { id: 'rire', at: NAME + 0.2, to: NAME + 1.7, v: 0.2, head: 2.25, fadeIn: 0.05, fadeOut: 0.3 },
];
const SOUNDS: Sound[] = [['pop', say('oeuf1', 3), 0.5], ['pop', LOOK + 0.03, 0.55], ['confirm', ANSWER + 0.05, 0.55], ['pop', say('oeuf4', 2), 0.45], ['notif', FOUND + 0.05, 0.4], ['pop', END + 0.1, 0.5], ['pop', say('oeuf6', 2), 0.5], ['long', NAME, 0.6]];
