import React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { C, type Cue, face, type Film, go, leave, type Noise, Noises, type Sound, Sounds, spoken, Talk, Voices } from './base';

/**
 * « Le ticket » : l'affiliation, imprimée d'une seule traite. La voix sort de l'imprimante
 * ligne par ligne, le papier monte sans jamais couper, puis il est arraché.
 */
export const TICKET_S = 18;
const CUES: Cue[] = [['t1', 0.35], ['t2', 3.75], ['t3', 7.35], ['t4', 11.7], ['t5', 13.95]];
const say = spoken(CUES);
const TEAR = 13.5, INK = '#15121F', STUB = say('t5', 4) + 0.45;
const cols = (a: React.ReactNode, b: React.ReactNode, bold = false) => <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 47, letterSpacing: 0, fontWeight: bold ? 600 : 400, fontVariantNumeric: 'tabular-nums' }}><span>{a}</span><span>{b}</span></div>;
const Rule = () => <div style={{ height: 6, backgroundImage: `repeating-linear-gradient(90deg, ${INK} 0 20px, transparent 20px 34px)` }} />;
const big = (s: string, size: number, weight = 700) => <div style={{ fontSize: size, fontWeight: weight, lineHeight: 1, whiteSpace: 'nowrap' }}>{s}</div>;
/** [instant, hauteur, ce qui s'imprime, fond noir ?] */
type Line = [at: number, height: number, what: React.ReactNode, invert?: boolean];
const LINES: Line[] = [
  [-9, 250, <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 20, fontSize: 92, fontWeight: 600 }}><Img src={staticFile('logo-qwillio.png')} style={{ height: 92 }} />Qwillio</div>],
  [-9, 46, <Rule />],
  [say('t1', 0), 150, big('Vous recommandez', 97, 600)],
  [say('t1', 2), 172, big('un salon,', 168)],
  [say('t1', 4), 172, big('un garage,', 168)],
  [say('t1', 6), 196, big('un restaurant.', 124)],
  [say('t2', 0) - 0.3, 56, <Rule />],
  [say('t2', 0), 118, big('Ils paient leur facture,', 82, 600)],
  [say('t2', 4), 126, big('vous touchez', 104, 600)],
  [say('t2', 6), 372, big('30\u00A0%', 392)],
  [6.55, 56, <Rule />],
  [6.62, 72, cols('Exemple', 'votre part')],
  [6.74, 72, cols('Salon, forfait 99 €', '29,70 €')],
  [6.86, 72, cols('Garage, forfait 249 €', '74,70 €')],
  [6.98, 92, cols('Restaurant, forfait 599 €', '179,70 €')],
  [say('t3', 0), 236, <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>{big('Ici,', 104, 600)}{big('284\u00A0€', 236)}</div>],
  [say('t3', 5), 170, big('Chaque mois.', 134)],
  [say('t3', 6) + 0.42, 76, cols('Février', '284,10 €', true)],
  [say('t3', 6) + 0.6, 76, cols('Mars', '284,10 €', true)],
  [say('t3', 6) + 0.78, 76, cols('Avril', '284,10 €', true)],
  [say('t3', 6) + 0.96, 100, cols('Mai', '284,10 €', true)],
  [say('t4', 0), 178, big('Tant qu’ils', 148), true],
  [say('t4', 2), 206, big('restent clients.', 114), true],
  [13.05, 90, null],
];
export function Ticket({ t, w, h }: Film) {
  const tall = h > 1500, W = w * 0.86, slot = h * (tall ? 0.81 : 0.875), k = tall ? 1 : 0.86;
  // le papier avance quand une ligne sort, par petits crans, comme une vraie tête d'impression
  const out = LINES.map(([at, H]) => { const u = go(t, at - 0.1, 0.09 + H * 0.0007, (x) => x); return Math.ceil(u * H / 12) * 12 > H ? H : Math.ceil(u * H / 12) * 12; });
  const length = out.reduce((a, b) => a + b, 0) * k + 40, moving = LINES.some(([at, H]) => t > at - 0.1 && t < at + H * 0.0007);
  const tear = go(t, TEAR, 0.42, leave), shake = moving ? Math.sin(t * 190) * 1.6 : 0;
  let y = 0;
  return (
    <AbsoluteFill style={{ background: C.deep, overflow: 'hidden' }}>
      {tear < 1 && <div style={{ position: 'absolute', left: 0, right: 0, top: tear > 0 ? -h : 0, height: slot + (tear > 0 ? h * 2 : 0), overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: (w - W) / 2 + shake, width: W, top: slot - length + (tear > 0 ? h : 0), height: length + 4, transformOrigin: '0 100%', transform: `translateY(${-tear * h * 1.25}px) rotate(${-tear * 13}deg)`, filter: 'drop-shadow(0 18px 22px rgba(20,6,70,0.35))' }}>
          <div style={{ position: 'absolute', inset: 0, background: '#FFFEFA', clipPath: `polygon(${Array.from({ length: 41 }, (_, i) => `${i * 2.5}% ${i % 2 ? 16 : 0}px`).join(',')}, 100% 100%, 0 100%)` }}>
            <div style={{ position: 'absolute', left: 0, width: W / k, top: 40, transform: `scale(${k})`, transformOrigin: '0 0', ...face, color: INK }}>
              {LINES.map(([, H, what, invert], i) => { const top = y; y += H; return out[i] > 0 && <div key={i} style={{ position: 'absolute', left: 0, right: 0, top: invert ? top - 1 : top, height: H + (invert ? 2 : 0), padding: '0 52px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center', background: invert ? INK : undefined, color: invert ? '#fff' : undefined }}>{what}</div>; })}
            </div>
            <div style={{ position: 'absolute', inset: 0, backgroundImage: `url(${staticFile('etsi/papier.png')})`, opacity: 0.7 }} />
          </div>
        </div>
      </div>}
      {/* la fin : l'imprimante sort un dernier ticket, l'invitation */}
      {t > STUB && (() => {
        const parts = [230, 300, 130], H = parts.reduce((a, b) => a + b, 0) * k + 40, u = parts.reduce((a, p, i) => a + p * go(t, STUB + i * 0.3, 0.09 + p * 0.0007, (x) => x), 0) * k + 40, len = Math.min(H, Math.ceil(u / 12) * 12), busy = t < STUB + 1.0;
        return <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: slot, overflow: 'hidden' }}><div style={{ position: 'absolute', left: (w - W) / 2 + (busy ? Math.sin(t * 190) * 1.6 : 0), width: W, top: slot - len, height: H, filter: 'drop-shadow(0 18px 22px rgba(20,6,70,0.35))' }}><div style={{ position: 'absolute', inset: 0, background: '#FFFEFA', clipPath: `polygon(${Array.from({ length: 41 }, (_, i) => `${i * 2.5}% ${i % 2 ? 16 : 0}px`).join(',')}, 100% 100%, 0 100%)` }}>
          <div style={{ position: 'absolute', left: 0, width: W / k, top: 40, transform: `scale(${k})`, transformOrigin: '0 0', ...face, color: INK, textAlign: 'center' }}>
            <div style={{ height: 230, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 28, fontSize: 156, fontWeight: 600 }}><Img src={staticFile('logo-qwillio.png')} style={{ height: 150 }} />Qwillio</div>
            <div style={{ height: 300, padding: '0 52px' }}><Rule /><div style={{ fontSize: 78, fontWeight: 600, lineHeight: 1.06, marginTop: 34 }}>Programme d’affiliation</div><div style={{ fontSize: 58, letterSpacing: 0, marginTop: 22, background: INK, color: '#fff', padding: '12px 0 16px' }}>qwillio.com/affiliate</div></div>
          </div>
          <div style={{ position: 'absolute', inset: 0, backgroundImage: `url(${staticFile('etsi/papier.png')})`, opacity: 0.7 }} />
        </div></div></div>;
      })()}
      {/* l'imprimante : la fente, puis le capot */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: slot - 20, height: h * 0.3 }}>
        <div style={{ position: 'absolute', left: w * 0.035, right: w * 0.035, top: 0, height: 40, borderRadius: 20, background: '#0B0716' }} />
        <div style={{ position: 'absolute', left: w * 0.035, right: w * 0.035, top: 22, bottom: 0, borderRadius: '30px 30px 0 0', background: INK }} />
        <div style={{ position: 'absolute', right: w * 0.1, top: 74, width: 26, height: 26, borderRadius: 99, background: moving || (t > STUB && t < STUB + 1) ? C.green : '#3B3550' }} />
      </div>
      <Talk t={t} cues={CUES} id="t5" map={[0, 1, 2, 3]} size={tall ? 184 : 156} y={h * (tall ? 0.14 : 0.07)} color="#fff" tint={C.lift} lines={['Vous pensez', 'à *qui\u00A0?*']} />
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
      <Noises list={NOISES} />
    </AbsoluteFill>
  );
}
/** Une vraie imprimante de caisse : elle grésille tant que le papier avance, coupe, et on déchire. */
const FEED = [0.03, 0.2, 0.4]; // les passages de l'enregistrement où le papier défile
const NOISES: Noise[] = [
  ...LINES.filter(([at]) => at > 0).map(([at, H], i): Noise => ({ id: 'ticket', at: at - 0.1, to: at + 0.04 + H * 0.0007, v: 0.5, head: FEED[i % 3], fadeOut: 0.04 })),
  { id: 'dechire', at: TEAR - 0.05, to: TEAR + 0.6, v: 0.32, head: 0.95 }, { id: 'ticket', at: STUB - 0.1, to: STUB + 0.72, v: 0.5, head: 0.03, fadeOut: 0.05 }, { id: 'coupe', at: STUB + 0.68, to: STUB + 1.3, v: 0.28, head: 0.82, fadeOut: 0.3 },
];
const SOUNDS: Sound[] = [...LINES.filter(([at, H]) => at > 0 && H > 100 && at < 13).map(([at]): Sound => ['pop', at, 0.22]), ['long', say('t2', 6), 0.6], ...[6.74, 6.86, 6.98].map((x): Sound => ['pop', x, 0.35]), ['confirm', say('t3', 1), 0.7], ...[0.42, 0.6, 0.78].map((x): Sound => ['pop', say('t3', 6) + x, 0.45]), ['swoosh', TEAR + 0.2, 0.4], ['pop', STUB, 0.5], ['pop', STUB + 0.3, 0.5], ['pop', STUB + 0.6, 0.5], ['confirm', STUB + 0.95, 0.6]];
