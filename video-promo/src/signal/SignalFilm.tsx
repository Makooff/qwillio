import React from 'react';
import { AbsoluteFill, Audio, Img, interpolate, interpolateColors, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { J, MARK_HOLD, MARK_LEAD, MarkIn } from '../pub2/Pub2';
import { useOutfit } from '../lib';
import { Device, IncomingCall, LockScreen, Notification } from '../pub3/ios';
import speech from './speech.json';
import { Act, C, face, glide, go, Ground, GROUND, KeysCtx, leave, mix, organic, Move, type Key, type Pose, Say, settle, spring } from '../motion/kit';

/**
 * « Signal » : les mini-films de janvier 2027, montés sur la musique.
 * Tout est compté en TEMPS (116 bpm, un temps = 0,517 s) : chaque phrase, chaque
 * notification tombe sur un temps ou un demi-temps. Le fond est uni (blanc, noir ou
 * mauve) et des formes pleines le traversent ; dessus, un tableau pousse l'autre sous un flou
 * de mouvement, la caméra plonge dans l'interface, et le texte s'écrit au rythme de
 * la voix (src/motion/kit.tsx). La voix est découpée mot par mot (public/signal).
 * Deux films : `produit` (ce que fait Qwillio) et `affiliation`.
 */

export type SignalKind = 'produit' | 'affiliation';
export type SignalFormat = '9x16' | '4x5' | '16x9';
export const SIGNAL_FPS = 60;
export const SIGNAL_SIZE: Record<SignalFormat, { w: number; h: number }> = { '9x16': { w: 1080, h: 1920 }, '4x5': { w: 1080, h: 1350 }, '16x9': { w: 1920, h: 1080 } };
/** Un temps de la musique : music-minimal.mp3 (108 bpm) jouée à 116, `ffmpeg -af atempo=116/108`, sans changer la hauteur. */
const B = 60 / 116;
/** La fin commence là, en temps. */
const END: Record<SignalKind, number> = { produit: 40.1, affiliation: 40.2 };
export const SIGNAL_DURATION: Record<SignalKind, number> = { produit: 35.1, affiliation: 33.1 };
const WALL = 'ios/wallpaper-iphone14-midnight.png';
const ramp = go;
const sp = spring;
const moving: React.CSSProperties = { willChange: 'transform' };

/** La durée de l'accroche, en temps. Le film compte à partir de sa fin : l'accroche est en temps négatifs. */
const HOOK: Record<SignalKind, number> = { produit: 16, affiliation: 12 };
const hookFrames = (kind: SignalKind) => Math.round(HOOK[kind] * B * SIGNAL_FPS);
type FilmProps = { t: number; w: number; h: number; hook: number };

/** Les cotes d'un format : où vit l'image (`x`, `y`), où vit le texte (`ty`), un cadre de plan filmé. */
const layout = (w: number, h: number) => {
  const tall = h > 1500, wide = w > h;
  return { tall, wide, x: wide ? 1350 : 540, y: tall ? 1120 : wide ? 540 : 810, ty: tall ? 215 : 90, big: tall ? 146 : 122, card: { w: wide ? 860 : 880, h: tall ? 840 : wide ? 700 : 640 }, ui: tall ? 2.35 : wide ? 2 : 2.15 };
};
/** Le titre d'un tableau : en haut en vertical, à gauche et centré en hauteur en 16:9. */
function Head({ w, h, lines, wideLines, size, y, ...p }: Omit<React.ComponentProps<typeof Say>, 'size' | 'y'> & { w: number; h: number; wideLines?: string[]; size?: number; y?: number }) {
  const L = layout(w, h), ls = L.wide ? wideLines ?? lines : lines, s = size ?? L.big;
  return <Say {...p} lines={ls} size={s} y={L.wide ? h / 2 - (ls.length * s * 1.06) / 2 : y ?? L.ty} left={L.wide ? 110 : undefined} />;
}

/** Un morceau de voix : [prise, temps où il part, premier mot, mot où il s'arrête]. Sans mots, la prise entière. */
type Take = [string, number, number?, number?];
const said = (id: string) => (speech as unknown as Record<string, { duration: number; words: [string, number, number][] }>)[id];
const cut = (id: string, w?: number) => (w ? said(id).words[w][1] - 0.06 : 0);
const lasts = ([id, , a, z]: Take) => (z ? cut(id, z) : said(id).duration) - cut(id, a);
/** L'avance d'un mot sur la voix : le temps qu'il lui faut pour être lisible, donc on le lit quand on l'entend. */
const LEAD = 0.09;
/** L'instant où un mot est dit, en temps. */
const word = (id: string, i: number) => { const [, b, w0] = [...SPEECH.produit, ...SPEECH.affiliation].filter(([x, , a = 0]) => x === id && a <= i).pop()!; return b + (said(id).words[i][1] - cut(id, w0)) / B; };
/** Le texte à l'écran est la voix : chaque mot s'écrit à l'instant où il est dit. `map` : le rang, dans la prise, de chaque mot écrit, quand un nombre écrit en couvre plusieurs. */
function Talk({ id, from = 0, map, mid, ...p }: Omit<React.ComponentProps<typeof Head>, 'a' | 'every' | 'times'> & { id: string; from?: number; map?: number[]; mid?: boolean }) {
  const n = p.lines.join(' ').split(' ').length, at = Array.from({ length: n }, (_, i) => word(id, map?.[i] ?? from + i) * B), a = at[0] - LEAD;
  const props = { ...p, a, times: at.map((x) => x - at[0]) };
  if (!mid) return <Head {...props} />;
  return <Say {...props} lines={p.w > p.h ? p.wideLines ?? p.lines : p.lines} size={p.size!} y={p.y!} />;
}

/** Des plans filmés, en cartes : la caméra passe de l'une à l'autre, chacune pivote en passant. */
type Shot = { id: string; a: number; from: number; cut: number; x: number; zoom?: number; top?: boolean; gray?: boolean };
function Cards({ id, shots, end, t, w, h, hook, y }: { id: string; shots: Shot[]; end: number; t: number; w: number; h: number; hook: number; y?: number }) {
  const { fps } = useVideoConfig();
  const L = layout(w, h), V = L.wide, step = (V ? L.card.h : L.card.w) + 120, EARLY = 0.55;
  const cam = (u: number) => shots.slice(1).reduce((p, s) => p + go(u, (s.a - 0.5) * B, 1.05 * B, glide), 0);
  return (
    <>
      {shots.map((s, i) => {
        const start = hook + Math.round((s.a - EARLY) * B * fps), stop = hook + Math.round(((shots[i + 1]?.a ?? end) + 0.6) * B * fps);
        const d = i - cam(t), u = t - s.a * B;
        return (
          <Sequence key={s.id} from={start} durationInFrames={stop - start} layout="none">
            <Move id={`${id}${i}`} t={t} size={w} pose={(v) => ({ x: V ? 0 : (i - cam(v)) * step, y: (V ? (i - cam(v)) * step : 0) + 9 * Math.sin(v * 1.6 + i) })} css={`perspective(1700px) rotateY(${(V ? 0 : -d * 38) + 3 * Math.sin(t * 1.3)}deg) rotateX(${(V ? d * 34 : 0) + 2.2 * Math.sin(t * 1.1 + 1)}deg)`} style={{ left: L.x - L.card.w / 2, top: (y ?? L.y) - L.card.h / 2, width: L.card.w, height: L.card.h }}>
              <div style={{ width: '100%', height: '100%', borderRadius: 64, overflow: 'hidden', boxShadow: '0 60px 120px -30px rgba(0,0,0,0.65)' }}>
                <OffthreadVideo muted src={staticFile(`media/hd-${s.id}-60.mp4`)} startFrom={Math.max(0, Math.round((s.from - s.cut - EARLY * B) * fps))} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${s.x}% ${s.top ? 0 : 50}%`, transformOrigin: s.top ? '50% 0%' : '50% 50%', filter: s.gray ? 'grayscale(1)' : undefined, transform: `translate${V ? 'Y' : 'X'}(${-d * 90}px) scale(${(s.zoom ?? 1.12) + u * 0.06})`, ...moving }} />
              </div>
            </Move>
          </Sequence>
        );
      })}
    </>
  );
}

/** Une notification qui s'empile : elle ouvre sa place et pousse les autres. */
function Stacked({ t, b, children, gap = 0 }: { t: number; b: number; children: React.ReactNode; gap?: number }) {
  const s = t - b * B + 0.05, k = sp(s, 12, 0.78);
  return (
    <div style={{ display: 'grid', gridTemplateRows: `${Math.min(1, k)}fr` }}>
      <div style={{ minHeight: 0, paddingTop: gap * k, opacity: Math.min(1, k * 1.8), transformOrigin: '50% 100%', transform: `translateY(${(1 - k) * 90}px) scale(${0.8 + 0.2 * k})`, ...moving }}>{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ le film produit */

const OUTCOMES: [number, string, string, string, string][] = [
  [14, 'Une urgence,', 'Plomberie Dubois', 'Urgence transférée', 'Fuite sous l’évier · passée à Marc'],
  [16, 'un rendez-vous,', 'Cabinet Lemaire', 'Rendez-vous pris', 'Lun. 4 janv. · 9:30 · SMS envoyé'],
  [18, 'un message,', 'Fiduciaire Martin', 'Message pour Marie', 'TVA · rappeler après 17 h'],
  [20, 'un devis.', 'Garage Renard', 'Demande de devis', 'Pneus hiver · Golf'],
];
/** Quand la voix nomme chacune, en temps : avec la notification. */
const MENU = OUTCOMES.map(([b]) => b);
/** Les mains prises : trois métiers. */
const HANDS: Shot[] = [
  { id: '42467', a: 3, from: 4.6, cut: 4, x: 40 },
  { id: '4716', a: 4.8, from: 2.2, cut: 1.7, x: 30 },
  { id: '43233', a: 6.35, from: 4.2, cut: 3.7, x: 66, zoom: 1.3, top: true },
];
const RIVAL: Shot[] = [{ id: '4672', a: -8.7, from: 8, cut: 7.5, x: 56, gray: true }];
const SLOTS = ['9:00', '9:30', '10:00', '10:30', '11:00', '11:30'];
const KEYS: Record<SignalKind, Key[]> = {
  produit: [[-16, 'light'], [-10.25, 'red'], [-8.7, 'dark'], [-5, 'brand'], [0.2, 'light'], [2.9, 'light'], [7.95, 'dark'], [22, 'brand'], [24.5, 'light'], [27, 'dark'], [30, 'light'], [33.75, 'brand']],
  affiliation: [[-12, 'brand'], [-6.25, 'dark'], [0, 'light'], [8, 'light', 'rest'], [17, 'light', 'rest'], [23, 'brand'], [27, 'dark']],
};

/** Ce qu'elle règle : la liste entière en gris, un point va se poser sur ce que la voix dit. */
function Menu({ t, left, top, size, mid }: { t: number; left: number; top: number; size: number; mid?: boolean }) {
  const { ink, wait } = GROUND.dark, H = size * 1.14, on = (i: number, u = t) => go(u, MENU[i] * B - 0.05, 0.3) * (i < 3 ? 1 - go(u, MENU[i + 1] * B - 0.05, 0.3) : 1);
  const at = MENU.slice(1).reduce((v, b) => v + go(t, b * B - 0.15, 0.42, glide), 0), seen = spring(t - MENU[0] * B, 12, 0.6);
  return (
    <div style={{ position: 'absolute', left, top: mid ? top - H * 2 : top, ...face, fontSize: size, lineHeight: `${H}px`, fontWeight: 600, whiteSpace: 'nowrap' }}>
      <svg width="80" height="80" viewBox="-40 -40 80 80" style={{ position: 'absolute', left: -96, top: H / 2 - 38, overflow: 'visible', transform: `translateY(${at * H}px) scale(${seen}, ${seen * (1 + 0.9 * Math.abs(Math.sin(Math.PI * (at % 1))))})` }}><path d={organic(0, 0, 25, t * 3)} fill={C.indigo} /></svg>
      {OUTCOMES.map(([, word], i) => { const k = go(t, (13.75 + i * 0.1) * B, 0.5), l = on(i); return <div key={word} style={{ opacity: k, transform: `translate(${l * size * 0.16}px, ${(1 - k) * size * 0.6}px)`, color: interpolateColors(l, [0, 1], [wait, ink]) }}>{word}</div>; })}
    </div>
  );
}

/** Une notification posée sur un fond uni : opaque, avec son ombre. */
const Solid = ({ children }: { children: React.ReactNode }) => <div style={{ borderRadius: 24, background: '#F4F4F6', boxShadow: '0 14px 30px -10px rgba(30,20,60,0.32), 0 0 0 0.5px rgba(30,20,60,0.12)' }}>{children}</div>;

function Produit({ t, w, h, hook }: FilmProps) {
  const n = t / B, L = layout(w, h), { tall, wide } = L, S = { t, w, h }, T = { t, w, h };
  const float = (p: number, amp = 9) => amp * Math.sin(t * 1.7 + p);
  /* L'iPhone est filmé : à chaque résultat, la caméra revient sur la dernière notification, d'un autre angle. [temps, zoom, point visé, angles] */
  const BASE = 2.4, ux = L.ui, all = tall ? 1.5 : wide ? 1.08 : 1.03;
  const SHOTS: [number, number, number, number, number, number][] = [[9, all, 439, -16, 8, 0], [14, ux, 700, 15, 7, -2], [16, ux * 0.97, 672, -15, 6, 2], [18, ux, 640, 13, -6, -1.5], [20, ux * 0.94, 600, -11, 5, 1.5], [21.35, ux * 0.86, 565, 0, 0, 0]];
  const cam = (u: number, i: number) => SHOTS.slice(1).reduce((v, s, k) => v + (s[i] - SHOTS[k][i]) * go(u, (s[0] - 0.45) * B, 1.15 * B, glide), SHOTS[0][i]);
  const phone = (u: number): Pose => {
    const s = cam(u, 1) * (1 + 0.012 * (u - 9 * B)), up = 1 - spring(u - 8.0 * B, 7, 0.9);
    return { x: L.x - 209.5 * s, y: L.y - cam(u, 2) * s + up * h * 0.95 + 8 * Math.sin(u * 1.7), s: s / BASE };
  };
  const island = L.y - (439 - 55) * all;
  // la pastille de l'appel : elle naît du mot « rembobine », descend sous les cartes, puis file dans l'encoche
  const low = tall ? 1640 : wide ? 905 : 1185;
  const pill = (u: number): Pose => {
    const m = u / B, down = go(u, 2.35 * B, 1.1 * B, glide), dock = go(u, 7.75 * B, 1.25 * B, glide);
    return { x: mix(mix(w / 2, L.x, down), L.x, dock), y: mix(mix(h * (tall ? 0.52 : 0.56), low, down) + 8 * Math.sin(u * 2.1), island, dock), s: mix(mix(ux, ux * 0.94, down), (125 / 373) * all, dock) * (0.35 + 0.65 * spring(u - 0.05, 12, 0.62)), o: Math.min(1, spring(u - 0.05, 14) * 1.6) * (1 - go(u, 9.5 * B, 0.3)) * (m > 0 ? 1 : 0) };
  };
  const ring = Math.sin(t * 58) * Math.pow(Math.max(0, Math.sin(((n % 1) / 0.72) * Math.PI)) * (n % 1 < 0.72 ? 1 : 0), 0.6) * (n < 7.9 ? 1 : 0);
  const m = n + 16, call = Math.sin(t * 58) * Math.pow(Math.max(0, Math.sin(((m % 1) / 0.72) * Math.PI)) * (m % 1 < 0.72 ? 1 : 0), 0.6);
  const picked = sp(t - 25.85 * B, 15, 0.6);
  const together = (u: number) => go(u, 33 * B, 0.9 * B, glide);
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      {/* l'accroche : le téléphone sonne en gros plan, la caméra recule, l'appel devient un appel manqué. */}
      <Act {...S} id="a1" a={-16 * B} b={-8.7 * B} enter="none" exit="in" origin={`${(L.x / w) * 100}% ${tall ? 66 : wide ? 50 : 70}%`}>
        <Talk {...T} id="p1" b={-11.35 * B} size={tall ? 146 : wide ? 124 : 84} y={h * (tall ? 0.13 : 0.12)} lines={tall ? ['Un client', 'vous appelle', 'pour *prendre*', '*rendez-vous.*'] : ['Un client vous appelle', 'pour *prendre* *rendez-vous.*']} wideLines={['Un client', 'vous appelle', 'pour *prendre*', '*rendez-vous.*']} />
        <Talk {...T} id="p2" size={tall ? 138 : 122} y={h * (tall ? 0.2 : 0.12)} lines={['Vous ne pouvez', '*pas* *décrocher,*']} />
        <Move id="hc" {...T} size={w} pose={(u) => { const k = 1 - Math.exp(-4.4 * (u + 16 * B)), q = go(u, -10.35 * B, 0.2, leave); return { x: L.x - 186.5, y: mix(h * 0.5, h * (tall ? 0.66 : wide ? 0.5 : 0.7), k) - 40 + 9 * Math.sin(u * 1.7), s: mix(ux * 1.6, ux, k) * (1 - 0.3 * q), o: 1 - q }; }} css={`rotate(${call * 0.9}deg) translateX(${call * 1.6}px)`} style={{ width: 373, left: 0, top: 0 }}><div style={{ borderRadius: 100, boxShadow: '0 24px 40px -8px rgba(0,0,0,0.45)' }}><IncomingCall name="Anne Peeters" initials="AP" /></div></Move>
        <Move id="hk" {...T} size={w} pose={(u) => { const k = spring(u + 10.15 * B, 14, 0.66); return { x: L.x - 186.5, y: h * (tall ? 0.66 : wide ? 0.5 : 0.7) - 40 + 9 * Math.sin(u * 1.7), s: ux * (0.6 + 0.4 * k), o: Math.min(1, k * 1.6) }; }} css={`perspective(900px) rotateY(${7 * Math.sin(t * 1.2 + 1)}deg) rotateX(${6 * Math.sin(t * 1.5)}deg)`} style={{ width: 373, left: 0, top: 0 }}><Solid><Notification kind="phone" title="Anne Peeters" desc="Appel manqué" time="maintenant" /></Solid></Move>
      </Act>
      <Act {...S} id="a2" a={-8.7 * B} b={-5 * B} enter="in" exit="right">
        <Cards id="rv" shots={RIVAL} end={-5} {...T} hook={hook} y={tall ? 1160 : undefined} />
        <Talk {...T} id="p2" from={5} lines={['alors il appelle', 'votre *concurrent.*']} wideLines={['alors il', 'appelle votre', '*concurrent.*']} size={tall ? 122 : wide ? 124 : 108} />
      </Act>
      {/* tout ce qu'on vient de voir repasse à l'envers derrière le mot */}
      <Act {...S} id="a3" a={-5 * B} b={0.25 * B} enter="right" exit="out">
        {Array.from({ length: 9 }, (_, i) => (
          <Move key={i} id={`rw${i}`} {...T} size={w} pose={(u) => { const v = u + 5 * B, span = w + 1900; return { x: ((((i % 3) * 260 + Math.floor(i / 3) * (span / 3) + 2300 * v) % span) + span) % span - 1100, y: h * [0.06, w > h ? 0.78 : 0.7, 0.86][i % 3] + (i % 2) * 50, s: ux * 0.9, o: 0.34 }; }} style={{ width: 373, left: 0, top: 0 }}><Solid><Notification kind="phone" title="Anne Peeters" desc="Appel manqué" time="maintenant" /></Solid></Move>
        ))}
        <svg width="190" height="123" viewBox="0 0 34 22" style={{ position: 'absolute', left: w / 2 - 95, top: h * 0.3, overflow: 'visible' }}>
          {[0, 1].map((i) => <path key={i} fill="#fff" d={i ? 'M33 1v20L18 11z' : 'M16 1v20L1 11z'} style={{ transform: `translateX(${-3 * (0.5 + 0.5 * Math.sin(t * 13 + i * 0.9))}px)` }} />)}
        </svg>
        <Talk {...T} id="p3" mid size={wide ? 130 : tall ? 132 : 112} y={h * 0.3 + 170} lines={['On *rembobine,*', 'cette fois', 'avec *Qwillio.*']} wideLines={['On *rembobine,*', 'cette fois avec *Qwillio.*']} />
      </Act>

      {/* il sonne, et vous avez les mains prises */}
      <Talk {...T} id="p4" mid b={2.95 * B} size={tall ? 146 : 124} y={h * (tall ? 0.22 : 0.16)} lines={['Le *même* *client*', 'appelle,']} />
      <Act {...S} id="a5" a={2.9 * B} b={8.5 * B} enter="left" exit="up">
        <Cards id="hd" shots={HANDS} end={9} {...T} hook={hook} y={tall ? 1140 : wide ? 480 : 740} />
        <Talk {...T} id="p4" from={4} b={6.25 * B} size={tall ? 124 : wide ? 108 : 98} y={tall ? 180 : 60} lines={['et vous avez', 'toujours', 'les *mains* *prises.*']} />
        <Talk {...T} id="p5" size={tall ? 124 : wide ? 108 : 98} y={tall ? 310 : 165} lines={['Mais *cette* *fois,*']} />
      </Act>

      {/* elle répond : la caméra va de notification en notification */}
      {n > 7.8 && n < 22.2 && (
        <Act {...S} id="a6" a={7.8 * B} b={22 * B} enter="none" exit="in" push={0} origin={`${(L.x / w) * 100}% ${(L.y / h) * 100}%`}>
          <div style={{ position: 'absolute', inset: 0, ...(wide ? {} : { maskImage: `linear-gradient(transparent ${L.ty + 330 - 90 * mix(1, 0, go(t, 13.2 * B, 0.5)) - 700 * (1 - go(t, 13.2 * B, 0.5))}px, #000 ${L.ty + 390 - 700 * (1 - go(t, 13.2 * B, 0.5))}px)` }) }}>
          <Move id="ph" {...T} size={900} pose={phone} origin="0 0" style={{ left: 0, top: 0, width: 419 * BASE }}>
            <div style={{ transformOrigin: `50% ${cam(t, 2) * BASE}px`, transform: `perspective(2800px) rotateX(${cam(t, 4) + 2 * Math.sin(t * 1.1)}deg) rotateY(${cam(t, 3) + 2.5 * Math.sin(t * 1.3)}deg) rotateZ(${cam(t, 5)}deg)` }}>
              <Device scale={BASE}>
                <LockScreen time="10:42" date="lundi 4 janvier" wallpaper={WALL}>
                  {OUTCOMES.filter(([b]) => n >= b - 0.1).map(([b, , biz, title, desc], i, on) => (
                    <Stacked key={title} t={t} b={b}><Notification kind="qwillio" top={biz} title={title} desc={desc} time={i === on.length - 1 ? 'maintenant' : `il y a ${(on.length - 1 - i) * 4} min`} /></Stacked>
                  ))}
                </LockScreen>
              </Device>
            </div>
          </Move>
          </div>
          <Talk {...T} id="p5" from={3} b={13.7 * B} lines={['*Qwillio* *décroche*', 'et lui répond', 'à votre place.']} size={tall ? 100 : wide ? 98 : 88} y={tall ? 112 : 34} />
          <Menu t={t} left={wide ? 170 : 215} top={wide ? h / 2 : tall ? 130 : 44} mid={wide} size={wide ? 104 : tall ? 92 : 76} />
        </Act>
      )}
      {n > -0.1 && n < 10.4 && <Move id="pl" {...T} size={373} pose={(u) => { const p = pill(u); return { ...p, x: p.x! - 186.5, y: p.y! - 35 }; }} css={`rotate(${ring * 0.9}deg) translateX(${ring * 1.6}px)`} style={{ left: 0, top: 0, width: 373, zIndex: 2 }}><div style={{ borderRadius: 100, boxShadow: '0 0 0 1px rgba(255,255,255,0.18), 0 24px 40px -8px rgba(0,0,0,0.55)' }}><IncomingCall name="Anne Peeters" initials="AP" /></div></Move>}

      {/* trois canaux : l'appel, l'agenda, la discussion */}
      <Act {...S} id="a7" a={22 * B} b={24.5 * B} enter="in" exit="left">
        <Talk {...T} id="p7" size={wide ? 118 : tall ? 150 : 132} y={h * (tall ? 0.29 : 0.24)} lines={['Au *téléphone,*']} />
        <div style={{ position: 'absolute', left: L.x - 460, width: 920, top: (wide ? h / 2 : h * 0.55) - 130, height: 260, borderRadius: 130, background: 'rgba(10,6,30,0.82)', boxShadow: '0 60px 110px -30px rgba(20,5,80,0.7), inset 0 0 0 1px rgba(255,255,255,0.14)', display: 'flex', alignItems: 'center', gap: 34, padding: '0 54px', boxSizing: 'border-box', transform: `perspective(1500px) rotateY(${mix(26, -5, go(t, 21.9 * B, 1.1)) + float(0, 3)}deg) rotateX(${float(1, 4)}deg)` }}>
          <div style={{ width: 132, height: 132, borderRadius: 999, background: 'linear-gradient(180deg,#A5AAB5,#858A95)', display: 'grid', placeItems: 'center', color: '#fff', fontSize: 52, fontWeight: 600, flex: 'none', ...face }}>AP</div>
          <div style={{ flex: 1, height: 170, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            {Array.from({ length: 22 }, (_, i) => <div key={i} style={{ width: 11, height: 160, borderRadius: 16, background: i % 5 === 2 ? C.violet : '#fff', transform: `scaleY(${(0.1 + 0.9 * Math.abs(Math.sin(t * 6.2 + i * 0.55) * Math.sin(t * 3.7 + i * 0.31)) * Math.sin(((i + 1) / 23) * Math.PI)) * sp(t - 22 * B - i * 0.014, 9)})` }} />)}
          </div>
          <div style={{ color: '#fff', fontSize: 50, fontWeight: 500, fontVariantNumeric: 'tabular-nums', ...face }}>0:0{Math.min(9, Math.max(0, 3 + Math.floor((t - 22 * B) * 1.6)))}</div>
        </div>
      </Act>
      <Act {...S} id="a8" a={24.5 * B} b={27 * B} enter="left" exit="in" origin={`${(L.x / w) * 100}% ${wide ? 47 : tall ? 53 : 55}%`}>
        <Talk {...T} id="p7" from={2} size={wide ? 140 : tall ? 168 : 140} y={h * (tall ? 0.17 : 0.09)} lines={['en *ligne,*']} />
        <Move id="ag" {...T} size={900} pose={(u) => { const k = go(u, 25.6 * B, 0.95, glide); return { x: L.x - 460, y: (wide ? h / 2 : h * (tall ? 0.56 : 0.58)) - 330 + k * 60, s: 1 + 0.13 * k }; }} css={`perspective(1700px) rotateX(${mix(24, 5, go(t, 24.4 * B, 1.2)) + float(0, 2)}deg) rotateY(${mix(-22, 5, go(t, 24.4 * B, 1.4)) + float(2, 3)}deg)`} style={{ left: 0, top: 0, width: 920 }}>
          <div style={{ borderRadius: 60, background: '#fff', padding: '54px 50px 58px', boxShadow: '0 70px 130px -40px rgba(80,40,200,0.45), 0 0 0 1px rgba(80,40,200,0.08)', ...face, color: C.ink }}>
            <div style={{ fontSize: 52, fontWeight: 600 }}>Lundi 4 janvier</div>
            <div style={{ fontSize: 34, color: C.body, margin: '8px 0 40px' }}>Cabinet Lemaire</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24 }}>
              {SLOTS.map((s, i) => {
                const k = sp(t - 24.55 * B - i * 0.055, 11, 0.74), on = i === 1 ? picked : 0;
                return (
                  <div key={s} style={{ position: 'relative', overflow: 'hidden', height: 128, display: 'grid', placeItems: 'center', borderRadius: 999, background: '#ECE8F8', color: on > 0.5 ? '#fff' : C.ink, fontSize: 48, fontWeight: 500, opacity: Math.min(1, k * 1.5) * (i === 1 ? 1 : 1 - 0.55 * Math.min(1, picked)), transform: `translateY(${(1 - k) * 90}px) scale(${(0.7 + 0.3 * k) * (1 + 0.1 * on)})` }}>
                    <div style={{ position: 'absolute', left: '50%', top: '50%', width: 340, height: 340, margin: -170, borderRadius: 999, background: C.deep, transform: `scale(${Math.min(1, on)})` }} />
                    <span style={{ position: 'relative' }}>{s}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </Move>
      </Act>
      <Act {...S} id="a9" a={27 * B} b={30 * B} enter="in" exit="up">
        <Talk {...T} id="p7" from={4} size={wide ? 124 : tall ? 150 : 130} y={h * (tall ? 0.22 : 0.14)} lines={['ou par *écrit.*']} />
        <div style={{ position: 'absolute', left: L.x - 450, width: 900, top: wide ? h / 2 - 190 : h * (tall ? 0.46 : 0.47), display: 'flex', flexDirection: 'column', gap: 30, ...face, letterSpacing: 0, fontSize: wide ? 56 : 64, fontWeight: 500, transform: `perspective(1600px) rotateY(${mix(-20, 5, go(t, 26.9 * B, 1.5)) + float(0, 3)}deg) rotateX(${float(1, 4)}deg) translateY(${-60 * go(t, 28.2 * B, 0.6, glide)}px)` }}>
          {([['Vous êtes ouverts samedi ?', 27.1, false], ['Oui, de 9 h à 18 h.', 28.4, true]] as [string, number, boolean][]).map(([s, b, her]) => {
            const k = sp(t - (b + (her ? -0.7 : 0)) * B, 11, 0.7), said = t - b * B;
            return (
              <div key={s} style={{ alignSelf: her ? 'flex-end' : 'flex-start', padding: '36px 50px', borderRadius: 60, borderBottomRightRadius: her ? 16 : 60, borderBottomLeftRadius: her ? 60 : 16, background: her ? C.deep : 'rgba(255,255,255,0.13)', boxShadow: her ? '0 40px 90px -20px rgba(115,73,254,0.8)' : 'inset 0 0 0 1px rgba(255,255,255,0.14)', color: '#fff', opacity: Math.min(1, k * 1.8), transformOrigin: her ? '100% 100%' : '0 100%', transform: `translateY(${(1 - k) * 90}px) scale(${0.6 + 0.4 * k})` }}>
                {her && said < 0 ? <span style={{ display: 'inline-flex', gap: 14, height: 66, alignItems: 'center' }}>{[0, 1, 2].map((i) => <i key={i} style={{ width: 20, height: 20, borderRadius: 99, background: '#fff', opacity: 0.55 + 0.45 * Math.sin(t * 11 - i * 0.9), transform: `translateY(${-8 * Math.sin(t * 11 - i * 0.9)}px)` }} />)}</span>
                  : s.split(' ').map((x, i) => { const q = go(said, i * 0.05, 0.35); return <span key={i} style={{ display: 'inline-block', whiteSpace: 'pre', opacity: q, filter: q < 1 ? `blur(${(1 - q) * 9}px)` : undefined, transform: `translateY(${(1 - q) * 22}px)` }}>{x} </span>; })}
              </div>
            );
          })}
        </div>
      </Act>
      {/* tout converge : les quatre résultats se referment sur le mot */}
      <Act {...S} id="a10" a={29.9 * B} b={34 * B} enter="up" exit="none" push={0}>
        {OUTCOMES.map(([, , biz, title, desc], i) => {
          const px = wide ? [0.02, 0.62, 0.06, 0.6][i] * w : [-120, 330, -40, 260][i], py = h * (tall ? [0.1, 0.24, 0.68, 0.82] : wide ? [0.1, 0.14, 0.72, 0.78] : [0.07, 0.21, 0.67, 0.81])[i], s = tall ? 1.95 : 1.65;
          return <Move key={biz} id={`cv${i}`} {...T} size={700} pose={(u) => { const k = spring(u - (29.9 + i * 0.16) * B, 8, 0.72), q = together(u); return { x: mix(mix(px + (i % 2 ? 900 : -900), px, k) + 14 * Math.sin(u * 1.5 + i), w / 2 - 186, q), y: mix(py + 12 * Math.sin(u * 1.8 + i * 2), h * 0.48, q), s: s * mix(1, 0.12, q), o: 1 - go(u, 33.85 * B, 0.08) }; }} origin="0 0" css={`rotate(${(i % 2 ? 4 : -4) + float(i, 1.5)}deg)`} style={{ left: 0, top: 0, width: 373 }}><Solid><Notification kind="qwillio" top={biz} title={title} desc={desc} time="maintenant" /></Solid></Move>;
        })}
        <Talk {...T} id="p8" mid b={33.8 * B} size={wide ? 128 : tall ? 132 : 112} y={h * (tall ? 0.4 : wide ? 0.38 : 0.35)} lines={['Et vous,', 'vous travaillez', '*tranquille.*']} wideLines={['Et vous, vous travaillez', '*tranquille.*']} />
      </Act>
      <Act {...S} id="a11" a={33.75 * B} b={40.4 * B} enter="in" exit="none" push={0.03}>
        <Talk {...T} id="p8" from={5} b={40 * B} mid size={wide ? 140 : tall ? 124 : 116} y={h * (tall ? 0.38 : 0.35)} lines={['Plus aucun client', 'ne reste', '*sans* *réponse.*']} wideLines={['Plus aucun client', 'ne reste *sans* *réponse.*']} />
      </Act>
      <Outro t={t} w={w} h={h} at={END.produit * B} voice="p9" slogan={['Essayez gratuitement', 'pendant *7* *jours.*']} url="qwillio.com" />
    </AbsoluteFill>
  );
}

/* ------------------------------------------------------------------ le film affiliation */

const MISSED: [number, string, string][] = [[3.45, 'Anne Peeters', 'il y a 6 min'], [4.25, 'Karim Benali', 'il y a 4 min'], [5.05, 'Sofie Janssens', 'maintenant']];
const BUSY: Shot[] = [
  { id: '42467', a: 0, from: 4.6, cut: 4, x: 40 },
  { id: '4716', a: 2.6, from: 2.2, cut: 1.7, x: 30 },
  { id: '43233', a: 5.3, from: 3.9, cut: 3.7, x: 66, zoom: 1.3, top: true },
];
const SHOPS = ['Boulangerie Leroy', 'Garage Renard', 'Cabinet Lemaire'];

/**
 * Un compteur roule comme un tableau d'affichage et ralentit en arrivant : un pop
 * par cran, une bulle sur la valeur finale. L'image et le son lisent `TICKS`
 * (en images, à 60 par seconde).
 */
type Count = { at: number };
const COUNT: Record<'part' | 'total', Count> = { part: { at: 18.2 }, total: { at: 33.2 } };
const TICKS = [0, 3, 6, 9, 12, 15, 19, 23, 27, 32, 37, 43, 50];
const COUNT_FRAMES = TICKS[TICKS.length - 1];
const countStart = (c: Count) => Math.round(c.at * B * SIGNAL_FPS);
const counted = (t: number, c: Count) => interpolate(t * SIGNAL_FPS - countStart(c), TICKS, TICKS.map((_, i) => i / (TICKS.length - 1)), { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
/** Les chiffres roulent, chacun dans sa colonne ; le reste du texte ne bouge pas. */
function Roll({ text, p, size }: { text: string; p: number; size: number }) {
  const digits = text.split('').filter((c) => /\d/.test(c)).length, H = 1.16;
  let i = -1;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', height: `${H}em`, fontSize: size, lineHeight: H, fontVariantNumeric: 'tabular-nums', WebkitMaskImage: p < 1 ? 'linear-gradient(transparent 4%, #000 22%, #000 78%, transparent 96%)' : undefined }}>
      {text.split('').map((c, x) => {
        if (!/\d/.test(c)) return <span key={x} style={{ whiteSpace: 'pre' }}>{c}</span>;
        i += 1;
        const to = +c + (i === 0 ? 0 : 10), at = to * Math.min(1, p * (1 + (digits - 1 - i) * 0.07));
        return (
          <span key={x} style={{ position: 'relative', display: 'inline-block', overflow: 'hidden', height: `${H}em` }}>
            <span style={{ visibility: 'hidden' }}>{c}</span>
            {[Math.floor(at), Math.floor(at) + 1].map((d) => <span key={d} style={{ position: 'absolute', left: 0, right: 0, top: 0, textAlign: 'center', transform: `translateY(${(d - at) * H}em)`, ...moving }}>{d % 10}</span>)}
          </span>
        );
      })}
    </span>
  );
}

function Affiliation({ t, w, h, hook }: FilmProps) {
  const n = t / B, L = layout(w, h), { tall, wide } = L, S = { t, w, h }, T = S;
  const float = (p: number, amp = 9) => amp * Math.sin(t * 1.7 + p);
  const D = tall ? 800 : 640, cx = L.x, cy = tall ? h * 0.42 : wide ? h / 2 : 500;
  /* le calcul : une fiche en relief, la caméra descend ligne après ligne puis se cale sur le total */
  const rows: [number, string, string][] = [[28.25, 'Commerces recommandés', '× 3'], [29.9, 'Forfait Starter', '249,00 €'], [31.2, 'Votre part', '30 %']];
  const CW = 940, rh = tall ? 178 : 140, sum = tall ? 196 : 176, CH = 70 + rh * 3 + 70 + sum * 1.16 + 50;
  const VIEW: [number, number, number, number][] = [[28.25, rh * 0.9, 24, -14], [29.9, rh * 1.7, 12, 12], [31.2, rh * 2.5, -9, 8], [32.7, CH * 0.62, 9, -4], [35, CH * 0.5, 0, 0]];
  const view = (u: number, i: number) => VIEW.slice(1).reduce((v, s, k) => v + (s[i] - VIEW[k][i]) * go(u, (s[0] - 0.55) * B, 1.2 * B, glide), VIEW[0][i]);
  const landed = sp(t - (countStart(COUNT.total) + COUNT_FRAMES) / SIGNAL_FPS, 9, 0.5);
  const zoom = (u: number) => (tall ? 1.02 : wide ? 0.86 : 0.8) * (1 - 0.1 * go(u, 32.6 * B, 0.8, glide)) * (1 + 0.006 * (u - 27 * B));
  const cY = wide ? h / 2 : h * (tall ? 0.6 : 0.62), cX = wide ? 1360 : w / 2;
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      {/* l'accroche : le montant d'abord, la condition juste après. Le calcul est montré plus loin. */}
      <Act {...S} id="b1" a={-12 * B} b={-6.25 * B} enter="none" exit="in" origin={`50% ${tall ? 44 : 46}%`}>
        <Talk {...T} id="a1" mid size={tall ? 112 : 104} y={h * (tall ? 0.2 : 0.12)} lines={['Vous pouvez gagner']} />
        <Move id="hk" {...T} size={w} pose={(u) => { const k = 1 - Math.exp(-4.4 * (u + 12 * B)), q = spring(u - (-11.7 * B + said('a1').words[3][1]), 12, 0.45); return { y: h * (tall ? 0.33 : 0.3) + 8 * Math.sin(u * 1.7), s: mix(1.3, 1, k) * (0.94 + 0.06 * q) }; }} style={{ left: 0, right: 0, top: 0, textAlign: 'center' }}><div style={{ ...face, color: '#fff', letterSpacing: '-0.05em', fontSize: tall ? 400 : 360, lineHeight: 1, fontWeight: 600, whiteSpace: 'nowrap' }}>224&nbsp;€</div></Move>
        <Talk {...T} id="a1" from={7} mid size={tall ? 132 : 112} y={h * (tall ? 0.33 : 0.3) + (tall ? 440 : 390)} lines={['par *mois,*']} />
      </Act>
      <Act {...S} id="b2" a={-6.25 * B} b={0} enter="in" exit="left">
        <Talk {...T} id="a1" from={9} size={tall ? 112 : wide ? 90 : 104} y={h * (tall ? 0.16 : 0.09)} lines={['en recommandant', '*Qwillio*', 'à *trois* *commerces.*']} />
        <div style={{ position: 'absolute', left: L.x - 430, width: 860, top: h * (tall ? 0.46 : wide ? 0.24 : 0.5), display: 'flex', flexDirection: 'column', gap: tall ? 34 : 26, ...face, letterSpacing: 0, fontSize: tall ? 60 : 54, fontWeight: 500, color: '#fff', transform: `perspective(1500px) rotateY(${mix(wide ? -30 : 26, wide ? -8 : 8, go(t, -6.25 * B, 1.8)) + float(0, 3)}deg) rotateX(${8 + float(1, 3)}deg)` }}>
          {SHOPS.map((s, i) => {
            const k = sp(t - (-3.75 + i * 0.42) * B, 10, 0.68), ok = sp(t - (-3.4 + i * 0.42) * B, 14, 0.55);
            return <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 32, padding: tall ? '40px 46px' : '30px 40px', borderRadius: 54, background: '#1C1C20', boxShadow: '0 50px 90px -30px rgba(0,0,0,0.7)', opacity: Math.min(1, k * 1.6), transform: `translate(${(i % 2 || wide ? 1 : -1) * (1 - k) * 560}px, ${(1 - k) * 160 + float(i * 1.1, 7)}px)`, ...moving }}>
              <span style={{ width: 66, height: 66, borderRadius: 99, background: [C.indigo, C.violet, C.lift][i], flex: 'none' }} /><span style={{ flex: 1, whiteSpace: 'nowrap' }}>{s}</span>
              <svg width="62" height="62" viewBox="0 0 24 24" style={{ transform: `scale(${ok})` }}><circle cx="12" cy="12" r="12" fill={C.green} /><path d="M6.8 12.4l3.4 3.4 7-7.4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - Math.min(1, ok)} /></svg>
            </div>;
          })}
        </div>
      </Act>

      <Act {...S} id="b3" a={0} b={8 * B} enter="left" exit="up">
        <Cards id="bz" shots={BUSY} end={8} {...T} hook={hook} y={tall ? 1040 : wide ? 440 : 720} />
        <div style={{ position: 'absolute', left: L.x - 373 / 2, width: 373, bottom: (tall ? 190 : wide ? 60 : 70) + float(0, 8), transformOrigin: '50% 100%', transform: `perspective(900px) rotateY(${float(1, 5)}deg) scale(${ux3(L)})`, display: 'flex', flexDirection: 'column' }}>
          {MISSED.filter(([b]) => n >= b - 0.1).map(([b, who, when]) => <Stacked key={who} t={t} b={b} gap={8}><Solid><Notification kind="phone" title={who} desc="Appel manqué" time={when} /></Solid></Stacked>)}
        </div>
        <Talk {...T} id="a2" size={tall ? 96 : wide ? 90 : 76} y={tall ? 150 : 45} lines={['Vous connaissez', 'sûrement un *gérant*', 'qui *rate* *des* *appels*', 'parce qu’il travaille.']} wideLines={['Vous connaissez', 'sûrement un', '*gérant* qui *rate*', '*des* *appels* parce', 'qu’il travaille.']} />
      </Act>

      {/* « Recommandez-lui Qwillio », puis on plonge dans le chiffre */}
      <Act {...S} id="b4" a={8 * B} b={16.95 * B} enter="up" exit="in" origin="50% 47%">
        <Talk {...T} id="a3" mid size={tall ? 122 : 104} y={h * (tall ? 0.24 : 0.14)} lines={['Recommandez-lui']} />
        <Talk {...T} id="a3" from={2} mid size={tall ? 116 : 92} y={h * (tall ? 0.52 : 0.55)} lines={['la réceptionniste', 'qui *décroche*', '*à* *sa* *place.*']} wideLines={['la réceptionniste', 'qui *décroche* *à* *sa* *place.*']} />
        {n >= 9.9 && <Move id="lg" {...T} size={900} pose={(u) => { const k = spring(u - 10 * B, 10, 0.62); return { y: h * (tall ? 0.35 : 0.29) + (1 - k) * 220 + 6 * Math.sin(u * 1.7), s: 0.6 + 0.4 * k, o: Math.min(1, k * 1.6) }; }} style={{ left: 0, right: 0, top: 0 }}><div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 34, ...face, fontSize: tall ? 200 : 180, fontWeight: 600, color: C.ink }}><Img src={staticFile('logo-qwillio.png')} style={{ width: 196, height: 196, objectFit: 'contain', transform: `rotate(${(1 - sp(t - 10 * B, 6, 0.6)) * -160}deg)` }} />Qwillio</div></Move>}
      </Act>
      <Act {...S} id="b5" a={16.85 * B} b={23 * B} enter="in" exit="in" origin={`${(cx / w) * 100}% ${(cy / h) * 100}%`}>
        {[0, 1, 2].map((i) => { const r = D * (0.58 + 0.03 * i), a = [-0.3, 3.25, 2.3][i] + 0.34 * Math.sin(t * 1.3 + i * 2), s = [0.3, 0.13, 0.08][i] * D; return <div key={i} style={{ position: 'absolute', left: cx - s / 2, top: cy - s / 2, width: s, height: s, borderRadius: 999, background: [C.violet, C.lift, C.indigo][i], transform: `translate(${Math.cos(a) * r * sp(t - 18.3 * B, 6, 0.7)}px, ${Math.sin(a) * r * sp(t - 18.3 * B, 6, 0.7)}px)`, ...moving }} />; })}
        <svg width={D} height={D} viewBox={`${-D / 2} ${-D / 2} ${D} ${D}`} style={{ position: 'absolute', left: cx - D / 2, top: cy - D / 2, overflow: 'visible', transform: `scale(${1 + 0.05 * sp(t - COUNT.part.at * B - COUNT_FRAMES / 60, 12, 0.35)})` }}><path d={organic(0, 0, D / 2, t * 1.7, 1, 0.045)} fill={C.deep} /></svg>
        <div style={{ position: 'absolute', left: cx - D / 2, top: cy - D / 2, width: D, height: D, display: 'grid', placeItems: 'center', opacity: go(t, COUNT.part.at * B - 0.05, 0.2) }}><span style={{ ...face, letterSpacing: '-0.05em', fontWeight: 600, color: '#fff' }}><Roll text="30 %" p={counted(t, COUNT.part)} size={tall ? 290 : 240} /></span></div>
        {wide ? <Talk {...T} id="a4" size={104} map={[0, 1, 2, 3, 6, 7, 8, 9, 10]} lines={['On vous reverse', '*30\u00A0%* de *chaque*', 'facture qu’il paie,']} /> : <>
          <Talk {...T} id="a4" size={tall ? 122 : 92} y={tall ? 200 : 50} lines={['On vous reverse']} />
          <Talk {...T} id="a4" from={6} size={tall ? 122 : 92} y={cy + D / 2 + (tall ? 90 : 50)} lines={['de *chaque* facture', 'qu’il paie,']} />
        </>}
      </Act>
      <Act {...S} id="b6" a={23 * B} b={27 * B} enter="in" exit="up" push={0.04}>
        <Talk {...T} id="a4" from={11} mid size={tall ? 180 : 164} y={h * (tall ? 0.36 : 0.32)} lines={['tant qu’il', 'reste *client.*']} />
      </Act>

      {/* le calcul, une ligne par temps */}
      <Act {...S} id="b7" a={26.9 * B} b={60} enter="up" exit="none" push={0}>
        <Move id="cc" {...T} size={900} pose={(u) => { const s = zoom(u); return { x: cX - (CW / 2) * s, y: cY - view(u, 1) * s + 7 * Math.sin(u * 1.6), s, o: 1 - go(u, 39.4 * B, 0.35) }; }} origin="0 0" style={{ left: 0, top: 0, width: CW }}>
          <div style={{ height: CH, position: 'relative', borderRadius: 72, background: '#17171A', boxShadow: '0 80px 160px -40px rgba(0,0,0,0.9)', transformOrigin: `50% ${view(t, 1)}px`, transform: `perspective(1800px) rotateX(${view(t, 2) + float(0, 2)}deg) rotateY(${view(t, 3) + float(1, 2.5)}deg)` }}>
            {rows.map(([b, a, v], i) => {
              const k = sp(t - (b - 0.1) * B, 10, 0.75), kv = sp(t - (b + 0.12) * B, 10, 0.7);
              return (
                <div key={a} style={{ position: 'absolute', left: 60, right: 60, top: 50 + i * rh, height: rh, opacity: 1 - 0.5 * Math.min(1, landed), display: 'flex', justifyContent: 'space-between', alignItems: 'center', ...face, letterSpacing: 0, fontSize: 50 }}>
                  <span style={{ color: 'rgba(255,255,255,0.78)', opacity: Math.min(1, k), filter: k < 0.97 ? `blur(${(1 - k) * 14}px)` : undefined, transform: `translateX(${(1 - k) * -160}px)`, ...moving }}>{a}</span>
                  <span style={{ color: '#fff', fontWeight: 600, fontSize: 68, opacity: Math.min(1, kv), filter: kv < 0.97 ? `blur(${(1 - kv) * 14}px)` : undefined, transform: `translateX(${(1 - kv) * 200}px)`, ...moving }}>{v}</span>
                  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, background: 'rgba(255,255,255,0.2)', transformOrigin: '0 50%', transform: `scaleX(${Math.min(1, k)})` }} />
                </div>
              );
            })}
            {n >= 33 && <div style={{ position: 'absolute', left: -60, right: -60, top: 50 + rh * 3 + 50, textAlign: 'center', ...face, letterSpacing: '-0.045em', fontWeight: 600, color: '#fff', opacity: ramp(t, 33 * B, 0.3), transform: `translateY(${(1 - sp(t - 33 * B, 10)) * 90}px) scale(${1 + 0.07 * landed})`, ...moving }}><Roll text="224,10 €" p={counted(t, COUNT.total)} size={sum} /></div>}
          </div>
        </Move>
        <Talk {...T} id="a5" b={32.2 * B} size={tall ? 104 : wide ? 86 : 84} y={tall ? 190 : 60} lines={['Avec trois commerces', 'au forfait *Starter,*']} wideLines={['Avec trois', 'commerces', 'au forfait *Starter,*']} />
        <Talk {...T} id="a5" from={6} map={[6, 7, 8, 11, 12, 13, 14, 15]} b={39.8 * B} size={tall ? 108 : wide ? 92 : 78} y={tall ? 150 : 45} lines={['ça fait *224* *euros*', 'pour vous,', '*chaque* *mois.*']} />
      </Act>
      <Outro t={t} w={w} h={h} at={END.affiliation * B} voice="a6" slogan={['Rejoignez le', 'programme *d’affiliation.*']} url="qwillio.com/affiliate" note="30 % tant qu’ils restent clients · Sans plafond · Cookie 90 jours" />
    </AbsoluteFill>
  );
}
const ux3 = (L: ReturnType<typeof layout>) => (L.tall ? 2.35 : L.wide ? 1.7 : 1.75);

/* ------------------------------------------------------------------ la fin des pubs : le logo se forme */

/** La fin des pubs Qwillio : le fond s'éclaircit, le logo se forme, le nom, le slogan dit par Sarah. */
function Outro({ t, w, h, at, voice, slogan, url, note }: { t: number; w: number; h: number; at: number; voice: string; slogan: string[]; url: string; note?: string }) {
  if (t < at - MARK_LEAD) return null;
  const dt = t - at + MARK_LEAD; // le logo entre par-dessus la dernière phrase
  const dy = (h - 1920) / 2; // le logo est dessiné dans un cadre 1080 x 1920, centré
  const base = J.close.y + J.close.R + dy, alive = ramp(t, at + 1, 1.2); // une fois formé, le logo se balance à peine
  return (
    <AbsoluteFill style={{ zIndex: 4, transform: `translateY(${7 * Math.sin((t - at) * 1.6) * ramp(t, at + 1.2, 1)}px) scale(${1 + Math.max(0, t - at - 1) * 0.014})`, ...moving }}>
      <div style={{ position: 'absolute', left: (w - 1080) / 2, top: dy, width: 1080, height: 1920, transformOrigin: `540px ${J.close.y}px`, transform: `rotate(${7 * Math.sin((t - at - 1) * 1.9) * alive}deg) scale(${1 + 0.035 * Math.sin((t - at - 1) * 2.4) * alive})` }}><MarkIn id={`signal-${at}`} dt={dt} dur={2} extra={(w - 1080) / 2} /></div>
      <Say t={t} a={word(voice, 0) * B - LEAD} size={96} weight={600} y={base + 62} color={C.ink} tint={C.deep} lines={['Qwillio']} />
      <Talk t={t} w={w} h={h} id={voice} from={1} mid size={66} y={base + 212} color={C.ink} tint={C.deep} lines={slogan} />
      <Say t={t} a={at + 4} size={38} weight={400} y={base + 386} color={C.body} tint={C.deep} lines={[url]} />
      {note && <Say t={t} a={at + 4.3} size={30} weight={400} every={0.04} y={base + 450} color={C.body} tint={C.deep} lines={[note]} />}
    </AbsoluteFill>
  );
}

/** La voix de Sarah : des phrases entières (scripts/cartesia-signal.mjs), coupées à leurs virgules quand l'image a besoin d'un souffle. */
const SPEECH: Record<SignalKind, Take[]> = {
  produit: [['p1', -15.6], ['p2', -11.25], ['p3', -4.8], ['p4', 0.3], ['p5', 6.14], ['p6', 13.78, 0, 2], ['p6', 15.88, 2, 4], ['p6', 17.88, 4, 6], ['p6', 19.88, 6], ['p7', 21.95, 0, 2], ['p7', 24.45, 2, 4], ['p7', 27, 4], ['p8', 29.95], ['p9', END.produit + 2]],
  affiliation: [['a1', -11.7, 0, 9], ['a1', -6.1, 9], ['a2', 0.3], ['a3', 8.3], ['a4', 17.4, 0, 11], ['a4', 23.2, 11], ['a5', 27.4, 0, 6], ['a5', 32.2, 6], ['a6', END.affiliation + 2]],
};
/**
 * Les sons : [son, temps, volume], ceux du propriétaire (scripts/signal-sfx.sh). `pop` quand
 * un mot ou un élément arrive, `confirm` quand quelque chose est acquis, `long` pour le
 * moment fort, `swoosh` au changement de scène (son sommet, 0,16 s plus loin, tombe sur la coupe).
 */
const SWOOSH = 0.32; // en temps
/** Les fichiers d'origine sont joués entiers, sans retouche : [silence en tête (s), volume]. */
const SOURCE: Record<string, [number, number]> = { pop: [0.06, 1.1], confirm: [0.045, 0.6], long: [0.02, 1], swoosh: [0.12, 1.2], notif: [1.1, 1] };
function Fx({ id, from, v }: { id: string; from: number; v: number }) {
  const { fps } = useVideoConfig();
  const [lead, gain] = SOURCE[id];
  const start = from - Math.round(lead * fps);
  return <Sequence from={Math.max(0, start)} layout="none"><Audio src={staticFile(`signal/fx-${id}.wav`)} startFrom={Math.max(0, -start)} volume={gain * v} /></Sequence>;
}
const FX: Record<SignalKind, [string, number, number][]> = {
  produit: [
    ['pop', 0, 0.7], ['swoosh', 9 - SWOOSH, 0.5], ['long', 9, 0.5], ['notif', 14, 0.5], ['notif', 16, 0.5], ['notif', 18, 0.5], ['notif', 20, 0.5],
    ['pop', 22, 0.75], ['pop', 24.5, 0.75], ['confirm', 25.85, 0.65], ['pop', 27.1, 0.7], ['pop', 28.4, 0.7], ['swoosh', 30 - SWOOSH, 0.45], ['pop', 30, 0.7], ['confirm', 34, 0.7],
  ],
  affiliation: [
    ['notif', 3.45, 0.45], ['notif', 4.25, 0.45], ['notif', 5.05, 0.45], ['pop', 8, 0.75], ['confirm', 10.05, 0.65], ['swoosh', 23 - SWOOSH, 0.5], ['long', 23.3, 0.7],
    ['pop', 28.25, 0.6], ['pop', 29.9, 0.6], ['pop', 31.2, 0.6],
  ],
};
/** Les sons de l'accroche, comptés depuis la première image. */
const HOOK_FX: Record<SignalKind, [string, number, number][]> = {
  produit: [['pop', 0, 0.85], ['notif', 5.9, 0.6], ['pop', 7.3, 0.7], ['swoosh', 11 - SWOOSH, 0.55], ['pop', 11.1, 0.65]],
  affiliation: [['long', 0, 0.6], ['pop', 1.95, 0.55], ['swoosh', 5.75 - SWOOSH, 0.45], ['pop', 8.25, 0.55], ['pop', 8.67, 0.55], ['pop', 9.09, 0.55]],
};
/**
 * Où la musique est prise, en temps : une section dépouillée d'abord, et la
 * reprise complète (batterie, clap, arpège) tombe sur « Qwillio décroche » ou sur « Recommandez-lui ».
 */
const MUSIC_FROM: Record<SignalKind, number> = { produit: 8 * 4 - 9 - HOOK.produit, affiliation: 24 * 4 - 8 - HOOK.affiliation };

export function SignalFilm({ kind }: { kind: SignalKind; format: SignalFormat }) {
  useOutfit();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const hook = hookFrames(kind);
  const t = (frame - hook) / fps; // le film, une fois l'accroche passée
  const end = END[kind] * B;
  const lines = SPEECH[kind];
  const keys: Key[] = [...KEYS[kind].map(([b, p, r]): Key => [b * B, p, r]), [end + MARK_HOLD - 0.2, 'light']];
  // la musique baisse à peine sous la voix, et tient jusqu'à la signature du logo
  const vol = (f: number) => {
    const s = (f - hook) / fps;
    const talking = Math.max(0, ...lines.map((l) => ramp(s, l[1] * B - 0.1, 0.12) * (1 - ramp(s, l[1] * B + lasts(l), 0.25))));
    // et s'efface pendant qu'un compteur monte, pour laisser entendre ses pops
    const counting = kind === 'affiliation' ? Math.max(...Object.values(COUNT).map((c) => ramp(s, c.at * B - 0.15, 0.15) * (1 - ramp(s, c.at * B + COUNT_FRAMES / fps, 0.3)))) : 0;
    return 0.95 * (1 - ramp(s, end + 0.2, 0.9)) * (1 - Math.max(0.45 * talking, 0.65 * counting));
  };
  const at = (b: number) => Math.max(0, hook + Math.round(b * B * fps));
  return (
    <AbsoluteFill style={{ background: C.void }}>
      <Ground t={t} w={width} h={height} keys={keys} />
      <Audio src={staticFile('signal/music-116.mp3')} startFrom={Math.round(MUSIC_FROM[kind] * B * fps)} volume={vol} />
      {lines.map((l) => { const [id, b, w0] = l; return <Sequence key={`${id}${b}`} from={at(b)} durationInFrames={Math.round(lasts(l) * fps)} layout="none"><Audio src={staticFile(`signal/v-${id}.mp3`)} startFrom={Math.round(cut(id, w0) * fps)} volume={1} /></Sequence>; })}
      {FX[kind].map(([id, b, v], i) => <Fx key={i} id={id} from={at(b)} v={v} />)}
      {kind === 'affiliation' && Object.values(COUNT).flatMap((c) => TICKS.map((k, i) => (
        <Fx key={`${c.at}-${k}`} id={i < TICKS.length - 1 ? 'pop' : 'confirm'} from={hook + countStart(c) + k} v={0.5} />
      )))}
      <Sequence from={hook + Math.round((end + 0.5) * fps)} layout="none"><Audio src={staticFile('jingle.mp3')} volume={0.9} /></Sequence>
      {HOOK_FX[kind].map(([id, b, v], i) => <Fx key={`h${i}`} id={id} from={Math.round(b * B * fps)} v={v} />)}
      <KeysCtx.Provider value={keys}>{kind === 'produit' ? <Produit t={t} w={width} h={height} hook={hook} /> : <Affiliation t={t} w={width} h={height} hook={hook} />}</KeysCtx.Provider>
    </AbsoluteFill>
  );
}
