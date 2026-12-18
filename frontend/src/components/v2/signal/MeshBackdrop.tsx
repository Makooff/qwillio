import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../motion/reducedMotion';

/**
 * Le fond du hero « Signal » : de grandes masses lavande, indigo et blanc qui
 * se déforment lentement, comme un ciel peint qu'on regarde bouger.
 *
 * Un seul shader plein écran (bruit fractal replié deux fois sur lui-même,
 * « domain warping »). Il est calculé à la MOITIÉ de la résolution affichée :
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
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = uv * vec2(uRes.x / uRes.y, 1.0) * 1.15;
  float t = uTime * 0.045;

  vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3) - t * 0.8));
  vec2 r = vec2(fbm(p + 2.4 * q + vec2(1.7, 9.2) + t * 0.6),
                fbm(p + 2.4 * q + vec2(8.3, 2.8) - t * 0.4));
  float f = fbm(p + 2.0 * r);

  vec3 white    = vec3(0.957, 0.957, 1.000);
  vec3 lavender = vec3(0.796, 0.776, 1.000);
  vec3 peri     = vec3(0.580, 0.553, 0.980);
  vec3 indigo   = vec3(0.420, 0.337, 0.965);
  vec3 violet   = vec3(0.631, 0.475, 1.000);
  vec3 deep     = vec3(0.180, 0.200, 0.820);

  vec3 col = mix(indigo, peri, smoothstep(0.30, 0.52, f));
  col = mix(col, lavender, smoothstep(0.50, 0.66, f));
  col = mix(col, white, smoothstep(0.62, 0.80, f + 0.16 * q.y));
  col = mix(col, violet, smoothstep(0.6, 1.0, r.x) * 0.45 * uv.x);
  col = mix(col, indigo, smoothstep(0.75, 1.15, length(r)) * 0.5);
  /* la masse bleue profonde du coin bas gauche */
  float corner = smoothstep(0.85, 0.0, length((uv - vec2(-0.05, -0.1)) * vec2(1.25, 1.6)) - 0.12 * f);
  col = mix(col, deep, corner * 0.85);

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
    if (!gl) return;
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

    const SCALE = 0.5;
    const resize = () => {
      const w = Math.max(1, Math.round(canvas.clientWidth * SCALE));
      const h = Math.max(1, Math.round(canvas.clientHeight * SCALE));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uRes, w, h);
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
    const draw = (now: number) => {
      darkShown += (dark - darkShown) * 0.08;
      gl.uniform1f(uDark, darkShown);
      gl.uniform1f(uTime, offset + now / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      draw(now);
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
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; start(); });
    io.observe(canvas);
    const onVis = () => start();
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
      media?.removeEventListener?.('change', readTheme);
      document.removeEventListener('visibilitychange', onVis);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block h-full w-full ${className}`}
    />
  );
}
