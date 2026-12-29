/**
 * Le rendu « fluide » des vidéos courtes, demandé sur onze références (29/12/2026) :
 * « ça manque de mouvement et de fluidité, je parle de toutes les vidéos ». Même
 * histoire, mêmes voix, mêmes durées que le rendu « cinéma » ; ce qui change, c'est
 * le film : un fond uni que traversent des formes pleines, le texte exact de la voix, une caméra qui va chercher
 * ce dont on parle (l'appel qui sonne, la bulle qui s'écrit, la notification), des
 * tableaux qui se poussent sous un flou de mouvement, 60 images par seconde.
 * Les briques sont celles des films de janvier (src/motion/kit.tsx).
 */
import React from 'react';
import { interpolateColors } from 'remotion';
import { face, glide, go, GROUND, leave, mix, Move, type Palette, spring, type Way } from '../motion/kit';
import type { Fmt, TScene, Timeline } from './Short';

/** Les couleurs du texte posé directement sur le fond, selon le fond de la scène. */
type Ink = (typeof GROUND)[Palette];
export const FluidCtx = React.createContext<Ink | null>(null);
export const useFluid = () => React.useContext(FluidCtx);
export const inkOf = (p: Palette) => GROUND[p];

/** Une scène sans rien d'autre que sa phrase : elle prend le milieu de l'image. */
export const bare = (s: TScene) => s.visual.kind === 'type' || (s.visual.kind === 'x' && s.visual.scene === 'quote');
/** Le fond de chaque scène : blanc le plus souvent, noir quand il fait nuit ou que ça sonne, mauve pour une phrase seule. */
export function palettes(T: Timeline): Palette[] {
  const out: Palette[] = [];
  T.scenes.forEach((s, i) => {
    const night = s.visual.kind === 'ring' || (s.visual.kind === 'x' && ['clock', 'city'].includes(s.visual.scene));
    out.push(s.tlines.length ? 'light' : bare(s) ? 'brand' : night && out[i - 1] !== 'dark' ? 'dark' : 'light');
  });
  return out;
}
/** Comment on passe d'une scène à la suivante. La suite change d'une vidéo à l'autre. */
const CUTS: Way[] = ['left', 'in', 'up', 'in', 'left', 'out', 'up'];
export const cutAfter = (id: string, i: number): Way => CUTS[(i + Number(id.match(/\d+/)?.[0] ?? 0)) % CUTS.length];

/* ------------------------------------------------------------------ la caméra */

/** Un cadrage : à `at`, un zoom (1 = plan large), un point de la scène, gardé en place (`hold`) ou amené au centre, un angle. */
type Shot = { at: number; z: number; x: number; y: number; hold?: boolean; ry: number; rx: number };
const TOP = 575; // sous le titre : ce qui grossit pousse vers le bas, jamais dans le texte

function shots(s: TScene, i: number, wide: boolean): Shot[] {
  const v = s.visual, d = i % 2 ? -1 : 1, x = v.kind === 'x' ? v.scene : '', o: any = v.kind === 'x' ? v.opts ?? {} : {};
  // l'accroche s'ouvre en gros plan : la caméra recule sur la première image
  const start: Shot = i ? { at: s.at - 1, z: 1, x: 540, y: TOP, hold: true, ry: d * 5, rx: 3 } : { at: s.at - 1, z: 1.55, x: 540, y: 700, hold: true, ry: -20, rx: 12 };
  const list = build(start);
  return i ? list : [start, { ...start, at: s.at + 0.1, z: 1, y: TOP, ry: 5, rx: 3 }, ...list.slice(1).map((k) => ({ ...k, at: Math.max(k.at, s.at + 1.15) }))];

  function build(start: Shot): Shot[] {
  const hold = (at: number, z: number, ry: number, rx = 2, px = 540): Shot => ({ at, z, x: px, y: TOP, hold: true, ry, rx });
  // la conversation dans un téléphone : on est sur les bulles, l'angle change à chaque réplique
  const close = (px: number) => s.tlines.map((l, j): Shot => ({ at: Math.max(s.at + 0.55, l.at - 0.05), z: (j === s.tlines.length - 1 ? 1.86 : 2.02) * (wide ? 0.82 : 1), x: px, y: j > 1 ? 1185 : 1235 - j * 25, ry: (j % 2 ? -1 : 1) * 9 + 8, rx: j % 2 ? 3 : -4 }));
  if (x === 'livecall') return [start, ...close(540)];
  if (x === 'split') {
    if (o.stage === 'talk') return [start, ...close(804)];
    if (o.stage === 'one') return [start, hold(s.at + 1.1, wide ? 1.16 : 1.38, 8, 3, 180)];
    if (o.stage === 'two') return [start, hold(s.at + 0.7, wide ? 1.14 : 1.5, -6, 3, 900), hold(s.at + 2.9, 1.04, 4)];
    return [start, hold(s.at + 1.2, 1.06, -5)];
  }
  const flat = ['calendar', 'orders', 'clock'].includes(x); // une fiche déjà pleine largeur : on la bascule, on ne la grossit pas
  const pop = o.pop ? s.at + o.pop.at : v.kind === 'notif' ? s.card + 0.25 : undefined;
  if (v.kind === 'ring') return [start, hold(s.ring!.at + 0.35, 1.5, -d * 5, 4), hold(s.out - 1.1, 1.38, d * 7, 1)];
  if (pop !== undefined) return [flat ? { ...start, ry: d * 16, rx: 14 } : start, hold(s.at + 0.25, flat ? 1.03 : 1.26, -d * 6, 4), hold(pop, flat ? 0.97 : 1.03, d * 4, 1), hold(pop + 1.5, flat ? 1.02 : 1.1, -d * 3, 2)];
  if (x === 'dialer') {
    const typed = s.at + 0.6 + o.code.length * Math.min(0.22, Math.max(0.1, (s.out - s.at - 1.8) / o.code.length));
    return [start, hold(s.at + 0.5, 1.5, -d * 5, 5), hold(typed + 0.4, o.result ? 1 : 1.25, d * 6, 1)];
  }
  if (x === 'settings') return [start, { at: s.at + 0.6, z: 1.62, x: 540, y: 575, hold: true, ry: d * 8, rx: 4 }, hold(s.out - 1.2, 1.4, -d * 3, 0)];
  if (x === 'pile' || x === 'voicemail' || x === 'recents') return [start, hold(s.at + 0.6, 1.36, -d * 5, 4), hold(s.at + (s.out - s.at) * 0.6, 1.22, d * 6, 1)];
  if (x === 'countdown') return [start, hold(s.at + 0.6, 1.3, -d * 7, 4), hold(s.out - 1.1, 1.52, d * 3, 0)];
  if (x === 'sign') return [start, ...(s.tlines.length ? s.tlines.map((l, j) => hold(l.at, j % 2 ? 1.02 : 1.14, (j % 2 ? 1 : -1) * 8)) : [hold(s.at + 0.6, 1.34, -d * 6, 3)])];
  if (s.tlines.length) return [start, ...s.tlines.map((l, j) => hold(l.at, j % 2 ? 1 : 1.12, (j % 2 ? 1 : -1) * 9, j % 2 ? 4 : -2))];
  // une fiche pleine largeur : elle bascule en avant et se pose
  return [{ ...start, ry: d * 16, rx: 16 }, hold(s.at + 0.1, flat ? 0.96 : 1.03, -d * 5, 3), hold(s.at + (s.out - s.at) * 0.55, flat ? 1 : 1.07, d * 5, 1)];
  }
}

/** `view` : où tombe la scène 1080 × 1920 dans le cadre, en plan large ; `mid` : le centre utile du cadre. */
export function FluidRig({ id, t, s, index, F, children }: { id: string; t: number; s: TScene; index: number; F: Fmt; children: React.ReactNode }) {
  const wide = !!F.land, K = F.land ? F.land.stage.k : F.body.k;
  const X0 = F.land ? F.land.stage.x : 540 * (1 - K), low = s.tsay && s.visual.kind === 'x' && s.visual.scene === 'sign' ? 130 : 0, Y0 = (F.land ? F.land.stage.y : 1000 * (1 - K) + F.body.dy) + low; // le panneau pend sous le titre
  const mid = F.land ? { x: F.land.stage.x + 540 * K, y: F.h / 2 } : { x: 540, y: F.h * 0.49 };
  const keys = shots(s, index, wide);
  // en 4:5, la scène est réduite à 68 % : un gros plan garde la même taille à l'écran qu'en vertical
  const at = keys.map((k) => {
    const Z = k.hold ? K * k.z : k.z, y = k.hold ? 0 : k.y;
    return k.hold ? { z: Z, x: X0 + k.x * K - k.x * Z, y: Y0 + k.y * K - k.y * Z } : { z: Z, x: mid.x - k.x * Z, y: mid.y - y * Z };
  });
  const cam = (u: number, f: (i: number) => number) => keys.slice(1).reduce((v, k, i) => v + (f(i + 1) - f(i)) * go(u, k.at - 0.3, 1.05, glide), f(0));
  const fx = cam(t, (i) => keys[i].x), fy = cam(t, (i) => (keys[i].hold ? 1000 : keys[i].y));
  return (
    <Move id={`rig${id}`} t={t} size={1500} origin="0 0" pose={(u) => ({ x: cam(u, (i) => at[i].x), y: cam(u, (i) => at[i].y) + 7 * Math.sin(u * 1.5), s: cam(u, (i) => at[i].z) })} style={{ left: 0, top: 0, width: 1080, height: 1920 }}>
      <div style={{ position: 'absolute', inset: 0, perspective: 1700, perspectiveOrigin: `${fx}px ${fy}px` }}>
        <div style={{ position: 'absolute', inset: 0, transformOrigin: `${fx}px ${fy}px`, transform: `rotateX(${cam(t, (i) => keys[i].rx) + 1.6 * Math.sin(t * 1.1)}deg) rotateY(${cam(t, (i) => keys[i].ry) + 2.6 * Math.sin(t * 0.9 + index)}deg) scale(${1 + 0.01 * Math.max(0, Math.min(6, t - s.at))})` }}>{children}</div>
      </div>
    </Move>
  );
}

/* ------------------------------------------------------------------ le texte */

/** Les morceaux d'une phrase, sans jamais finir sur un petit mot qui annonce la suite. */
const LINK = /^(que|qu’une|qu’un|d’une|où|on|qu’il|qu’elle|qui|de|du|des|d’un|le|la|les|un|une|et|à|au|vous|votre|vos|sa|son|ses|dans|sur|pour|par|c’est|se|ne|en|the|a|your|you|and|to|with|is|she|c’est|quand|avec)$/i;
/** Une phrase entière à la fois : on doit comprendre en lisant. Seule une phrase trop longue se coupe, à sa virgule la plus centrale, sinon à la meilleure charnière. */
function chunks(words: Word[]) {
  const size = (g: number[]) => g.reduce((v, i) => v + words[i].w.length + 1, -1);
  const split = (g: number[]): number[][] => {
    if (size(g) <= 62) return [g];
    const half = size(g) / 2, all = g.slice(2, -1).map((_, k) => k + 2);
    const soft = all.filter((k) => /[,:;]$/.test(words[g[k - 1]].w) && Math.abs(size(g.slice(0, k)) - half) < size(g) * 0.3), ok = soft.length ? soft : all.filter((k) => !LINK.test(words[g[k - 1]].w));
    const at = (ok.length ? ok : all).sort((a, b) => Math.abs(size(g.slice(0, a)) - half) - Math.abs(size(g.slice(0, b)) - half))[0];
    return [...split(g.slice(0, at)), ...split(g.slice(at))];
  };
  const out: number[][] = [[]];
  words.forEach((w, i) => { out[out.length - 1].push(i); if (/[.!?…»]$/.test(w.w) && i < words.length - 1) out.push([]); });
  return out.flatMap(split);
}
type Word = { w: string; start: number };
/** Une phrase courte coupée en lignes de longueurs proches. */
function balance(ws: number[], len: (i: number) => number, max: number, top: number): number[][] {
  const total = ws.reduce((v, i) => v + len(i) + 1, 0), n = Math.min(top, Math.max(1, Math.ceil(total / max)));
  let best: number[][] = [ws], cost = Infinity;
  const cut = (from: number, left: number, acc: number[][]) => {
    if (left === 1) {
      const all = [...acc, ws.slice(from)], c = Math.max(...all.map((l) => l.reduce((v, i) => v + len(i) + 1, 0)));
      if (all[all.length - 1].length && c < cost) { cost = c; best = all; }
      return;
    }
    for (let i = from + 1; i <= ws.length - left + 1; i++) cut(i, left - 1, [...acc, ws.slice(from, i)]);
  };
  cut(0, Math.min(n, ws.length), []);
  return best;
}
/**
 * Ce que dit la voix, mot pour mot, une phrase entière à la fois. Chaque mot
 * monte en gris à l'instant où il est dit, prend l'encre, et la ligne se recentre pour
 * lui faire sa place. `big` : la phrase est seule à l'image, la caméra en recule.
 */
export function FluidTitle({ words: raw, hot, at, out, t, size, y, big, solo }: { words: Word[]; hot: number[]; at: number; out: number; t: number; size: number; y: number; big?: boolean; /** tout d'un bloc, sur une ligne si possible (la fin) */ solo?: boolean }) {
  const { ink, tint, wait } = useFluid()!;
  if (t < at - 0.12 || t > out) return null;
  // la ponctuation double reste collée au mot d'avant ; les mots en couleur gardent leur rang
  const words: (Word & { hot: boolean })[] = [];
  raw.forEach((w, i) => { if (/^[?!:;»]+$/.test(w.w) && words.length) words[words.length - 1].w += `\u00A0${w.w}`; else words.push({ ...w, hot: hot.includes(i) }); });
  const groups = solo ? [words.map((_, i) => i)] : chunks(words), startOf = (g: number[]) => at + words[g[0]].start - 0.1;
  return (
    <>
      {groups.map((g, n) => {
        const a = startOf(g), b = n < groups.length - 1 ? startOf(groups[n + 1]) + 0.06 : out, q = go(t, b - 0.2, 0.2, leave);
        if (t < a - 0.02 || t > b) return null;
        const lines = balance(g, (i) => words[i].w.length, solo ? 40 : big ? 14 : 18, big ? 5 : solo ? 2 : 3);
        const longest = Math.max(...lines.map((l) => l.reduce((v, i) => v + words[i].w.length + 1, -1)));
        const fs = Math.min(size, 960 / (longest * 0.535), solo || big ? 999 : 262 / lines.length / 1.08), zoom = big ? 1 + 0.55 * Math.exp(-(t - a) * 5.5) : 1;
        return (
          <div key={n} style={{ position: 'absolute', left: 0, right: 0, top: y, transformOrigin: '50% 0', transform: `scale(${zoom * (1 + 0.012 * (t - a))}) translateY(-50%) translateY(${-q * fs * 0.55}px)`, ...face, letterSpacing: '-0.035em', fontSize: fs, fontWeight: 600, lineHeight: 1.08, color: ink, opacity: 1 - q, filter: q > 0 ? `blur(${q * 10}px)` : undefined, whiteSpace: 'nowrap', willChange: 'transform' }}>
            {lines.map((l, j) => (
              <div key={j} style={{ display: 'flex', justifyContent: 'center', height: '1.08em' }}>
                {l.map((i, x) => {
                  const u = t - at - words[i].start + 0.1, k = go(u, 0, 0.36), room = go(u, -0.06, 0.26, glide);
                  return (
                    <span key={i} style={{ display: 'inline-grid', flex: 'none', gridTemplateColumns: `${room}fr`, opacity: Math.min(1, k * 1.4) }}>
                      <span style={{ minWidth: 0, whiteSpace: 'pre', color: words[i].hot ? tint : interpolateColors(go(u, 0.03, 0.16), [0, 1], [wait, ink]), filter: k < 0.97 ? `blur(${(1 - k) * fs * 0.06}px)` : undefined, transform: `translateY(${(1 - k) * fs * 0.45}px)`, willChange: 'transform' }}>{x > 0 ? ' ' : ''}{words[i].w}</span>
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------------ la voix */

/** Les niveaux du rond, d'après l'heure de chaque mot : ce rendu n'a pas besoin des fichiers de voix, il reprend la bande son déjà mixée. */
export function useWordLevels(T: Timeline, fps: number) {
  return React.useMemo(() => {
    const n = Math.ceil(T.duration * fps) + 1, lv = new Float32Array(n), phase = new Float32Array(n);
    const said = [...T.scenes.flatMap((s) => [...(s.tsay ? [s.tsay] : []), ...s.tlines.filter((l) => l.who === 'agent')]), T.end.say];
    for (const l of said) for (const w of l.words) for (let f = Math.max(0, Math.floor((l.at + w.start) * fps)); f < Math.min(n, (l.at + w.start + 0.4) * fps); f++) {
      const u = f / fps - l.at - w.start;
      lv[f] = Math.max(lv[f], (0.55 + 0.4 * Math.abs(Math.sin(w.w.length * 2.4 + w.start * 7))) * Math.sin(Math.min(1, u / 0.4) * Math.PI));
    }
    for (let f = 1; f < n; f++) { lv[f] = mix(lv[f - 1], lv[f], 0.3); phase[f] = phase[f - 1] + (0.8 + 2.6 * lv[f]) / fps; }
    return { lv, phase };
  }, [T, fps]);
}

/** La ponctuation double reste collée au mot qui la précède : jamais un « ? » seul sur sa ligne. */
export const glue = <W extends { w: string }>(words: W[]): W[] => words.reduce<W[]>((l, w) => (/^[?!:;»]+$/.test(w.w) && l.length ? [...l.slice(0, -1), { ...l[l.length - 1], w: `${l[l.length - 1].w}\u00A0${w.w}` }] : [...l, w]), []);
/** Une bulle qui sort de son coin. */
export const bubble = (s: number, right: boolean): React.CSSProperties => {
  const k = spring(s, 11, 0.7);
  return { opacity: Math.min(1, k * 1.7), transformOrigin: right ? '100% 100%' : '0 100%', transform: `translateY(${(1 - k) * 70}px) scale(${0.62 + 0.38 * k})` };
};
/** Un mot d'une bulle : il se pose au moment où il est dit. */
export const spokenWord = (u: number): React.CSSProperties => {
  const k = go(u, -0.04, 0.32);
  return { opacity: 0.16 + 0.84 * k, filter: k < 0.97 ? `blur(${(1 - k) * 5}px)` : undefined };
};
