import React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { IncomingCall, Notification, sf } from '../pub3/ios';
import { glide } from '../motion/kit';
import { C, type Cue, face, type Film, go, leave, Signature, type Sound, Sounds, spoken, spring, Talk, useMeasure, Voices } from './base';

/**
 * « Chantier » : chaque mot fait ce qu'il dit. « Perce » vibre et son point fore l'écran,
 * « scie » se fait couper en deux, « tape » s'écrase sous les coups. Puis le silence.
 */
export const CHANTIER_S = 19;
const CUES: Cue[] = [['k1', 0.15], ['k2', 1.45], ['k3', 2.65], ['k4', 3.85], ['k5', 4.95], ['k6', 7.9], ['k7', 13.1], ['sig', 15.75]];
const say = spoken(CUES);
const YELLOW = '#FFC91F', NIGHT = '#0F0E13';
const SAW = CUES[1][1] - 0.02, HIT = CUES[2][1] - 0.02, RING = CUES[3][1] - 0.05, HUSH = say('k5', 3) - 0.12, TALK = CUES[5][1] - 0.25, WORK = CUES[6][1] - 0.25, END = CUES[7][1] - 0.35;
/** Les coups de marteau : [instant, hauteur du mot après le coup]. */
const BLOWS: [number, number][] = [[say('k3', 1), 1], [say('k3', 1) + 0.3, 0.72], [say('k3', 1) + 0.56, 0.46]];

/** Les mots du bruit, en trois bandes qui filent. */
function Noise({ t, w, top, size, color, measure }: { t: number; w: number; top: number; size: number; color: string; measure: (s: string) => number }) {
  // une bande avance d'un motif entier avant de reprendre : la boucle ne se voit pas
  const loop = ((measure('perce scie tape ') - 16) * size) / 100;
  return <>{[0, 1, 2].map((r) => <div key={r} style={{ position: 'absolute', left: -w * 0.6, top: top + r * size * 0.94, whiteSpace: 'nowrap', ...face, letterSpacing: '-0.04em', fontWeight: 700, fontSize: size, lineHeight: 0.94, color, transform: `translate(${(r % 2 ? ((t * 420) % loop) - loop : -((t * 420) % loop)) + Math.sin(t * 120 + r * 2) * 7}px, ${Math.cos(t * 133 + r) * 6}px)` }}>{['perce scie tape perce scie tape perce', 'tape perce scie tape perce scie tape', 'scie tape perce scie tape perce scie'][r]}</div>)}</>;
}
export function Chantier({ t, w, h }: Film) {
  const measure = useMeasure(), tall = h > 1500;
  if (!measure) return null;
  const W = w * 0.88, L = (w - W) / 2, fit = (s: string) => (W * 100) / measure(s), base = h * (tall ? 0.62 : 0.66);
  const word = (s: string, size: number, color: string, extra: React.CSSProperties = {}) => <div style={{ position: 'absolute', left: L, top: base - size * 0.98, fontSize: size, lineHeight: 1.2, ...face, letterSpacing: '-0.03em', fontWeight: 700, whiteSpace: 'nowrap', color, ...extra }}>{s}</div>;
  const ca = (at: number, size: number, color: string) => { const k = spring(t - at + 0.06, 14, 0.7); return <div style={{ position: 'absolute', left: L, top: base - size * 0.8 - 330, fontSize: 280, lineHeight: 1, ...face, fontWeight: 700, color, opacity: Math.min(1, k * 2), transform: `translateY(${(1 - k) * 120}px)` }}>Ça</div>; };
  const s1 = fit('perce.'), s2 = fit('scie.'), s3 = fit('tape.');
  // le point de « perce. » est le trou de la mèche
  const dot = { x: L + W - s1 * 0.09, y: base - s1 * 0.02 }, bore = go(t, SAW - 0.42, 0.44, leave), drill = t > say('k1', 1) ? Math.min(1, (t - say('k1', 1)) / 0.2) : 0;
  const cut = go(t, say('k2', 1) - 0.05, 0.5, (x) => x), split = go(t, HIT - 0.24, 0.3, leave), stroke = cut > 0 && cut < 1 ? Math.sin(t * 34) * 46 : 0, line = base - s2 * 0.3;
  const blow = BLOWS.filter(([at]) => t >= at - 0.03).pop(), since = blow ? t - blow[0] + 0.03 : 0, jolt = blow && since < 0.3 ? Math.sin(since * 62) * 34 * (1 - since / 0.3) : 0;
  const fall = go(t, BLOWS[0][0] - 0.13, 0.1, leave), ring = spring(t - RING, 12, 0.7), buzz = Math.sin(t * 88) * 8 * (((t - RING) % 0.9) < 0.5 ? 1 : 0), k = 2.62;
  const still = t >= HUSH, card = spring(t - say('k6', 7) + 0.1, 11, 0.7), msg = spring(t - say('k7', 1) + 0.1, 11, 0.7), work = go(t, WORK, 0.4, glide), end = go(t, END, 0.45, glide);
  const text = { t, cues: CUES, size: tall ? 122 : 100, y: h * (tall ? 0.12 : 0.07) };
  return (
    <AbsoluteFill style={{ background: NIGHT, overflow: 'hidden' }}>
      {/* ça tape */}
      {t > HIT - 0.3 && t < RING && <AbsoluteFill style={{ background: C.violet, transform: `translateY(${jolt}px)` }}>{ca(CUES[2][1], s3, NIGHT)}{fall > 0 && word('tape.', s3, NIGHT, { transformOrigin: '50% 100%', transform: `translateY(${(1 - fall) * -h * 0.8}px) scaleY(${(blow?.[1] ?? 1) + Math.max(0, 0.06 - since * 0.4)})` })}<div style={{ position: 'absolute', left: 0, right: 0, top: base + s3 * 0.2, bottom: -60, background: NIGHT }} /></AbsoluteFill>}
      {/* ça scie : deux moitiés d'écran, la lame entre les deux */}
      {t > SAW - 0.45 && split < 1 && [0, 1].map((half) => <AbsoluteFill key={half} style={{ background: NIGHT, clipPath: half ? `inset(${line}px 0 0 0)` : `inset(0 0 ${h - line}px 0)`, transform: `translate(${half ? 0 : stroke * 0.5}px, ${(half ? 1 : -1) * (split * h * 0.75 + cut * 7)}px)` }}>{ca(CUES[1][1], s2, '#fff')}{t > say('k2', 1) - 0.1 && word('scie.', s2, YELLOW)}</AbsoluteFill>)}
      {cut > 0 && split <= 0 && <div style={{ position: 'absolute', left: -60, width: (w + 120) * cut, top: line - 11, height: 22, background: C.violet, transform: `translateX(${stroke}px)` }} />}
      {/* ça perce : le trou s'ouvre sur la suite */}
      {bore < 1 && <AbsoluteFill style={{ background: YELLOW, WebkitMaskImage: bore > 0 ? `radial-gradient(circle at ${dot.x}px ${dot.y}px, transparent ${bore * h * 1.2}px, #000 ${bore * h * 1.2 + 1}px)` : undefined, maskImage: bore > 0 ? `radial-gradient(circle at ${dot.x}px ${dot.y}px, transparent ${bore * h * 1.2}px, #000 ${bore * h * 1.2 + 1}px)` : undefined }}>
        {ca(CUES[0][1] - 0.2, s1, NIGHT)}
        {t > say('k1', 1) - 0.1 && word('perce.', s1, NIGHT, { transform: `translate(${Math.sin(t * 150) * 7 * drill}px, ${Math.cos(t * 171) * 7 * drill}px)` })}
        {drill > 0 && <svg style={{ position: 'absolute', inset: 0, overflow: 'visible' }}><g transform={`translate(${dot.x} ${dot.y})`}><circle r={46 + drill * 22 + Math.sin(t * 90) * 4} fill={NIGHT} />{/* les copeaux que la mèche recrache */}{Array.from({ length: 12 }, (_, i) => { const u = ((t * 3.4 + i / 12) % 1), a = i * 2.4 + 0.6; return <circle key={i} cx={Math.cos(a) * u * 330} cy={Math.sin(a) * u * 330 + u * u * 160} r={(1 - u) * (9 + (i % 4) * 5)} fill={NIGHT} />; })}</g></svg>}
      </AbsoluteFill>}
      {/* et ça sonne : le bruit couvre tout */}
      {t >= RING && !still && <AbsoluteFill style={{ background: NIGHT }}>
        <div style={{ position: 'absolute', left: (w - 373 * k) / 2 + buzz, top: h * (tall ? 0.41 : 0.42), transformOrigin: '0 0', transform: `scale(${k * ring})` }}><IncomingCall name="Nouveau client" initials="NC" /></div>
        <Noise measure={measure} t={t} w={w} top={h * (tall ? 0.5 : 0.53) - go(t, CUES[4][1], 0.7, glide) * h * 0.085} size={tall ? 372 : 262} color={YELLOW} />
      </AbsoluteFill>}
      {/* le silence : elle répond */}
      {still && <AbsoluteFill style={{ background: C.deep }}>
        <Talk t={t} cues={CUES} id="k5" from={3} b={TALK + 0.1} size={tall ? 300 : 270} y={h * (tall ? 0.33 : 0.27)} color="#fff" tint="#fff" lines={['Elle,', 'si.']} />
        {/* l'appel est pris : la pastille ne tremble plus */}
        {t > TALK && card < 1 && [0, 1, 2].map((i) => { const u = (((t - TALK) * 0.8 + i / 3) % 1); return <div key={i} style={{ position: 'absolute', left: w / 2 - 560 * (0.9 + u * 0.5), top: h * 0.56 - 150 * (0.9 + u * 1.6), width: 1120 * (0.9 + u * 0.5), height: 300 * (0.9 + u * 1.6), borderRadius: 999, border: `10px solid ${C.lift}`, boxSizing: 'border-box', opacity: (1 - u) * 0.7 * go(t, TALK, 0.3) * (1 - Math.min(1, card * 3)) }} />; })}
        {t > TALK && card < 1 && <div style={{ position: 'absolute', left: (w - 373 * k) / 2, top: h * 0.56 - 34 * k, transformOrigin: '50% 50%', transform: `scale(${spring(t - TALK, 12, 0.72) * (1 - Math.min(1, Math.max(0, card)))})` }}><div style={{ width: 373 * k, height: 69 * k, borderRadius: 999, background: '#000', display: 'flex', alignItems: 'center', gap: 40, padding: '0 40px', boxSizing: 'border-box', color: '#fff', ...sf }}><div style={{ width: 118, height: 118, borderRadius: 99, background: '#fff', display: 'grid', placeItems: 'center' }}><Img src={staticFile('logo-qwillio.png')} style={{ width: 88 }} /></div><div style={{ flex: 1, fontSize: 54, lineHeight: 1.2 }}>Qwillio répond<div style={{ color: 'rgba(235,235,245,0.6)', fontVariantNumeric: 'tabular-nums' }}>0:0{Math.max(0, Math.floor(t - TALK))}</div></div><Img src={staticFile('ios/call-decline.svg')} style={{ width: 96, height: 96 }} /></div></div>}
        {card > 0 && <div style={{ position: 'absolute', left: 64, right: 64, top: h * (tall ? 0.42 : 0.42), height: h * (tall ? 0.36 : 0.42), borderRadius: 72, background: '#fff', overflow: 'hidden', ...face, color: C.ink, textAlign: 'center', transform: `translateY(${(1 - card) * h * 0.5}px)` }}>
          <div style={{ background: YELLOW, color: NIGHT, fontSize: 92, fontWeight: 600, lineHeight: tall ? '172px' : '150px' }}>Jeudi</div>
          <div style={{ fontSize: tall ? 300 : 236, fontWeight: 700, lineHeight: 1.05, marginTop: tall ? 14 : 4, opacity: go(t, say('k6', 8) - 0.1, 0.1), transform: `scale(${0.5 + 0.5 * spring(t - say('k6', 8) + 0.1, 13, 0.62)})` }}>10 h</div>
          <div style={{ fontSize: 58, letterSpacing: 0, opacity: go(t, say('k6', 10), 0.3) }}>Devis toiture</div>
        </div>}
        <Talk {...text} color="#fff" tint="#fff" id="k6" b={say('k6', 4) - 0.1} map={[0, 1, 2]} lines={['Toitures Lambert,', 'bonjour\u00A0!']} />
        <Talk {...text} color="#fff" tint="#fff" id="k6" b={say('k6', 7) - 0.12} map={[4, 5]} lines={['Un devis\u00A0?']} />
        <Talk {...text} color="#fff" tint="#fff" id="k6" b={WORK + 0.1} from={7} lines={['Jeudi, dix heures,', 'c’est réservé.']} />
      </AbsoluteFill>}
      {/* le travail reprend, avec le rendez-vous dans l'agenda */}
      {work > 0 && <AbsoluteFill style={{ background: YELLOW, transform: `translateY(${(1 - work) * 100}%)` }}>
        <Noise measure={measure} t={t} w={w} top={h * (tall ? 0.5 : 0.53)} size={tall ? 372 : 262} color={NIGHT} />
        <Talk {...text} color={NIGHT} tint={C.deep} id="k7" b={END + 0.1} lines={['Continuez. Tout est', 'dans votre *agenda.*']} />
        {msg > 0 && <div style={{ position: 'absolute', left: (w - 373 * k) / 2, top: h * (tall ? 0.33 : 0.31), transformOrigin: '0 0', transform: `translateY(${(1 - msg) * -200}px) scale(${k})`, opacity: Math.min(1, msg * 2) }}><div style={{ background: '#fff', borderRadius: 23 }}><Notification kind="qwillio" title="Nouveau rendez-vous" desc="Devis toiture, jeudi à 10 h" time="maint." /></div></div>}
      </AbsoluteFill>}
      {t >= RING && !still && <Talk {...text} color="#fff" tint={YELLOW} id="k4" b={CUES[4][1] - 0.02} lines={['Et ça *sonne.*']} />}
      {t >= RING && !still && <Talk {...text} color="#fff" tint={YELLOW} id="k5" b={HUSH + 0.3} lines={['Vous n’entendez', '*rien.*']} />}
      {end > 0 && <AbsoluteFill style={{ background: NIGHT, transform: `translateY(${(1 - end) * 100}%)` }}><Signature t={t} w={w} h={h} cues={CUES} ink="#fff" tint={YELLOW} /></AbsoluteFill>}
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
    </AbsoluteFill>
  );
}
const SOUNDS: Sound[] = [['pop', 0.15, 0.6], ['long', say('k1', 1), 0.6], ['swoosh', SAW - 0.1, 0.4], ['pop', SAW + 0.1, 0.5], ...[0, 0.18, 0.36].map((x): Sound => ['swoosh', say('k2', 1) + x, 0.35]), ...BLOWS.map(([at], i): Sound => ['long', at, 0.75 - i * 0.08]), ['notif', RING + 0.12, 0.45], ['confirm', HUSH + 0.12, 0.75], ['pop', say('k6', 0), 0.5], ['pop', say('k6', 7), 0.6], ['long', say('k6', 8), 0.55], ['confirm', say('k6', 11), 0.65], ['swoosh', WORK + 0.15, 0.4], ['long', say('k7', 1), 0.55], ['swoosh', END + 0.1, 0.35], ['confirm', say('sig', 6) + 0.5, 0.6]];
