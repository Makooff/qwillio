import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { J, Mark } from '../pub2/Pub2';
import voices from './voices';
import { useOutfit } from '../lib';
import { Device, IncomingCall, LockScreen, Notification } from '../pub3/ios';

/**
 * « Signal » : les mini-films de fin 2026, écrits comme une publicité Apple.
 * Fond noir, une idée par plan, de la typographie très grande, un seul objet
 * (l'iPhone) filmé lentement, le mauve du logo comme unique couleur, et une
 * fin sur aplat mauve. Aucune voix : le texte porte le film, la musique le
 * rythme. Deux films : `produit` (tout ce que fait Qwillio) et `affiliation`.
 */

export type SignalKind = 'produit' | 'affiliation';
export type SignalFormat = '9x16' | '4x5' | '16x9';
export const SIGNAL_FPS = 30;
export const SIGNAL_SIZE: Record<SignalFormat, { w: number; h: number }> = { '9x16': { w: 1080, h: 1920 }, '4x5': { w: 1080, h: 1350 }, '16x9': { w: 1920, h: 1080 } };
export const SIGNAL_DURATION: Record<SignalKind, number> = { produit: 28.5, affiliation: 26 };

const VOID = '#0A0A0A';
const DEEP = '#7349FE';
const INDIGO = '#7A5FFF';
const LIFT = '#B9A8FF';
const ff: React.CSSProperties = { fontFamily: 'Outfit, sans-serif', letterSpacing: '-0.02em' };
const WALL = 'ios/wallpaper-iphone14-midnight.png';
const ease = Easing.bezier(0.16, 1, 0.3, 1);

/** 0 → 1 entre a et a+d, avec l'ease « expo » des pages du site. */
const ramp = (t: number, a: number, d = 0.7) => interpolate(t, [a, a + d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
/** Visible de a à b, entrée et sortie douces. */
const win = (t: number, a: number, b: number, d = 0.5) => Math.min(ramp(t, a, d), 1 - ramp(t, b - d, d));

/** Une ligne de texte qui monte et se met au point, comme dans les films produit. */
function Line({ t, a, b, children, size, y, color = '#fff', weight = 500, sub, box = [70, 70] }: { t: number; a: number; b: number; children: React.ReactNode; size: number; y: number; color?: string; weight?: number; sub?: string; box?: [number, number] }) {
  const k = win(t, a, b, 0.6);
  if (k <= 0) return null;
  const enter = ramp(t, a, 0.8);
  return (
    <div style={{ position: 'absolute', left: box[0], right: box[1], top: y, textAlign: 'center', opacity: k, transform: `translateY(${(1 - enter) * 36}px)`, filter: `blur(${(1 - enter) * 10}px)` }}>
      <div style={{ ...ff, fontSize: size, lineHeight: 1.04, fontWeight: weight, color }}>{children}</div>
      {sub && <div style={{ ...ff, letterSpacing: 0, fontSize: Math.round(size * 0.3), marginTop: 26, color: 'rgba(255,255,255,0.62)', fontWeight: 400 }}>{sub}</div>}
    </div>
  );
}

function Logo({ size = 64, color = '#fff' }: { size?: number; color?: string }) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.28, ...ff, fontSize: size * 0.72, fontWeight: 500, color }}>
      <Img src={staticFile('logo-qwillio.png')} style={{ width: size, height: size, objectFit: 'contain' }} />Qwillio
    </div>
  );
}

/* ------------------------------------------------------------------ le film produit */

const OUTCOMES: [string, string, string][] = [
  ['Plomberie Dubois', 'Urgence transférée', 'Fuite sous l’évier · passée à Marc'],
  ['Cabinet Lemaire', 'Rendez-vous pris', 'Lun. 4 janv. · 9:30 · SMS envoyé'],
  ['Fiduciaire Martin', 'Message pour Marie', 'TVA · rappeler après 17 h'],
  ['Garage Renard', 'Demande de devis', 'Pneus hiver · Golf'],
  ['Le Comptoir', 'Question répondue', 'Ouvert dimanche midi ? Oui'],
];

function Produit({ t, w, h }: { t: number; w: number; h: number }) {
  const tall = h > 1500;
  const wide = w > h; // YouTube 16:9 : l'iPhone à droite, les titres à gauche
  const scale = tall ? 1.42 : wide ? 0.98 : 1.02;
  const devW = (393 + 26) * scale, devH = (852 + 26) * scale;
  const phoneTop = tall ? 560 : wide ? (h - devH) / 2 + 20 : 360;
  const phoneLeft = wide ? w * 0.7 - devW / 2 : (w - devW) / 2;
  const titleY = tall ? 250 : wide ? h * 0.4 : 120;
  const titleBox: [number, number] = wide ? [100, w * 0.46] : [70, 70];
  // l'iPhone : il monte, on s'en approche lentement, puis il s'éloigne pour laisser la place aux mots
  const rise = ramp(t, 0.2, 1.6);
  const leave = ramp(t, 13.4, 1.0);
  const push = interpolate(t, [0, 13.5], [0.94, 1.03], { extrapolateRight: 'clamp' });
  const ring = t > 1.2 && t < 6.8 ? Math.sin(t * 38) * 1.4 * (Math.sin(t * 3.1) > 0.2 ? 1 : 0) : 0;
  const shown = OUTCOMES.filter((_, i) => t >= 7.4 + i * 1.1).length;
  const glow = ramp(t, 7.2, 3);
  // la fin : un disque mauve grandit jusqu'à remplir l'écran
  const disc = interpolate(t, [17.6, 18.9], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.77, 0, 0.175, 1) });
  const discR = disc * Math.hypot(w, h);
  return (
    <AbsoluteFill style={{ background: VOID }}>
      {/* halo mauve derrière l'iPhone, qui s'allume quand elle répond */}
      <div style={{ position: 'absolute', left: phoneLeft + devW / 2 - 520, top: phoneTop + devH * 0.35 - 520, width: 1040, height: 1040, borderRadius: 9999, background: INDIGO, opacity: 0.32 * glow * (1 - leave), filter: 'blur(140px)' }} />
      {t < 15 && (
        <div style={{ position: 'absolute', left: phoneLeft, top: phoneTop, transformOrigin: '50% 30%', opacity: rise * (1 - leave),
          transform: `translateY(${(1 - rise) * 520 + leave * 220}px) scale(${push * (1 - leave * 0.12)}) rotate(${ring}deg)` }}>
          <Device scale={scale}>
            <LockScreen time="10:42" date="lundi 4 janvier" wallpaper={WALL}>
              {t < 7.2 && <IncomingCall name="Anne Peeters" initials="AP" />}
              {OUTCOMES.slice(0, shown).reverse().map(([biz, title, desc], i) => (
                <div key={title} style={{ opacity: ramp(t, 7.4 + (shown - 1 - i) * 1.1, 0.5) }}>
                  <Notification kind="qwillio" top={biz} title={title} desc={desc} time={i === 0 ? 'maintenant' : `il y a ${i * 4} min`} />
                </div>
              ))}
            </LockScreen>
          </Device>
        </div>
      )}
      <Line t={t} a={0.4} b={3.6} size={tall ? 120 : 104} y={titleY} box={titleBox}>Il sonne.</Line>
      <Line t={t} a={3.8} b={7.0} size={tall ? 96 : 84} y={titleY} box={titleBox}>Et vous avez<br />les mains prises.</Line>
      <Line t={t} a={7.2} b={13.6} size={tall ? 120 : 104} y={titleY} box={titleBox}>Elle répond.</Line>
      {/* une idée par plan : les trois canaux */}
      <Line t={t} a={14.1} b={15.4} size={tall ? 132 : 112} y={h * 0.4} sub="Votre réceptionniste">Au téléphone.</Line>
      <Line t={t} a={15.3} b={16.5} size={tall ? 132 : 112} y={h * 0.4} sub="Votre page de réservation">En ligne.</Line>
      <Line t={t} a={16.4} b={18.0} size={tall ? 132 : 112} y={h * 0.4} sub="Le chat de votre site">Par écrit.</Line>
      <div style={{ position: 'absolute', left: w / 2 - discR, top: h / 2 - discR, width: discR * 2, height: discR * 2, borderRadius: 9999, background: DEEP }} />
      <Line t={t} a={18.9} b={22.4} size={tall ? 116 : 100} y={h * 0.36}>Votre téléphone,<br />tenu.</Line>
      <Outro t={t} w={w} h={h} at={22.0} slogan="Essai gratuit de 7 jours" url="qwillio.com" />
    </AbsoluteFill>
  );
}

/* ------------------------------------------------------------------ le film affiliation */

const euro = (v: number) => v.toFixed(2).replace('.', ',') + ' €';

function Affiliation({ t, w, h }: { t: number; w: number; h: number }) {
  const tall = h > 1500;
  const wide = w > h;
  // En 16:9, le disque passe à gauche et les légendes à droite : 800 px ne tiennent pas dans 1080.
  const D = wide ? 640 : 800, cx = wide ? w * 0.3 : w / 2, cy = wide ? h * 0.5 : h * 0.42;
  const capBox: [number, number] = wide ? [w * 0.52, 110] : [70, 70], capY = wide ? h * 0.42 : cy + (tall ? 450 : 420);
  const pct = Math.round(interpolate(t, [3.6, 6.2], [0, 30], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease }));
  const numK = win(t, 3.4, 10.4, 0.6);
  const orb = ramp(t, 3.4, 1.6) * (1 - ramp(t, 10, 0.6));
  const rows = [['Forfait Starter', '249,00 €'], ['Votre part', '30 %'], ['Commerces recommandés', '× 3']];
  const total = interpolate(t, [13.0, 14.6], [0, 224.1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
  const calc = win(t, 10.6, 16.0, 0.5);
  const disc = interpolate(t, [15.6, 16.9], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.77, 0, 0.175, 1) });
  const discR = disc * Math.hypot(w, h);
  return (
    <AbsoluteFill style={{ background: VOID }}>
      <Line t={t} a={0.3} b={3.4} size={tall ? 98 : 86} y={h * 0.34}>Vous connaissez<br />un gérant qui rate<br />des appels&nbsp;?</Line>
      {/* le chiffre, posé sur le disque mauve */}
      <div style={{ position: 'absolute', left: cx - D / 2, top: cy - D / 2, width: D, height: D, borderRadius: 9999, background: DEEP, opacity: orb, transform: `scale(${0.7 + 0.3 * orb})` }} />
      <div style={{ position: 'absolute', left: cx - D / 2, width: D, top: cy - 200, height: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: numK, ...ff, letterSpacing: '-0.05em', fontSize: tall ? 240 : 220, lineHeight: 1, fontWeight: 500, color: '#fff' }}>{pct}&nbsp;%</div>
      <Line t={t} a={5.4} b={7.5} size={tall ? 58 : wide ? 64 : 50} y={capY} box={capBox} weight={400}>de chaque facture qu’il paie.</Line>
      <Line t={t} a={7.4} b={10.4} size={tall ? 96 : wide ? 120 : 84} y={wide ? capY - 20 : cy + (tall ? 440 : 410)} box={capBox} color={LIFT}>À vie.</Line>
      {/* le calcul, une ligne à la fois */}
      <div style={{ position: 'absolute', left: wide ? w * 0.27 : 90, right: wide ? w * 0.27 : 90, top: tall ? h * 0.28 : wide ? h * 0.12 : h * 0.2, opacity: calc }}>
        {rows.map(([a, b], i) => {
          const k = ramp(t, 10.8 + i * 0.6, 0.6);
          return (
            <div key={a} style={{ display: 'flex', justifyContent: 'space-between', padding: '34px 0', borderTop: '1px solid rgba(255,255,255,0.14)', opacity: k, transform: `translateY(${(1 - k) * 20}px)`, ...ff, letterSpacing: 0, fontSize: tall ? 40 : 36 }}>
              <span style={{ color: 'rgba(255,255,255,0.66)' }}>{a}</span><span style={{ color: '#fff', fontWeight: 500 }}>{b}</span>
            </div>
          );
        })}
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.14)', paddingTop: 50, opacity: ramp(t, 12.8, 0.6) }}>
          <div style={{ ...ff, letterSpacing: 0, fontSize: tall ? 34 : 30, color: 'rgba(255,255,255,0.66)' }}>Pour vous, chaque mois</div>
          <div style={{ ...ff, letterSpacing: '-0.04em', fontSize: tall ? 190 : 160, fontWeight: 500, color: LIFT, marginTop: 10 }}>{euro(total)}</div>
        </div>
      </div>
      <div style={{ position: 'absolute', left: w / 2 - discR, top: h / 2 - discR, width: discR * 2, height: discR * 2, borderRadius: 9999, background: DEEP }} />
      <Line t={t} a={16.8} b={20.2} size={tall ? 104 : 90} y={h * 0.34}>Recommandez.<br />On vous reverse 30&nbsp;%.</Line>
      <Outro t={t} w={w} h={h} at={19.8} slogan="Le programme d’affiliation" url="qwillio.com/affiliate" note="30 % à vie · Sans plafond · Cookie 90 jours" />
    </AbsoluteFill>
  );
}

/* ------------------------------------------------------------------ la fin des pubs : le logo se forme */

const CREAM = '#FDFCFC';
const INK = '#1D1D1F';
const BODY = '#504B45';

/** La fin des pubs Qwillio : fond clair, le logo se forme, le nom, le slogan dit par Sarah. */
function Outro({ t, w, h, at, slogan, url, note }: { t: number; w: number; h: number; at: number; slogan: string; url: string; note?: string }) {
  if (t < at) return null;
  const bg = ramp(t, at, 0.5);
  // Le trajet du logo commence plus grand que l'écran : on le prend là où il tient dans
  // le cadre (image 24 sur 43), et il bouge dès la première image du fondu, sans pause.
  const u = Math.min(1, Math.max(0, (t - at) / 1.6));
  const k = 0.56 + 0.44 * (1 - Math.pow(1 - u, 3));
  const dy = (h - 1920) / 2; // le logo est dessiné dans un cadre 1080 x 1920, centré
  const base = J.close.y + J.close.R + dy;
  const reveal = (a: number) => ({ opacity: ramp(t, a, 0.5), filter: `blur(${(1 - ramp(t, a, 0.5)) * 10}px)` });
  return (
    <AbsoluteFill style={{ background: CREAM, opacity: bg }}>
      <div style={{ position: 'absolute', left: (w - 1080) / 2, top: dy, width: 1080, height: 1920 }}><Mark which="close" id={`signal-${at}`} k={k} /></div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: base + 70, textAlign: 'center', fontSize: 84, fontWeight: 600, letterSpacing: '-0.025em', color: INK, ...ff, ...reveal(at + 1.1) }}>Qwillio</div>
      <div style={{ position: 'absolute', left: 60, right: 60, top: base + 230, textAlign: 'center', fontSize: 52, fontWeight: 500, color: INK, ...ff, ...reveal(at + 2.8) }}>{slogan}</div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: base + 330, textAlign: 'center', fontSize: 36, color: BODY, ...ff, letterSpacing: 0, ...reveal(at + 3.4) }}>{url}</div>
      {note && <div style={{ position: 'absolute', left: 0, right: 0, top: base + 390, textAlign: 'center', fontSize: 28, color: BODY, ...ff, letterSpacing: 0, ...reveal(at + 3.8) }}>{note}</div>}
    </AbsoluteFill>
  );
}

/** Quand Sarah dit chaque phrase, et quand la signature sonore part. */
const SPEECH: Record<SignalKind, [string, number][]> = {
  produit: [['p1', 0.5], ['p2', 3.9], ['p3', 7.4], ['p4', 14.1], ['p5', 19.1], ['p6', 24.8]],
  affiliation: [['a1', 0.4], ['a2', 3.6], ['a3', 10.8], ['a4', 17.0], ['a5', 22.6]],
};
const OUTRO_AT: Record<SignalKind, number> = { produit: 22.0, affiliation: 19.8 };

export function SignalFilm({ kind }: { kind: SignalKind; format: SignalFormat }) {
  useOutfit();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const end = OUTRO_AT[kind];
  const lines = SPEECH[kind];
  // la musique baisse sous la voix et s'efface quand la signature prend le relais, comme dans les pubs
  const vol = (f: number) => {
    const s = f / fps;
    const talking = Math.max(0, ...lines.map(([id, a]) => ramp(s, a - 0.2, 0.2) * (1 - ramp(s, a + voices[id].duration, 0.4))));
    return 0.5 * ramp(s, 0, 0.8) * (1 - ramp(s, end - 0.3, 0.8)) * (1 - 0.6 * talking);
  };
  return (
    <AbsoluteFill style={{ background: VOID }}>
      <Audio src={staticFile('music-minimal.mp3')} volume={vol} />
      {lines.map(([id, a]) => <Sequence key={id} from={Math.round(a * fps)} layout="none"><Audio src={staticFile(voices[id].file)} /></Sequence>)}
      <Sequence from={Math.round((end + 0.8) * fps)} layout="none"><Audio src={staticFile('jingle.mp3')} volume={0.9} /></Sequence>
      {kind === 'produit' ? <Produit t={t} w={width} h={height} /> : <Affiliation t={t} w={width} h={height} />}
    </AbsoluteFill>
  );
}
