import type { Scene } from '../HeroPhones';

/**
 * Les deux écrans des iPhones 3D, peints sur un canevas 2D qui devient la
 * texture de l'écran. Même contenu que `HeroPhones` (mêmes scènes, même
 * horloge, mêmes mots qui s'écrivent), redessiné ici parce qu'un écran WebGL
 * ne peut pas afficher du DOM.
 *
 * Tout est écrit en POINTS iOS puis multiplié par `S` : le canevas fait
 * 430 × 932 points, la taille logique d'un grand iPhone, soit 860 × 1864 px.
 * Le téléphone ne dépasse pas 1100 px de haut à l'écran même en densité 2 :
 * plus de pixels ne se verraient pas, et chaque image d'une transition
 * renvoie le canevas entier à la carte graphique (6 Mo au lieu de 10).
 */

export const PT_W = 430;
export const PT_H = 932;
export const S = 2;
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
/** Ce qu'une réplique montre à l'instant : combien de mots, et l'opacité du dernier. */
export type Reveal = { words: number; tail: number; enter: number };
export const HIDDEN: Reveal = { words: 0, tail: 0, enter: 0 };

const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/**
 * L'écran d'appel, celui d'iOS. Une bulle épouse les mots déjà dits, et
 * passe de sa taille à N-1 mots à sa taille à N mots au rythme du fondu du
 * dernier mot : elle s'étire au lieu de sauter, et la pile glisse avec elle.
 * (Taillée sur le texte final, elle restait à moitié vide pendant l'écriture.)
 */
export function paintCall(
  ctx: CanvasRenderingContext2D, scene: Scene, caller: Reveal, agent: Reveal, seconds: number,
  labels: readonly string[] = ['haut-parleur', 'FaceTime', 'silence', 'ajouter', 'fin', 'clavier'],
) {
  /* l'écran d'appel d'iOS, au gabarit du kit du site (InCallScreen, IosKit.tsx) :
     fond noir du système, pastille verte autour de l'heure, durée en gris
     au-dessus du nom en 36 pt, touches rondes de 78 pt en #333 avec leur
     libellé. Mêmes cotes que le kit, mises à l'échelle de ce canevas plus haut. */
  /* le fond d'un appel sur iOS 17 : l'affiche du contact, sombre et floue,
     qui descend vers le noir, jamais un noir plat */
  const bg = ctx.createLinearGradient(0, 0, 0, PX_H);
  bg.addColorStop(0, '#2b2d3a');
  bg.addColorStop(0.45, '#15161d');
  bg.addColorStop(1, '#050507');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, PX_W, PX_H);
  ctx.fillStyle = '#30D158';
  rrect(ctx, 35 * S, 20 * S, 54 * S, 22 * S, 11 * S);
  ctx.fill();
  statusBar(ctx, '#fff');

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(235,235,245,0.6)';
  font(ctx, 18, 400);
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(Math.floor(seconds % 60)).padStart(2, '0');
  ctx.fillText(`${mm}:${ss}`, PX_W / 2, 116 * S);
  ctx.fillStyle = '#fff';
  font(ctx, 36, 400);
  ctx.fillText(scene.who, PX_W / 2, 158 * S);
  ctx.fillStyle = 'rgba(235,235,245,0.6)';
  font(ctx, 15, 400);
  ctx.fillText(`Qwillio · ${scene.biz}`, PX_W / 2, 192 * S);

  /* les bulles, posées depuis le bas : la dernière réplique reste au-dessus des boutons */
  font(ctx, 22, 400);
  const lineH = 28 * S;
  const padX = 17 * S;
  const padY = 13 * S;
  const gap = 12 * S;
  const maxW = PX_W * 0.82 - padX * 2;
  const sized = [
    { agent: false, text: scene.caller, r: caller },
    { agent: true, text: scene.agent, r: agent },
  ].filter((b) => b.r.words > 0).map((b) => {
    const all = b.text.split(' ');
    const size = (n: number) => {
      const ls = wrap(ctx, all.slice(0, Math.max(1, n)).join(' '), maxW);
      return { ls, w: Math.max(...ls.map((l) => ctx.measureText(l).width)) + padX * 2, h: ls.length * lineH + padY * 2 };
    };
    const now = size(b.r.words);
    const before = b.r.words > 1 ? size(b.r.words - 1) : now;
    const g = easeOut(b.r.tail);
    return {
      ...b, lines: now.ls,
      w: before.w + (now.w - before.w) * g,
      h: before.h + (now.h - before.h) * g,
    };
  });
  let y = 494 * S;
  for (let i = sized.length - 1; i >= 0; i--) {
    const b = sized[i];
    const e = easeOut(b.r.enter);
    /* la bulle qui arrive pousse les autres à mesure qu'elle prend sa place */
    y -= (b.h + gap) * e;
    const x = b.agent ? PX_W - 16 * S - b.w : 16 * S;
    const top = y + gap * e;
    ctx.save();
    ctx.globalAlpha = e;
    /* elle grandit depuis son coin d'origine, comme une bulle de Messages */
    const ox = b.agent ? x + b.w : x;
    const oy = top + b.h;
    const k = 0.92 + 0.08 * e;
    ctx.translate(ox, oy);
    ctx.scale(k, k);
    ctx.translate(-ox, -oy + (1 - e) * 10 * S);
    ctx.fillStyle = b.agent ? INDIGO : '#262628';
    rrect(ctx, x, top, b.w, b.h, 23 * S);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let n = 0;
    const space = ctx.measureText(' ').width;
    b.lines.forEach((l, j) => {
      let wx = x + padX;
      for (const word of l.split(' ')) {
        n += 1;
        if (n > b.r.words) break;
        ctx.globalAlpha = e * (n === b.r.words ? b.r.tail : 1);
        ctx.fillText(word, wx, top + padY + lineH * (j + 0.5));
        wx += ctx.measureText(word).width + space;
      }
    });
    ctx.restore();
  }

  /* les commandes d'appel, disposition d'iOS : haut-parleur, FaceTime, silence,
     puis ajouter, raccrocher, clavier */
  const keys: Array<{ x: number; y: number; draw: string }> = [
    { x: 113, y: 553, draw: 'speaker' },
    { x: 215, y: 553, draw: 'video' },
    { x: 317, y: 553, draw: 'mute' },
    { x: 113, y: 681, draw: 'more' },
    { x: 215, y: 681, draw: 'end' },
    { x: 317, y: 681, draw: 'keypad' },
  ];
  keys.forEach((k, n) => {
    const cx = k.x * S;
    const cy = k.y * S;
    /* les touches d'iOS 17 sont du verre dépoli posé sur le fond, pas un gris plein */
    ctx.fillStyle = k.draw === 'end' ? '#FF3B30' : 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.arc(cx, cy, 39 * S, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    font(ctx, 13, 400);
    ctx.fillText(labels[n] ?? '', cx, cy + 55 * S);
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#fff';
    ctx.lineWidth = 3 * S;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (k.draw === 'end') {
      /* le combiné posé */
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI * 0.75);
      ctx.beginPath();
      ctx.arc(0, 0, 12 * S, -0.35 * Math.PI, 0.35 * Math.PI);
      ctx.lineWidth = 7 * S;
      ctx.stroke();
      ctx.restore();
    } else if (k.draw === 'mute') {
      rrect(ctx, cx - 5 * S, cy - 14 * S, 10 * S, 18 * S, 5 * S);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy - 3 * S, 10 * S, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy + 7 * S);
      ctx.lineTo(cx, cy + 13 * S);
      ctx.stroke();
    } else if (k.draw === 'speaker') {
      ctx.beginPath();
      ctx.moveTo(cx - 13 * S, cy - 5 * S);
      ctx.lineTo(cx - 7 * S, cy - 5 * S);
      ctx.lineTo(cx, cy - 12 * S);
      ctx.lineTo(cx, cy + 12 * S);
      ctx.lineTo(cx - 7 * S, cy + 5 * S);
      ctx.lineTo(cx - 13 * S, cy + 5 * S);
      ctx.closePath();
      ctx.fill();
      for (const r of [7, 13]) {
        ctx.beginPath();
        ctx.arc(cx + 2 * S, cy, r * S, -0.28 * Math.PI, 0.28 * Math.PI);
        ctx.stroke();
      }
    } else if (k.draw === 'video') {
      rrect(ctx, cx - 15 * S, cy - 9 * S, 20 * S, 18 * S, 4 * S);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx + 7 * S, cy - 2 * S);
      ctx.lineTo(cx + 15 * S, cy - 8 * S);
      ctx.lineTo(cx + 15 * S, cy + 8 * S);
      ctx.lineTo(cx + 7 * S, cy + 2 * S);
      ctx.closePath();
      ctx.fill();
    } else if (k.draw === 'more') {
      /* « ajouter », un plus comme dans le kit */
      ctx.lineWidth = 3 * S;
      ctx.beginPath();
      ctx.moveTo(cx - 11 * S, cy);
      ctx.lineTo(cx + 11 * S, cy);
      ctx.moveTo(cx, cy - 11 * S);
      ctx.lineTo(cx, cy + 11 * S);
      ctx.stroke();
    } else {
      for (let r = -1; r <= 1; r++) {
        for (let c = -1; c <= 1; c++) {
          ctx.beginPath();
          ctx.arc(cx + c * 9 * S, cy + r * 9 * S, 3 * S, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  });
  homeIndicator(ctx, '#fff');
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
  /* iOS assombrit le fond d'écran verrouillé, et plus encore en bas, sous la
     pile de notifications : sans ça l'écran brillait plus que tout le reste */
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(0, 0, PX_W, PX_H);
  const low = ctx.createLinearGradient(0, PX_H * 0.5, 0, PX_H);
  low.addColorStop(0, 'rgba(0,0,0,0)');
  low.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = low;
  ctx.fillRect(0, PX_H * 0.5, PX_W, PX_H * 0.5);
  /* un voile en haut, pour que l'heure se lise sur n'importe quel fond */
  const veil = ctx.createLinearGradient(0, 0, 0, PX_H * 0.45);
  veil.addColorStop(0, 'rgba(0,0,0,0.28)');
  veil.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, PX_W, PX_H * 0.45);

  statusBar(ctx, '#fff', '');
  /* gabarit du kit (LockScreen) : date en 22 pt, heure en 100 pt, graisse
     moyenne, légèrement transparentes comme la teinte du fond d'écran d'iOS */
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  font(ctx, 22, 500);
  ctx.fillText(date, PX_W / 2, 110 * S);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  font(ctx, 100, 500);
  ctx.fillText('14:32', PX_W / 2, 182 * S);

  /* la pile, comme depuis iOS 16 : posée en BAS de l'écran au-dessus de la
     lampe et de l'appareil photo, la plus récente en haut de la pile */
  const h = 78 * S;
  const step = h + 8 * S;
  const ease = easeOut(enter);
  const bottom = (PT_H - 150) * S;
  /* la nouvelle se glisse en haut ; les autres sont déjà à leur place, la pile
     grandit vers le haut au rythme de son arrivée */
  let y = bottom - items.length * step + (1 - ease) * step;
  items.forEach((n, i) => {
    const x = 10 * S;
    const w = PX_W - 20 * S;
    ctx.save();
    if (i === 0) {
      const k = 0.94 + 0.06 * ease;
      ctx.globalAlpha = ease;
      ctx.translate(PX_W / 2, y + h / 2);
      ctx.scale(k, k);
      ctx.translate(-PX_W / 2, -(y + h / 2));
    }
    /* opaque comme le kit du site : translucide sur le fond sombre, elle virait au gris */
    ctx.fillStyle = '#F6F6F8';
    rrect(ctx, x, y, w, h, 22 * S);
    ctx.fill();
    if (icon && icon.naturalWidth) {
      ctx.save();
      rrect(ctx, x + 14 * S, y + 19 * S, 40 * S, 40 * S, 9.5 * S);
      ctx.clip();
      ctx.drawImage(icon, x + 14 * S, y + 19 * S, 40 * S, 40 * S);
      ctx.restore();
    }
    const tx = x + 66 * S;
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(60,60,67,0.6)';
    font(ctx, 13, 400);
    ctx.fillText(n.time, x + w - 16 * S, y + 25 * S);
    const timeW = ctx.measureText(n.time).width + 10 * S;
    const tw = w - 66 * S - 16 * S;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#000';
    font(ctx, 15, 600);
    ctx.fillText(ellipsize(ctx, n.title, tw - timeW), tx, y + 25 * S);
    font(ctx, 15, 400);
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillText(ellipsize(ctx, `${n.top} · ${n.desc}`, tw), tx, y + 50 * S);
    ctx.restore();
    y += step;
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
