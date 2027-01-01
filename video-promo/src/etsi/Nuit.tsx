import React from 'react';
import { AbsoluteFill, Easing, Img, interpolateColors, OffthreadVideo, Sequence, staticFile, useVideoConfig } from 'remotion';
import { Notification, sf } from '../pub3/ios';
import { glide, mix } from '../motion/kit';
import { Brand, C, type Cue, face, type Film, go, type Noise, Noises, type Sound, Sounds, spoken, spring, Talk, voiced, Voices } from './base';

/**
 * « Réservé à 23 h 12 » : elle peut appeler, ça répond jour et nuit ; ce soir, elle réserve en ligne. Un seul geste
 * fait tout le montage : ce qu'on touche grandit et devient l'écran suivant, dans sa couleur.
 * Puis la page se retourne (au dos, l'agenda), la notification sonne dans le noir, un oeil s'ouvre au réveil, et le rideau du
 * salon tombe, puis remonte. Textes et couleurs repris de la vraie page (pages/v2/BookingPage).
 * Plan Mixkit en licence libre : 43385.
 */
export const NUIT_S = 26.3;
const CUES: Cue[] = [['r1', 0.15], ['r2', 3.25], ['r3', 9], ['r4', 14.45], ['r5', 18.05], ['fin-nuit', 21.6]];
const say = spoken(CUES);
const NIGHT = '#0E0F11', PAPER = '#FDFCFC', INK = '#1D1D1F', IRON = '#17171F';
/** L'instant de chaque toucher : la page s'ouvre, le jour, l'heure, le nom. */
const OPEN = 3, BOOK = say('r2', 12) + 0.42, DAY = say('r3', 1) + 0.34, HOUR = say('r3', 3) + 0.34, NAME = say('r3', 5) + 0.6, DONE = say('r3', 7);
const CARD = CUES[3][1] - 0.12, FLIP = say('r4', 5) - 0.02, SHUT = CUES[4][1] - 0.52, WAKE = say('r5', 3) + 0.1, DROP = CUES[5][1] - 0.12, SLAM = say('fin-nuit', 4) + 0.22, LIFT = say('fin-nuit', 5) - 0.14;
/** Le bouton « Appeler » s'étire en appel décroché, puis rend sa place à « Réserver ». */
const PICK = say('r2', 3) - 0.1, HANG = say('r2', 8) - 0.34;
const PING = SHUT + 0.28, JADE = say('r1', 3) - 0.06;

const Icon = ({ d, size, fill }: { d: string; size: number; fill?: boolean }) => <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none', display: 'block' }}><path d={d} /></svg>;
const PHONE = 'M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1L6.6 10.8z';
const CAL = 'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 3v4M16 3v4', TICK = 'M5 12.5l4.6 4.6L19 7.4';

/** Le doigt : il arrive, appuie, s'en va. */
function Touch({ t, at, x, y }: { t: number; at: number; x: number; y: number }) {
  const k = go(t, at - 0.3, 0.3), out = go(t, at + 0.1, 0.22);
  if (k <= 0 || out >= 1) return null;
  const press = 1 - Math.sin(Math.min(1, Math.max(0, (t - at + 0.09) / 0.2)) * Math.PI) * 0.22;
  return <div style={{ position: 'absolute', left: x - 70, top: y - 70, width: 140, height: 140, borderRadius: 140, background: 'rgba(150,150,165,0.42)', border: '5px solid rgba(255,255,255,0.85)', boxSizing: 'border-box', opacity: k * (1 - out), transform: `translate(${(1 - k) * 90}px, ${(1 - k) * 150}px) scale(${(1.35 - 0.35 * k) * press})` }} />;
}
/** Ce qu'on a touché grandit jusqu'à couvrir l'image : son contenu est la scène suivante. */
function Flood({ t, at, x, y, r = 0, bg, w, h, children }: Film & { at: number; x: number; y: number; r?: number; bg: string; children?: React.ReactNode }) {
  if (t < at) return null;
  const k = go(t, at, 0.52, Easing.bezier(0.6, 0, 0.2, 1)), far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 20;
  return <AbsoluteFill style={{ background: bg, clipPath: k < 1 ? `circle(${mix(r, far, k)}px at ${x}px ${y}px)` : undefined, overflow: 'hidden' }}>{children}</AbsoluteFill>;
}
/** Un élément de scène entre depuis le bas, avec un léger rebond. */
const rise = (t: number, at: number, d = 90): React.CSSProperties => { const k = spring(t - at, 11, 0.75); return { opacity: Math.min(1, k * 1.7), transform: `translateY(${(1 - k) * d}px)` }; };

const DAYS = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
/** Février 2027 commence un lundi : quatre semaines pleines. Le salon est fermé le dimanche et le lundi. */
function Month({ t, at, cell, row, on }: { t: number; at: number; cell: number; row: number; on: number }) {
  return (
    <div style={{ width: cell * 7, ...face, letterSpacing: '-0.01em', color: '#F5F5F7' }}>
      <div style={{ display: 'flex' }}>{DAYS.map((d) => <div key={d} style={{ width: cell, textAlign: 'center', fontSize: cell * 0.25, color: '#8E8E93', fontWeight: 500, height: cell * 0.46 }}>{d}</div>)}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap' }}>
        {Array.from({ length: 28 }, (_, i) => {
          const n = i + 1, open = n >= 13 && i % 7 !== 0 && i % 7 !== 6, me = n === 18, k = me ? on : 0, u = spring(t - at - (i % 7) * 0.012 - Math.floor(i / 7) * 0.03, 13, 0.72);
          return <div key={n} style={{ width: cell, height: row, display: 'grid', placeItems: 'center', opacity: Math.min(1, u * 1.6), transform: `scale(${0.6 + 0.4 * u})` }}>
            <div style={{ width: cell * 0.88, height: cell * 0.88, borderRadius: cell, background: k ? '#F5F5F7' : 'transparent', color: k > 0.5 ? NIGHT : open ? '#F5F5F7' : '#55555C', display: 'grid', placeItems: 'center', fontSize: cell * 0.42, fontWeight: open ? 600 : 400, fontVariantNumeric: 'tabular-nums', transform: me ? `scale(${1 + 0.12 * k})` : undefined }}>{n}</div>
          </div>;
        })}
      </div>
    </div>
  );
}
const SLOTS = ['10:00', '11:30', '14:00', '15:30', '17:30', '18:00'];
const DAYBOOK: [string, string, string][] = [['14:00', 'Louis Maes', 'Coupe'], ['15:30', 'Sophie Laurent', 'Couleur'], ['17:30', 'Jade Peeters', 'Réservé en ligne']];

export function Nuit({ t, w, h }: Film) {
  const { fps } = useVideoConfig(), tall = h > 1500, T = { t, cues: CUES }, big = tall ? 202 : 166, top = h * (tall ? 0.125 : 0.065);
  // le plan filmé : le téléphone se baisse, puis elle passe la main dans ses cheveux
  const second = t >= JADE, clipH = h * (second ? mix(1.06, 1.13, go(t, JADE, 1.9, Easing.linear)) : mix(1, 1.06, go(t, 0, 1.7, Easing.linear))) * (tall ? 1 : 1.12), clipW = (clipH * 2048) / 1920;
  const cx = second ? 0.67 : 0.6, left = w / 2 - cx * clipW, topV = second ? -0.05 * clipH : tall ? 0 : -0.03 * clipH;
  const px = Math.max(40, left + 0.44 * clipW), py = topV + 0.7 * clipH;
  // la fiche du salon
  const cw = w * 0.88, cl = (w - cw) / 2, ct = h * (tall ? 0.42 : 0.43), ch = tall ? 560 : 500, btnW = (cw - 3 * 44) / 2, btnH = tall ? 150 : 136, bx = cl + 88 + btnW * 1.5, by = ct + ch - 48 - btnH / 2;
  const ring = spring(t - say('r2', 2) + 0.04, 12, 0.5) * (1 - go(t, PICK, 0.2)), pick = go(t, PICK, 0.5, glide) * (1 - go(t, HANG, 0.4, glide)), talk = voiced(CUES, 'r2', t), call = spring(t - say('r2', 12) + 0.04, 12, 0.5);
  // le mois
  const cell = w * 0.127, row = tall ? cell * 1.12 : cell * 0.98, ml = (w - cell * 7) / 2, mt = h * (tall ? 0.36 : 0.31), monthHead = tall ? 110 : 86, dx = ml + cell * 3.5, dy = mt + monthHead + cell * 0.46 + row * 2.5;
  // les heures
  const sw = w * 0.42, sh = tall ? 176 : 150, sg = w * 0.036, sl = (w - sw * 2 - sg) / 2, st = h * (tall ? 0.36 : 0.33), hx = sl + sw / 2, hy = st + (sh + sg) * 2 + sh / 2, taken = t >= HOUR ? 1 : 0;
  // le nom
  const fw = w * 0.86, fl = (w - fw) / 2, ft = h * (tall ? 0.34 : 0.3), fh = tall ? 196 : 166, ny = ft + (fh + 34) * 2 + (tall ? 110 : 92);
  const typed = (s: string, at: number) => s.slice(0, Math.max(0, Math.ceil(((t - at) / 0.3) * s.length)));
  // la page se retourne : au dos, l'agenda
  const pop = spring(t - CARD, 9, 0.75), flip = go(t, FLIP, 0.62, glide), PW = w * 0.8, PH = tall ? 850 : 710, pt = h * (tall ? 0.41 : 0.4), back = flip > 0.5, inn = spring(t - say('r4', 8) + 0.02, 11, 0.55);
  // l'oeil : il se ferme, s'entrouvre, se referme, s'ouvre
  const eye = t < WAKE ? 1 - go(t, SHUT, 0.2, Easing.in(Easing.quad)) : t < WAKE + 0.34 ? 0.3 * Math.sin(Math.min(1, (t - WAKE) / 0.34) * Math.PI) : go(t, WAKE + 0.38, 0.55, Easing.bezier(0.3, 0, 0.2, 1));
  const awake = t >= WAKE - 0.02; // le haut et le bas de l'oeil
  const lid = h * (awake ? mix(0.6, tall ? 0.32 : 0.29, eye) : mix(0.6, -0.08, eye)), low = h * mix(0.6, 1.1, eye), bow = h * 0.035 * Math.min(1, eye * 4);
  // le rideau : il tombe d'un coup, puis remonte
  const half = h * (tall ? 0.47 : 0.45), fall = t < SLAM ? go(t, DROP, SLAM - DROP, (x) => 0.55 * x + 0.45 * x * x * x) * (h + 40) : h + 40 - Math.abs(Math.sin((t - SLAM) * 26)) * Math.exp(-(t - SLAM) * 12) * 30;
  const edge = mix(fall, half, spring(t - LIFT, 11, 0.7)), slat = tall ? 112 : 92;
  return (
    <AbsoluteFill style={{ background: NIGHT, overflow: 'hidden' }}>
      {t < OPEN + 0.56 && <>
        <Sequence key={second ? 'b' : 'a'} from={Math.round((second ? JADE : 0) * fps)} layout="none"><OffthreadVideo muted startFrom={Math.round((second ? 5.6 : 0.36) * fps)} src={staticFile('media/nuit-jade.mp4')} style={{ position: 'absolute', width: clipW, height: clipH, left, top: topV }} /></Sequence>
        <AbsoluteFill style={{ background: 'rgba(14,8,28,0.3)' }} />
        <Talk {...T} id="r1" map={[0, 1, 2]} b={JADE + 0.14} size={tall ? 280 : 220} y={h * (tall ? 0.6 : 0.62)} color="#fff" tint={C.lift} lines={['23 h 12.']} />
        <Talk {...T} id="r1" map={[3, 4, 5, 6, 7]} size={tall ? 164 : 128} y={h * (tall ? 0.57 : 0.6)} color="#fff" tint={C.lift} lines={['Jade veut', 'changer', 'de *tête.*']} />
      </>}

      {/* la fiche du salon : fermé, mais ça répond ; ce soir, elle réserve */}
      {t < BOOK + 0.7 && <Flood t={t} w={w} h={h} at={OPEN} x={px} y={py} bg={C.deep}>
        <Talk {...T} id="r2" map={[0, 1, 2]} b={PICK + 0.02} size={tall ? 176 : 146} y={top} color="#fff" tint="#DCD2FF" lines={['Elle peut', '*appeler.*']} />
        <Talk {...T} id="r2" map={[3, 4, 5, 6, 7]} b={HANG + 0.2} size={tall ? 150 : 134} y={top} color="#fff" tint="#DCD2FF" lines={['Qwillio répond', 'jour et *nuit.*']} />
        <Talk {...T} id="r2" map={[8, 9, 10, 11, 12]} size={tall ? 160 : 136} y={top} color="#fff" tint="#DCD2FF" lines={['Ce soir,', 'elle préfère', '*réserver.*']} />
        <div style={{ position: 'absolute', left: cl, top: ct, width: cw, height: ch, borderRadius: 56, background: PAPER, color: INK, ...face, ...rise(t, OPEN + 0.12, 260) }}>
          <div style={{ padding: '46px 52px 0', fontSize: tall ? 96 : 84, fontWeight: 600, lineHeight: 1.1 }}>Salon Julie</div>
          <div style={{ padding: '10px 54px 0', fontSize: 46, letterSpacing: '-0.01em', color: '#58534C', lineHeight: 1.36 }}>Coiffeur<br /><span style={{ color: '#D92D20', fontWeight: 600 }}>Fermé</span> · Ouvre samedi à 9 h</div>
          <div style={{ position: 'absolute', right: 44, bottom: 48, width: btnW, height: btnH, borderRadius: btnH, background: NIGHT, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18, fontSize: 52, fontWeight: 600, transform: `scale(${1 + 0.07 * call - 0.07 * go(t, BOOK - 0.08, 0.1)})` }}><Icon d={CAL} size={50} />Réserver</div>
          <div style={{ position: 'absolute', left: 44, bottom: 48, width: mix(btnW, cw - 88, pick), height: btnH, borderRadius: btnH, overflow: 'hidden', background: interpolateColors(pick, [0, 1], [C.green, C.deep]), color: '#fff', fontSize: 52, fontWeight: 600, transform: `scale(${1 + 0.07 * ring})` }}>
            <div style={{ position: 'absolute', left: 0, top: 0, width: btnW, height: btnH, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18, opacity: 1 - Math.min(1, pick * 2.5) }}><Icon d={PHONE} size={52} fill />Appeler</div>
            <div style={{ position: 'absolute', left: 20, top: 0, width: cw - 88 - 64, height: btnH, display: 'flex', alignItems: 'center', gap: 13, opacity: Math.max(0, pick * 2 - 1) }}>
              <div style={{ width: btnH - 40, height: btnH - 40, borderRadius: btnH, background: '#fff', display: 'grid', placeItems: 'center', flex: 'none', marginRight: 15 }}><Img src={staticFile('logo-qwillio.png')} style={{ width: btnH * 0.5 }} /></div>
              {Array.from({ length: 15 }, (_, i) => <div key={i} style={{ width: 13, borderRadius: 13, background: '#fff', flex: 'none', height: 14 + talk * btnH * 0.56 * Math.abs(Math.sin(t * 8.1 + i * 1.25) * Math.sin(t * 2.9 + i * 0.6)) }} />)}
              <div style={{ marginLeft: 'auto', fontSize: tall ? 74 : 68, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>24 h/24</div>
            </div>
          </div>
        </div>
        <Touch t={t} at={BOOK} x={bx} y={by} />
      </Flood>}

      {/* un jour */}
      {t < DAY + 0.8 && <Flood t={t} w={w} h={h} at={BOOK + 0.08} x={bx} y={by} r={btnH / 2} bg={NIGHT}>
        <Talk {...T} id="r3" map={[0, 1]} size={big} y={top} color="#fff" tint={C.lift} lines={['Un *jour.*']} />
        <div style={{ position: 'absolute', left: ml, top: mt }}>
          <div style={{ height: monthHead, textAlign: 'center', ...face, letterSpacing: '-0.01em', fontSize: tall ? 58 : 50, fontWeight: 600, color: '#F5F5F7', ...rise(t, BOOK + 0.2) }}>Février 2027</div>
          <Month t={t} at={BOOK + 0.24} cell={cell} row={row} on={t < DAY ? 0 : spring(t - DAY, 16, 0.55)} />
        </div>
        <Touch t={t} at={DAY} x={dx} y={dy} />
      </Flood>}

      {/* une heure */}
      {t < HOUR + 0.8 && <Flood t={t} w={w} h={h} at={DAY + 0.12} x={dx} y={dy} r={cell * 0.48} bg="#F5F5F7">
        <Talk {...T} id="r3" map={[2, 3]} size={big} y={top} color={INK} tint={C.deep} lines={['Une *heure.*']} />
        {SLOTS.map((s, i) => { const me = i === 4, k = me ? taken * spring(t - HOUR, 16, 0.55) : 0; return (
          <div key={s} style={{ position: 'absolute', left: sl + (i % 2) * (sw + sg), top: st + Math.floor(i / 2) * (sh + sg), width: sw, height: sh, borderRadius: 44, boxSizing: 'border-box', border: `4px solid ${me && taken ? C.deep : '#CBCBC9'}`, background: me && taken ? C.deep : '#FFFFFF', color: me && taken ? '#fff' : INK, display: 'grid', placeItems: 'center', ...face, letterSpacing: '-0.01em', fontVariantNumeric: 'tabular-nums', fontSize: tall ? 84 : 74, fontWeight: 600, ...(k ? { transform: `scale(${1 + 0.06 * k})` } : rise(t, DAY + 0.26 + i * 0.045)) }}>{s}</div>); })}
        <Touch t={t} at={HOUR} x={hx} y={hy} />
      </Flood>}

      {/* son nom */}
      {t < NAME + 0.8 && <Flood t={t} w={w} h={h} at={HOUR + 0.12} x={hx} y={hy} r={sh / 2} bg={C.deep}>
        <Talk {...T} id="r3" map={[4, 5]} size={big} y={top} color="#fff" tint="#DCD2FF" lines={['Son *nom.*']} />
        {([['Prénom', 'Jade', say('r3', 4) + 0.02], ['Nom de famille', 'Peeters', say('r3', 5) + 0.02]] as const).map(([label, v, at], i) => { const s = typed(v, at), busy = s.length > 0 && s.length < v.length; return (
          <div key={label} style={{ position: 'absolute', left: fl, top: ft + i * (fh + 34), width: fw, height: fh, borderRadius: 40, background: '#fff', color: INK, boxSizing: 'border-box', padding: tall ? '28px 48px' : '20px 44px', ...face, letterSpacing: '-0.01em', ...rise(t, HOUR + 0.28 + i * 0.07) }}>
            <div style={{ fontSize: 38, color: '#58534C', fontWeight: 500, lineHeight: 1.2 }}>{label}</div>
            <div style={{ fontSize: tall ? 86 : 74, fontWeight: 600, lineHeight: 1.15, display: 'flex', alignItems: 'center' }}>{s}{(busy || (!s && i === 0)) && <span style={{ width: 6, height: '0.86em', background: C.deep, marginLeft: 8, borderRadius: 3 }} />}</div>
          </div>); })}
        <div style={{ position: 'absolute', left: fl, top: ny - (tall ? 80 : 70), width: fw, height: tall ? 160 : 140, borderRadius: 160, background: C.violet, color: NIGHT, display: 'grid', placeItems: 'center', ...face, letterSpacing: '-0.015em', fontSize: tall ? 58 : 54, fontWeight: 600, ...(t > NAME - 0.1 ? { transform: `scale(${1 - 0.05 * Math.sin(Math.min(1, (t - NAME + 0.1) / 0.2) * Math.PI)})` } : rise(t, HOUR + 0.44)) }}>Confirmer le rendez-vous</div>
        <Touch t={t} at={NAME} x={w * 0.66} y={ny} />
      </Flood>}

      {/* c'est réservé, puis la page qui se retourne */}
      {t < WAKE && <Flood t={t} w={w} h={h} at={NAME + 0.1} x={w * 0.66} y={ny} r={70} bg={C.violet}>
        <Talk {...T} id="r3" map={[6, 7]} b={CARD + 0.12} size={tall ? 186 : 146} y={top + (tall ? 20 : 8)} color={NIGHT} tint="#fff" lines={['C’est', '*réservé\u00A0!*']} />
        {(() => { const k = spring(t - DONE + 0.06, 10, 0.5), out = go(t, CARD - 0.06, 0.26, Easing.in(Easing.quad)), D = tall ? 400 : 300, y = h * (tall ? 0.4 : 0.38); return k > 0 && out < 1 && <div style={{ position: 'absolute', left: 0, right: 0, top: y, display: 'flex', flexDirection: 'column', alignItems: 'center', transform: `scale(${1 - out * 0.7}) translateY(${-out * 200}px)`, opacity: 1 - out }}>
          <div style={{ width: D, height: D, borderRadius: D, background: NIGHT, color: '#fff', display: 'grid', placeItems: 'center', transform: `scale(${k}) rotate(${(1 - k) * -40}deg)` }}>
            <svg width={D * 0.56} height={D * 0.56} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"><path d={TICK} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - go(t, DONE + 0.06, 0.34)} /></svg>
          </div>
          <div style={{ marginTop: tall ? 60 : 40, textAlign: 'center', ...face, color: NIGHT, fontSize: tall ? 84 : 70, fontWeight: 600, lineHeight: 1.16, ...rise(t, DONE + 0.18) }}>Jeudi 18 février, 17:30<br /><span style={{ fontWeight: 500, fontSize: tall ? 60 : 50, letterSpacing: '-0.01em' }}>Salon Julie</span></div>
        </div>; })()}
        <Talk {...T} id="r4" map={[0, 1, 2, 3, 4]} b={say('r4', 5) - 0.02} size={tall ? 138 : 108} y={top} color={NIGHT} tint="#fff" lines={['C’est votre page', 'de *réservation,*']} />
        <Talk {...T} id="r4" map={[5, 6, 7, 8]} size={tall ? 158 : 120} y={top} color={NIGHT} tint="#fff" lines={['reliée à', 'votre *agenda.*']} />
        {pop > 0 && <div style={{ position: 'absolute', left: (w - PW) / 2, top: pt, width: PW, height: PH, perspective: 2600 }}>
          <div style={{ position: 'absolute', inset: 0, borderRadius: 64, overflow: 'hidden', background: back ? PAPER : NIGHT, transform: `translateY(${(1 - pop) * 900}px) rotate(${(1 - pop) * 8}deg) rotateY(${back ? (flip - 1) * 180 : flip * 180}deg) scale(${1 - Math.sin(flip * Math.PI) * 0.08})`, ...face }}>
            {!back ? <div style={{ padding: tall ? '46px 0 0' : '30px 0 0', color: '#F5F5F7' }}>
              <div style={{ padding: '0 56px', display: 'flex', alignItems: 'center', gap: 16, fontSize: 40, fontWeight: 600, letterSpacing: '-0.01em' }}><Img src={staticFile('logo-qwillio.png')} style={{ width: 56, height: 56, objectFit: 'contain' }} />Qwillio</div>
              <div style={{ padding: tall ? '34px 56px 0' : '18px 56px 0', fontSize: 40, letterSpacing: '-0.01em', color: '#A1A1A8', lineHeight: 1.2 }}>Prendre rendez-vous</div>
              <div style={{ padding: tall ? '0 56px 36px' : '0 56px 18px', fontSize: tall ? 88 : 72, fontWeight: 600, lineHeight: 1.12 }}>Salon Julie</div>
              <div style={{ marginLeft: 42 }}><Month t={99} at={0} cell={(PW - 84) / 7} row={((PW - 84) / 7) * (tall ? 0.96 : 0.72)} on={1} /></div>
            </div> : <div style={{ padding: tall ? '46px 50px' : '30px 46px', color: INK }}>
              <div style={{ fontSize: 40, letterSpacing: '-0.01em', color: '#58534C' }}>Votre agenda</div>
              <div style={{ fontSize: tall ? 78 : 66, fontWeight: 600, lineHeight: 1.16, marginBottom: tall ? 30 : 16 }}>Jeudi 18 février</div>
              {DAYBOOK.map(([hour, who, what], i) => { const me = i === 2, k = me ? inn : 1, H = tall ? 170 : 134; return (
                <div key={hour} style={{ position: 'relative', height: H, marginTop: 16, borderRadius: 36, background: me ? 'transparent' : '#ECECEB', border: me && k < 0.9 ? '4px dashed #CBCBC9' : undefined, boxSizing: 'border-box' }}>
                  {k > 0 && <div style={{ position: 'absolute', inset: me && k < 0.9 ? -4 : 0, borderRadius: 36, background: me ? C.deep : 'transparent', color: me ? '#fff' : INK, display: 'flex', alignItems: 'center', gap: 34, padding: '0 38px', transform: me ? `translateY(${(1 - k) * -420}px) scale(${1.25 - 0.25 * k}) rotate(${(1 - k) * -9}deg)` : undefined, opacity: Math.min(1, k * 2.4) }}>
                    <div style={{ fontSize: tall ? 58 : 50, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{hour}</div>
                    <div style={{ lineHeight: 1.16 }}><div style={{ fontSize: tall ? 56 : 48, fontWeight: 600 }}>{who}</div><div style={{ fontSize: 38, letterSpacing: '-0.01em', opacity: me ? 0.92 : 0.75 }}>{what}</div></div>
                  </div>}
                </div>); })}
            </div>}
          </div>
        </div>}
      </Flood>}

      {/* le réveil, vu par un oeil qui s'ouvre */}
      {t > SHUT && <AbsoluteFill style={{ background: '#000' }}>
        <AbsoluteFill style={{ clipPath: `path("M0 ${lid + bow} Q${w / 2} ${lid - bow} ${w} ${lid + bow} L${w} ${low - bow} Q${w / 2} ${low + bow} 0 ${low - bow} Z")`, background: awake ? '#000' : C.violet, visibility: eye < 0.02 ? 'hidden' : undefined }}>
          {awake && <AbsoluteFill style={{ filter: eye < 0.98 ? `blur(${(1 - eye) * 34}px)` : undefined }}>
            <Img src={staticFile('ios/wallpaper-iphone14-midnight.png')} style={{ position: 'absolute', width: '104%', height: '104%', left: '-2%', top: '-2%', objectFit: 'cover', filter: 'brightness(0.72)' }} />
            <div style={{ position: 'absolute', left: 0, right: 0, top: h * (tall ? 0.385 : 0.37), textAlign: 'center', color: '#fff', ...sf }}>
              <div style={{ fontSize: tall ? 60 : 50, fontWeight: 500 }}>samedi 13 février</div>
              <div style={{ fontSize: tall ? 290 : 210, fontWeight: 600, lineHeight: 1.04, letterSpacing: -8 }}>07:00</div>
            </div>
            <div style={{ position: 'absolute', left: (w - 373 * 2.7) / 2, top: h * (tall ? 0.63 : 0.67), width: 373, transformOrigin: '0 0', transform: `translateY(${(1 - go(t, WAKE + 0.38, 0.7)) * 120}px) scale(2.7)`, borderRadius: 23, background: '#F4F2F7' }}><Notification kind="qwillio" title="Rendez-vous pris" desc="Jade Peeters, jeudi à 17:30" time="23:14" /></div>
          </AbsoluteFill>}
        </AbsoluteFill>
        <Talk {...T} id="r5" b={DROP + 0.1} size={tall ? 138 : 112} y={top} color="#fff" tint={C.lift} lines={['Vous l’apprenez', 'au *réveil.*']} />
      </AbsoluteFill>}

      {/* le rideau du salon : il se ferme, l'agenda le rouvre */}
      {t > LIFT - 0.05 && <AbsoluteFill style={{ background: C.deep }}>
        <Talk {...T} id="fin-nuit" map={[5, 6, 7]} size={tall ? 156 : 128} y={half + (tall ? 120 : 62)} color="#fff" tint="#DCD2FF" lines={['Votre agenda,', '*jamais.*']} />
        <Brand t={t} at={say('fin-nuit', 7) + 0.62} w={w} y={h * (tall ? 0.76 : 0.79)} ink="#fff" size={tall ? 116 : 92} />
      </AbsoluteFill>}
      {t > DROP && <div style={{ position: 'absolute', left: 0, top: edge - h - 200, width: w, height: h + 200, background: IRON, overflow: 'hidden' }}>
        {Array.from({ length: Math.ceil((h + 200) / slat) }, (_, i) => <div key={i} style={{ position: 'absolute', left: 0, right: 0, bottom: 44 + i * slat, height: slat, boxSizing: 'border-box', borderTop: '4px solid #2B2B37', borderBottom: '5px solid #0B0B10' }} />)}
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 44, background: '#3A3A48' }} />
        <div style={{ position: 'absolute', left: w / 2 - 90, bottom: 12, width: 180, height: 20, borderRadius: 20, background: IRON }} />
      </div>}
      <Talk {...T} id="fin-nuit" map={[0, 1, 2, 3, 4]} size={tall ? 176 : 132} y={h * (tall ? 0.155 : 0.1)} color="#fff" tint={C.lift} lines={['Vous fermez', 'à *19* *h.*']} />
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
      <Noises list={NOISES} />
    </AbsoluteFill>
  );
}
/** Le drap au début, le rideau de fer à la fin : il claque quand il touche le sol (3,42 s dans le son). */
const NOISES: Noise[] = [{ id: 'drap', at: 0, to: OPEN + 0.2, v: 0.5, head: 1.7, fadeIn: 0.1, fadeOut: 0.3 }, { id: 'rideau', at: DROP, to: SLAM + 0.75, v: 0.42, head: 3.42 - (SLAM - DROP), fadeIn: 0.06, fadeOut: 0.35 }];
const SOUNDS: Sound[] = [['pop', JADE + 0.02, 0.4], ['swoosh', OPEN + 0.2, 0.45], ['pop', say('r2', 2) + 0.02, 0.6], ['confirm', PICK + 0.24, 0.5], ['swoosh', HANG + 0.2, 0.3], ['pop', BOOK, 0.9], ['swoosh', BOOK + 0.32, 0.35], ['pop', DAY, 0.9], ['swoosh', DAY + 0.36, 0.35], ['pop', HOUR, 0.9], ['swoosh', HOUR + 0.36, 0.35], ['pop', NAME, 0.9], ['confirm', DONE + 0.08, 0.8], ['swoosh', CARD + 0.12, 0.35], ['swoosh', FLIP + 0.3, 0.45], ['pop', say('r4', 8) + 0.1, 0.8], ['notif', PING, 0.55], ['swoosh', LIFT + 0.2, 0.4], ['confirm', say('fin-nuit', 7) + 0.7, 0.6]];
