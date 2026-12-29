import React from 'react';
import { AbsoluteFill, Audio, Img, interpolateColors, OffthreadVideo, Sequence, staticFile, useVideoConfig } from 'remotion';
import { J, MARK_HOLD, MARK_LEAD, MarkIn } from '../pub2/Pub2';
import { Act, Finger, glide, Ground, type Key, KeysCtx, mix, organic, Say } from '../motion/kit';
import { C, type Cue, face, type Film, go, Move, type Noise, Noises, type Sound, Sounds, Speaking, spoken, spring, Talk, voiced, Voices } from './base';

/**
 * « La colle » : trois questions d'appelants. Elle répond à la première et à la deuxième ;
 * la troisième, elle ne sait pas. Tout se fige, sauf le chien. Elle le dit, vous pose la
 * question, vous répondez une fois, et la fois d'après elle sait. Même langage que « Signal »
 * (src/motion/kit.tsx), monté sur la même musique : 116 bpm, elle se coupe pendant le silence.
 * Le chien : Mixkit 1552, licence libre. L'écran « Apprendre » est celui du portail (KnowledgeGaps).
 */
const BT = 60 / 116, T1 = 4 * BT, T2 = 11 * BT, T3 = 20 * BT, T4 = 15.95, T5 = T4 + 9 * BT, T6 = T5 + 6.5 * BT;
export const COLLE_S = 29.4;
const CUES: Cue[] = [['col0', 0.12], ['col1', 2.2], ['col2', 3.95], ['col3', 5.82], ['col4', 7.25], ['col5', 10.5], ['col6', 13.6], ['col7', 16.05], ['col8', 18.68], ['col9', T5 + 0.1], ['col10', T5 + 1.05], ['col11', T6 + 1.5]];
const say = spoken(CUES);
/** Le silence : du dernier mot de la question à sa réponse. */
const HUSH = say('col5', 5) + 0.32, BACK = CUES[6][1] - 0.06, LOGO = T6 + 0.3, TAP = say('col8', 3) + 0.14;
const KEYS: Key[] = [[0, 'brand'], [T1, 'light'], [T2, 'dark'], [T3, 'light'], [T4, 'brand'], [T5, 'dark'], [LOGO + MARK_HOLD - 0.2, 'light']];
/** Le temps du décor : il s'arrête pendant le silence. */
const still = (t: number) => t - Math.min(BACK - HUSH, Math.max(0, t - HUSH));
const FROZEN = KEYS.map(([at, p]): Key => [at > HUSH ? at - (BACK - HUSH) : at, p]);
const HOURS = [['Lundi', 'Fermé'], ['Mardi', '9:00 à 18:00'], ['Mercredi', '9:00 à 18:00'], ['Jeudi', '9:00 à 20:00'], ['Vendredi', '9:00 à 18:00']];
const ANSWER = 'Oui, ils sont bienvenus !';
const shadow = '0 60px 120px -30px rgba(20,5,80,0.55)';

/** Le bandeau de l'appel : son logo, et des barres qui bougent quand elle parle. */
const Pill = ({ t, level }: { t: number; level: number }) => (
  <div style={{ width: 760, height: 224, borderRadius: 120, background: 'rgba(10,6,30,0.9)', boxShadow: `${shadow}, inset 0 0 0 1px rgba(255,255,255,0.14)`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}><Speaking t={t} level={level} /></div>
);
/** Un plan filmé en carte, qui pivote un peu. */
const Clip = ({ src, from, len, start = 0, w, h, pos = '50% 50%', zoom = 1 }: { src: string; from: number; len: number; start?: number; w: number; h: number; pos?: string; zoom?: number }) => {
  const { fps } = useVideoConfig();
  return <div style={{ width: w, height: h, borderRadius: 64, overflow: 'hidden', boxShadow: '0 60px 120px -30px rgba(0,0,0,0.6)', background: '#222' }}><Sequence from={Math.round(from * fps)} durationInFrames={Math.round(len * fps)} layout="none"><OffthreadVideo muted src={staticFile(`media/${src}.mp4`)} startFrom={Math.round(start * fps)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: pos, transform: `scale(${zoom})` }} /></Sequence></div>;
};

export function Colle({ t, w, h }: Film) {
  const { fps } = useVideoConfig(), tall = h > 1500, S = { t, w, h }, T = { t, cues: CUES }, s0 = still(t), cx = w / 2;
  const float = (p: number, amp = 9, u = t) => amp * Math.sin(u * 1.7 + p), CW = 880, CH = tall ? 840 : 640, cy = tall ? 1110 : 830, ty = tall ? 215 : 80;
  const price = spring(t - CUES[2][1] + 0.02, 10, 0.55), PD = tall ? 560 : 440, roll = go(t, CUES[2][1] - 0.02, 0.62);
  /* les horaires : la marque se pose sur lundi, dit non, puis glisse sur mardi */
  const RH = tall ? 158 : 124, mark = spring(t - say('col3', 3) + 0.06, 13, 0.62), no = go(t, say('col4', 0) - 0.04, 0.2), slide = go(t, say('col4', 2) - 0.2, 0.4, glide), nine = spring(t - say('col4', 4), 12, 0.42);
  const shake = Math.sin((t - say('col4', 0)) * 46) * 16 * Math.exp(-Math.max(0, t - say('col4', 0)) * 7) * no;
  /* la question remonte : la caméra va de la question à la réponse, puis au bouton */
  const VIEW: [number, number, number, number][] = [[T4, 210, 20, -16], [say('col7', 3), 210, 8, 12], [CUES[8][1] - 0.1, 470, -7, -8], [TAP - 0.1, 510, 5, 6]];
  const view = (u: number, i: number) => VIEW.slice(1).reduce((v, x, k) => v + (x[i] - VIEW[k][i]) * go(u, x[0] - 0.3, 0.62, glide), VIEW[0][i]);
  const typed = ANSWER.slice(0, Math.round(ANSWER.length * go(t, say('col7', 6) + 0.25, 0.95, (x) => x))), learnt = spring(t - TAP - 0.12, 12, 0.6), pressed = Math.exp(-Math.pow((t - TAP) / 0.07, 2));
  const zoom = tall ? 1.02 : 0.86, base = J.close.y + J.close.R + (h - 1920) / 2;
  const music = (from: number, to: number) => (f: number) => { const u = from + f / fps, talk = Math.max(0, ...CUES.map(([id]) => voiced(CUES, id, u))); return 0.62 * (1 - 0.55 * talk) * (1 - go(u, to - 0.06, 0.06)); };
  return (
    <AbsoluteFill style={{ background: C.void, overflow: 'hidden' }}>
      <Ground t={s0} w={w} h={h} keys={FROZEN} />
      <KeysCtx.Provider value={KEYS}>
        {/* l'accroche */}
        <Act {...S} id="q0" a={0} b={T1} enter="none" exit="in" origin={`50% ${tall ? 62 : 68}%`}>
          <Talk {...T} id="col0" size={tall ? 216 : 176} y={h * (tall ? 0.16 : 0.09)} lines={['Posez-lui', 'une *colle.*']} />
          <Move id="p0" {...S} size={w} pose={(u) => ({ x: cx - 380, y: h * (tall ? 0.62 : 0.68) - 112 + 9 * Math.sin(u * 1.7), s: mix(1.5, 1.12, 1 - Math.exp(-4.4 * u)) })} css={`perspective(1400px) rotateY(${float(1, 9)}deg) rotateX(${float(0, 6)}deg)`} style={{ left: 0, top: 0, width: 760 }}><Pill t={t} level={0} /></Move>
          {[[0.17, 0.485, 250, -12], [0.79, 0.505, 290, 10], [0.3, 0.8, 270, 8]].map(([x, y, d, r], i) => (
            <Move key={i} id={`qm${i}`} {...S} size={300} pose={(u) => { const k = spring(u - say('col0', 2) - 0.02 - i * 0.15, 13, 0.5), q = go(u, T1 - 0.5 + i * 0.04, 0.42, glide); return { x: mix(x * w, cx, q) - d / 2, y: mix((tall ? y : [0.5, 0.52, 0.86][i]) * h + 12 * Math.sin(u * 2 + i * 2), h * (tall ? 0.62 : 0.68), q) - d / 2, s: k * (1 - 0.8 * q), o: Math.min(1, k * 2) * (1 - go(u, T1 - 0.14, 0.1)) }; }} css={`rotate(${r}deg)`} style={{ left: 0, top: 0, width: d, height: d, zIndex: i === 1 ? 0 : 2 }}>
              <svg width={d} height={d} viewBox={`${-d / 2} ${-d / 2} ${d} ${d}`} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}><path d={organic(0, 0, d / 2, t * 2.2, i * 2, 0.07)} fill={['#fff', C.violet, '#0A0A0A'][i]} /></svg>
              <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', ...face, fontSize: d * 0.66, fontWeight: 700, color: [C.deep, '#fff', '#fff'][i] }}>?</div>
            </Move>
          ))}
        </Act>

        {/* une coupe : 28 € */}
        <Act {...S} id="q1" a={T1} b={T2} enter="in" exit="left">
          <Talk {...T} id="col1" size={tall ? 138 : 120} y={ty} lines={['C’est combien,', 'une *coupe\u00A0?*']} />
          <Move id="k1" {...S} size={w} pose={(u) => ({ x: cx - CW / 2, y: cy - CH / 2 + 9 * Math.sin(u * 1.6) })} css={`perspective(1700px) rotateY(${mix(-16, 5, go(t, T1, 1.4)) + float(1, 3)}deg) rotateX(${float(2, 3)}deg)`} style={{ left: 0, top: 0, width: CW }}><Clip src="m-coupe" from={T1 - 0.1} len={T2 - T1 + 0.2} w={CW} h={CH} /></Move>
          {price > 0 && <div style={{ position: 'absolute', left: cx + 130 - PD / 2 + float(3, 8), top: cy + CH / 2 - 60 - PD / 2 + float(0, 10), width: PD, height: PD, transform: `scale(${price}) rotate(${(1 - price) * -24}deg)` }}>
            <svg width={PD} height={PD} viewBox={`${-PD / 2} ${-PD / 2} ${PD} ${PD}`} style={{ position: 'absolute', inset: 0, overflow: 'visible', filter: 'drop-shadow(0 40px 50px rgba(60,20,180,0.4))' }}><path d={organic(0, 0, PD / 2, t * 1.7, 1, 0.045)} fill={C.deep} /></svg>
            <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', ...face, letterSpacing: '-0.05em', fontSize: PD * 0.36, fontWeight: 600, color: '#fff', fontVariantNumeric: 'tabular-nums' }}><span>{Math.round(28 * roll)}{'\u00A0'}€</span></div>
          </div>}
        </Act>

        {/* lundi : non, mais mardi */}
        <Act {...S} id="q2" a={T2} b={T3} enter="left" exit="up">
          <Talk {...T} id="col3" b={CUES[4][1] - 0.02} size={tall ? 150 : 124} y={ty} lines={['Vous êtes', 'ouverts *lundi\u00A0?*']} />
          <Talk {...T} id="col4" size={tall ? 128 : 116} y={ty} lines={['Non, mais *mardi,*', 'dès *9* *heures.*']} />
          <Move id="k2" {...S} size={w} pose={(u) => ({ x: cx - CW / 2 + shake, y: cy - (RH * 5 + 90) / 2 + 8 * Math.sin(u * 1.6) })} css={`perspective(1700px) rotateY(${mix(-24, 7, go(t, T2, 1.6)) - 13 * slide + float(1, 2)}deg) rotateX(${mix(20, 5, go(t, T2, 1.4)) + float(0, 2)}deg)`} style={{ left: 0, top: 0, width: CW }}>
            <div style={{ position: 'relative', borderRadius: 72, background: '#fff', padding: '45px 40px', boxShadow: '0 80px 150px -40px rgba(0,0,0,0.9)', ...face, letterSpacing: '-0.01em' }}>
              <div style={{ position: 'absolute', left: 28, right: 28, top: 45 + slide * RH + 10, height: RH - 20, borderRadius: 99, background: interpolateColors(slide, [0, 0.5, 1], [interpolateColors(no, [0, 1], ['#ECE8F8', '#FEE2E2']), C.lift, C.deep]), transform: `scale(${mark}, ${mark * (1 + 0.35 * Math.sin(Math.PI * slide))})` }} />
              {HOURS.map(([d, v], i) => {
                const k = spring(t - T2 - 0.05 - i * 0.05, 11, 0.74), on = i === 1 ? go(slide, 0.5, 0.4) : 0;
                return <div key={d} style={{ position: 'relative', height: RH, padding: '0 34px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: tall ? 62 : 52, opacity: Math.min(1, k * 1.5), transform: `translateY(${(1 - k) * 120}px)` }}>
                  <span style={{ fontWeight: 600, color: interpolateColors(on, [0, 1], [C.ink, '#fff']) }}>{d}</span>
                  <span style={{ fontWeight: i ? 500 : 600, fontVariantNumeric: 'tabular-nums', opacity: i ? 1 : no, color: i ? interpolateColors(on, [0, 1], [C.body, '#fff']) : interpolateColors(no, [0, 1], [C.body, '#DC2626']), transformOrigin: '100% 50%', transform: `scale(${1 + (i === 1 ? 0.12 * nine : 0)})` }}>{v}</span>
                </div>;
              })}
            </div>
          </Move>
        </Act>

        {/* le chien : tout s'arrête, sauf lui */}
        <Act {...S} t={s0} id="q3" a={T3} b={T4 - (BACK - HUSH)} enter="up" exit="in" origin="50% 60%">
          <Move id="k3" {...S} t={s0} size={w} pose={(u) => ({ x: cx - CW / 2, y: cy - CH / 2 + 9 * Math.sin(u * 1.6) })} css={`perspective(1700px) rotateY(${mix(18, -4, go(t, T3, 1.4)) + float(1, 3, s0)}deg) rotateX(${float(2, 3, s0)}deg)`} style={{ left: 0, top: 0, width: CW }}><Clip src="c-chien-quoi" from={T3 - 0.35} len={6.35} w={CW} h={CH} pos="50% 12%" zoom={1.04} /></Move>
          <Move id="p3" {...S} t={s0} size={w} pose={(u) => { const k = spring(u - T3 - 0.25, 10, 0.68); return { x: cx - 380, y: cy + CH / 2 - (tall ? 90 : 80) + (1 - k) * 420, s: tall ? 1 : 0.84, o: Math.min(1, k * 2) }; }} css={`perspective(1400px) rotateY(${float(2, 5, s0)}deg)`} style={{ left: 0, top: 0, width: 760 }}><Pill t={t} level={voiced(CUES, 'col6', t)} /></Move>
        </Act>
        {t > T3 - 0.1 && t < T4 && <>
          <Talk {...T} id="col5" b={CUES[6][1] + 0.02} size={tall ? 150 : 120} y={ty} lines={['Et mon *chien,*', 'il peut venir\u00A0?']} />
          <Talk {...T} id="col6" b={T4 - 0.02} size={tall ? 118 : 108} y={ty} lines={['Je me renseigne,', 'et on vous *rappelle.*']} />
        </>}

        {/* elle vous le demande, vous répondez une fois */}
        <Act {...S} id="q4" a={T4} b={T5} enter="in" exit="left" push={0}>
          <Move id="k4" {...S} size={900} pose={(u) => { const z = zoom * (1 + 0.008 * (u - T4)); return { x: cx - 480 * z, y: (tall ? 1130 : 850) - view(u, 1) * z + 7 * Math.sin(u * 1.6), s: z }; }} origin="0 0" style={{ left: 0, top: 0, width: 960 }}>
            <div style={{ borderRadius: 72, background: '#111111', padding: '54px 50px 56px', boxShadow: '0 80px 160px -40px rgba(20,0,90,0.8), inset 0 0 0 1px rgba(255,255,255,0.09)', ...face, letterSpacing: '-0.01em', color: '#F5F5F7', transformOrigin: `50% ${view(t, 1)}px`, transform: `perspective(1800px) rotateX(${view(t, 2) + float(0, 2)}deg) rotateY(${view(t, 3) + float(1, 2.5)}deg)` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 40, fontWeight: 500, color: '#A1A1A8' }}><span>Ce que l’IA n’a pas su répondre</span></div>
              <div style={{ marginTop: 36, borderRadius: 48, background: 'rgba(255,255,255,0.04)', boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,0.09)', padding: 40 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20 }}>
                  <span style={{ fontSize: 58, fontWeight: 600, lineHeight: 1.12, whiteSpace: 'nowrap' }}>Mon chien peut venir ?</span>
                  <span style={{ fontSize: 36, color: '#A1A1A8', background: 'rgba(255,255,255,0.08)', borderRadius: 22, padding: '8px 20px' }}>1×</span>
                </div>
                <div style={{ marginTop: 34, height: 190, borderRadius: 36, background: 'rgba(255,255,255,0.05)', boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,0.09)', padding: '30px 36px', fontSize: 50, fontWeight: 500, color: typed ? '#F5F5F7' : '#8E8E93', whiteSpace: 'nowrap' }}>{typed || 'Votre réponse'}<span style={{ display: 'inline-block', width: 4, height: 54, marginLeft: 5, background: C.lift, verticalAlign: -10, opacity: typed && t % 0.8 < 0.5 ? 1 : 0 }} /></div>
                <div style={{ marginTop: 34, display: 'flex', alignItems: 'center', gap: 36 }}>
                  <span style={{ position: 'relative', overflow: 'hidden', borderRadius: 99, background: '#F5F5F7', color: '#0A0A0A', fontSize: 48, fontWeight: 600, padding: '26px 58px', transform: `scale(${1 - 0.07 * pressed + 0.03 * learnt})` }}>Apprendre</span>
                  <span style={{ fontSize: 42, color: '#8E8E93' }}>Sans objet</span>
                </div>
              </div>
            </div>
            {learnt > 0 && <div style={{ position: 'absolute', left: 660, top: 560, width: 300, height: 300, transform: `scale(${learnt}) rotate(${(1 - learnt) * -40}deg)` }}>
              <svg width="300" height="300" viewBox="-150 -150 300 300" style={{ overflow: 'visible' }}><path d={organic(0, 0, 146, t * 2, 2, 0.05)} fill={C.green} /><path d="M-58 4l38 40 78-84" fill="none" stroke="#fff" strokeWidth="28" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - go(t, TAP + 0.2, 0.3)} /></svg>
            </div>}
          </Move>
          <Finger id="fg" t={t} at={TAP} x={cx - 480 * zoom + 250 * zoom} y={(tall ? 1130 : 850) + (650 - 510) * zoom} />
          <Talk {...T} id="col7" map={[0, 1, 2]} b={say('col7', 3) - 0.02} size={tall ? 146 : 126} y={tall ? 190 : 60} lines={['Elle n’invente', '*rien.*']} />
          <Talk {...T} id="col7" map={[3, 4, 5, 6]} b={CUES[8][1] + 0.02} size={tall ? 146 : 126} y={tall ? 190 : 60} lines={['Elle vous', 'le *demande.*']} />
          <Talk {...T} id="col8" size={tall ? 146 : 126} y={tall ? 190 : 60} lines={['Vous répondez', '*une* *fois.*']} />
        </Act>

        {/* le lendemain : elle sait */}
        <Act {...S} id="q5" a={T5} b={LOGO + 0.2} enter="left" exit="none">
          <Talk {...T} id="col9" b={CUES[10][1] + 0.06} size={tall ? 210 : 176} y={h * (tall ? 0.38 : 0.34)} lines={['Et les', '*chiens\u00A0?*']} />
          <Talk {...T} id="col10" map={[0]} size={tall ? 184 : 164} y={tall ? 230 : 70} lines={['*Bienvenus\u00A0!*']} />
          <Move id="k5" {...S} size={w} pose={(u) => { const k = spring(u - CUES[10][1] - 0.02, 10, 0.58); return { x: cx - CW / 2, y: cy - CH / 2 + (1 - k) * h * 0.5 + 9 * Math.sin(u * 1.6), s: 0.5 + 0.5 * k, o: Math.min(1, k * 2) }; }} css={`perspective(1700px) rotateY(${float(1, 5)}deg) rotateZ(${mix(-14, -2, go(t, CUES[10][1], 0.7)) + float(0, 1.2)}deg)`} style={{ left: 0, top: 0, width: CW }}><Clip src="c-chien-oui" from={CUES[10][1] - 0.15} len={3.4} start={0.15} w={CW} h={CH} pos="50% 12%" zoom={1.04} /></Move>
        </Act>
      </KeysCtx.Provider>

      {/* le logo se forme */}
      {t > LOGO - MARK_LEAD && <AbsoluteFill style={{ zIndex: 4, transform: `translateY(${7 * Math.sin((t - LOGO) * 1.6) * go(t, LOGO + 1.2, 1)}px) scale(${1 + Math.max(0, t - LOGO - 1) * 0.014})` }}>
        <div style={{ position: 'absolute', left: 0, top: (h - 1920) / 2 - (tall ? 160 : 130), width: 1080, height: 1920, transformOrigin: `540px ${J.close.y}px`, transform: `rotate(${7 * Math.sin((t - LOGO - 1) * 1.9) * go(t, LOGO + 1, 1.2)}deg)` }}><MarkIn id="colle-logo" dt={t - LOGO + MARK_LEAD} dur={2} /></div>
        <Say t={t} a={LOGO + 0.75} size={96} weight={600} y={base - (tall ? 98 : 74)} color={C.ink} tint={C.deep} lines={['Qwillio']} />
        <Talk {...T} id="col11" size={tall ? 150 : 124} y={base + (tall ? 90 : 76)} color={C.ink} tint={C.deep} lines={['Maintenant,', '*elle* *sait.*']} />
        <Say t={t} a={say('col11', 2) + 0.5} size={44} weight={500} y={base + (tall ? 90 : 76) + (tall ? 150 : 124) * 2.12 + 44} color={C.body} tint={C.deep} lines={['7 jours gratuits sur *qwillio.com*']} />
      </AbsoluteFill>}

      {/* la musique du 4 janvier : elle se tait avec elle, et reprend à plein */}
      <Sequence from={0} durationInFrames={Math.round(HUSH * fps)} layout="none"><Audio src={staticFile('signal/music-116.mp3')} startFrom={Math.round(32 * BT * fps)} volume={music(0, HUSH)} /></Sequence>
      <Sequence from={Math.round(T4 * fps)} durationInFrames={Math.round((COLLE_S - T4) * fps)} layout="none"><Audio src={staticFile('signal/music-116.mp3')} startFrom={Math.round(96 * BT * fps)} volume={(f) => music(T4, 99)(f) * (1 - 0.72 * go(T4 + f / fps, LOGO + 0.2, 0.9)) * (1 - go(T4 + f / fps, COLLE_S - 1.3, 1.25, (x) => x))} /></Sequence>
      <Sequence from={Math.round((LOGO + 0.5) * fps)} layout="none"><Audio src={staticFile('jingle.mp3')} volume={0.8} /></Sequence>
      <Voices cues={CUES} />
      <Sounds list={SOUNDS} />
      <Noises list={NOISES} />
    </AbsoluteFill>
  );
}
/** Le silence n'est pas vide : on entend le chien. */
const NOISES: Noise[] = [{ id: 'halete', at: HUSH + 0.05, to: BACK + 0.1, v: 0.5, head: 0.3, fadeIn: 0.08, fadeOut: 0.15 }, { id: 'ouaf', at: CUES[10][1] + 0.72, v: 0.5 }];
const SOUNDS: Sound[] = [
  ...[0, 1, 2].map((i): Sound => ['pop', say('col0', 2) + 0.04 + i * 0.15, 0.55]), ['swoosh', T1, 0.4], ['confirm', CUES[2][1] + 0.35, 0.55], ['swoosh', T2, 0.4], ['pop', say('col3', 3), 0.5], ['confirm', say('col4', 2) + 0.1, 0.5], ['swoosh', T3, 0.4], ['pop', T3 + 0.35, 0.4],
  ['swoosh', T4, 0.45], ['pop', TAP, 0.6], ['confirm', TAP + 0.16, 0.6], ['swoosh', T5, 0.4], ['pop', CUES[10][1] + 0.02, 0.6],
];
