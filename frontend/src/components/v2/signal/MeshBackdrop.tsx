import { useEffect, useRef } from 'react';
import { isScrolling } from './scrollActivity';
import { prefersReducedMotion } from '../motion/reducedMotion';

/**
 * Le fond du hero « Signal », relevé image par image sur la référence : une
 * bande claire, blanche et lavande, qui traverse en diagonale du bas gauche au
 * haut droit ; du pervenche au-dessus, de l'indigo violacé en dessous ; un bas
 * qui plonge en bleu nuit à gauche et en violet sombre à droite ; et un grain
 * d'eau, des traits fins couchés dans le sens de la bande.
 *
 * Un seul shader plein écran (bruit fractal qui tord la bande, « domain
 * warping »). Il est calculé à la MOITIÉ de la résolution affichée :
 * les formes sont si douces que la différence ne se voit pas, et le coût GPU
 * est divisé par quatre. Il s'arrête hors champ et onglet caché, et ne rend
 * qu'une image quand le mouvement est réduit. Sans WebGL, le dégradé CSS posé
 * en fond du conteneur reste seul, et il porte les mêmes couleurs.
 */

const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uDark;
uniform float uView;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}

void main(){
  /* le repère est celui du PREMIER écran, ancré en haut : le ciel descend
     sous le hero, et étirer la composition sur toute sa hauteur la noierait
     dans le fondu noir. Plus bas, les mêmes formules continuent. */
  vec2 uv = vec2(gl_FragCoord.x / uRes.x, 1.0 - (uRes.y - gl_FragCoord.y) / uView);
  float asp = uRes.x / uView;
  vec2 p = vec2(uv.x * asp, uv.y);
  float t = uTime * 0.085;

  /* repère de la bande : le long de la diagonale bas gauche → haut droite,
     et en travers (positif vers le haut gauche) */
  vec2 dir = normalize(vec2(asp, 1.0));
  vec2 nrm = vec2(-dir.y, dir.x);
  vec2 d = p - vec2(asp * 0.5, 0.5);
  float along = dot(d, dir);
  float across = dot(d, nrm);

  vec2 q = vec2(fbm(p * 1.3 + vec2(0.0, t)), fbm(p * 1.3 + vec2(5.2, 1.3) - t * 0.8));
  float w = fbm(vec2(along * 1.6 - t * 0.7, across * 1.4) + 2.0 * q);
  float s = across + (w - 0.5) * 0.38 + 0.07 * sin(along * 2.4 + t * 1.6);

  /* à gauche le pervenche qui fonce vers le bleu, à droite l'indigo violacé */
  vec3 left  = mix(vec3(0.60, 0.66, 0.94), vec3(0.40, 0.48, 0.92), smoothstep(0.08, 0.62, s + (q.x - 0.5) * 0.45));
  vec3 right = mix(vec3(0.66, 0.65, 0.98), vec3(0.46, 0.45, 0.95), smoothstep(0.04, 0.55, -s + (q.y - 0.5) * 0.45));
  vec3 col = mix(right, left, smoothstep(-0.14, 0.14, s));

  /* la bande claire, plus large et plus blanche par endroits */
  float bw = 0.2 + 0.12 * fbm(vec2(along * 1.2 + t * 0.5, 3.7));
  float band = exp(-(s * s) / (bw * bw));
  band *= 0.7 + 0.55 * fbm(vec2(along * 2.6 + t, across * 3.0 + 1.9));
  band *= smoothstep(-0.95, -0.35, along);
  band = clamp(band, 0.0, 1.0);
  col = mix(col, vec3(0.84, 0.87, 0.99), band);
  col = mix(col, vec3(0.97, 0.97, 1.0), smoothstep(0.72, 1.0, band) * 0.75);

  /* le bas plonge : bleu nuit à gauche, violet sombre à droite */
  vec3 bottom = mix(vec3(0.04, 0.10, 0.41), vec3(0.20, 0.15, 0.43), smoothstep(0.1, 0.8, uv.x));
  float low = smoothstep(0.5, 0.0, uv.y + (w - 0.5) * 0.25);
  float corner = smoothstep(0.85, 0.05, length(uv * vec2(1.0, 1.35)) + (w - 0.5) * 0.3);
  col = mix(col, bottom, clamp(low * 0.85 + corner * 0.9, 0.0, 1.0));

  /* la mise au point macro : comme de l'eau filmée de très près, la bande
     claire est le plan net. Là, le grain est fin et piqué, des traits couchés
     dans le sens de la bande. En s'en éloignant, la profondeur de champ
     s'ouvre : les mêmes gouttes deviennent des halos ronds, plus gros, plus
     doux, avec un léger liseré, et elles glissent plus vite (plus proches de
     l'objectif). */
  float focus = exp(-(s * s) / 0.045);

  vec2 sp = vec2(along * 22.0 - t * 2.5, across * 140.0);
  float n = noise(sp) * noise(sp * vec2(1.9, 0.55) + 3.1);
  float speck = smoothstep(0.42, 0.72, n);
  col += speck * (0.015 + 0.075 * band) * focus * (1.0 - low);

  float bokeh = 0.0;
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float scale = 7.0 - fk * 3.0;
    vec2 g = vec2(along - t * (0.25 + fk * 0.2), across) * scale + fk * 17.3;
    vec2 cell = floor(g);
    vec2 fr = fract(g);
    float h = hash(cell + fk * 31.7);
    if (h > 0.55) {
      vec2 c = vec2(0.25 + 0.5 * hash(cell + 7.1), 0.25 + 0.5 * hash(cell + 3.9));
      float rad = 0.18 + 0.2 * hash(cell + 1.3);
      float dd = length(fr - c);
      float disk = smoothstep(rad, rad * 0.35, dd);
      float rim = smoothstep(rad * 0.65, rad * 0.95, dd) * disk;
      bokeh += (disk * 0.55 + rim * 0.45) * (h - 0.55) * 2.2;
    }
  }
  col += bokeh * (1.0 - focus) * (0.05 + 0.08 * smoothstep(-0.2, 0.4, s)) * (1.0 - low);

  /* thème sombre : mêmes formes, plus de nuit */
  vec3 night = col * vec3(0.30, 0.30, 0.42);
  col = mix(col, night, uDark);

  /* grain léger, pour que le dégradé ne fasse pas de paliers */
  col += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.022;
  gl_FragColor = vec4(col, 1.0);
}
`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { gl.deleteShader(s); return null; }
  return s;
}

/** Vrai quand le site est en thème sombre, réglé ou hérité du système. */
export function siteIsDark(): boolean {
  if (typeof document === 'undefined') return false;
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr) return attr === 'dark';
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
}

export default function MeshBackdrop({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    /* un contexte perdu peint le canevas en blanc PAR-DESSUS le dégradé CSS :
       on le cache, et le fond de secours reste visible */
    if (!gl || gl.isContextLost()) { canvas.style.visibility = 'hidden'; return; }
    canvas.style.visibility = '';
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(prog, 'uRes');
    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uDark = gl.getUniformLocation(prog, 'uDark');
    const uView = gl.getUniformLocation(prog, 'uView');

    /* le ciel est flou par nature : tramé au tiers de la taille d'affichage puis
       étiré, il ne perd rien de visible, et coûte moitié moins qu'à 0,5 */
    const SCALE = 0.35;
    const resize = () => {
      const w = Math.max(1, Math.round(canvas.clientWidth * SCALE));
      const h = Math.max(1, Math.round(canvas.clientHeight * SCALE));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uRes, w, h);
      gl.uniform1f(uView, Math.max(1, Math.round(Math.min(canvas.clientHeight, window.innerHeight) * SCALE)));
    };

    /* le thème peut changer pendant que la page est ouverte */
    let dark = siteIsDark() ? 1 : 0;
    let darkShown = dark;
    let redrawStill = () => {};
    const readTheme = () => { dark = siteIsDark() ? 1 : 0; redrawStill(); };
    const mo = new MutationObserver(readTheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    media?.addEventListener?.('change', readTheme);

    const reduced = prefersReducedMotion();
    /* l'horloge démarre ailleurs qu'à zéro, sinon la première image est toujours la même */
    const offset = 37 + Math.random() * 40;
    let raf = 0;
    let visible = true;
    /* le canevas naît transparent et se fond par-dessus le ciel CSS après sa
       première image : sans ça il remplaçait le dégradé d'un coup, et
       l'arrivée sur la page avait l'air de buguer */
    let shown = false;
    const draw = (now: number) => {
      darkShown += (dark - darkShown) * 0.08;
      gl.uniform1f(uDark, darkShown);
      gl.uniform1f(uTime, offset + now / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!shown) { shown = true; canvas.style.opacity = '1'; }
    };
    /* il se déforme lentement : 30 images par seconde suffisent, et pendant un
       défilement il attend (voir scrollActivity) pour laisser la carte graphique
       au navigateur */
    let lastDraw = 0;
    const loop = (now: number) => {
      if (now - lastDraw >= 32 && !isScrolling(now)) { lastDraw = now; draw(now); }
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      if (reduced) { darkShown = dark; draw(0); return; }
      if (visible && !document.hidden) raf = requestAnimationFrame(loop);
    };

    /* sans animation, un changement de thème repeint l'unique image */
    redrawStill = () => { if (reduced) { darkShown = dark; draw(0); } };
    resize();
    start();
    const ro = new ResizeObserver(() => { resize(); if (reduced) draw(0); });
    ro.observe(canvas);
    const onWin = () => { resize(); if (reduced) draw(0); };
    window.addEventListener('resize', onWin);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; start(); });
    io.observe(canvas);
    const onVis = () => start();
    document.addEventListener('visibilitychange', onVis);
    const onLost = () => { cancelAnimationFrame(raf); canvas.style.visibility = 'hidden'; };
    canvas.addEventListener('webglcontextlost', onLost);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', onWin);
      io.disconnect();
      mo.disconnect();
      media?.removeEventListener?.('change', readTheme);
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('webglcontextlost', onLost);
      /* pas de loseContext() ici : le canevas peut être remonté (StrictMode,
         rechargement à chaud) et getContext rendrait alors ce contexte mort.
         On libère ce qu'on a créé ; le contexte part avec le canevas. */
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buf);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ opacity: 0 }}
      className={`pointer-events-none block h-full w-full transition-opacity duration-[900ms] ease-out motion-reduce:transition-none ${className}`}
    />
  );
}
