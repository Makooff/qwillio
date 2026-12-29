import React from 'react';
import { AbsoluteFill } from 'remotion';
import { IncomingCall, Notification } from '../pub3/ios';
import { glide } from '../motion/kit';
import { Brand, C, type Cue, face, type Film, go, leave, type Noise, Noises, type Sound, Sounds, Speaking, spoken, spring, Talk, useMeasure, voiced, Voices } from './base';

/**
 * « Chantier » : chaque mot fait ce qu'il dit. « Perce » vibre et son point fore l'écran,
 * « scie » se fait couper en deux, « tape » s'écrase sous les coups. Puis le silence.
 */
export const CHANTIER_S = 21.1;
const CUES: Cue[] = [['k1', 0.15], ['k2', 1.45], ['k3', 2.65], ['k4', 3.85], ['k5', 4.95], ['k6', 7.9], ['k7', 13.1], ['fin-chantier', 16.05]];
const say = spoken(CUES);
const YELLOW = '#FFC91F', NIGHT = '#0F0E13';
const SAW = CUES[1][1] - 0.02, HIT = CUES[2][1] - 0.02, RING = CUES[3][1] - 0.05, HUSH = say('k5', 3) - 0.12, TALK = CUES[5][1] - 0.25, WORK = CUES[6][1] - 0.25, SLAB = CUES[7][1] - 0.32, HOLE = say('fin-chantier', 5) + 0.95;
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
  const still = t >= HUSH, card = spring(t - say('k6', 7) + 0.1, 11, 0.7), msg = spring(t - say('k7', 1) + 0.1, 11, 0.7), work = go(t, WORK, 0.4, glide);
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
        {/* l'appel est pris : le diagramme bouge quand elle parle */}
        {t > TALK && card < 1 && <div style={{ position: 'absolute', left: 0, right: 0, top: h * 0.56 - 150, height: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 20, transform: `scale(${1.18 * spring(t - TALK, 12, 0.72) * (1 - Math.min(1, Math.max(0, card)))})` }}><Speaking t={t} level={voiced(CUES, 'k6', t)} /></div>}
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
        <Talk {...text} color={NIGHT} tint={C.deep} id="k7" lines={['Continuez. Tout est', 'dans votre *agenda.*']} />
        {msg > 0 && <div style={{ position: 'absolute', left: (w - 373 * k) / 2, top: h * (tall ? 0.33 : 0.31), transformOrigin: '0 0', transform: `translateY(${(1 - msg) * -200}px) scale(${k})`, opacity: Math.min(1, msg * 2) }}><div style={{ background: '#fff', borderRadius: 23 }}><Notification kind="qwillio" title="Nouveau rendez-vous" desc="Devis toiture, jeudi à 10 h" time="maint." /></div></div>}
      </AbsoluteFill>}
      {/* la fin : la phrase s'empile à coups de marteau, puis le point est percé une dernière fois */}
      {t > SLAB && (() => {
        const rows = (['Gardez', 'votre casque', 'sur les', 'oreilles.'] as const).map((s, i) => ({ s, at: say('fin-chantier', [0, 1, 3, 5][i]), size: Math.min(tall ? 330 : 236, fit(s)) }));
        const H = rows.reduce((a, r) => a + r.size * 0.98, 0), slab = go(t, SLAB, 0.28, leave), hit = rows.filter((r) => t >= r.at - 0.03).pop(), v = hit ? t - hit.at + 0.03 : 9, shock = v < 0.26 ? Math.sin(v * 62) * 22 * (1 - v / 0.26) : 0;
        const dx = L + measure('oreilles.') * rows[3].size / 100 - rows[3].size * 0.09, dy = h * 0.47 + H / 2 - rows[3].size * 0.16, hole = go(t, HOLE, 0.5, leave), spin = go(t, HOLE - 0.45, 0.12), mask = hole > 0 ? `radial-gradient(circle at ${dx}px ${dy}px, transparent ${hole * h * 1.2}px, #000 ${hole * h * 1.2 + 1}px)` : undefined;
        let y = h * 0.47 - H / 2;
        return <>
          {hole > 0 && <AbsoluteFill style={{ background: NIGHT }}><Brand t={t} at={HOLE + 0.2} w={w} y={h * (tall ? 0.42 : 0.4)} ink="#fff" size={176} /></AbsoluteFill>}
          {hole < 1 && <AbsoluteFill style={{ background: YELLOW, WebkitMaskImage: mask, maskImage: mask, transform: `translateY(${(slab - 1) * 100}%)` }}><AbsoluteFill style={{ transform: `translateY(${shock}px)` }}>
            {rows.map(({ s, at, size }) => { const k = go(t, at - 0.12, 0.1, leave), u = t - at, top = y; y += size * 0.98; return k > 0 && <div key={s} style={{ position: 'absolute', left: L, top, fontSize: size, lineHeight: 0.98, ...face, letterSpacing: '-0.03em', fontWeight: 700, whiteSpace: 'nowrap', color: NIGHT, transformOrigin: '50% 100%', transform: `translateY(${(1 - k) * -h * 0.7}px) scaleY(${u > 0 && u < 0.2 ? 1 - Math.sin((u / 0.2) * Math.PI) * 0.22 : 1})` }}>{s}</div>; })}
            {spin > 0 && <svg style={{ position: 'absolute', inset: 0, overflow: 'visible' }}><g transform={`translate(${dx} ${dy})`}><circle r={rows[3].size * 0.1 + spin * 14 + Math.sin(t * 90) * 4} fill={NIGHT} />{Array.from({ length: 12 }, (_, i) => { const u = (t * 3.4 + i / 12) % 1, a = i * 2.4 + 0.6; return <circle key={i} cx={Math.cos(a) * u * 300} cy={Math.sin(a) * u * 300 + u * u * 160} r={(1 - u) * (8 + (i % 4) * 4)} fill={NIGHT} />; })}</g></svg>}
          </AbsoluteFill></AbsoluteFill>}
        </>;
      })()}
      {t >= RING && !still && <Talk {...text} color="#fff" tint={YELLOW} id="k4" b={CUES[4][1] - 0.02} lines={['Et ça *sonne.*']} />}
      {t >= RING && !still && <Talk {...text} color="#fff" tint={YELLOW} id="k5" b={HUSH + 0.3} lines={['Vous n’entendez', '*rien.*']} />}
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
      <Noises list={NOISES} />
    </AbsoluteFill>
  );
}
/** Les vrais outils : chacun monte quand son mot est dit, sinon il le couvre. Tout s'arrête net quand elle répond. */
const NOISES: Noise[] = [
  { id: 'perceuse', at: say('k1', 1) + 0.24, to: SAW + 0.1, v: 0.5, head: 0.1, fadeIn: 0.25 },
  { id: 'scie', at: say('k2', 1) + 0.04, to: HIT, v: 0.42, head: 0.3, fadeIn: 0.55, fadeOut: 0.15 },
  ...BLOWS.map(([at]): Noise => ({ id: 'marteau', at: at - 0.02, to: at + 0.35, v: 0.75, head: 0.09 })),
  { id: 'chantier', at: RING - 0.1, to: HUSH + 0.06, v: 0.95, head: 0.3, fadeOut: 0.06 }, { id: 'perceuse2', at: RING + 0.5, to: HUSH + 0.06, v: 0.22, head: 3.2, fadeOut: 0.06 },
  { id: 'chantier', at: WORK, to: SLAB + 0.3, v: 0.5, head: 14, fadeIn: 0.25, fadeOut: 0.3 },
  ...[0, 1, 3, 5].map((i): Noise => ({ id: 'marteau', at: say('fin-chantier', i) - 0.02, to: say('fin-chantier', i) + 0.35, v: 0.6, head: 0.09 })),
  { id: 'perceuse', at: HOLE - 0.45, to: HOLE + 0.32, v: 0.5, head: 0.1, fadeOut: 0.2 },
];
const SOUNDS: Sound[] = [['pop', 0.15, 0.6], ['swoosh', SAW - 0.1, 0.4], ['pop', SAW + 0.1, 0.5], ...BLOWS.map(([at]): Sound => ['pop', at, 0.55]), ['notif', RING + 0.12, 0.45], ['confirm', HUSH + 0.12, 0.75], ['pop', say('k6', 0), 0.5], ['pop', say('k6', 7), 0.6], ['long', say('k6', 8), 0.55], ['confirm', say('k6', 11), 0.65], ['swoosh', WORK + 0.15, 0.4], ['long', say('k7', 1), 0.55], ...[0, 1, 3, 5].map((i): Sound => ['pop', say('fin-chantier', i), 0.5]), ['swoosh', HOLE + 0.15, 0.5], ['confirm', HOLE + 0.3, 0.6]];
