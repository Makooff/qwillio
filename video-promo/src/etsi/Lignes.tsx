import React from 'react';
import { AbsoluteFill } from 'remotion';
import { glide, mix } from '../motion/kit';
import { Brand, C, type Cue, face, type Film, go, type Sound, Sounds, spoken, spring, useMeasure, Voices } from './base';

/**
 * « Trois lignes » : trois commerces, trois langues, un écran en trois bandes. Celle qui
 * parle s'ouvre et ses lettres s'étirent avec elle ; les autres se tassent.
 */
export const LIGNES_S = 17.7;
const CUES: Cue[] = [['l1', 0.2], ['l2', 2.15], ['l3', 4.6], ['l4', 6.6], ['l5', 7.62], ['l6', 8.85], ['l7', 10.45], ['fin-lignes', 13.35]];
const say = spoken(CUES);
const NIGHT = '#0B0B12', SIGN = say('fin-lignes', 5) + 0.55;
/** Le poids des trois bandes, à partir de chaque instant. */
const WEIGHTS: [number, number[]][] = [[-9, [1, 1, 1, 0]], [0.02, [3.4, 1, 1, 0]], [CUES[1][1] - 0.1, [1, 3.4, 1, 0]], [CUES[2][1] - 0.1, [1, 1, 3.4, 0]], [CUES[3][1] - 0.12, [2.6, 1, 1, 0]], [CUES[4][1] - 0.12, [1, 2.6, 1, 0]], [CUES[5][1] - 0.12, [1, 1, 2.6, 0]], [CUES[6][1] - 0.2, [1, 1, 1, 0]], [SIGN, [1, 1, 1, 1.05]]];
/** [fond, encre, commerce, son instant, les mots géants : [texte, instant]] */
type Band = [string, string, string, number, [string, number][]];
const BANDS: Band[] = [
  [C.violet, NIGHT, 'Boulangerie Martin', say('l1', 0), [['Bonjour\u00A0!', say('l1', 2)], ['C’est réservé\u00A0!', say('l4', 0)], ['Français', say('l7', 0)], ['Choisissez', say('fin-lignes', 0)]]],
  [C.deep, '#fff', 'Kapsalon Janssens', say('l2', 0), [['Goedendag!', say('l2', 2)], ['Het is geboekt!', say('l5', 0)], ['Néerlandais', say('l7', 1)], ['la langue', say('fin-lignes', 1)]]],
  [NIGHT, '#fff', 'Taylor Dental', say('l3', 0), [['Good morning!', say('l3', 2)], ['You’re all booked!', say('l6', 0)], ['Anglais', say('l7', 2)], ['de votre ligne.', say('fin-lignes', 3)]]],
];
export function Lignes({ t, w, h }: Film) {
  const measure = useMeasure(), tall = h > 1500;
  if (!measure) return null;
  const step = WEIGHTS.reduce((a, [at], i) => (t >= at ? i : a), 0), share = (n: number) => { const s = WEIGHTS[n][1], sum = s.reduce((a, b) => a + b, 0); return s.map((x) => x / sum); };
  const k = go(t, WEIGHTS[step][0], 0.42, glide), now = share(step), was = share(Math.max(0, step - 1)), H = now.map((x, i) => mix(was[i], x, k) * h);
  const names = 1 - go(t, CUES[6][1] - 0.2, 0.2);
  let y = H[3];
  return (
    <AbsoluteFill style={{ background: NIGHT, overflow: 'hidden' }}>
      {BANDS.map(([bg, ink, name, at, words], i) => {
        const top = y, bh = H[i]; y += bh;
        const last = words.filter(([, x]) => t >= x - 0.08).pop(), word = t > CUES[6][1] - 0.2 && words.indexOf(last!) < 2 ? undefined : last, label = spring(t - at + 0.08, 12, 0.75), tag = 78, said = go(t, words[0][1] - 0.16, 0.34, glide), pad = Math.min(46, bh * 0.1);
        const grow = word ? spring(t - word[1] + 0.08, 13, 0.7) : 0, size = word ? (w * 0.9 * 100) / measure(word[0]) : 100;
        // l'oeil d'Outfit : 0,74 em de l'ascendante à la ligne de base, 0,2 em dessous
        const room = Math.max(10, bh - pad * 2 - names * (tag + 24)), stretch = room / (size * 1.06);
        return <div key={i} style={{ position: 'absolute', left: 0, right: 0, top: top - 1, height: bh + 2, background: bg, color: ink, overflow: 'hidden', ...face }}>
          {names > 0 && label > 0 && <div style={{ position: 'absolute', left: w * 0.05, top: mix(bh / 2 - tag / 2, pad, said), fontSize: tag, lineHeight: 1, fontWeight: 500, whiteSpace: 'nowrap', transformOrigin: '0 50%', opacity: names * Math.min(1, label * 1.5), transform: `translateX(${(1 - label) * -160}px) scale(${mix((w * 90) / measure(name) / tag, 1, said)})` }}>{name}</div>}
          {word && <div style={{ position: 'absolute', left: 0, right: 0, bottom: pad, height: size * 0.95, textAlign: 'center', fontSize: size, lineHeight: `${size * 0.95}px`, letterSpacing: '-0.03em', fontWeight: 700, whiteSpace: 'nowrap', transformOrigin: '50% 100%', transform: `translateY(${-size * 0.1 * stretch * grow}px) scaleY(${stretch * grow})` }}>{word[0]}</div>}
        </div>;
      })}
      {/* la fin : une quatrième ligne s'ouvre, la sienne */}
      {H[3] > 1 && <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: H[3], background: C.cream, overflow: 'hidden' }}><Brand t={t} at={SIGN + 0.12} w={w} y={H[3] - h * (tall ? 0.18 : 0.212)} ink={NIGHT} size={tall ? 150 : 128} /></div>}
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
    </AbsoluteFill>
  );
}
const SOUNDS: Sound[] = [['pop', 0.2, 0.5], ['long', say('l1', 2), 0.55], ['swoosh', CUES[1][1], 0.3], ['long', say('l2', 2), 0.55], ['swoosh', CUES[2][1], 0.3], ['long', say('l3', 2), 0.55], ['confirm', CUES[3][1] + 0.1, 0.65], ['confirm', CUES[4][1] + 0.1, 0.65], ['confirm', CUES[5][1] + 0.1, 0.65], ['pop', say('l7', 0), 0.55], ['pop', say('l7', 1), 0.55], ['pop', say('l7', 2), 0.55], ['pop', say('fin-lignes', 0), 0.55], ['pop', say('fin-lignes', 1), 0.55], ['pop', say('fin-lignes', 3), 0.55], ['swoosh', SIGN + 0.1, 0.45], ['confirm', SIGN + 0.3, 0.65]];
