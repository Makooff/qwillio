import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile, useVideoConfig } from 'remotion';
import { Notification } from '../pub3/ios';
import { glide, mix } from '../motion/kit';
import { Brand, C, type Cue, type Film, go, leave, type Noise, Noises, type Sound, Sounds, spoken, spring, Talk, Voices } from './base';

/**
 * « Cinq étoiles » : une seule plongée. Chaque commerce s'ouvre dans une étoile découpée
 * dans le précédent, puis les cinq étoiles se rangent, s'éteignent, et se rallument une
 * par une sur les cinq mots de la fin. Plans Mixkit en licence libre : 43242, 41859, 4742, 41929, 4744.
 */
export const ETOILES_S = 16.4;
const CUES: Cue[] = [['e1', 0.15], ['e2', 6.15], ['e3', 9.05], ['fin-etoiles', 12.35]];
const say = spoken(CUES);
const YELLOW = '#FFC91F', OFF = '#5A2FDC';
/** [le plan, le mot qui l'ouvre, le mot où il est plein écran, le texte]. */
const SHOPS: [clip: string, first: number, words: number[], lines: string[], x?: string][] = [
  ['coupe', 0, [0, 1, 2], ['Une belle', '*coupe,*']],
  ['cafe', 3, [3, 4, 5], ['un bon', '*café,*']],
  ['bouquet', 6, [6, 7, 8], ['un joli', '*bouquet,*']],
  ['moteur', 9, [9, 10, 11, 12], ['un moteur', 'qui *tourne,*']],
  ['dos', 13, [13, 14, 15], ['un dos', '*soulagé.*']],
];
const AT = SHOPS.map(([, first], i) => (i ? say('e1', first) - 0.4 : -9)), ROW = say('e1', 15) + 0.72, SENT = say('e3', 2) + 0.5;
/** L'instant où chaque étoile s'éteint, puis se rallume. */
const DARK = [0, 1, 2, 3, 4].map((i) => say('e2', 6) - 0.05 + i * 0.09), LIT = [[0, 0], [1, 0.14], [2, 0], [3, 0], [4, 0.26]].map(([w, late]) => say('fin-etoiles', w) + late);

/** Une étoile aux pointes arrondies, en tracé CSS. */
function star(x: number, y: number, R: number, rot = 0) {
  const p = Array.from({ length: 10 }, (_, i) => { const a = ((i * 36 - 90 + rot) * Math.PI) / 180, q = i % 2 ? R * 0.52 : R; return [x + Math.cos(a) * q, y + Math.sin(a) * q]; });
  const on = (a: number[], b: number[], k: number) => `${(a[0] + (b[0] - a[0]) * k).toFixed(1)} ${(a[1] + (b[1] - a[1]) * k).toFixed(1)}`;
  return p.map((v, i) => { const a = p[(i + 9) % 10], b = p[(i + 1) % 10], k = i % 2 ? 0.08 : 0.2; return `${i ? 'L' : 'M'}${on(v, a, k)} Q${v[0].toFixed(1)} ${v[1].toFixed(1)} ${on(v, b, k)}`; }).join(' ') + 'Z';
}

export function Etoiles({ t, w, h }: Film) {
  const { fps } = useVideoConfig(), tall = h > 1500, FULL = Math.hypot(w, h) * 1.12, cy = h * (tall ? 0.5 : 0.55);
  const end = spring(t - CUES[3][1] + 0.35, 8, 0.72), r = w * mix(0.092, 0.1, end), gap = w * mix(0.188, 0.196, end), back = go(t, ROW, 0.62, glide);
  const text = { t, cues: CUES, size: tall ? 150 : 124, y: h * (tall ? 0.15 : 0.08), color: '#fff' }, sms = spring(t - SENT + 0.05, 11, 0.7), gone = go(t, CUES[3][1] - 0.35, 0.3, leave);
  return (
    <AbsoluteFill style={{ background: C.deep, overflow: 'hidden' }}>
      {SHOPS.map(([clip, first, words, lines], i) => {
        const next = AT[i + 1] ?? 99, last = i === 4;
        if (t < AT[i] || (!last && t > next + 0.62 && t < ROW)) return null;
        const sx = w / 2 + (i - 2) * gap, set = t >= ROW;
        // l'étoile apparaît petite, prend son élan, puis la caméra passe au travers
        const born = i ? spring(t - AT[i], 14, 0.6) : 1, dive = i ? go(t, AT[i] + 0.16, 0.5, (x) => x * x * x) : 1;
        const wave = set ? Math.max(0, Math.sin((t - say('e2', 3) - i * 0.06) * 9)) * (t > say('e2', 3) + i * 0.06 && t < say('e2', 3) + i * 0.06 + 0.35 ? 46 : 0) : 0;
        const off = go(t, DARK[i], 0.22), dip = 1 - Math.sin(Math.min(1, Math.max(0, (t - DARK[i]) / 0.3)) * Math.PI) * 0.16, pop = spring(t - ROW - 0.18 - (3 - i) * 0.05, 11, 0.62);
        const R = set ? (last ? mix(FULL, r, back) : r * Math.max(0, pop)) * dip : mix(150 * born, FULL, dive), x = set ? mix(w / 2, sx, last ? back : 1) : w / 2, y = (set ? mix(h * 0.5, cy, last ? back : 1) : h * 0.5) - wave, rot = set ? 0 : (1 - dive) * -28 * (i ? 1 : 0);
        const small = set ? mix(1, (r * 2.1) / w, last ? back : 1) : i ? Math.max(mix(0.42, 1, dive), Math.min(1, (R * 2.1) / w)) : 1, through = !last && t < ROW ? 1 + go(t, next, 0.62, (q) => q * q) * 0.7 : 1, push = 1.03 + Math.max(0, t - Math.max(0, AT[i])) * 0.03;
        if (R < 2) return null;
        return (
          <React.Fragment key={clip}>
            {!set && i > 0 && <AbsoluteFill style={{ background: YELLOW, clipPath: `path("${star(x, y, R * 1.16 + 26, rot)}")` }} />}
            <AbsoluteFill style={{ clipPath: `path("${star(x, y, R, rot)}")` }}>
              <AbsoluteFill style={{ transformOrigin: '50% 50%', transform: `translate(${x - w / 2}px, ${y - h / 2}px) scale(${small * through})` }}>
                {off < 1 && <Sequence key={set && !last ? 'rang' : 'plan'} from={Math.round((set && !last ? ROW : Math.max(0, AT[i])) * fps)} layout="none"><OffthreadVideo muted src={staticFile(`media/m-${clip}.mp4`)} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${push})` }} /></Sequence>}
              </AbsoluteFill>
              {off < 1 && !set && <AbsoluteFill style={{ background: 'rgba(11,11,18,0.3)' }} />}
              {set && <AbsoluteFill style={{ background: OFF, opacity: off }} />}
              {!set && dive > 0.3 && <AbsoluteFill style={{ transform: `scale(${mix(0.6, 1, i ? dive : 1) * through})` }}><Talk {...text} id="e1" map={words} tint={YELLOW} size={tall ? 190 : 156} lines={lines} /></AbsoluteFill>}
            </AbsoluteFill>
            {(() => { const lit = spring(t - LIT[i] + 0.05, 12, 0.5); return lit > 0 && <AbsoluteFill style={{ background: YELLOW, clipPath: `path("${star(sx, cy - Math.sin(Math.min(1, (t - LIT[i]) / 0.4) * Math.PI) * 38, r * lit * 1.02, (1 - lit) * -60)}")` }} />; })()}
          </React.Fragment>
        );
      })}
      <Talk {...text} id="e2" map={[0, 1, 2, 3]} b={say('e2', 4) - 0.02} tint={YELLOW} lines={['Vos clients', 'sont *contents.*']} />
      <Talk {...text} id="e2" map={[4, 5, 6, 7]} b={CUES[2][1] + 0.08} tint={C.lift} lines={['Google n’en', 'sait rien.']} />
      <Talk {...text} id="e3" size={tall ? 122 : 100} b={CUES[3][1]} tint={C.lift} lines={['Après la visite,', 'Qwillio leur envoie', 'votre *lien* *d’avis.*']} />
      {sms > 0 && gone < 1 && <div style={{ position: 'absolute', left: (w - 373) / 2, top: h * (tall ? 0.62 : 0.7), transform: `translateY(${(1 - sms) * 500 + gone * 900}px) scale(2.55)`, transformOrigin: '50% 0', borderRadius: 23, background: '#fff' }}><Notification kind="messages" title="Salon Léa" desc="Merci pour votre visite. Auriez-vous une minute pour laisser un avis ?" time="maint." /></div>}
      <Talk {...text} id="fin-etoiles" size={tall ? 190 : 146} y={h * (tall ? 0.105 : 0.055)} tint={YELLOW} lines={['Un avis,', 'ça se', '*demande.*']} />
      <Brand t={t} at={LIT[4] + 0.6} w={w} y={h * (tall ? 0.7 : 0.75)} ink="#fff" size={tall ? 128 : 104} />
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
      <Noises list={NOISES} />
    </AbsoluteFill>
  );
}
/** Chaque commerce s'entend tant qu'on y est ; le dos soulagé, lui, est silencieux. */
const NOISES: Noise[] = [
  { id: 'salon', at: 0, to: AT[1] + 0.45, v: 0.6, head: 2, fadeIn: 0.05, fadeOut: 0.35 }, { id: 'tondeuse', at: 0, to: AT[1] + 0.4, v: 0.75, head: 1.4, fadeIn: 0.05, fadeOut: 0.3 },
  { id: 'cafe', at: AT[1] + 0.1, to: AT[2] + 0.45, v: 0.8, head: 0.5, fadeIn: 0.12, fadeOut: 0.35 }, { id: 'tasse', at: AT[1] + 0.3, to: AT[1] + 0.75, v: 0.55, head: 0.36 }, { id: 'tasse', at: AT[2] - 0.05, to: AT[2] + 0.35, v: 0.45, head: 1.06 },
  { id: 'oiseaux', at: AT[2] + 0.1, to: AT[3] + 0.3, v: 0.8, head: 5.7, fadeIn: 0.15, fadeOut: 0.3 }, { id: 'kraft', at: AT[2] + 0.25, to: AT[3] + 0.1, v: 0.35, head: 0.45, fadeOut: 0.3 },
  { id: 'moto', at: AT[3] + 0.1, to: AT[4] + 0.4, v: 0.7, head: 0.85, fadeIn: 0.1, fadeOut: 0.35 },
];
const SOUNDS: Sound[] = [...AT.slice(1).flatMap((at): Sound[] => [['pop', at + 0.05, 0.7], ['swoosh', at + 0.5, 0.35]]), ['swoosh', ROW + 0.3, 0.45], ['notif', SENT, 0.5], ...LIT.map((at): Sound => ['pop', at, 0.9]), ['confirm', LIT[4] + 0.6, 0.6]];
