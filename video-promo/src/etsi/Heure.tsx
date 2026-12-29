import React from 'react';
import { AbsoluteFill, Easing } from 'remotion';
import { Notification } from '../pub3/ios';
import { glide, mix } from '../motion/kit';
import { C, face, type Film, go, type Cue, Signature, type Sound, Sounds, spoken, spring, Talk, Voices } from './base';

/**
 * « L'heure perdue », pour le passage à l'heure d'été (28 mars 2027). Plan fixe, presque
 * pas de son : l'heure s'affiche en grand, le 2 tombe, puis la nuit est un ruban dont on
 * retire un morceau. Les appels, eux, sont toujours là.
 */
export const HEURE_S = 13;
const CUES: Cue[] = [['h1', 0.15], ['h2', 3.65], ['h3', 5.75], ['sig', 9.1]];
const say = spoken(CUES);
const DROP = say('h1', 8), CUT = say('h2', 4), CALLS = [say('h3', 0) + 0.02, say('h3', 1) + 0.12, say('h3', 2) + 0.3], END = CUES[3][1] - 0.35;
const fall = (u: number, h: number) => { // tombe, rebondit deux fois, sort
  if (u <= 0) return 0;
  const g = 4200, floor = h, t1 = Math.sqrt((2 * floor) / g);
  if (u < t1) return 0.5 * g * u * u;
  const v = g * t1 * 0.34, s = u - t1, t2 = (2 * v) / g;
  return s < t2 ? floor - v * s + 0.5 * g * s * s : floor;
};
const NIGHT: [number, string, string, string][] = [[23.8, 'Cabinet Lemaire', 'Rendez-vous pris', 'Mardi à 9:30 · Mme Claes'], [1.3, 'Plomberie Dubois', 'Urgence transférée', 'Fuite · passée à Marc'], [4.1, 'Garage Renard', 'Message noté', 'À rappeler lundi à 8:00']];

function Digit({ c, size, style }: { c: string; size: number; style?: React.CSSProperties }) {
  return <span style={{ display: 'inline-block', width: size * 0.6, textAlign: 'center', ...style }}>{c}</span>;
}

export function Heure({ t, w, h }: Film) {
  const tall = h > 1500, S = w * 0.335, cy = h * (tall ? 0.6 : 0.62);
  const two = say('h1', 2), zoomOut = go(t, CUES[1][1] - 0.32, 0.5, glide), drop = fall(t - DROP, h - cy + S * 0.05);
  const gone = go(t, CUES[1][1] - 0.3, 0.4, Easing.in(Easing.quad));
  // le ruban de la nuit : une case par heure, de 23 h à 6 h ; la case de 2 h s'en va
  const hw = tall ? 330 : 300, joined = go(t, CUT + 0.32, 0.34, Easing.bezier(0.6, 0, 0.2, 1.25)), wide = go(t, CUES[2][1] - 0.3, 0.75, glide);
  const scale = mix(1, (w * 0.92) / (hw * 7), wide), ry = mix(h * (tall ? 0.58 : 0.6), h * (tall ? 0.42 : 0.4), wide), out = go(t, END - 0.05, 0.4, glide);
  const X = (hour: number) => { const n = (hour + 1) % 24; return (n - 3.5) * hw + (n >= 4 ? -hw / 2 : hw / 2) * joined; };
  const hours = [23, 0, 1, 2, 3, 4, 5, 6];
  return (
    <AbsoluteFill style={{ background: '#0B0B12', overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: C.cream, clipPath: `circle(${out * 125}% at 50% ${tall ? 42 : 40}%)`, zIndex: 3 }}>
        <Signature t={t} w={w} h={h} cues={CUES} ink={C.ink} tint={C.deep} />
      </AbsoluteFill>
      <Talk t={t} cues={CUES} id="h1" b={CUES[1][1] - 0.15} size={tall ? 98 : 88} y={h * (tall ? 0.13 : 0.08)} color="#fff" tint={C.lift} lines={['Dimanche,', 'à deux heures du matin,', 'il sera *trois* *heures.*']} />
      <Talk t={t} cues={CUES} id="h2" b={CUES[2][1] - 0.15} size={tall ? 128 : 112} y={h * (tall ? 0.15 : 0.1)} color="#fff" tint={C.lift} lines={['Vous allez perdre', '*une* *heure.*']} />
      <Talk t={t} cues={CUES} id="h3" size={tall ? 122 : 108} y={h * (tall ? 0.13 : 0.07)} color="#fff" tint={C.lift} lines={['Mais *pas* *un* *client.*']} b={END + 0.1} />

      {gone < 1 && <div style={{ position: 'absolute', left: 0, width: w, top: cy - S * 0.62, textAlign: 'center', ...face, letterSpacing: 0, fontWeight: 600, fontSize: S, lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap', opacity: 1 - gone, transform: `scale(${1 - 0.25 * gone})` }}>
        <Digit c="0" size={S} />
        <span style={{ position: 'relative', display: 'inline-block', width: S * 0.6 }}>
          <Digit c={t < two ? '1' : '2'} size={S} style={{ color: t < two ? '#fff' : C.lift, transformOrigin: '30% 90%', transform: `translate(${-Math.max(0, t - DROP) * 90}px, ${drop}px) rotate(${-Math.min(1, Math.max(0, t - DROP) * 2.2) * 78}deg)` }} />
          <Digit c="3" size={S} style={{ position: 'absolute', left: 0, top: 0, opacity: go(t, DROP + 0.1, 0.12), transform: `translateY(${(1 - spring(t - DROP - 0.08, 15, 0.55)) * -S * 0.9}px)` }} />
        </span>
        <span style={{ display: 'inline-block', width: S * 0.26, opacity: Math.sin(t * Math.PI * 2) > -0.6 ? 1 : 0.25 }}>:</span>
        <Digit c={t < two ? '5' : '0'} size={S} /><Digit c={t < two ? '9' : '0'} size={S} />
      </div>}

      {zoomOut > 0 && <div style={{ position: 'absolute', left: w / 2, top: ry, opacity: zoomOut, transform: `scale(${scale * (1.25 - 0.25 * zoomOut)})` }}>
        {hours.map((x) => {
          const lost = x === 2, u = Math.max(0, t - CUT), y = lost ? 2600 * u * u - 500 * u : 0, n = (x + 1) % 24;
          return (
            <div key={x} style={{ position: 'absolute', left: X(x) - (lost ? hw / 2 : 0) + (lost ? 0 : 0), top: -110, width: hw - 10, height: 220, marginLeft: lost ? -(hw / 2) * joined : -hw / 2, borderRadius: 34, background: lost ? C.deep : n === 0 ? '#16161F' : '#1C1C28', color: '#fff', ...face, letterSpacing: 0, fontSize: 84, fontWeight: 500, display: 'grid', placeItems: 'center', transform: lost ? `translateY(${y}px) rotate(${u * 46}deg)` : undefined, zIndex: lost ? 2 : 1 }}>
              {x}&nbsp;h
            </div>
          );
        })}
      </div>}
      {NIGHT.map(([hour, biz, title, desc], i) => {
        const k = spring(t - CALLS[i], 12, 0.68), s = tall ? 2.05 : 1.72, top = ry + 110 * scale + (tall ? 90 : 56) + i * (tall ? 200 : 164);
        const x = w / 2 + (X(Math.floor(hour)) - hw / 2 + (hour % 1) * hw) * scale;
        return k > 0 && (
          <React.Fragment key={biz}>
            <div style={{ position: 'absolute', left: x - 15, top: ry + 110 * scale - 15, width: 30, height: 30, borderRadius: 99, background: C.violet, transform: `scale(${k})`, boxShadow: `0 0 0 ${10 * k}px rgba(205,107,251,0.28)` }} />
            <div style={{ position: 'absolute', left: w / 2 - 186.5, top, width: 373, transformOrigin: '50% 0', opacity: Math.min(1, k * 1.8), transform: `translateY(${(1 - k) * 160}px) scale(${s * (0.8 + 0.2 * k)})` }}>
              <div style={{ borderRadius: 24, background: '#F4F4F6' }}><Notification kind="qwillio" top={biz} title={title} desc={desc} time={['23:48', '01:18', '04:06'][i]} /></div>
            </div>
          </React.Fragment>
        );
      })}
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
    </AbsoluteFill>
  );
}
const SOUNDS: Sound[] = [['pop', two0(), 0.5], ['long', DROP + 0.62, 0.55], ['swoosh', CUT + 0.05, 0.5], ['pop', CUT + 0.5, 0.75], ...CALLS.map((x): Sound => ['notif', x, 0.5]), ['confirm', say('sig', 6) + 0.5, 0.7]];
function two0() { return say('h1', 2); }
