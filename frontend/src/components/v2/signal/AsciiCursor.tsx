import { useEffect, useRef, type RefObject } from 'react';
import { prefersReducedMotion } from '../motion/reducedMotion';

/**
 * Le sillage du curseur, relevé image par image sur la référence : une bande
 * ÉTROITE de petits caractères (quatre rangées quand on balaie à
 * l'horizontale, trois colonnes à la verticale) qui suit le pointeur avec un
 * léger retard et reste longtemps derrière lui avant de s'éteindre.
 *
 * Le pinceau ne suit pas le pointeur lui-même mais un point qui le rattrape
 * (un pas de 22 % par image) : c'est ce qui donne la tête en retard d'une
 * cinquantaine de pixels, et le trait qui continue de se dessiner une fraction
 * de seconde après l'arrêt de la souris. Chaque cellule garde le MAXIMUM de ce
 * qu'elle a reçu, pas une somme : un passage lent ne sature pas, un passage
 * rapide ne laisse pas de trous. L'intensité choisit le caractère : `o` à la
 * tête, `>` juste derrière (quel que soit le sens), puis `-` et `_` dans la
 * queue qui s'éteint en deux secondes environ.
 *
 * La boucle ne tourne que tant qu'il reste quelque chose d'allumé : immobile,
 * la souris ne coûte rien. Rien sur un écran tactile ni en mouvement réduit.
 */

const CELL_W = 10;
const CELL_H = 13;
const RADIUS_X = 17;        // demi-largeur du pinceau, en pixels CSS
const RADIUS_Y = 25;        // demi-hauteur : la bande fait quatre rangées
const FOLLOW = 0.22;        // part de l'écart rattrapée à chaque image (60 i/s)
const DECAY = 0.976;        // par image à 60 i/s : ~2 s pour s'éteindre
const STEP = 4;             // un tampon tous les 4 px le long du geste
const GLYPHS: Array<[number, string]> = [[0.7, 'o'], [0.42, '>'], [0.2, '-'], [0.07, '_']];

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

    /* un tampon elliptique : plein au centre, nul au bord, gardé au maximum */
    const stamp = (x: number, y: number) => {
      const c0 = Math.max(0, Math.floor((x - RADIUS_X) / CELL_W));
      const c1 = Math.min(cols - 1, Math.ceil((x + RADIUS_X) / CELL_W));
      const r0 = Math.max(0, Math.floor((y - RADIUS_Y) / CELL_H));
      const r1 = Math.min(rows - 1, Math.ceil((y + RADIUS_Y) / CELL_H));
      for (let r = r0; r <= r1; r++) {
        const dy = (r * CELL_H + CELL_H / 2 - y) / RADIUS_Y;
        for (let c = c0; c <= c1; c++) {
          const dx = (c * CELL_W + CELL_W / 2 - x) / RADIUS_X;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d >= 1) continue;
          const i = r * cols + c;
          const v = Math.pow(1 - d, 0.7);
          if (v > field[i]) field[i] = v;
        }
      }
    };

    /* le pointeur réel, et le point qui le rattrape (c'est lui qui peint) */
    let pointer: { x: number; y: number } | null = null;
    let pen: { x: number; y: number } | null = null;
    let raf = 0;
    let running = false;
    let lastT = 0;

    const frame = (now: number) => {
      const dt = lastT ? Math.min(3, (now - lastT) / (1000 / 60)) : 1;
      lastT = now;
      let chasing = false;
      if (pointer) {
        if (!pen) { pen = { ...pointer }; stamp(pen.x, pen.y); }
        const k = 1 - Math.pow(1 - FOLLOW, dt);
        const nx = pen.x + (pointer.x - pen.x) * k;
        const ny = pen.y + (pointer.y - pen.y) * k;
        const dist = Math.hypot(nx - pen.x, ny - pen.y);
        if (dist > 0.3) {
          chasing = true;
          const n = Math.max(1, Math.ceil(dist / STEP));
          for (let s = 1; s <= n; s++) {
            const t = s / n;
            stamp(pen.x + (nx - pen.x) * t, pen.y + (ny - pen.y) * t);
          }
        }
        pen.x = nx;
        pen.y = ny;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = '400 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const decay = Math.pow(DECAY, dt);
      let alive = false;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          const v = field[i];
          if (v < 0.04) { field[i] = 0; continue; }
          alive = true;
          field[i] = v * decay;
          let glyph = '';
          for (const [min, g] of GLYPHS) { if (v >= min) { glyph = g; break; } }
          if (!glyph) continue;
          ctx.fillStyle = `rgba(${color},${Math.min(0.85, 0.35 + v * 0.5).toFixed(3)})`;
          ctx.fillText(glyph, c * CELL_W + CELL_W / 2, r * CELL_H + CELL_H / 2);
        }
      }
      if (alive || chasing) raf = requestAnimationFrame(frame);
      else { running = false; lastT = 0; ctx.clearRect(0, 0, canvas.width, canvas.height); }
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
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) { pointer = null; pen = null; return; }
      pointer = { x, y };
      wake();
    };
    /* hors de la zone, ou au défilement (la page glisse sous un pointeur
       immobile) : on repart d'un point neuf plutôt que de tracer un trait
       jusqu'à l'ancienne position */
    const onLeave = () => { pointer = null; pen = null; };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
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
