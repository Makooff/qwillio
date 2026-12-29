import React from 'react';
import { AbsoluteFill, Img, interpolateColors, OffthreadVideo, Sequence, staticFile, useVideoConfig } from 'remotion';
import { sf } from '../pub3/ios';
import { glide, mix } from '../motion/kit';
import { Brand, C, type Cue, type Film, go, type Noise, Noises, type Sound, Sounds, spoken, spring, Talk, voiced, Voices } from './base';

/**
 * « Laissez un message » : un vieux répondeur, un bip, et personne qui parle. Le voyant
 * rouge devient tout l'écran, puis disparaît quand elle raccroche ; les deux bobines roulent
 * l'une sur l'autre et font les deux ronds du logo ; à la fin, le bip se découpe en barres,
 * et les barres se mettent à parler. Plan Mixkit en licence libre : 424.
 */
export const BIP_S = 19.3;
const CUES: Cue[] = [['bip1', 0.3], ['bip2', 6], ['bip3', 8.55], ['bip4', 11.55], ['bip5', 13.5], ['bip6', 15.05]];
const say = spoken(CUES);
const AMBER = '#F2B441', INK = '#1C130B', RED = '#F03A2E', CREAM = '#F6EDDF', WHITE = '#FDFCFC', TAPE = '#3B2416';
const BEEP = 4.5, HANG = 7.72, ROLL = 11.15, MEET = 11.6, SOMEONE = CUES[4][1] - 0.2, SHUT = CUES[5][1] - 0.42, VOICE = say('bip6', 5) - 0.1, NAME = say('bip6', 5) + 0.8;
/** La messagerie : quatre appels, et rien dedans. */
const EMPTY: [at: number, name: string, day: string, len: string][] = [[say('bip3', 0) - 0.1, 'Numéro inconnu', 'aujourd’hui', '0:02'], [say('bip3', 2), 'Numéro masqué', 'aujourd’hui', '0:01'], [say('bip3', 3) + 0.05, 'Numéro inconnu', 'hier', '0:03'], [say('bip3', 5), 'Numéro inconnu', 'hier', '0:01']];

export function Bip({ t, w, h }: Film) {
  const { fps } = useVideoConfig(), tall = h > 1500, T = { t, cues: CUES };
  const win = h * (tall ? 0.6 : 0.55), vw = 3067, vh = 1725, pan = go(t, 0.1, 4.6, glide), cy = h * (tall ? 0.52 : 0.55);
  const run = Math.min(t, HANG) * 420;
  // le voyant : un point sur la bande, puis tout l'écran, puis plus rien
  const flood = go(t, BEEP, 0.42, glide), off = go(t, HANG, 0.34, glide), far = Math.hypot(w, h) * 0.56, rx = mix(w - 92, w / 2, flood), ry = mix(win + 42, h / 2, flood);
  const lamp = t < HANG ? mix(24 + (t % 1 < 0.5 ? 5 : 0), far, flood) : mix(far, 0, off), secs = Math.max(0, Math.floor(t - BEEP - 0.75));
  // les bobines : elles roulent vers le centre, puis leur étiquette grandit et fait un rond du logo
  const L = tall ? 780 : 560, R = L * 0.305, roll = spring(t - ROLL, 6.5, 0.8), cover = go(t, MEET, 0.4, glide), letters = go(t, MEET + 0.28, 0.25), ly = h * (tall ? 0.5 : 0.52);
  const shown = go(t, SOMEONE, 0.5, glide), shut = go(t, SHUT, 0.55, glide), disc = tall ? 235 : 185;
  const bars = spring(t - VOICE, 9, 0.7), level = (i: number) => 0.24 + 0.76 * Math.abs(Math.sin(t * 7.3 + i * 1.25) * Math.sin(t * 2.6 + i * 0.6));
  const reel = (src: string, side: -1 | 1, color: string) => {
    const x = w / 2 + side * (L * 0.1523 + (1 - roll) * (w * 0.5 + R * 1.6)), lap = R * mix(0.36, 1.003, cover);
    return (
      <div style={{ position: 'absolute', left: x - R, top: ly - R, width: R * 2, height: R * 2, borderRadius: R, mixBlendMode: cover > 0.98 ? 'multiply' : undefined }}>
        {cover < 1 && <div style={{ position: 'absolute', inset: 0, borderRadius: R, overflow: 'hidden', transform: `rotate(${side * (1 - roll) * 260}deg)` }}>
          <Sequence from={Math.round((ROLL - 0.1) * fps)} layout="none"><OffthreadVideo muted src={staticFile(`media/${src}.mp4`)} style={{ position: 'absolute', left: '-1.5%', top: '-1.5%', width: '103%', height: '103%' }} /></Sequence>
        </div>}
        <div style={{ position: 'absolute', left: R - lap, top: R - lap, width: lap * 2, height: lap * 2, borderRadius: lap, background: color }} />
      </div>
    );
  };
  return (
    <AbsoluteFill style={{ background: t < HANG + 0.4 ? AMBER : t < ROLL ? CREAM : interpolateColors(go(t, ROLL - 0.1, 0.5), [0, 1], [CREAM, WHITE]), overflow: 'hidden' }}>
      {/* le répondeur : la bobine, puis les aiguilles */}
      {t < BEEP + 0.5 && <>
        <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: win, overflow: 'hidden' }}>
          <OffthreadVideo muted src={staticFile('media/d-deck.mp4')} style={{ position: 'absolute', width: vw, height: vh, left: -mix(0.045, 0.322, pan) * vw, top: tall ? 0 : -0.17 * vh }} />
        </div>
        <div style={{ position: 'absolute', left: 0, top: win, width: w, height: 84, background: TAPE, overflow: 'hidden' }}>
          {Array.from({ length: 12 }, (_, i) => <div key={i} style={{ position: 'absolute', left: ((i * 120 - run) % 1440 + 1440) % 1440 - 120, top: 36, width: 62, height: 12, borderRadius: 6, background: '#8A5A3A' }} />)}
        </div>
        <Talk {...T} id="bip1" map={[0, 1, 2, 3, 4, 5, 6]} b={say('bip1', 7) - 0.04} size={tall ? 116 : 96} y={win + (tall ? 172 : 136)} color={INK} tint="#A63A12" lines={['Bonjour,', 'vous êtes bien', 'au garage Renard.']} />
        <Talk {...T} id="bip1" map={[7, 8, 9, 10, 11, 12]} b={BEEP + 0.24} size={tall ? 116 : 104} y={win + (tall ? 210 : 160)} color={INK} tint="#D22A12" lines={['Laissez un message', 'après le *bip.*']} />
      </>}

      {/* « Vous en laissez, vous, des messages ? » */}
      {t > HANG && t < ROLL + 0.4 && <AbsoluteFill style={{ background: CREAM }}>
        <Talk {...T} id="bip3" b={ROLL + 0.1} size={tall ? 138 : 112} y={h * (tall ? 0.13 : 0.06)} color={INK} tint="#D22A12" lines={['Vous en laissez,', 'vous, des', '*messages\u00A0?*']} />
        <div style={{ position: 'absolute', left: (w - 373 * 2.5) / 2, top: h * (tall ? 0.45 : 0.43), transformOrigin: '0 0', transform: `translateY(${(1 - spring(t - HANG - 0.42, 9, 0.8)) * 1100 + go(t, ROLL - 0.12, 0.4, glide) * 1300}px) scale(2.5)`, width: 373, borderRadius: 24, background: '#fff', overflow: 'hidden', padding: '16px 0 4px', ...sf, color: '#000' }}>
          <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: -0.4, padding: '0 18px 10px' }}>Messagerie</div>
          {EMPTY.map(([at, name, day, len], i) => { const k = spring(t - at, 13, 0.7); return (
            <div key={i} style={{ height: 58, borderTop: '0.6px solid rgba(60,60,67,0.24)', marginLeft: 34, paddingRight: 18, display: 'flex', alignItems: 'center', opacity: Math.min(1, k * 1.6), transform: `translateX(${(1 - k) * 90}px)`, position: 'relative' }}>
              <div style={{ position: 'absolute', left: -20, width: 9, height: 9, borderRadius: 9, background: '#007AFF' }} />
              <div style={{ flex: 1, fontSize: 17, fontWeight: 600, letterSpacing: -0.4 }}>{name}</div>
              <div style={{ textAlign: 'right', fontSize: 14, lineHeight: '19px', color: 'rgba(60,60,67,0.62)' }}>{day}<br /><span style={{ fontVariantNumeric: 'tabular-nums' }}>{len}</span></div>
            </div>); })}
        </div>
      </AbsoluteFill>}

      {/* le voyant rouge : le bip, et un message où personne ne parle */}
      {lamp > 1 && t < HANG + 0.4 && <div style={{ position: 'absolute', inset: 0, background: RED, clipPath: `circle(${lamp}px at ${rx}px ${ry}px)` }}>
        {flood > 0.5 && <>
          <div style={{ position: 'absolute', left: 0, right: 0, top: h * (tall ? 0.2 : 0.12), textAlign: 'center', fontFamily: 'Outfit, sans-serif', fontWeight: 600, fontSize: tall ? 330 : 260, lineHeight: 1, letterSpacing: '0.01em', fontVariantNumeric: 'tabular-nums', color: '#fff', transform: `scale(${0.7 + 0.3 * spring(t - BEEP - 0.2, 12, 0.6)})` }}>0:0{secs}</div>
          <div style={{ position: 'absolute', left: 0, right: 0, top: h * (tall ? 0.44 : 0.42), height: 160, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 26 }}>
            {Array.from({ length: 15 }, (_, i) => <div key={i} style={{ width: 24, borderRadius: 24, background: '#fff', height: 24 + 96 * voiced(CUES, 'bip2', t) * Math.abs(Math.sin(t * 8.1 + i * 1.25) * Math.sin(t * 2.9 + i * 0.6)), opacity: go(t, BEEP + 0.3 + i * 0.025, 0.2) }} />)}
          </div>
        </>}
      </div>}
      <Talk {...T} id="bip2" b={HANG + 0.14} size={tall ? 168 : 138} y={h * (tall ? 0.6 : 0.62)} color="#fff" tint="#FFD9A8" lines={['Euh… non,', '*rien.*']} />

      {/* elle répond : deux bobines, deux ronds, le logo */}
      {t > ROLL - 0.1 && t < SOMEONE + 0.6 && <>
        <div style={{ position: 'absolute', inset: 0, isolation: 'isolate', opacity: 1 - letters }}>{reel('d-gauche', -1, C.indigo)}{reel('d-droite', 1, C.violet)}</div>
        {letters > 0 && <Img src={staticFile('logo-qwillio.png')} style={{ position: 'absolute', left: (w - L) / 2, top: ly - L / 2, width: L, height: L, opacity: letters, transform: `scale(${1 + 0.05 * Math.sin(Math.min(1, letters) * Math.PI) + 0.03 * voiced(CUES, 'bip4', t)})` }} />}
        <div style={{ position: 'absolute', left: 0, right: 0, top: h * (tall ? 0.68 : 0.76), height: 240, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 22, transform: `scale(${tall ? 1 : 0.84})` }}>
          {Array.from({ length: 15 }, (_, i) => <div key={i} style={{ width: 26, borderRadius: 26, background: C.deep, height: 26 + 210 * voiced(CUES, 'bip4', t) * Math.abs(Math.sin(t * 8.1 + i * 1.25) * Math.sin(t * 2.9 + i * 0.6)), opacity: go(t, MEET - 0.1 + i * 0.015, 0.2) }} />)}
        </div>
        <Talk {...T} id="bip4" b={SOMEONE + 0.3} size={tall ? 138 : 112} y={h * (tall ? 0.12 : 0.06)} color={C.ink} tint={C.deep} lines={['Garage Renard,', '*bonjour\u00A0!*']} />
      </>}

      {/* « Ah ! Quelqu'un ! » : le rond de gauche prend l'écran, puis se referme et devient le bip */}
      {shown > 0 && bars === 0 && <div style={{ position: 'absolute', inset: 0, background: WHITE, opacity: shut > 0 ? 1 : 0 }} />}
      {shown > 0 && t < VOICE && <div style={{ position: 'absolute', inset: 0, background: interpolateColors(shut, [0.45, 0.95], [C.deep, RED]), clipPath: `circle(${shut > 0 ? mix(far, disc, shut) : shown * far}px at ${mix(mix(w / 2 - L * 0.15, w / 2, shown), w / 2, shut)}px ${mix(mix(ly, h / 2, shown), cy, shut)}px)` }} />}
      <Talk {...T} id="bip5" map={[0]} b={SHUT + 0.12} size={tall ? 250 : 200} y={h * (tall ? 0.3 : 0.24)} color="#fff" tint={C.lift} lines={['Ah\u00A0!']} />
      <Talk {...T} id="bip5" map={[2]} b={SHUT + 0.16} size={tall ? 206 : 172} y={h * (tall ? 0.47 : 0.48)} color="#fff" tint={C.lift} lines={['*Quelqu’un\u00A0!*']} />

      {/* la fin : le bip se découpe, et devient une voix */}
      {t >= VOICE && <>
        <AbsoluteFill style={{ background: WHITE }} />
        {Array.from({ length: 15 }, (_, i) => {
          const n = i - 7, slice = (disc * 2) / 15, x0 = n * slice, chord = 2 * Math.sqrt(Math.max(0, disc * disc - x0 * x0)), b = Math.max(0, bars), wide = mix(slice + 1, tall ? 34 : 30, Math.min(1, b)), tallness = mix(chord, (tall ? 400 : 270) * level(i) * (1 - 0.055 * Math.abs(n)), b);
          return <div key={i} style={{ position: 'absolute', left: w / 2 + mix(x0, n * (tall ? 58 : 52), b) - wide / 2, top: cy - tallness / 2, width: wide, height: tallness, borderRadius: wide * 0.5 * Math.min(1, b), background: interpolateColors(Math.min(1, b), [0, 0.8], [RED, C.deep]) }} />;
        })}
      </>}
      <Talk {...T} id="bip6" map={[0, 1, 2]} size={tall ? 134 : 116} y={h * (tall ? 0.13 : 0.075)} color={C.ink} tint={RED} lines={['Remplacez', 'le *bip*']} />
      <Talk {...T} id="bip6" map={[3, 4, 5]} size={tall ? 134 : 116} y={h * (tall ? 0.69 : 0.72)} color={C.ink} tint={C.deep} lines={['par une *voix.*']} />
      <Brand t={t} at={NAME} w={w} y={h * (tall ? 0.82 : 0.845)} ink={C.ink} size={tall ? 92 : 78} />
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
      <Noises list={NOISES} />
    </AbsoluteFill>
  );
}
/** La bande tourne jusqu'à ce qu'elle raccroche, puis plus un bruit : il ne reste que les voix. */
const NOISES: Noise[] = [
  { id: 'bande', at: 0, to: 0.42, v: 0.3, fadeOut: 0.08 }, { id: 'bande', at: 0.35, to: HANG, v: 0.6, head: 2, fadeIn: 0.2, fadeOut: 0.04 },
  { id: 'bip', at: BEEP - 0.05, to: BEEP + 1.05, v: 0.3, fadeOut: 0.05 }, { id: 'raccroche', at: HANG - 0.2, to: HANG + 0.75, v: 0.5, fadeOut: 0.2 },
];
const SOUNDS: Sound[] = [...EMPTY.map(([at]): Sound => ['pop', at + 0.06, 0.34]), ['swoosh', ROLL + 0.2, 0.35], ['confirm', MEET + 0.12, 0.6], ['pop', say('bip5', 2), 0.45], ['swoosh', SHUT + 0.15, 0.3], ['pop', say('bip6', 2), 0.55], ['confirm', VOICE + 0.06, 0.5], ['long', NAME, 0.6]];
