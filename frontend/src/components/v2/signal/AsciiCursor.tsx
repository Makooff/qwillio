import { useEffect, useRef, type RefObject } from 'react';
import { prefersReducedMotion } from '../motion/reducedMotion';

/**
 * Le sillage du curseur, relevé image par image sur la référence : une bande
 * ÉTROITE de petits caractères (quatre rangées quand on balaie à
 * l'horizontale, trois colonnes à la verticale) posée SOUS le pointeur, qui
 * reste longtemps derrière lui avant de s'éteindre.
 *
 * Pas de point qui rattrape le pointeur : il donnait une tête en retard qui
 * ondulait derrière la souris, un serpent. Le pinceau est posé à chaque
 * événement du pointeur, et le trait entre deux événements n'est comblé que
 * s'ils sont proches (`BREAK`). Un geste lent fait donc un trait continu, un
 * geste rapide le casse en touches séparées, comme sur la vidéo : la vitesse
 * se lit dans les trous.
 *
 * Chaque cellule garde le MAXIMUM de ce qu'elle a reçu, pas une somme.
 * L'intensité choisit le caractère : `o` au cœur, `>` autour, puis `-` et `_`
 * dans la queue qui s'éteint en deux secondes environ.
 *
 * Coût : seules les cellules allumées sont visitées et redessinées (une liste
 * tenue à jour au tampon), dans le rectangle qu'elles occupent, et chaque
 * caractère est copié depuis une petite planche prérendue au lieu d'être
 * recomposé par `fillText`. La boucle s'arrête dès que tout est éteint.
 * Rien sur un écran tactile ni en mouvement réduit.
 */

const CELL_W = 10;
const CELL_H = 13;
const RADIUS_X = 17;        // demi-largeur du pinceau, en pixels CSS
const RADIUS_Y = 25;        // demi-hauteur : la bande fait quatre rangées
const DECAY = 0.976;        // par image à 60 i/s : ~2 s pour s'éteindre
const STEP = 4;             // un tampon tous les 4 px le long d'un trait comblé
const BREAK = 26;           // au-delà, deux événements ne sont plus reliés : le trait se coupe
const GLYPHS: Array<[number, string]> = [[0.7, 'o'], [0.42, '>'], [0.2, '-'], [0.07, '_']];
const ALPHA_STEPS = 16;     // l'opacité est arrondie : 16 niveaux ne se distinguent pas d'un continu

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
    let listed = new Uint8Array(0);
    let active = new Int32Array(0);
    let count = 0;
    let dpr = 1;
    /* la planche : chaque caractère rendu une fois, en blanc opaque, à la densité de l'écran */
    const sheet = document.createElement('canvas');
    const buildSheet = () => {
      sheet.width = Math.ceil(CELL_W * dpr) * GLYPHS.length;
      sheet.height = Math.ceil(CELL_H * dpr);
      const s = sheet.getContext('2d');
      if (!s) return;
      s.setTransform(dpr, 0, 0, dpr, 0, 0);
      s.font = '400 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      s.textAlign = 'center';
      s.textBaseline = 'middle';
      s.fillStyle = `rgb(${color})`;
      GLYPHS.forEach(([, g], k) => s.fillText(g, k * Math.ceil(CELL_W * dpr) / dpr + CELL_W / 2, CELL_H / 2));
    };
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
      listed = new Uint8Array(cols * rows);
      active = new Int32Array(cols * rows);
      count = 0;
      buildSheet();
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
          if (!listed[i]) { listed[i] = 1; active[count++] = i; }
        }
      }
    };

    /* le dernier point posé ; null quand le trait doit repartir de zéro */
    let last: { x: number; y: number } | null = null;
    let raf = 0;
    let running = false;
    let lastT = 0;
    /* le rectangle dessiné à l'image précédente, en pixels CSS : c'est lui qu'on efface */
    let dirty: [number, number, number, number] | null = null;
    const gw = () => Math.ceil(CELL_W * dpr);
    const gh = () => Math.ceil(CELL_H * dpr);

    const frame = (now: number) => {
      const dt = lastT ? Math.min(3, (now - lastT) / (1000 / 60)) : 1;
      lastT = now;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (dirty) ctx.clearRect(dirty[0], dirty[1], dirty[2] - dirty[0], dirty[3] - dirty[1]);
      const decay = Math.pow(DECAY, dt);
      const sw = gw();
      const sh = gh();
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      let kept = 0;
      for (let n = 0; n < count; n++) {
        const i = active[n];
        const v = field[i];
        if (v < 0.04) { field[i] = 0; listed[i] = 0; continue; }
        active[kept++] = i;
        field[i] = v * decay;
        let k = -1;
        for (let g = 0; g < GLYPHS.length; g++) { if (v >= GLYPHS[g][0]) { k = g; break; } }
        if (k < 0) continue;
        const a = Math.min(0.85, 0.35 + v * 0.5);
        ctx.globalAlpha = Math.round(a * ALPHA_STEPS) / ALPHA_STEPS;
        const px = Math.round((i % cols) * CELL_W * dpr);
        const py = Math.round(Math.floor(i / cols) * CELL_H * dpr);
        ctx.drawImage(sheet, k * sw, 0, sw, sh, px, py, sw, sh);
        if (px < x0) x0 = px;
        if (py < y0) y0 = py;
        if (px + sw > x1) x1 = px + sw;
        if (py + sh > y1) y1 = py + sh;
      }
      count = kept;
      ctx.globalAlpha = 1;
      dirty = kept ? [x0, y0, x1, y1] : null;
      if (kept) raf = requestAnimationFrame(frame);
      else { running = false; lastT = 0; }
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
      if (last) {
        const dist = Math.hypot(x - last.x, y - last.y);
        /* proche : on comble le trait ; loin : le geste est rapide, on laisse le trou */
        if (dist <= BREAK) {
          const n = Math.max(1, Math.ceil(dist / STEP));
          for (let s = 1; s <= n; s++) stamp(last.x + (x - last.x) * (s / n), last.y + (y - last.y) * (s / n));
        } else stamp(x, y);
      } else stamp(x, y);
      last = { x, y };
      wake();
    };
    /* hors de la zone, ou au défilement (la page glisse sous un pointeur
       immobile) : on repart d'un point neuf plutôt que de tracer un trait
       jusqu'à l'ancienne position */
    const onLeave = () => { last = null; };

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
