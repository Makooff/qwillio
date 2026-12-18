import type { Scene } from '../HeroPhones';

/**
 * Les deux écrans des iPhones 3D, peints sur un canevas 2D qui devient la
 * texture de l'écran. Même contenu que `HeroPhones` (mêmes scènes, même
 * horloge, mêmes mots qui s'écrivent), redessiné ici parce qu'un écran WebGL
 * ne peut pas afficher du DOM.
 *
 * Tout est écrit en POINTS iOS puis multiplié par `S` : le canevas fait
 * 430 × 932 points, la taille logique d'un grand iPhone, soit 1075 × 2330 px.
 */

export const PT_W = 430;
export const PT_H = 932;
export const S = 2.5;
export const PX_W = PT_W * S;
export const PX_H = PT_H * S;

const INDIGO = '#7349FE';
const FONT = '-apple-system, "SF Pro Display", "SF Pro Text", system-ui, "Segoe UI", Roboto, sans-serif';

const font = (ctx: CanvasRenderingContext2D, size: number, weight = 400) => {
  ctx.font = `${weight} ${size * S}px ${FONT}`;
};

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Coupe un texte en lignes qui tiennent dans `max` pixels. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > max && line) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

function statusBar(ctx: CanvasRenderingContext2D, color: string, time = '14:32') {
  ctx.fillStyle = color;
  font(ctx, 17, 600);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(time, 62 * S, 31 * S);
  /* réseau, wifi, batterie : des formes simples, c'est ce qu'on lit à cette taille */
  const bx = 330 * S;
  for (let i = 0; i < 4; i++) {
    const h = (4 + i * 2.6) * S;
    rrect(ctx, bx + i * 5.2 * S, 37 * S - h, 3.4 * S, h, 1 * S);
    ctx.fill();
  }
  ctx.lineWidth = 2.2 * S;
  ctx.strokeStyle = color;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(361 * S, 38 * S, (3 + i * 3.6) * S, -Math.PI * 0.75, -Math.PI * 0.25);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.2 * S;
  rrect(ctx, 377 * S, 25 * S, 25 * S, 12.5 * S, 3.8 * S);
  ctx.stroke();
  ctx.globalAlpha = 1;
  rrect(ctx, 379.2 * S, 27.2 * S, 19 * S, 8.1 * S, 2.2 * S);
  ctx.fill();
}

function homeIndicator(ctx: CanvasRenderingContext2D, color: string) {
  ctx.fillStyle = color;
  rrect(ctx, (PT_W / 2 - 70) * S, (PT_H - 13) * S, 140 * S, 5 * S, 2.5 * S);
  ctx.fill();
}

/** L'app Qwillio pendant l'appel : les deux répliques s'écrivent mot à mot. */
export function paintCall(ctx: CanvasRenderingContext2D, scene: Scene, caller: string, agent: string, seconds: number) {
  ctx.fillStyle = '#F2F2F7';
  ctx.fillRect(0, 0, PX_W, PX_H);
  statusBar(ctx, '#000');

  /* l'étiquette de l'entreprise */
  font(ctx, 13, 600);
  const label = `QWILLIO · ${scene.biz.toUpperCase()}`;
  const lw = ctx.measureText(label).width + 40 * S;
  const lx = (PX_W - lw) / 2;
  ctx.fillStyle = '#fff';
  rrect(ctx, lx, 96 * S, lw, 30 * S, 15 * S);
  ctx.fill();
  ctx.fillStyle = '#30D158';
  ctx.beginPath();
  ctx.arc(lx + 17 * S, 111 * S, 4 * S, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = INDIGO;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx + 28 * S, 111.5 * S);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#000';
  font(ctx, 30, 600);
  ctx.fillText(scene.who, PX_W / 2, 168 * S);
  ctx.fillStyle = '#8E8E93';
  font(ctx, 16, 400);
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(Math.floor(seconds % 60)).padStart(2, '0');
  ctx.fillText(`${mm}:${ss}`, PX_W / 2, 198 * S);

  /* les bulles, posées depuis le bas : la dernière réplique reste au-dessus des boutons */
  font(ctx, 22, 400);
  const lineH = 28 * S;
  const padX = 17 * S;
  const padY = 13 * S;
  const maxW = PX_W * 0.82 - padX * 2;
  const bubbles = [
    { agent: false, text: caller },
    { agent: true, text: agent },
  ].filter((b) => b.text);
  const sized = bubbles.map((b) => {
    const lines = wrap(ctx, b.text, maxW);
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + padX * 2;
    return { ...b, lines, w, h: lines.length * lineH + padY * 2 };
  });
  let y = (PT_H - 190) * S;
  for (let i = sized.length - 1; i >= 0; i--) {
    const b = sized[i];
    y -= b.h;
    const x = b.agent ? PX_W - 16 * S - b.w : 16 * S;
    ctx.fillStyle = b.agent ? INDIGO : '#fff';
    rrect(ctx, x, y, b.w, b.h, 23 * S);
    ctx.fill();
    ctx.fillStyle = b.agent ? '#fff' : '#000';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    b.lines.forEach((l, j) => ctx.fillText(l, x + padX, y + padY + lineH * (j + 0.5)));
    y -= 12 * S;
  }

  /* les commandes d'appel */
  const cy = (PT_H - 112) * S;
  const keys = [
    { x: 105, fill: '#E5E5EA', draw: 'mute' },
    { x: 215, fill: '#FF3B30', draw: 'end' },
    { x: 325, fill: '#E5E5EA', draw: 'speaker' },
  ];
  for (const k of keys) {
    ctx.fillStyle = k.fill;
    ctx.beginPath();
    ctx.arc(k.x * S, cy, 34 * S, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = k.draw === 'end' ? '#fff' : '#1C1C1E';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 3.4 * S;
    ctx.lineCap = 'round';
    if (k.draw === 'end') {
      /* le combiné posé */
      ctx.save();
      ctx.translate(k.x * S, cy);
      ctx.rotate(Math.PI * 0.75);
      ctx.beginPath();
      ctx.arc(0, 0, 11 * S, -0.35 * Math.PI, 0.35 * Math.PI);
      ctx.lineWidth = 6 * S;
      ctx.stroke();
      ctx.restore();
    } else if (k.draw === 'mute') {
      rrect(ctx, (k.x - 5) * S, cy - 14 * S, 10 * S, 18 * S, 5 * S);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(k.x * S, cy - 3 * S, 10 * S, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(k.x * S, cy + 7 * S);
      ctx.lineTo(k.x * S, cy + 13 * S);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo((k.x - 11) * S, cy - 5 * S);
      ctx.lineTo((k.x - 5) * S, cy - 5 * S);
      ctx.lineTo((k.x + 2) * S, cy - 12 * S);
      ctx.lineTo((k.x + 2) * S, cy + 12 * S);
      ctx.lineTo((k.x - 5) * S, cy + 5 * S);
      ctx.lineTo((k.x - 11) * S, cy + 5 * S);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc((k.x + 4) * S, cy, 9 * S, -0.3 * Math.PI, 0.3 * Math.PI);
      ctx.stroke();
    }
  }
  homeIndicator(ctx, '#000');
}

export type LockItem = { top: string; title: string; desc: string; time: string };

/** L'écran verrouillé du gérant : l'issue de chaque appel tombe en notification. */
export function paintLock(
  ctx: CanvasRenderingContext2D,
  opts: { date: string; items: LockItem[]; wallpaper: HTMLImageElement | null; icon: HTMLImageElement | null; enter: number },
) {
  const { wallpaper, icon, items, date, enter } = opts;
  if (wallpaper && wallpaper.naturalWidth) {
    const r = Math.max(PX_W / wallpaper.naturalWidth, PX_H / wallpaper.naturalHeight);
    const w = wallpaper.naturalWidth * r;
    const h = wallpaper.naturalHeight * r;
    ctx.drawImage(wallpaper, (PX_W - w) / 2, (PX_H - h) / 2, w, h);
  } else {
    const g = ctx.createLinearGradient(0, 0, PX_W, PX_H);
    g.addColorStop(0, '#7b6cf6');
    g.addColorStop(1, '#1b1d5a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, PX_W, PX_H);
  }
  /* un voile en haut, pour que l'heure se lise sur n'importe quel fond */
  const veil = ctx.createLinearGradient(0, 0, 0, PX_H * 0.45);
  veil.addColorStop(0, 'rgba(0,0,0,0.28)');
  veil.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, PX_W, PX_H * 0.45);

  statusBar(ctx, '#fff', '');
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  font(ctx, 21, 600);
  ctx.fillText(date, PX_W / 2, 112 * S);
  ctx.fillStyle = '#fff';
  font(ctx, 104, 700);
  ctx.fillText('14:32', PX_W / 2, 194 * S);

  /* la pile : la plus récente en haut, elle descend en place quand elle arrive */
  let y = 300 * S;
  items.forEach((n, i) => {
    const t = i === 0 ? enter : 1;
    const ease = 1 - Math.pow(1 - t, 3);
    const h = 84 * S;
    const x = 12 * S;
    const w = PX_W - 24 * S;
    ctx.save();
    ctx.globalAlpha = ease;
    ctx.translate(0, (1 - ease) * -20 * S);
    ctx.fillStyle = 'rgba(245,245,250,0.82)';
    rrect(ctx, x, y, w, h, 24 * S);
    ctx.fill();
    if (icon && icon.naturalWidth) {
      ctx.save();
      rrect(ctx, x + 14 * S, y + 21 * S, 40 * S, 40 * S, 10 * S);
      ctx.clip();
      ctx.drawImage(icon, x + 14 * S, y + 21 * S, 40 * S, 40 * S);
      ctx.restore();
    }
    const tx = x + 66 * S;
    const tw = w - 66 * S - 16 * S;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(60,60,67,0.7)';
    font(ctx, 13, 500);
    ctx.fillText(n.top, tx, y + 20 * S);
    ctx.textAlign = 'right';
    ctx.fillText(n.time, x + w - 16 * S, y + 20 * S);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#000';
    font(ctx, 16, 600);
    ctx.fillText(ellipsize(ctx, n.title, tw), tx, y + 41 * S);
    font(ctx, 15, 400);
    ctx.fillStyle = 'rgba(0,0,0,0.82)';
    ctx.fillText(ellipsize(ctx, n.desc, tw), tx, y + 62 * S);
    ctx.restore();
    y += h + 9 * S;
  });

  /* lampe et appareil photo */
  for (const cx of [68, PT_W - 68]) {
    ctx.fillStyle = 'rgba(30,30,40,0.42)';
    ctx.beginPath();
    ctx.arc(cx * S, (PT_H - 86) * S, 25 * S, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  rrect(ctx, (68 - 5) * S, (PT_H - 97) * S, 10 * S, 22 * S, 2.5 * S);
  ctx.fill();
  rrect(ctx, (PT_W - 68 - 12) * S, (PT_H - 94) * S, 24 * S, 17 * S, 4 * S);
  ctx.fill();
  ctx.fillStyle = 'rgba(30,30,40,0.9)';
  ctx.beginPath();
  ctx.arc((PT_W - 68) * S, (PT_H - 85.5) * S, 5 * S, 0, Math.PI * 2);
  ctx.fill();
  homeIndicator(ctx, '#fff');
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}
