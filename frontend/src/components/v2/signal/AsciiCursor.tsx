import { useEffect, useRef, type RefObject } from 'react';
import { prefersReducedMotion } from '../motion/reducedMotion';

/**
 * Le sillage du curseur : une grille de caractères qui s'allume autour du
 * pointeur, le suit au pixel près et s'éteint derrière lui.
 *
 * Chaque cellule porte une intensité. Le pointeur la remonte sur tout le
 * SEGMENT parcouru depuis l'image précédente (pas seulement au point
 * d'arrivée), sinon un geste rapide laisserait des trous dans la traînée.
 * L'intensité choisit le caractère, du plus plein au plus fin : `o`, `>`,
 * `-`, `_`, `.`. Puis tout décroît d'une image à l'autre.
 *
 * La boucle ne tourne que tant qu'il reste quelque chose d'allumé : immobile,
 * la souris ne coûte rien. Rien sur un écran tactile ni en mouvement réduit.
 */

const CELL_W = 11;
const CELL_H = 14;
const RADIUS = 78;          // portée du pinceau, en pixels CSS
const DECAY = 0.935;        // par image à 60 i/s : ~0,9 s pour s'éteindre
const STEP = 5;             // un tampon tous les 5 px le long du geste
const GLYPHS: Array<[number, string]> = [[0.78, 'o'], [0.56, '>'], [0.36, '-'], [0.2, '_'], [0.07, '.']];

export default function AsciiCursor({ targetRef, color = '255,255,255' }: {
  /** La zone qui écoute le pointeur ; le canevas la recouvre. */
  targetRef: RefObject<HTMLElement | null>;
  /** Canaux RGB du caractère. */
  color?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const target = targetRef.current;
    if (!canvas || !target) return;
    if (prefersReducedMotion()) return;
    if (typeof matchMedia !== 'undefined' && !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cols = 0;
    let rows = 0;
    let field = new Float32Array(0);
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = target.clientWidth;
      const h = target.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      cols = Math.ceil(w / CELL_W);
      rows = Math.ceil(h / CELL_H);
      field = new Float32Array(cols * rows);
    };
    resize();

    /* un tampon : intensité décroissante avec la distance, sur la grille */
    const stamp = (x: number, y: number, power: number) => {
      const c0 = Math.max(0, Math.floor((x - RADIUS) / CELL_W));
      const c1 = Math.min(cols - 1, Math.ceil((x + RADIUS) / CELL_W));
      const r0 = Math.max(0, Math.floor((y - RADIUS) / CELL_H));
      const r1 = Math.min(rows - 1, Math.ceil((y + RADIUS) / CELL_H));
      for (let r = r0; r <= r1; r++) {
        const cy = r * CELL_H + CELL_H / 2;
        for (let c = c0; c <= c1; c++) {
          const cx = c * CELL_W + CELL_W / 2;
          const d = Math.hypot(cx - x, (cy - y) * 1.15) / RADIUS;
          if (d >= 1) continue;
          const i = r * cols + c;
          const add = Math.pow(1 - d, 1.6) * power;
          field[i] = Math.min(1, field[i] + add);
        }
      }
    };

    let last: { x: number; y: number } | null = null;
    let pending: { x: number; y: number } | null = null;
    let raf = 0;
    let running = false;

    const frame = () => {
      if (pending) {
        const to = pending;
        pending = null;
        if (last) {
          const dist = Math.hypot(to.x - last.x, to.y - last.y);
          const n = Math.max(1, Math.ceil(dist / STEP));
          /* plus le geste est rapide, plus chaque tampon est léger : la traînée
             garde la même densité au lieu de saturer quand on balaie vite */
          const power = Math.min(0.5, 0.9 / n + 0.12);
          for (let k = 1; k <= n; k++) {
            const t = k / n;
            stamp(last.x + (to.x - last.x) * t, last.y + (to.y - last.y) * t, power);
          }
        } else {
          stamp(to.x, to.y, 0.35);
        }
        last = to;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let alive = false;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          const v = field[i];
          if (v < 0.02) { field[i] = 0; continue; }
          alive = true;
          field[i] = v * DECAY;
          let glyph = '';
          for (const [min, g] of GLYPHS) { if (v >= min) { glyph = g; break; } }
          if (!glyph) continue;
          ctx.fillStyle = `rgba(${color},${Math.min(0.95, 0.25 + v * 0.75).toFixed(3)})`;
          ctx.fillText(glyph, c * CELL_W + CELL_W / 2, r * CELL_H + CELL_H / 2);
        }
      }
      if (alive || pending) raf = requestAnimationFrame(frame);
      else { running = false; ctx.clearRect(0, 0, canvas.width, canvas.height); }
    };
    const wake = () => {
      if (running) return;
      running = true;
      raf = requestAnimationFrame(frame);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const rect = target.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) { last = null; return; }
      pending = { x, y };
      wake();
    };
    const onLeave = () => { last = null; };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    /* au défilement, la page glisse sous un pointeur immobile : on repart d'un
       point neuf plutôt que de tracer un trait jusqu'à l'ancienne position */
    window.addEventListener('scroll', onLeave, { passive: true });
    const ro = new ResizeObserver(resize);
    ro.observe(target);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('scroll', onLeave);
      ro.disconnect();
    };
  }, [targetRef, color]);

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute left-0 top-0" />;
}
