import React from 'react';
import { AbsoluteFill } from 'remotion';
import { glide, mix } from '../motion/kit';
import { C, type Cue, face, type Film, go, Signature, type Sound, Sounds, spoken, spring, Talk, useMeasure, Voices } from './base';

/**
 * « Trois lignes » : trois commerces, trois langues, un écran en trois bandes. Celle qui
 * parle s'ouvre et ses lettres s'étirent avec elle ; les autres se tassent.
 */
export const LIGNES_S = 19.4;
const CUES: Cue[] = [['l1', 0.2], ['l2', 2.15], ['l3', 4.6], ['l4', 6.6], ['l5', 7.62], ['l6', 8.85], ['l7', 10.45], ['sig', 15.75]];
const say = spoken(CUES);
const NIGHT = '#0B0B12', CHOOSE = say('l7', 3) - 0.25, END = CUES[7][1] - 0.35;
/** Le poids des trois bandes, à partir de chaque instant. */
const WEIGHTS: [number, number[]][] = [[-9, [1, 1, 1]], [0.02, [3.4, 1, 1]], [CUES[1][1] - 0.1, [1, 3.4, 1]], [CUES[2][1] - 0.1, [1, 1, 3.4]], [CUES[3][1] - 0.12, [2.6, 1, 1]], [CUES[4][1] - 0.12, [1, 2.6, 1]], [CUES[5][1] - 0.12, [1, 1, 2.6]], [CUES[6][1] - 0.2, [1, 1, 1]], [CHOOSE, [0, 1, 0]]];
/** [fond, encre, commerce, son instant, les mots géants : [texte, instant]] */
type Band = [string, string, string, number, [string, number][]];
const BANDS: Band[] = [
  [C.violet, NIGHT, 'Boulangerie Martin', say('l1', 0), [['Bonjour\u00A0!', say('l1', 2)], ['C’est réservé\u00A0!', say('l4', 0)], ['Français', say('l7', 0)]]],
  [C.deep, '#fff', 'Kapsalon Janssens', say('l2', 0), [['Goedendag!', say('l2', 2)], ['Het is geboekt!', say('l5', 0)], ['Néerlandais', say('l7', 1)]]],
  [NIGHT, '#fff', 'Taylor Dental', say('l3', 0), [['Good morning!', say('l3', 2)], ['You’re all booked!', say('l6', 0)], ['Anglais', say('l7', 2)]]],
];
export function Lignes({ t, w, h }: Film) {
  const measure = useMeasure(), tall = h > 1500;
  if (!measure) return null;
  const step = WEIGHTS.reduce((a, [at], i) => (t >= at ? i : a), 0), share = (n: number) => { const s = WEIGHTS[n][1], sum = s[0] + s[1] + s[2]; return s.map((x) => x / sum); };
  const k = go(t, WEIGHTS[step][0], 0.42, glide), now = share(step), was = share(Math.max(0, step - 1)), H = now.map((x, i) => mix(was[i], x, k) * h);
  const names = 1 - go(t, CUES[6][1] - 0.2, 0.2), end = go(t, END, 0.45, glide), choose = go(t, CHOOSE, 0.25);
  let y = 0;
  return (
    <AbsoluteFill style={{ background: NIGHT, overflow: 'hidden' }}>
      {BANDS.map(([bg, ink, name, at, words], i) => {
        const top = y, bh = H[i]; y += bh;
        const last = words.filter(([, x]) => t >= x - 0.08).pop(), word = t > CUES[6][1] - 0.2 && last !== words[2] ? undefined : last, label = spring(t - at + 0.08, 12, 0.75), tag = 78, said = go(t, words[0][1] - 0.16, 0.34, glide), pad = Math.min(46, bh * 0.1);
        const grow = word ? spring(t - word[1] + 0.08, 13, 0.7) : 0, size = word ? (w * 0.9 * 100) / measure(word[0]) : 100;
        // l'oeil d'Outfit : 0,74 em de l'ascendante à la ligne de base, 0,2 em dessous
        const room = Math.max(10, bh - pad * 2 - names * (tag + 24)), stretch = room / (size * 1.06);
        return <div key={i} style={{ position: 'absolute', left: 0, right: 0, top: top - 1, height: bh + 2, background: bg, color: ink, overflow: 'hidden', ...face }}>
          {names > 0 && label > 0 && <div style={{ position: 'absolute', left: w * 0.05, top: mix(bh / 2 - tag / 2, pad, said), fontSize: tag, lineHeight: 1, fontWeight: 500, whiteSpace: 'nowrap', transformOrigin: '0 50%', opacity: names * Math.min(1, label * 1.5), transform: `translateX(${(1 - label) * -160}px) scale(${mix((w * 90) / measure(name) / tag, 1, said)})` }}>{name}</div>}
          {word && <div style={{ position: 'absolute', left: 0, right: 0, bottom: pad, height: size * 0.95, textAlign: 'center', fontSize: size, lineHeight: `${size * 0.95}px`, letterSpacing: '-0.03em', fontWeight: 700, whiteSpace: 'nowrap', transformOrigin: '50% 100%', opacity: 1 - choose, transform: `translateY(${-size * 0.1 * stretch * grow}px) scaleY(${stretch * grow})` }}>{word[0]}</div>}
        </div>;
      })}
      <Talk t={t} cues={CUES} id="l7" from={3} b={END + 0.1} size={tall ? 158 : 146} y={h * (tall ? 0.33 : 0.27)} color="#fff" tint={C.lift} lines={['Vous choisissez', 'la *langue* de', 'votre ligne.']} />
      {end > 0 && <AbsoluteFill style={{ background: '#fff', clipPath: `inset(${(1 - end) * 50}% 0)` }}><Signature t={t} w={w} h={h} cues={CUES} ink={NIGHT} tint={C.deep} /></AbsoluteFill>}
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
    </AbsoluteFill>
  );
}
const SOUNDS: Sound[] = [['pop', 0.2, 0.5], ['long', say('l1', 2), 0.55], ['swoosh', CUES[1][1], 0.3], ['long', say('l2', 2), 0.55], ['swoosh', CUES[2][1], 0.3], ['long', say('l3', 2), 0.55], ['confirm', CUES[3][1] + 0.1, 0.65], ['confirm', CUES[4][1] + 0.1, 0.65], ['confirm', CUES[5][1] + 0.1, 0.65], ['pop', say('l7', 0), 0.55], ['pop', say('l7', 1), 0.55], ['pop', say('l7', 2), 0.55], ['swoosh', CHOOSE + 0.2, 0.45], ['swoosh', END + 0.15, 0.35], ['confirm', say('sig', 6) + 0.5, 0.6]];
