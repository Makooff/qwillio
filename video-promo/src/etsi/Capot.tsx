import React from 'react';
import { AbsoluteFill, Img, OffthreadVideo, Sequence, staticFile, useVideoConfig } from 'remotion';
import { IncomingCall, Notification } from '../pub3/ios';
import { glide, mix } from '../motion/kit';
import { C, face, type Film, go, type Cue, Signature, type Sound, Sounds, spoken, spring, Talk, Voices } from './base';

/**
 * « Sous le capot » : un seul plan filmé, un mécanicien au travail (Mixkit 4716, licence
 * libre). Le téléphone sonne par-dessus, elle prend l'appel, et lui n'a jamais lâché sa clé.
 */
export const CAPOT_S = 16.9;
const CUES: Cue[] = [['c1', 0.15], ['c2', 2.75], ['c3', 5.1], ['c4', 10.65], ['sig', 13.65]];
const say = spoken(CUES);
const RING = say('c2', 2) - 0.1, ANSWER = CUES[2][1] - 0.3, NOTE = say('c3', 9), BACK = CUES[3][1] - 0.2, MSG = say('c4', 4), END = CUES[4][1] - 0.35;
const NIGHT = '#0B0B12';
/** Le plan, repris à un autre moment à chaque coupe : [début du film, début dans le plan]. */
const CUTS: [number, number][] = [[0, 0.2], [RING, 4.2], [ANSWER, 6], [BACK, 1.6]];

function Shot({ zoom, x }: { zoom: number; x: number }) {
  const { fps } = useVideoConfig();
  return <div style={{ position: 'absolute', inset: 0, transform: `scale(${zoom})`, transformOrigin: '42% 24%' }}>{CUTS.map(([at, from], i) => <Sequence key={at} from={Math.round(at * fps)} durationInFrames={Math.round(((CUTS[i + 1]?.[0] ?? CAPOT_S) - at) * fps)} layout="none"><OffthreadVideo muted src={staticFile('media/capot-60.mp4')} startFrom={Math.round(from * fps)} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${x}% 0` }} /></Sequence>)}</div>;
}

export function Capot({ t, w, h }: Film) {
  const tall = h > 1500, top = h * (tall ? 0.35 : 0.33);
  const answered = go(t, ANSWER, 0.55, glide), card = spring(t - ANSWER - 0.3, 9, 0.78), back = go(t, BACK, 0.6, glide), out = go(t, END, 0.45, glide), note = spring(t - NOTE + 0.1, 11, 0.7), msg = spring(t - MSG + 0.1, 11, 0.68);
  const ringing = t > RING && t < ANSWER, u = (t - RING) % 0.95, buzz = ringing && u < 0.5 ? Math.sin(t * 88) * 9 * (1 - u / 0.6) : 0, ring = spring(t - RING, 12, 0.68);
  const talking = t > CUES[2][1] && t < CUES[2][1] + 5.1 ? 1 : 0, gone = 1 - go(t, NOTE - 0.22, 0.18), k = 2.62;
  const pad = 64, cy = h * (tall ? 0.575 : 0.6), ch = h * (tall ? 0.36 : 0.355), mid = h * (tall ? 0.43 : 0.445);
  const text = { t, cues: CUES, size: tall ? 108 : 88, y: h * (tall ? 0.13 : 0.075) };
  return (
    <AbsoluteFill style={{ background: NIGHT, overflow: 'hidden' }}>
      {/* le plan, bord à bord ; il se resserre d'un coup quand ça sonne */}
      {answered < 1 && <div style={{ position: 'absolute', left: 0, right: 0, top, bottom: 0, overflow: 'hidden', transform: `translateX(${buzz}px)` }}><Shot zoom={t < RING ? 1.03 + t * 0.02 : 1.24 + (t - RING) * 0.02} x={30} /></div>}
      {/* l'appel entrant d'iOS, sur le plan */}
      {ring > 0 && answered < 1 && <div style={{ position: 'absolute', left: (w - 373 * k) / 2 + buzz * 0.6, top: top + 44, transformOrigin: '0 0', transform: `translateY(${(1 - ring) * -260}px) scale(${k})`, opacity: Math.min(1, ring * 2) }}><IncomingCall name="Nouveau client" initials="NC" /></div>}
      {/* elle décroche : la couleur part du bouton vert */}
      {answered > 0 && <AbsoluteFill style={{ background: C.deep, clipPath: `circle(${answered * 130}% at 88% ${top + 126}px)` }} />}
      {answered > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, background: '#fff', clipPath: `inset(${(1 - back) * 100}% 0 0 0)` }} />}
      {t > ANSWER + 0.3 && <div style={{ position: 'absolute', left: mix(pad, 0, back), width: mix(w - pad * 2, w, back), top: mix(cy + (1 - card) * h * 0.45, top, back), height: mix(ch, h - top, back), borderRadius: mix(72, 0, back), overflow: 'hidden' }}><Shot zoom={1.02 + (t - ANSWER) * 0.012} x={44} /></div>}
      {/* sa voix, puis ce qu'elle a noté */}
      {t > ANSWER + 0.3 && gone > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: mid - 130, height: 260, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 20, opacity: Math.min(1, card) * gone, transform: `scale(${0.7 + 0.3 * gone})` }}>
        <div style={{ width: 150, height: 150, borderRadius: 99, background: '#fff', display: 'grid', placeItems: 'center', marginRight: 24 }}><Img src={staticFile('logo-qwillio.png')} style={{ width: 106 }} /></div>
        {Array.from({ length: 15 }, (_, i) => <div key={i} style={{ width: 20, borderRadius: 20, background: '#fff', height: 22 + talking * 200 * Math.abs(Math.sin(t * 8.1 + i * 1.25) * Math.sin(t * 2.9 + i * 0.6)) }} />)}
      </div>}
      {note > 0 && back < 1 && <div style={{ position: 'absolute', left: pad, right: pad, top: mid - 128, height: 256, borderRadius: 72, background: '#fff', padding: '0 58px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center', ...face, color: C.ink, opacity: 1 - back * 2, transform: `translateY(${(1 - note) * 150}px) scale(${0.72 + 0.28 * note})` }}>
        <div style={{ fontSize: 50, color: C.deep, fontWeight: 500 }}>Voyant allumé</div>
        <div style={{ fontSize: 86, fontWeight: 600, lineHeight: 1.12, whiteSpace: 'pre' }}>{t > say('c3', 12) - 0.08 ? 'Rappeler' : ''}{t > say('c3', 13) - 0.08 ? ' après 17 h' : ''}{'\u200B'}</div>
      </div>}
      {msg > 0 && out < 1 && <div style={{ position: 'absolute', left: (w - 373 * k) / 2, top: top + 44, width: 373, transformOrigin: '0 0', transform: `translateY(${(1 - msg) * -240}px) scale(${k})`, opacity: Math.min(1, msg * 2) }}><Notification kind="qwillio" title="Voyant allumé" desc="Rappeler après 17 h" time="maint." /></div>}
      <Talk {...text} id="c1" b={CUES[1][1] - 0.12} color="#fff" tint={C.lift} lines={['Vous êtes', 'sous le capot,', 'les deux *mains* *prises.*']} />
      <Talk {...text} id="c2" b={ANSWER + 0.1} color="#fff" tint={C.lift} lines={['Et votre', 'téléphone *sonne.*']} />
      <Talk {...text} id="c3" b={say('c3', 4) - 0.15} color="#fff" tint="#fff" lines={['Garage Dubois,', 'bonjour\u00A0!']} map={[0, 1, 2]} />
      <Talk {...text} id="c3" b={say('c3', 8) - 0.15} color="#fff" tint="#fff" lines={['Un voyant', 'allumé\u00A0?']} map={[4, 5, 6]} />
      <Talk {...text} id="c3" b={BACK + 0.12} color="#fff" tint="#fff" lines={['Je note, Marc', 'vous rappelle', 'après 17 h.']} map={[8, 9, 10, 11, 12, 13, 14, 15]} />
      <Talk {...text} id="c4" b={END + 0.1} color={C.ink} tint={C.deep} lines={['Finissez votre', 'moteur. Le *message*', 'vous attend.']} />
      {out > 0 && <AbsoluteFill style={{ background: NIGHT, transform: `translateY(${(1 - out) * 100}%)` }}><Signature t={t} w={w} h={h} cues={CUES} ink="#fff" tint={C.lift} /></AbsoluteFill>}
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
    </AbsoluteFill>
  );
}
const SOUNDS: Sound[] = [['notif', RING + 0.1, 0.45], ['confirm', ANSWER + 0.02, 0.7], ['swoosh', ANSWER + 0.2, 0.4], ['pop', NOTE, 0.65], ['pop', say('c3', 12), 0.5], ['pop', say('c3', 13), 0.5], ['swoosh', BACK + 0.15, 0.4], ['long', MSG, 0.6], ['swoosh', END + 0.1, 0.35], ['confirm', say('sig', 6) + 0.5, 0.6]];
