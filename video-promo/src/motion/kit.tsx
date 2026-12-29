import React, { useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, Easing, interpolate, interpolateColors } from 'remotion';

/**
 * Le langage d'animation des films Qwillio, tiré des références du propriétaire
 * (29/12/2026) : flou de mouvement sur tout ce qui va vite, texte mot par mot,
 * interface en gros plan et en 3D, un fond uni traversé de formes pleines.
 * Une sortie accélère, une entrée ralentit : elles se croisent à pleine vitesse,
 * sous le flou, et il n'y a donc ni coupe ni fondu sur place.
 */
export const C = { void: '#07070A', deep: '#7349FE', indigo: '#7A5FFF', violet: '#CD6BFB', lift: '#B9A8FF', cream: '#FDFCFC', ink: '#1D1D1F', body: '#504B45', red: '#EF4444', green: '#30D158' };
export const face: React.CSSProperties = { fontFamily: 'Outfit, sans-serif', letterSpacing: '-0.025em' };

const lim = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const settle = Easing.bezier(0.16, 1, 0.3, 1);
export const leave = Easing.bezier(0.7, 0, 0.9, 0.35);
export const glide = Easing.bezier(0.76, 0, 0.18, 1);
export const go = (t: number, a: number, d: number, e: (x: number) => number = settle) => interpolate(t, [a, a + d], [0, 1], { ...lim, easing: e });
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Un ressort : part de zéro sans à-coup. `z` sous 1 laisse un léger dépassement. */
export const spring = (s: number, w = 11, z = 0.82) => {
  if (s <= 0) return 0;
  const d = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * s) * (Math.cos(d * s) + ((z * w) / d) * Math.sin(d * s));
};

/* ------------------------------------------------------------------ le flou de mouvement */

export type Pose = { x?: number; y?: number; s?: number; o?: number };
/** Un obturateur ouvert 1/60 s, un peu poussé : la course d'une image devient un flou dans le sens du mouvement. */
const SHUTTER = 1 / 60, GAIN = 0.42;
/**
 * Ce que contient `pose(t)` se déplace, et se floute d'après sa propre vitesse.
 * `css` : une transformation en plus (3D), qui n'entre pas dans le calcul.
 */
export function Move({ id, t, pose, size = 1080, origin = '50% 50%', css = '', style, children }: { id: string; t: number; pose: (t: number) => Pose; size?: number; origin?: string; css?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  const p = pose(t), a = pose(t - SHUTTER / 2), b = pose(t + SHUTTER / 2);
  const o = p.o ?? 1;
  if (o <= 0.002) return null;
  const s = p.s ?? 1, zoom = (Math.abs((b.s ?? 1) - (a.s ?? 1)) / s) * size * 0.16;
  const bx = Math.min(70, (Math.abs((b.x ?? 0) - (a.x ?? 0)) * GAIN + zoom) / s), by = Math.min(70, (Math.abs((b.y ?? 0) - (a.y ?? 0)) * GAIN + zoom) / s);
  const on = bx > 0.6 || by > 0.6;
  return (
    <div style={{ position: 'absolute', transformOrigin: origin, transform: `translate(${p.x ?? 0}px, ${p.y ?? 0}px) scale(${s}) ${css}`, opacity: o, filter: on ? `url(#mb-${id})` : undefined, willChange: 'transform', ...style }}>
      {on && <svg width="0" height="0" style={{ position: 'absolute' }}><filter id={`mb-${id}`} x="-30%" y="-30%" width="160%" height="160%" colorInterpolationFilters="sRGB"><feGaussianBlur stdDeviation={`${bx.toFixed(2)} ${by.toFixed(2)}`} /></filter></svg>}
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ un tableau */

/** Comment un tableau entre et sort. `left` pousse vers la gauche, `up` vers le haut, `in` : la caméra plonge, `out` : elle recule. */
export type Way = 'left' | 'right' | 'up' | 'in' | 'out' | 'none';
const far = (way: Way, w: number, h: number, side: 1 | -1): Pose => {
  if (way === 'left') return { x: side * w * 0.95 };
  if (way === 'right') return { x: -side * w * 0.95 };
  if (way === 'up') return { y: side * h * 0.6 };
  if (way === 'in') return { s: side > 0 ? 0.32 : 3.4 };
  if (way === 'out') return { s: side > 0 ? 2.8 : 0.4 };
  return {};
};
/** Un tableau de `a` à `b` (secondes). Entre-temps la caméra avance un peu, sans jamais s'arrêter. */
export function Act({ id, t, a, b, w, h, enter = 'left', exit = 'left', origin, push = 0.018, z, children }: { id: string; t: number; a: number; b: number; w: number; h: number; enter?: Way; exit?: Way; origin?: string; push?: number; z?: number; children: React.ReactNode }) {
  const IN = 0.75, OUT = 0.34;
  if (t < a - 0.06 || t > b) return null;
  const f = far(enter, w, h, 1), g = far(exit, w, h, -1);
  const pose = (u: number): Pose => {
    const k = enter === 'none' ? 1 : go(u, a - 0.06, IN), q = exit === 'none' ? 0 : go(u, b - OUT, OUT, leave);
    const drift = 1 + Math.max(0, u - a) * push;
    return {
      x: (f.x ?? 0) * (1 - k) + (g.x ?? 0) * q,
      y: (f.y ?? 0) * (1 - k) + (g.y ?? 0) * q,
      s: Math.exp(Math.log(f.s ?? 1) * (1 - k) + Math.log(g.s ?? 1) * q) * drift,
      o: (enter === 'none' ? 1 : interpolate(u, [a - 0.06, a + 0.12], [0, 1], lim)) * (exit === 'none' ? 1 : interpolate(u, [b - 0.13, b], [1, 0], lim)),
    };
  };
  return <Move id={id} t={t} pose={pose} size={w} origin={origin} style={{ inset: 0, zIndex: z }}>{children}</Move>;
}

/* ------------------------------------------------------------------ le texte */

/**
 * Une phrase s'écrit mot par mot : chaque mot arrive flou, teinté, puis se pose. La
 * ligne se recentre pendant qu'elle grandit. `*mot*` garde la teinte. `every` : secondes
 * entre deux mots, ou `times` : l'instant de chacun, lu sur la voix.
 */
export function Say({ t, a, b, lines, size, y, color, tint, every = 0.16, times, weight = 600, left, right = 40 }: { t: number; a: number; b?: number; lines: string[]; size: number; y: number; color?: string; tint?: string; every?: number; times?: number[]; weight?: number; left?: number; right?: number }) {
  const s = t - a, gone = b === undefined ? 0 : go(t, b - 0.26, 0.26, leave);
  const G = groundAt(React.useContext(KeysCtx), a);
  if (s < 0 || gone >= 1) return null;
  const ink = color ?? G.ink, hue = tint ?? G.tint, wait = color ? hue : G.wait;
  let i = 0;
  return (
    <div style={{ position: 'absolute', left: left ?? 40, right, top: y, ...face, letterSpacing: size < 70 ? '-0.01em' : face.letterSpacing, fontSize: size, lineHeight: 1.06, fontWeight: weight, color: ink, whiteSpace: 'nowrap', opacity: 1 - gone, filter: gone > 0 ? `blur(${gone * 16}px)` : undefined, transform: `translateY(${-gone * size * 0.4}px)`, willChange: 'transform' }}>
      {lines.map((line, l) => (
        <div key={l} style={{ display: 'flex', justifyContent: left === undefined ? 'center' : 'flex-start', height: `${1.06}em` }}>
          {line.split(' ').map((raw, w) => {
            const hot = /^\*.*\*$/.test(raw), word = hot ? raw.slice(1, -1) : raw;
            const u = s - (times?.[i] ?? i * every), k = go(u, 0, 0.36), room = go(u, -0.06, 0.26, glide);
            i++;
            return (
              <span key={w} style={{ display: 'inline-grid', flex: 'none', gridTemplateColumns: `${room}fr`, opacity: Math.min(1, k * 1.6) }}>
                <span style={{ minWidth: 0, whiteSpace: 'pre', color: hot ? hue : interpolateColors(go(u, 0.03, 0.16, Easing.linear), [0, 1], [wait, ink]), filter: k < 0.97 ? `blur(${(1 - k) * size * 0.07}px)` : undefined, transform: `translate(${(1 - k) * size * 0.2}px, ${(1 - k) * size * 0.42}px)`, willChange: 'transform' }}>{w > 0 ? ' ' : ''}{word}</span>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ le fond uni et ses formes */

/**
 * Le fond, d'après les trois premières références du propriétaire : une couleur unie,
 * jamais de dégradé. Des formes organiques pleines nagent au bord du cadre ; quand le
 * fond change, l'une d'elles grandit jusqu'à couvrir l'image et devient le fond suivant.
 */
export type Palette = 'dark' | 'brand' | 'light' | 'red' | 'green';
export const GROUND: Record<Palette, { bg: string; blob: string; ink: string; soft: string; tint: string; wait: string }> = {
  light: { bg: C.cream, blob: C.deep, ink: C.ink, soft: C.body, tint: C.deep, wait: '#BDB9B4' },
  red: { bg: C.cream, blob: C.red, ink: C.ink, soft: C.body, tint: '#E02F2F', wait: '#BDB9B4' },
  green: { bg: C.cream, blob: C.green, ink: C.ink, soft: C.body, tint: '#128A36', wait: '#BDB9B4' },
  dark: { bg: '#0A0A0A', blob: C.deep, ink: '#fff', soft: 'rgba(255,255,255,0.72)', tint: C.lift, wait: '#6B6B70' },
  brand: { bg: C.deep, blob: '#8D69FF', ink: '#fff', soft: 'rgba(255,255,255,0.88)', tint: '#DCD2FF', wait: '#A78BFF' },
};
/**
 * Où nagent les formes, en fraction du cadre : [x, y, rayon rapporté à la largeur utile].
 * Chacune reste de son côté (droite, gauche, coin du haut) et sous le texte : elle ne passe
 * jamais derrière une phrase. La dernière place est celle du logo : presque rien.
 */
type Spots = [number, number, number][];
const TALL: Spots[] = [
  [[1.08, 0.72, 0.36], [-0.08, 1, 0.4], [1.17, 0.01, 0.24]],
  [[1.04, 1, 0.44], [-0.12, 0.68, 0.34], [1.2, -0.01, 0.22]],
  [[0.9, 1.04, 0.5], [-0.17, 0.78, 0.28], [1.16, -0.02, 0.26]],
  [[1.12, 0.66, 0.3], [0.12, 1.04, 0.5], [1.19, 0.02, 0.22]],
];
const WIDE: Spots[] = [
  [[1.02, 0.9, 0.42], [0.02, 1.12, 0.3], [0.96, -0.08, 0.26]],
  [[0.86, 1.08, 0.5], [-0.02, 1.08, 0.26], [1.02, -0.02, 0.24]],
  [[1.04, 0.6, 0.36], [0.12, 1.14, 0.3], [0.8, -0.12, 0.24]],
  [[0.98, 1.04, 0.5], [-0.03, 1.04, 0.28], [1.04, 0.04, 0.26]],
];
const REST: Spots = [[1.1, 1.05, 0.32], [-0.1, 1.05, 0.28], [1.2, -0.03, 0.22]];
/** Une forme fermée, lisse, dont le bord ondule. */
export const organic = (x: number, y: number, r: number, t: number, seed = 0, wob = 0.17) => {
  const N = 9, pt = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2 + t * 0.16 + seed, q = r * (1 + wob * Math.sin(a * 2 + t * 0.9 + seed * 3) + wob * 0.75 * Math.sin(a * 3 - t * 0.7 + seed));
    return [x + Math.cos(a) * q, y + Math.sin(a) * q];
  });
  const f = (n: number) => n.toFixed(1), at = (i: number) => pt[(i + N) % N];
  return `M${f(pt[0][0])} ${f(pt[0][1])}${pt.map((p, i) => { const o = at(i - 1), n = at(i + 1), m = at(i + 2); return `C${f(p[0] + (n[0] - o[0]) / 6)} ${f(p[1] + (n[1] - o[1]) / 6)} ${f(n[0] - (m[0] - p[0]) / 6)} ${f(n[1] - (m[1] - p[1]) / 6)} ${f(n[0])} ${f(n[1])}`; }).join('')}Z`;
};
/** Une grille de points sur le noir, qu'une onde allume en passant. */
function Dots({ t, w, h }: { t: number; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current!.getContext('2d')!, step = 40;
    c.clearRect(0, 0, w, h);
    for (let y = step / 2; y < h; y += step) for (let x = step / 2; x < w; x += step) {
      const v = Math.pow(Math.max(0, Math.sin(Math.hypot(x - w * 0.5, y - h * 0.62) / 210 - t * 1.9)), 5);
      c.fillStyle = `rgba(${v > 0.3 ? '185,168,255' : '255,255,255'},${0.09 + 0.4 * v})`;
      c.beginPath(); c.arc(x, y, 1.8 + 1.9 * v, 0, 7); c.fill();
    }
  });
  return <canvas ref={ref} width={w} height={h} style={{ position: 'absolute', inset: 0 }} />;
}
export type Key = [number, Palette, 'rest'?];
/** `keys` : [seconde, fond], dans l'ordre ; `rest` : les formes s'écartent, le texte occupe le milieu. À chaque clé les formes changent de place ; si le fond change, une forme le recouvre. */
export function Ground({ t, w, h, keys }: { t: number; w: number; h: number; keys: Key[] }) {
  const R = Math.min(w, h) * (w > h ? 0.95 : 1), full = Math.hypot(w, h) * 1.35;
  const SPOTS = w > h ? WIDE : TALL, set = (n: number) => (keys[n][2] || n === keys.length - 1 ? REST : SPOTS[n % 4]);
  const spot = (j: number, f: 0 | 1 | 2, u: number) => keys.slice(1).reduce((v, [at], n) => v + (set(n + 1)[j][f] - set(n)[j][f]) * go(u, at - 0.35 + j * 0.05, 1.15, glide), set(0)[j][f]);
  const blobs = [0, 1, 2].map((j) => organic(spot(j, 0, t) * w + 16 * Math.sin(t * 0.8 + j), spot(j, 1, t) * h + 22 * Math.sin(t * 0.65 + j * 2), spot(j, 2, t) * R, t, j * 2.1));
  const layers = keys.map(([at, p], i) => ({ at, p, i })).filter(({ p, i }) => !i || keys[i - 1][1] !== p);
  const live = layers.filter(({ at, i }) => !i || t > at - 0.3);
  const base = live.reduce((b, l, n) => (!l.i || t >= l.at + 0.45 ? n : b), 0);
  return (
    <AbsoluteFill>
      {live.slice(base).map(({ at, p, i }, n) => {
        const G = GROUND[p], k = i ? go(t, at - 0.3, 0.75, glide) : 1, c = SPOTS[i % 4][i % 2];
        const wipe = n && k < 1 ? organic(mix(c[0], 0.5, k) * w, mix(c[1], 0.5, k) * h, mix(c[2] * R * 0.4, full, k), t * 1.6, i, 0.12) : '';
        return (
          <div key={i} style={{ position: 'absolute', inset: 0, background: G.bg, clipPath: wipe ? `path('${wipe}')` : undefined }}>
            {p === 'dark' && <Dots t={t} w={w} h={h} />}
            <svg width={w} height={h} style={{ position: 'absolute', inset: 0 }}>{blobs.map((d, j) => <path key={j} d={d} fill={G.blob} />)}</svg>
          </div>
        );
      })}
    </AbsoluteFill>
  );
}
/** Les fonds d'un film, pour que le texte prenne seul la bonne couleur. */
export const KeysCtx = React.createContext<Key[]>([[-99, 'dark']]);
const groundAt = (keys: Key[], t: number) => GROUND[keys.reduce((p, [at, q]) => (at <= t + 0.25 ? q : p), keys[0][1])];

/** Le doigt : il arrive, appuie à `at`, repart. */
export function Finger({ id, t, at, x, y, dark }: { id: string; t: number; at: number; x: number; y: number; dark?: boolean }) {
  if (t < at - 0.6 || t > at + 0.6) return null;
  const pose = (u: number): Pose => {
    const k = go(u, at - 0.55, 0.5), q = go(u, at + 0.14, 0.4, leave);
    return { x: (1 - k) * 330 + q * 120, y: (1 - k) * 420 + q * 260, s: 1 - 0.22 * Math.exp(-Math.pow((u - at) / 0.07, 2)), o: Math.min(1, k * 2) * (1 - q) };
  };
  return <Move id={id} t={t} pose={pose} size={300} style={{ left: x - 62, top: y - 62, width: 124, height: 124, zIndex: 9 }}><div style={{ width: 124, height: 124, borderRadius: 999, background: dark ? 'rgba(29,29,31,0.34)' : 'rgba(255,255,255,0.42)', border: `3px solid ${dark ? 'rgba(29,29,31,0.45)' : 'rgba(255,255,255,0.85)'}`, boxShadow: '0 18px 40px rgba(0,0,0,0.28)' }} /></Move>;
}
