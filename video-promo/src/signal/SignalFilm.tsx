import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { J, MARK_HOLD, MARK_LEAD, MarkIn } from '../pub2/Pub2';
import { useOutfit } from '../lib';
import { Device, IncomingCall, LockScreen, Notification } from '../pub3/ios';

/**
 * « Signal » : les mini-films de janvier 2027, montés sur la musique.
 * Tout est compté en TEMPS (116 bpm, un temps = 0,517 s) : chaque coupe, chaque
 * mot, chaque notification tombe sur un temps ou un demi-temps, un plan dure
 * entre deux et quatre temps (le temps de le lire), et aucune seconde ne reste
 * vide entre deux phrases. Rien ne claque : ni éclair, ni souffle, ni impact. La voix est découpée mot par mot (public/signal) pour s'y poser.
 * Deux films : `produit` (ce que fait Qwillio) et `affiliation`.
 */

export type SignalKind = 'produit' | 'affiliation';
export type SignalFormat = '9x16' | '4x5' | '16x9';
export const SIGNAL_FPS = 30;
export const SIGNAL_SIZE: Record<SignalFormat, { w: number; h: number }> = { '9x16': { w: 1080, h: 1920 }, '4x5': { w: 1080, h: 1350 }, '16x9': { w: 1920, h: 1080 } };
/** Un temps de la musique : music-minimal.mp3 (108 bpm) jouée à 116, `ffmpeg -af atempo=116/108`, sans changer la hauteur. */
const B = 60 / 116;
/** La fin commence là, en temps. */
const END: Record<SignalKind, number> = { produit: 32.5, affiliation: 28 };
export const SIGNAL_DURATION: Record<SignalKind, number> = { produit: 26.1, affiliation: 23.2 };

const VOID = '#0A0A0A';
const DEEP = '#7349FE';
const INDIGO = '#7A5FFF';
const LIFT = '#B9A8FF';
const CREAM = '#FDFCFC';
const INK = '#1D1D1F';
const BODY = '#504B45';
const ff: React.CSSProperties = { fontFamily: 'Outfit, sans-serif', letterSpacing: '-0.02em' };
const WALL = 'ios/wallpaper-iphone14-midnight.png';
const ease = Easing.bezier(0.16, 1, 0.3, 1);

/** 0 → 1 entre a et a+d, avec l'ease « expo » des pages du site. */
const ramp = (t: number, a: number, d = 0.7) => interpolate(t, [a, a + d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
/** Le petit coup de caméra d'un temps fort : 1 à l'instant du coup, puis 0. */
const kick = (t: number, hits: number[], decay = 9) => hits.reduce((m, b) => { const d = t - b * B; return d < 0 ? m : Math.max(m, Math.exp(-d * decay)); }, 0);

type Box = [number, number];
/** Une ligne de texte : elle se pose en douceur, avance à peine, et sort en fondu court. */
function Punch({ t, a, b, children, size, y, color = '#fff', weight = 500, box = [60, 60] }: { t: number; a: number; b: number; children: React.ReactNode; size: number; y: number; color?: string; weight?: number; box?: Box }) {
  const s = t - a * B, left = b * B - t;
  if (s < 0 || left <= 0) return null;
  const k = ramp(s, 0, 0.6);
  return (
    <div style={{ position: 'absolute', left: box[0], right: box[1], top: y, textAlign: 'center', opacity: Math.min(1, s / 0.22, left / 0.14), transform: `translateY(${(1 - k) * 26}px) scale(${0.97 + 0.03 * k + s * 0.008})`, ...ff, fontSize: size, lineHeight: 1.04, fontWeight: weight, color }}>{children}</div>
  );
}

/** Un plan filmé plein cadre, coupé net, avec une avancée continue. */
type Shot = { id: string; a: number; b: number; from: number; x: number; zoom?: number; top?: boolean };
function Footage({ shots, t, dim = 0.5 }: { shots: Shot[]; t: number; dim?: number }) {
  return (
    <>
      {shots.map((s) => {
        const from = Math.round(s.a * B * SIGNAL_FPS), to = Math.round(s.b * B * SIGNAL_FPS);
        const u = t - s.a * B;
        return (
          <Sequence key={s.id + s.a} from={from} durationInFrames={to - from}>
            <AbsoluteFill style={{ overflow: 'hidden', background: VOID }}>
              <OffthreadVideo muted src={staticFile(`media/hd-${s.id}.mp4`)} startFrom={Math.round(s.from * SIGNAL_FPS)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${s.x}% 50%`, transformOrigin: s.top ? '50% 0%' : '50% 50%', transform: `scale(${(s.zoom ?? 1.04) + u * 0.035})` }} />
              <AbsoluteFill style={{ background: `rgba(10,10,10,${dim})` }} />
            </AbsoluteFill>
          </Sequence>
        );
      })}
    </>
  );
}

/** Un fond qui recouvre le précédent en fondu court. */
const Wash = ({ t, at, color }: { t: number; at: number; color: string }) => (t < at * B ? null : <AbsoluteFill style={{ background: color, opacity: Math.min(1, (t - at * B) / 0.25) }} />);

/* ------------------------------------------------------------------ l'accroche */

/** La durée de l'accroche, en temps ; tout le reste du film est décalé d'autant. */
const HOOK: Record<SignalKind, number> = { produit: 9, affiliation: 8 };
const hookFrames = (kind: SignalKind) => Math.round(HOOK[kind] * B * SIGNAL_FPS);
const RED = '#EF4444';

/** Produit : l'appel manqué en plein écran, ce qu'il coûte, puis on rembobine. Lisible dès la première image, sans le son. */
function HookProduit({ t, w, h }: { t: number; w: number; h: number }) {
  const tall = h > 1500, wide = w > h, n = t / B;
  return (
    <AbsoluteFill style={{ background: RED, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 30, right: 30, top: h * (tall ? 0.34 : 0.28), textAlign: 'center', ...ff, letterSpacing: '-0.04em', fontSize: wide ? 290 : 240, lineHeight: 0.94, fontWeight: 600, color: '#fff', transform: `scale(${1 + t * 0.025})` }}>Appel<br />manqué.</div>
      <Sequence from={Math.round(3 * B * SIGNAL_FPS)} layout="none">
        <AbsoluteFill style={{ background: VOID, opacity: Math.min(1, (t - 3 * B) / 0.25) }}>
          <OffthreadVideo muted src={staticFile('media/hd-4672.mp4')} startFrom={240} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover', objectPosition: '56% 50%', filter: 'grayscale(1)', transform: `scale(${1.04 + t * 0.02})` }} />
          <AbsoluteFill style={{ background: 'rgba(10,10,10,0.64)' }} />
        </AbsoluteFill>
      </Sequence>
      <Punch t={t} a={3.1} b={7} size={wide ? 160 : 158} y={h * (tall ? 0.33 : wide ? 0.32 : 0.26)} weight={600}>{wide ? <>Il appelle déjà<br />votre concurrent.</> : <>Il appelle<br />déjà votre<br />concurrent.</>}</Punch>
      <Wash t={t} at={7} color={DEEP} />
      {n >= 7 && (
        <svg width="190" height="123" viewBox="0 0 34 22" style={{ position: 'absolute', left: w / 2 - 95 - (n - 7) * 22, top: h * 0.36, opacity: ramp(t, 7 * B, 0.5) }}><path fill="#fff" d="M16 1v20L1 11zM33 1v20L18 11z" /></svg>
      )}
      <Punch t={t} a={7.1} b={9.5} size={wide ? 150 : 140} y={h * 0.36 + 170} weight={600}>On rembobine.</Punch>
    </AbsoluteFill>
  );
}

/** Affiliation : le montant d'abord, la condition juste après. Le calcul est montré plus loin. */
function HookAffiliation({ t, w, h }: { t: number; w: number; h: number }) {
  const tall = h > 1500, wide = w > h;
  return (
    <AbsoluteFill style={{ background: DEEP, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: h * (tall ? 0.36 : 0.3), textAlign: 'center', ...ff, color: '#fff', transform: `scale(${1 + t * 0.018})` }}>
        <div style={{ letterSpacing: '-0.05em', fontSize: wide ? 380 : 250, lineHeight: 1, fontWeight: 600 }}>224,10&nbsp;€</div>
        <div style={{ fontSize: tall ? 128 : 116, fontWeight: 500, marginTop: 24, opacity: ramp(t, 1.5 * B, 0.5), transform: `translateY(${(1 - ramp(t, 1.5 * B, 0.6)) * 26}px)` }}>chaque mois.</div>
      </div>
      <Wash t={t} at={4} color={VOID} />
      <Punch t={t} a={4.1} b={8} size={wide ? 156 : 138} y={h * (tall ? 0.35 : 0.28)} weight={600}>{wide ? 'Pour 3 commerces' : <>Pour<br />3 commerces</>}<br /><span style={{ color: LIFT, opacity: ramp(t, 5.5 * B, 0.5) }}>recommandés.</span></Punch>
    </AbsoluteFill>
  );
}

/* ------------------------------------------------------------------ le film produit */

const OUTCOMES: [number, string, string, string, string][] = [
  [12, 'Une urgence.', 'Plomberie Dubois', 'Urgence transférée', 'Fuite sous l’évier · passée à Marc'],
  [14, 'Un rendez-vous.', 'Cabinet Lemaire', 'Rendez-vous pris', 'Lun. 4 janv. · 9:30 · SMS envoyé'],
  [16, 'Un message.', 'Fiduciaire Martin', 'Message pour Marie', 'TVA · rappeler après 17 h'],
  [18, 'Un devis.', 'Garage Renard', 'Demande de devis', 'Pneus hiver · Golf'],
];
/** Les mains prises : un métier tous les deux temps. */
const HANDS: Shot[] = [
  { id: '42467', a: 3, b: 5, from: 4.6, x: 40 },
  { id: '4716', a: 5, b: 7, from: 2.2, x: 30 },
  { id: '43233', a: 7, b: 9, from: 4.2, x: 66, zoom: 1.38, top: true },
];

function Produit({ t, w, h }: { t: number; w: number; h: number }) {
  const tall = h > 1500;
  const wide = w > h; // YouTube 16:9 : l'iPhone à droite, les titres à gauche
  const n = t / B;
  const scale = tall ? 1.42 : wide ? 1.04 : 1.02;
  const devW = (393 + 26) * scale, devH = (852 + 26) * scale;
  const phoneTop = tall ? 560 : wide ? (h - devH) / 2 + 20 : 360;
  const phoneLeft = wide ? w * 0.7 - devW / 2 : (w - devW) / 2;
  const titleY = tall ? 300 : wide ? h * 0.42 : 150;
  const titleBox: Box = wide ? [80, w * 0.44] : [40, 40];
  const big = tall ? 132 : wide ? 128 : 116;
  // l'appel : la pastille seule, énorme, qui vibre du premier au huitième temps
  const pill = tall ? 2.35 : wide ? 2.1 : 2.2;
  // elle descend pendant « Il sonne. » et arrive à sa place juste avant le plan suivant : aucune saute à la coupe
  const down = interpolate(n, [1.3, 2.9], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.77, 0, 0.175, 1) });
  const pillY = h * (0.5 + ((tall ? 0.7 : 0.74) - 0.5) * down);
  const shake = Math.sin(t * 62) * (n % 1 < 0.62 ? 1 : 0.15);
  const shown = OUTCOMES.filter(([b]) => n >= b);
  const slam = ramp(t, 9 * B, 1.0);
  // l'iPhone bascule d'un côté puis de l'autre à chaque résultat
  const tilt = OUTCOMES.reduce((v, [b], i) => v + ((i % 2 ? 1.6 : -1.6) - v) * ramp(t, b * B, 0.9), 0);
  const bump = kick(t, OUTCOMES.map(([b]) => b));
  const chan = n >= 20 && n < 28;
  const midY = h * (tall ? 0.33 : 0.27);
  const uiY = h * (tall ? 0.48 : 0.52);
  return (
    <AbsoluteFill style={{ background: VOID, overflow: 'hidden' }}>
      <Footage shots={HANDS} t={t} />
      {n < 9 && (
        <>
          <div style={{ position: 'absolute', left: w / 2 - 373 / 2, top: pillY - 35, width: 373, transform: `translateX(${shake * 4}px) rotate(${shake * 0.5}deg) scale(${pill * 1})`, filter: 'drop-shadow(0 14px 24px rgba(0,0,0,0.5))' }}>
            <div style={{ borderRadius: 100, boxShadow: '0 0 0 1px rgba(255,255,255,0.16)' }}><IncomingCall name="Anne Peeters" initials="AP" /></div>
          </div>
        </>
      )}
      <Punch t={t} a={0} b={3} size={tall ? 190 : 170} y={h * (tall ? 0.28 : 0.2)}>Il sonne.</Punch>
      <Punch t={t} a={3} b={9} size={tall ? 146 : 134} y={h * (tall ? 0.3 : wide ? 0.24 : 0.2)}>{wide ? <>Vous avez<br />les mains prises.</> : <>Vous avez<br />les mains<br />prises.</>}</Punch>

      {/* l'impact : elle répond, et les résultats tombent un par un */}
      {n >= 9 && n < 20.5 && (
        <AbsoluteFill style={{ transform: `scale(${1 + 0.008 * bump})` }}>
          <div style={{ position: 'absolute', left: phoneLeft + devW / 2 - 560, top: phoneTop + devH * 0.4 - 560, width: 1120, height: 1120, borderRadius: 9999, background: INDIGO, opacity: 0.34 + 0.36 * Math.max(bump, kick(t, [9], 2.5)), filter: 'blur(130px)' }} />
          <div style={{ position: 'absolute', left: phoneLeft, top: phoneTop, transformOrigin: '50% 60%', transform: `translateY(${(1 - slam) * 420}px) scale(${1 + (t - 9 * B) * 0.012}) rotate(${tilt}deg)` }}>
            <Device scale={scale}>
              <LockScreen time="10:42" date="lundi 4 janvier" wallpaper={WALL}>
                {[...shown].reverse().map(([b, , biz, title, desc], i) => {
                  const k = ramp(t, b * B, 0.6);
                  return (
                    <div key={title} style={{ opacity: Math.min(1, k * 2), height: i === 0 ? undefined : 'auto', transform: `translateY(${(1 - k) * -24}px) scale(${1.05 - 0.05 * k})` }}>
                      <Notification kind="qwillio" top={biz} title={title} desc={desc} time={i === 0 ? 'maintenant' : `il y a ${i * 4} min`} />
                    </div>
                  );
                })}
              </LockScreen>
            </Device>
          </div>
        </AbsoluteFill>
      )}
      <Punch t={t} a={9} b={12} size={big * 1.14} y={titleY} box={titleBox}>Elle répond.</Punch>
      {OUTCOMES.map(([b, word]) => <Punch key={word} t={t} a={b} b={b + 2} size={big} y={titleY} box={titleBox}>{word}</Punch>)}

      {/* trois canaux, trois fonds, deux temps chacun */}
      {chan && <><Wash t={t} at={20} color={DEEP} /><Wash t={t} at={22.5} color={CREAM} /><Wash t={t} at={25} color={VOID} /></>}
      <Punch t={t} a={20} b={22.5} size={tall ? 158 : 150} y={midY}>Au téléphone.</Punch>
      {n >= 20 && n < 22.5 && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: uiY, height: 260, display: 'flex', gap: 16, alignItems: 'center', justifyContent: 'center' }}>
          {Array.from({ length: 25 }, (_, i) => <div key={i} style={{ width: 16, borderRadius: 16, background: '#fff', height: 22 + 210 * Math.abs(Math.sin(t * 9 + i * 0.9) * Math.sin(t * 5.3 + i * 0.37)) * Math.sin(((i + 1) / 26) * Math.PI) * ramp(t, 20 * B, 0.6) }} />)}
        </div>
      )}
      <Punch t={t} a={22.5} b={25} size={tall ? 170 : 160} y={midY} color={INK}>En ligne.</Punch>
      {n >= 22.5 && n < 25 && (
        <div style={{ position: 'absolute', left: (w - 840) / 2, width: 840, top: uiY + 10, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24 }}>
          {['9:00', '9:30', '10:00', '10:30', '11:00', '11:30'].map((s, i) => {
            const k = ramp(t, 22.5 * B + i * 0.06, 0.5), on = i === 1 && n >= 23.75;
            return <div key={s} style={{ padding: '30px 0', textAlign: 'center', borderRadius: 9999, background: on ? DEEP : '#E2E2E1', color: on ? '#fff' : INK, ...ff, fontSize: 46, fontWeight: 500, opacity: k, transform: `scale(${0.8 + 0.2 * k})` }}>{s}</div>;
          })}
        </div>
      )}
      <Punch t={t} a={25} b={27.5} size={tall ? 170 : 160} y={midY}>Par écrit.</Punch>
      {n >= 25 && n < 27.5 && (
        <div style={{ position: 'absolute', left: (w - 880) / 2, width: 880, top: uiY, display: 'flex', flexDirection: 'column', gap: 24, ...ff, letterSpacing: 0, fontSize: 46, fontWeight: 500 }}>
          {([['Vous êtes ouverts samedi ?', 25, false], ['Oui, de 9 h à 18 h.', 26.25, true]] as [string, number, boolean][]).map(([s, b, her]) => {
            const k = ramp(t, b * B, 0.55);
            return <div key={s} style={{ alignSelf: her ? 'flex-end' : 'flex-start', padding: '28px 42px', borderRadius: 48, background: her ? DEEP : '#26262A', color: '#fff', opacity: k, transformOrigin: her ? '100% 100%' : '0 100%', transform: `scale(${0.86 + 0.14 * k})` }}>{s}</div>;
          })}
        </div>
      )}
      <Wash t={t} at={27.5} color={DEEP} />
      <Punch t={t} a={27.5} b={30} size={tall ? 150 : 140} y={h * 0.42}>{wide ? 'Votre téléphone,' : <>Votre<br />téléphone,</>}</Punch>
      <Punch t={t} a={30} b={50} size={tall ? 300 : 260} y={h * 0.4}>tenu.</Punch>
      <Outro t={t} w={w} h={h} at={END.produit * B} slogan="Essai gratuit de 7 jours" url="qwillio.com" />
    </AbsoluteFill>
  );
}

/* ------------------------------------------------------------------ le film affiliation */

const euro = (v: number) => v.toFixed(2).replace('.', ',') + ' €';
const MISSED: [number, string, string][] = [[0.6, 'Anne Peeters', 'il y a 6 min'], [1.8, 'Karim Benali', 'il y a 4 min'], [3, 'Sofie Janssens', 'maintenant']];
const BUSY: Shot[] = [
  { id: '42467', a: 0, b: 2.5, from: 4.6, x: 40 },
  { id: '4716', a: 2.5, b: 5.6, from: 2.2, x: 30 },
];

/** Un compteur avance par crans, un pop par cran et une bulle sur la valeur finale : l'image et le son lisent `TICKS` (en images). */
type Count = { at: number; to: number };
const COUNT: Record<'part' | 'total', Count> = { part: { at: 8, to: 30 }, total: { at: 21, to: 224.1 } };
const TICKS = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 25];
const COUNT_FRAMES = TICKS[TICKS.length - 1];
const countStart = (c: Count) => Math.round(c.at * B * SIGNAL_FPS);
const counted = (t: number, c: Count) => (c.to * TICKS.filter((k) => Math.round(t * SIGNAL_FPS) - countStart(c) >= k).length) / TICKS.length;

function Affiliation({ t, w, h }: { t: number; w: number; h: number }) {
  const tall = h > 1500;
  const wide = w > h;
  const n = t / B;
  // En 16:9, le disque passe à gauche et les légendes à droite : 800 px ne tiennent pas dans 1080.
  const D = wide ? 660 : 820, cx = wide ? w * 0.3 : w / 2, cy = wide ? h * 0.5 : h * 0.42;
  const capBox: Box = wide ? [w * 0.5, 90] : [40, 40];
  const pct = Math.round(counted(t, COUNT.part));
  const orb = ramp(t, 8 * B, 0.8);
  // « À vie. » : le disque avale l'écran
  const swallow = interpolate(n, [13.45, 14.35], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.77, 0, 0.175, 1) });
  const discScale = (0.85 + 0.15 * orb) + swallow * (Math.hypot(w, h) * 2.2) / D;
  const rows: [number, string, string][] = [[16, 'Forfait Starter', '249,00 €'], [17.5, 'Votre part', '30 %'], [19, 'Commerces recommandés', '× 3']];
  const total = counted(t, COUNT.total);
  const pad = wide ? w * 0.24 : 80;
  return (
    <AbsoluteFill style={{ background: VOID, overflow: 'hidden' }}>
      <Footage shots={BUSY} t={t} dim={0.55} />
      {n < 5.6 && (
        <div style={{ position: 'absolute', left: w / 2 - 373 / 2, width: 373, bottom: tall ? 330 : wide ? 60 : 90, transformOrigin: '50% 100%', transform: `scale(${tall ? 2.35 : wide ? 1.75 : 1.8})`, display: 'flex', flexDirection: 'column' }}>
          {/* elles s'empilent : chaque nouvelle ouvre sa place et pousse les autres vers le haut */}
          {MISSED.filter(([b]) => n >= b).map(([b, who, when]) => {
            const k = ramp(t, b * B, 0.6);
            return (
              <div key={who} style={{ display: 'grid', gridTemplateRows: `${k}fr` }}>
                <div style={{ minHeight: 0, paddingTop: 8 * k, opacity: Math.min(1, k * 2), transform: `scale(${0.9 + 0.1 * k})`, transformOrigin: '50% 100%' }}><Notification kind="phone" title={who} desc="Appel manqué" time={when} /></div>
              </div>
            );
          })}
        </div>
      )}
      <Punch t={t} a={0} b={5} size={tall ? 124 : 104} y={h * (tall ? 0.15 : 0.08)}>{wide ? <>Vous connaissez un gérant<br /></> : <>Vous connaissez<br />un gérant<br /></>}<span style={{ opacity: ramp(t, 1.7 * B, 0.5) }}>qui rate des appels&nbsp;?</span></Punch>

      {n < 8.6 && <Wash t={t} at={5} color={CREAM} />}
      <Punch t={t} a={5} b={8} size={tall ? 118 : 110} y={h * (tall ? 0.33 : 0.24)} color={INK}>Recommandez-lui</Punch>
      {n >= 6 && n < 8 && <div style={{ position: 'absolute', left: 0, right: 0, top: h * (tall ? 0.43 : 0.42), display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 34, opacity: Math.min(ramp(t, 6 * B, 0.5), (8 * B - t) / 0.14), transform: `translateY(${(1 - ramp(t, 6 * B, 0.6)) * 26}px)`, ...ff, fontSize: tall ? 190 : 176, fontWeight: 600, color: INK }}><Img src={staticFile('logo-qwillio.png')} style={{ width: 190, height: 190, objectFit: 'contain' }} />Qwillio</div>}

      {/* le chiffre, posé sur le disque mauve */}
      {n >= 8 && <Wash t={t} at={8} color={VOID} />}
      {n >= 8 && n < 16.6 && <div style={{ position: 'absolute', left: cx - D / 2, top: cy - D / 2, width: D, height: D, borderRadius: 9999, background: DEEP, opacity: Math.min(1, orb * 1.5), transform: `scale(${discScale})` }} />}
      {n >= 8 && n < 14.3 && <div style={{ position: 'absolute', left: cx - D / 2, width: D, top: cy - 200, height: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', ...ff, letterSpacing: '-0.05em', fontSize: tall ? 280 : 250, lineHeight: 1, fontWeight: 500, color: '#fff', opacity: orb * (1 - Math.min(1, swallow * 2.5)) }}>{pct}&nbsp;%</div>}
      <Punch t={t} a={10} b={13.7} size={tall ? 84 : wide ? 92 : 70} y={wide ? h * 0.41 : cy + (tall ? 480 : 440)} box={capBox}>de chaque facture{wide && <br />} qu’il paie.</Punch>
      <Punch t={t} a={14.2} b={16} size={tall ? 330 : 300} y={h * (tall ? 0.38 : 0.34)}>À vie.</Punch>

      {/* le calcul, une ligne par temps */}
      <Wash t={t} at={16} color={VOID} />
      {n >= 16 && (
        <AbsoluteFill>
          <div style={{ position: 'absolute', left: pad, right: pad, top: tall ? h * 0.24 : wide ? h * 0.1 : h * 0.14 }}>
            {rows.map(([b, a, v]) => {
              const k = ramp(t, b * B, 0.7);
              return (
                <div key={a} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: tall ? '40px 0' : '30px 0', borderBottom: '1px solid rgba(255,255,255,0.16)', opacity: k, transform: `translateY(${(1 - k) * 24}px)`, ...ff, letterSpacing: 0, fontSize: tall ? 50 : 46 }}>
                  <span style={{ color: 'rgba(255,255,255,0.7)' }}>{a}</span><span style={{ color: '#fff', fontWeight: 500, fontSize: tall ? 64 : 58 }}>{v}</span>
                </div>
              );
            })}
            {n >= 21 && (
              <div style={{ paddingTop: tall ? 90 : 56, textAlign: 'center', ...ff }}>
                <div style={{ letterSpacing: '-0.045em', fontSize: tall ? 232 : 210, lineHeight: 1, fontWeight: 500, color: LIFT, fontVariantNumeric: 'tabular-nums', opacity: ramp(t, 21 * B, 0.4) }}>{euro(total)}</div>
                {n >= 25.5 && <div style={{ fontSize: tall ? 92 : 80, fontWeight: 500, color: '#fff', marginTop: 34, opacity: ramp(t, 25.5 * B, 0.5) }}>chaque mois.</div>}
              </div>
            )}
          </div>
        </AbsoluteFill>
      )}
      <Outro t={t} w={w} h={h} at={END.affiliation * B} slogan="Le programme d’affiliation" url="qwillio.com/affiliate" note="30 % à vie · Sans plafond · Cookie 90 jours" />
    </AbsoluteFill>
  );
}

/* ------------------------------------------------------------------ la fin des pubs : le logo se forme */

/** La fin des pubs Qwillio : fond clair, le logo se forme, le nom, le slogan dit par Sarah. */
function Outro({ t, w, h, at, slogan, url, note }: { t: number; w: number; h: number; at: number; slogan: string; url: string; note?: string }) {
  if (t < at - MARK_LEAD) return null;
  const dt = t - at + MARK_LEAD; // le logo entre par-dessus la dernière phrase
  const dy = (h - 1920) / 2; // le logo est dessiné dans un cadre 1080 x 1920, centré
  const base = J.close.y + J.close.R + dy;
  const reveal = (a: number) => ({ opacity: ramp(t, a, 0.5), filter: `blur(${(1 - ramp(t, a, 0.5)) * 10}px)` });
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ background: CREAM, opacity: ramp(t, at + MARK_HOLD - 0.4, 0.3) }} />
      <div style={{ position: 'absolute', left: (w - 1080) / 2, top: dy, width: 1080, height: 1920 }}><MarkIn id={`signal-${at}`} dt={dt} dur={2} extra={(w - 1080) / 2} /></div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: base + 70, textAlign: 'center', fontSize: 84, fontWeight: 600, letterSpacing: '-0.025em', color: INK, ...ff, ...reveal(at + 0.95) }}>Qwillio</div>
      <div style={{ position: 'absolute', left: 60, right: 60, top: base + 230, textAlign: 'center', fontSize: 52, fontWeight: 500, color: INK, ...ff, ...reveal(at + 1.85) }}>{slogan}</div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: base + 330, textAlign: 'center', fontSize: 36, color: BODY, ...ff, letterSpacing: 0, ...reveal(at + 2.2) }}>{url}</div>
      {note && <div style={{ position: 'absolute', left: 0, right: 0, top: base + 390, textAlign: 'center', fontSize: 28, color: BODY, ...ff, letterSpacing: 0, ...reveal(at + 2.5) }}>{note}</div>}
    </AbsoluteFill>
  );
}

/** La voix de Sarah, mot par mot : [prise, temps]. */
const SPEECH: Record<SignalKind, [string, number, number][]> = {
  produit: [['p1-1', 0.2, 0.6], ['p2-1', 3.2, 1.15], ['p3-2', 9.2, 0.5], ['p3-3', 12.35, 0.8], ['p3-4', 14.35, 0.7], ['p3-5', 16.35, 0.7], ['p3-6', 18.35, 0.5], ['p4-1', 20.1, 0.65], ['p4-2', 22.6, 0.45], ['p4-3', 25.1, 0.75], ['p5-1', 27.7, 1.05], ['p5-2', 30, 0.55], ['p6-1', END.produit + 2, 0.45], ['p6-2', END.produit + 3.5, 1.2]],
  affiliation: [['a1-1', 0.2, 1.8], ['a2-1', 5.1, 1.05], ['a2-2', 9.6, 2.05], ['a2-3', 14.35, 0.4], ['a3-1', 16.1, 1.5], ['a3-2', 22.7, 1.6], ['a3-3', 25.9, 0.45], ['a5-1', END.affiliation + 2, 0.4], ['a5-2', END.affiliation + 3.5, 1.2]],
};
/**
 * Les sons : [son, temps, volume], ceux du propriétaire (scripts/signal-sfx.sh). `pop` quand
 * un mot ou un élément arrive, `confirm` quand quelque chose est acquis, `long` pour le
 * moment fort, `swoosh` au changement de scène (son sommet, 0,16 s plus loin, tombe sur la coupe).
 */
const SWOOSH = 0.32; // en temps
/** Les fichiers d'origine sont joués entiers, sans retouche : [silence en tête (s), volume]. */
const SOURCE: Record<string, [number, number]> = { pop: [0.06, 1.1], confirm: [0.045, 0.6], long: [0.02, 1], swoosh: [0.12, 1.2], notif: [1.1, 1] };
function Fx({ id, from, v }: { id: string; from: number; v: number }) {
  const { fps } = useVideoConfig();
  const [lead, gain] = SOURCE[id];
  const start = from - Math.round(lead * fps);
  return <Sequence from={Math.max(0, start)} layout="none"><Audio src={staticFile(`signal/fx-${id}.wav`)} startFrom={Math.max(0, -start)} volume={gain * v} /></Sequence>;
}
const FX: Record<SignalKind, [string, number, number][]> = {
  produit: [
    ['pop', 0, 0.8], ['swoosh', 9 - SWOOSH, 0.5], ['long', 9, 0.6], ['notif', 12, 0.6], ['notif', 14, 0.6], ['notif', 16, 0.6], ['notif', 18, 0.6],
    ['pop', 20, 0.85], ['pop', 22.5, 0.85], ['confirm', 23.75, 0.75], ['pop', 25.05, 0.8], ['pop', 26.25, 0.8], ['swoosh', 27.5 - SWOOSH, 0.45], ['pop', 27.5, 0.85], ['confirm', 30, 0.85],
  ],
  affiliation: [
    ['notif', 0.6, 0.5], ['notif', 1.8, 0.5], ['notif', 3, 0.5], ['pop', 5, 0.85], ['confirm', 6, 0.8], ['swoosh', 13.95 - SWOOSH, 0.5], ['long', 14.2, 0.9],
    ['pop', 16, 0.75], ['pop', 17.5, 0.75], ['pop', 19, 0.75], ['pop', 25.5, 0.85],
  ],
};
/** Les sons de l'accroche, comptés depuis la première image. */
const HOOK_FX: Record<SignalKind, [string, number, number][]> = {
  produit: [['notif', 0, 0.8], ['pop', 3, 0.85], ['swoosh', 7 - SWOOSH, 0.6], ['pop', 7.1, 0.7]],
  affiliation: [['long', 0, 0.95], ['pop', 1.5, 0.85], ['swoosh', 4 - SWOOSH, 0.5], ['pop', 4.1, 0.85], ['confirm', 5.5, 0.75]],
};
/**
 * Où la musique est prise, en temps : une section dépouillée d'abord, et la
 * reprise complète (batterie, clap, arpège) tombe sur « Elle répond. » ou sur le nom Qwillio.
 */
const MUSIC_FROM: Record<SignalKind, number> = { produit: 8 * 4 - 9 - HOOK.produit, affiliation: 24 * 4 - 5 - HOOK.affiliation };

export function SignalFilm({ kind }: { kind: SignalKind; format: SignalFormat }) {
  useOutfit();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const hook = hookFrames(kind);
  const t = (frame - hook) / fps; // le film, une fois l'accroche passée
  const end = END[kind] * B;
  const lines = SPEECH[kind];
  // la musique baisse à peine sous la voix, et tient jusqu'à la signature du logo
  const vol = (f: number) => {
    const s = (f - hook) / fps;
    const talking = Math.max(0, ...lines.map(([, b, d]) => ramp(s, b * B - 0.1, 0.12) * (1 - ramp(s, b * B + d, 0.25))));
    // et s'efface pendant qu'un compteur monte, pour laisser entendre ses pops
    const counting = kind === 'affiliation' ? Math.max(...Object.values(COUNT).map((c) => ramp(s, c.at * B - 0.15, 0.15) * (1 - ramp(s, c.at * B + COUNT_FRAMES / fps, 0.3)))) : 0;
    return 0.95 * (1 - ramp(s, end + 0.2, 0.9)) * (1 - Math.max(0.45 * talking, 0.65 * counting));
  };
  const at = (b: number) => hook + Math.max(-2, Math.round(b * B * fps));
  return (
    <AbsoluteFill style={{ background: VOID }}>
      <Audio src={staticFile('signal/music-116.mp3')} startFrom={Math.round(MUSIC_FROM[kind] * B * fps)} volume={vol} />
      {lines.map(([id, b]) => <Sequence key={id} from={at(b)} layout="none"><Audio src={staticFile(`signal/${id}.mp3`)} volume={1} /></Sequence>)}
      {FX[kind].map(([id, b, v], i) => <Fx key={i} id={id} from={at(b)} v={v} />)}
      {kind === 'affiliation' && Object.values(COUNT).flatMap((c) => TICKS.map((k, i) => (
        <Fx key={`${c.at}-${k}`} id={i < TICKS.length - 1 ? 'pop' : 'confirm'} from={hook + countStart(c) + k} v={0.7} />
      )))}
      <Sequence from={hook + Math.round((end + 0.5) * fps)} layout="none"><Audio src={staticFile('jingle.mp3')} volume={0.9} /></Sequence>
      {HOOK_FX[kind].map(([id, b, v], i) => <Fx key={`h${i}`} id={id} from={Math.round(b * B * fps)} v={v} />)}
      <Sequence durationInFrames={hook}>{kind === 'produit' ? <HookProduit t={frame / fps} w={width} h={height} /> : <HookAffiliation t={frame / fps} w={width} h={height} />}</Sequence>
      <Sequence from={hook}>{kind === 'produit' ? <Produit t={t} w={width} h={height} /> : <Affiliation t={t} w={width} h={height} />}</Sequence>
    </AbsoluteFill>
  );
}
