// Visuels des posts de fin décembre 2026 : un design différent par post.
// Usage : node build.mjs   (écrit les PNG dans les dossiers des posts)
// Chaque visuel est une page HTML rendue par Playwright, polices Outfit locales.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// Playwright est installé globalement sur la machine de rendu : require le trouve, import non.
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(here, '../..'); // contenus-a-publier
const fonts = path.resolve(root, '../video-promo/public/fonts');
const logo = path.resolve(root, 'contenu-social/logo-transparent-2048.png');
const tmp = path.join(here, '.html');
fs.mkdirSync(tmp, { recursive: true });

const C = {
  canvas: '#FDFCFC', band: '#EFEFEE', plate: '#E0E0DE', ink: '#1D1D1F', body: '#504B45',
  indigo: '#7A5FFF', deep: '#7349FE', violet: '#CD6BFB', lift: '#B9A8FF',
  tintI: '#E8E3FF', tintV: '#F6E6FF', void: '#0A0A0A', carbon: '#111111', ok: '#22C55E',
};

const base = `
@font-face{font-family:Outfit;font-weight:300;src:url(file://${fonts}/outfit-latin-300-normal.woff2)}
@font-face{font-family:Outfit;font-weight:400;src:url(file://${fonts}/outfit-latin-400-normal.woff2)}
@font-face{font-family:Outfit;font-weight:500;src:url(file://${fonts}/outfit-latin-500-normal.woff2)}
@font-face{font-family:Outfit;font-weight:600;src:url(file://${fonts}/outfit-latin-600-normal.woff2)}
@font-face{font-family:Outfit;font-weight:700;src:url(file://${fonts}/outfit-latin-700-normal.woff2)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:var(--w);height:var(--h);overflow:hidden}
body{font-family:Outfit,sans-serif;color:${C.ink};-webkit-font-smoothing:antialiased;letter-spacing:-0.01em}
.art{position:relative;width:var(--w);height:var(--h);overflow:hidden}
.logo{display:flex;align-items:center;gap:14px;font-weight:500;font-size:34px}
.logo img{width:56px;height:56px;object-fit:contain}
.pill{display:inline-flex;align-items:center;height:64px;padding:0 32px;border-radius:999px;font-size:28px;font-weight:500}
.card{background:#fff;border-radius:16px;border:1px solid ${C.plate}}
.k{font-size:24px;font-weight:500;color:${C.body}}
`;

const logoTag = (dark = false) =>
  `<div class="logo" style="color:${dark ? '#fff' : C.ink}"><img src="file://${logo}"/>Qwillio</div>`;

/* ---------- 14 : carrousel « Fermé pour les fêtes, joignable quand même » ---------- */
const slideNum = (n, color) => `<div style="position:absolute;right:72px;top:72px;font-size:26px;font-weight:500;color:${color}">${n}/5</div>`;

const carousel = [
  // 1. couverture, aplat mauve
  (w, h) => `<div class="art" style="background:${C.deep};color:#fff">
    <div style="position:absolute;left:80px;top:80px">${logoTag(true)}</div>
    ${slideNum(1, 'rgba(255,255,255,.7)')}
    <div style="position:absolute;left:80px;right:80px;top:${h * 0.3}px">
      <div style="font-size:112px;line-height:1.02;font-weight:500">Fermé pour<br/>les fêtes.</div>
      <div style="font-size:112px;line-height:1.02;font-weight:500;color:${C.tintI};margin-top:18px">Joignable<br/>quand même.</div>
      <div style="font-size:34px;margin-top:56px;color:rgba(255,255,255,.85)">Trois façons dont vos clients vous trouvent,<br/>sans que vous décrochiez.</div>
    </div>
    <div style="position:absolute;left:80px;bottom:80px;font-size:28px;font-weight:500;color:#fff">Faites glisser&nbsp;&nbsp;→</div>
  </div>`,
  // 2. téléphone, teinte indigo
  (w, h) => `<div class="art" style="background:${C.tintI}">
    ${slideNum(2, C.body)}
    <div style="position:absolute;left:80px;top:80px;font-size:30px;font-weight:500;color:${C.deep}">1 · Au téléphone</div>
    <div style="position:absolute;left:80px;right:80px;top:150px;font-size:76px;line-height:1.05;font-weight:500">Elle répond, et<br/>note pour la rentrée.</div>
    <div class="card" style="position:absolute;left:80px;right:80px;top:470px;padding:44px">
      <div style="display:flex;align-items:center;gap:18px;padding-bottom:28px;border-bottom:1px solid ${C.plate}">
        <div style="width:64px;height:64px;border-radius:999px;background:${C.tintI};display:grid;place-items:center;font-size:24px;font-weight:600;color:${C.deep}">SL</div>
        <div><div style="font-size:30px;font-weight:500">Sophie Laurent</div><div class="k">Appel entrant · 27 déc., 10:14</div></div>
        <div style="margin-left:auto;font-size:22px;font-weight:500;color:${C.ok}">● en cours</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:18px;margin-top:30px">
        <div style="align-self:flex-start;max-width:80%;background:${C.band};border-radius:22px;padding:20px 26px;font-size:29px;line-height:1.3">Vous êtes ouverts entre Noël et Nouvel An ?</div>
        <div style="align-self:flex-end;max-width:82%;background:${C.deep};color:#fff;border-radius:22px;padding:20px 26px;font-size:29px;line-height:1.3">Nous rouvrons le lundi 4 janvier. Je vous réserve 9&nbsp;h&nbsp;30 ce jour-là ?</div>
        <div style="align-self:flex-start;max-width:80%;background:${C.band};border-radius:22px;padding:20px 26px;font-size:29px;line-height:1.3">Parfait, merci !</div>
      </div>
    </div>
  </div>`,
  // 3. page de réservation, teinte violette
  (w, h) => {
    const days = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
    const cells = [];
    for (let i = 0; i < 35; i++) {
      const d = i - 4; // janvier 2027 commence un vendredi (lundi = colonne 0)
      const n = d + 1;
      const inMonth = n >= 1 && n <= 31;
      const weekend = i % 7 >= 5;
      const sel = n === 4;
      cells.push(`<div style="height:62px;border-radius:999px;display:grid;place-items:center;font-size:25px;font-weight:${sel ? 600 : 400};
        color:${!inMonth ? 'transparent' : sel ? '#fff' : weekend ? '#B5B1AB' : C.ink};background:${sel ? C.ink : 'transparent'}">${inMonth ? n : ''}</div>`);
    }
    const slot = (t, on) => `<div style="height:60px;border-radius:999px;display:grid;place-items:center;font-size:25px;font-weight:500;border:1px solid ${on ? C.ink : C.plate};background:${on ? C.ink : '#fff'};color:${on ? '#fff' : C.ink}">${t}</div>`;
    return `<div class="art" style="background:${C.tintV}">
    ${slideNum(3, C.body)}
    <div style="position:absolute;left:80px;top:80px;font-size:30px;font-weight:500;color:#7529AA">2 · Sur votre page de réservation</div>
    <div style="position:absolute;left:80px;right:80px;top:150px;font-size:76px;line-height:1.05;font-weight:500">Ils choisissent<br/>un créneau en ligne.</div>
    <div class="card" style="position:absolute;left:80px;right:80px;top:470px;padding:40px 44px">
      <div style="display:flex;justify-content:space-between;align-items:baseline"><div style="font-size:30px;font-weight:500">Janvier 2027</div><div class="k">Cabinet Lemaire</div></div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-top:22px">${days.map((d) => `<div class="k" style="text-align:center;font-size:21px">${d}</div>`).join('')}${cells.join('')}</div>
      <div style="border-top:1px solid ${C.plate};margin-top:22px;padding-top:24px">
        <div class="k" style="font-size:22px;margin-bottom:14px">Lundi 4 janvier · Matin</div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px">${slot('8:30')}${slot('9:30', true)}${slot('10:00')}${slot('11:30')}</div>
      </div>
    </div>
  </div>`;
  },
  // 4. chat du site, gris
  (w, h) => `<div class="art" style="background:${C.band}">
    ${slideNum(4, C.body)}
    <div style="position:absolute;left:80px;top:80px;font-size:30px;font-weight:500;color:${C.deep}">3 · Sur votre site, par chat</div>
    <div style="position:absolute;left:80px;right:80px;top:150px;font-size:76px;line-height:1.05;font-weight:500">La même assistante,<br/>par écrit.</div>
    <div class="card" style="position:absolute;left:170px;right:80px;top:480px;padding:0;overflow:hidden">
      <div style="display:flex;align-items:center;gap:14px;padding:26px 32px;border-bottom:1px solid ${C.plate}">
        <div style="width:14px;height:14px;border-radius:99px;background:${C.ok}"></div>
        <div style="font-size:27px;font-weight:500">Boulangerie Saint-Michel</div><div class="k" style="margin-left:auto;font-size:21px">répond tout de suite</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:16px;padding:30px 32px 36px">
        <div style="align-self:flex-end;max-width:84%;background:${C.ink};color:#fff;border-radius:20px;padding:18px 24px;font-size:27px;line-height:1.3">Je peux commander une galette pour le 6 janvier ?</div>
        <div style="align-self:flex-start;max-width:88%;background:${C.band};border-radius:20px;padding:18px 24px;font-size:27px;line-height:1.3">Bien sûr. Pour combien de personnes, et à quel nom ?</div>
        <div style="align-self:flex-end;max-width:84%;background:${C.ink};color:#fff;border-radius:20px;padding:18px 24px;font-size:27px;line-height:1.3">8 personnes, au nom de Martin.</div>
        <div style="align-self:flex-start;max-width:88%;background:${C.band};border-radius:20px;padding:18px 24px;font-size:27px;line-height:1.3">C'est noté, à retirer le 6 au matin.</div>
      </div>
    </div>
  </div>`,
  // 5. clôture, noir
  (w, h) => `<div class="art" style="background:${C.void};color:#fff">
    ${slideNum(5, 'rgba(255,255,255,.55)')}
    <div style="position:absolute;width:760px;height:760px;right:-220px;bottom:-260px;border-radius:999px;background:${C.deep};opacity:.9"></div>
    <div style="position:absolute;width:420px;height:420px;right:220px;bottom:-140px;border-radius:999px;background:${C.violet};opacity:.85"></div>
    <div style="position:absolute;left:80px;top:80px">${logoTag(true)}</div>
    <div style="position:absolute;left:80px;right:80px;top:${h * 0.28}px;font-size:92px;line-height:1.04;font-weight:500">Tout vous attend<br/>au même endroit,<br/>à votre retour.</div>
    <div style="position:absolute;left:80px;top:${h * 0.28 + 360}px;font-size:32px;color:rgba(255,255,255,.75)">Appels, rendez-vous et messages.</div>
    <div style="position:absolute;left:80px;bottom:90px"><span class="pill" style="background:#fff;color:${C.void}">Essai gratuit 7 jours · qwillio.com</span></div>
  </div>`,
];

/* ---------- 16 : affiche du Nouvel An, registre sombre ---------- */
const poster = (w, h) => `<div class="art" style="background:${C.void};color:#fff">
  <div style="position:absolute;left:50%;top:${h * 0.42}px;width:${w * 1.1}px;height:${w * 1.1}px;transform:translate(-50%,-50%);border-radius:999px;border:2px solid rgba(185,168,255,.18)"></div>
  <div style="position:absolute;left:50%;top:${h * 0.42}px;width:${w * 0.78}px;height:${w * 0.78}px;transform:translate(-50%,-50%);border-radius:999px;border:2px solid rgba(185,168,255,.28)"></div>
  <div style="position:absolute;left:50%;top:${h * 0.42}px;width:${w * 0.46}px;height:${w * 0.46}px;transform:translate(-50%,-50%);border-radius:999px;background:${C.deep}"></div>
  <div style="position:absolute;left:0;right:0;top:${h * 0.42 - 150}px;text-align:center;font-size:300px;line-height:1;font-weight:500;letter-spacing:-0.04em">2027</div>
  <div style="position:absolute;left:90px;right:90px;top:${h * 0.72}px;text-align:center;font-size:60px;line-height:1.12;font-weight:500">Bonne année.<br/><span style="color:${C.lift}">Et plus aucun appel<br/>sur la messagerie.</span></div>
  <div style="position:absolute;left:0;right:0;bottom:80px;display:flex;justify-content:center">${logoTag(true)}</div>
</div>`;

/* ---------- 18 : vos appels restent en Europe, éditorial clair ---------- */
const europe = (w, h) => {
  const row = (a, b) => `<div style="display:flex;justify-content:space-between;align-items:baseline;padding:30px 0;border-top:1px solid ${C.plate}">
    <div style="font-size:36px;font-weight:500">${a}</div><div style="font-size:28px;color:${C.body}">${b}</div></div>`;
  return `<div class="art" style="background:${C.canvas}">
  <div style="position:absolute;right:-140px;top:-140px;width:620px;height:620px">
    ${[620, 460, 300].map((s, i) => `<div style="position:absolute;left:${(620 - s) / 2}px;top:${(620 - s) / 2}px;width:${s}px;height:${s}px;border-radius:999px;border:2px solid ${C.lift};opacity:${0.35 + i * 0.2}"></div>`).join('')}
    <div style="position:absolute;left:250px;top:250px;width:120px;height:120px;border-radius:999px;background:${C.deep}"></div>
  </div>
  <div style="position:absolute;left:80px;top:80px">${logoTag()}</div>
  <div style="position:absolute;left:80px;top:${h * 0.27}px;font-size:28px;font-weight:500;color:${C.deep}">Francfort · Allemagne</div>
  <div style="position:absolute;left:80px;right:80px;top:${h * 0.27 + 56}px;font-size:110px;line-height:1.0;font-weight:500">Vos données<br/>restent en<br/>Europe.</div>
  <div style="position:absolute;left:80px;right:80px;bottom:90px">
    ${row('Serveurs et base de données', 'Francfort')}
    ${row('Règlement européen', 'RGPD')}
    ${row('Enregistrement des appels', 'désactivable')}
  </div>
</div>`;
};

/* ---------- 19 : elle parle aussi néerlandais, carte partagée ---------- */
const bilingual = (w, h) => `<div class="art">
  <div style="position:absolute;left:0;right:0;top:0;height:${h / 2}px;background:${C.canvas}">
    <div style="position:absolute;left:80px;top:80px">${logoTag()}</div>
    <div style="position:absolute;left:80px;bottom:70px;font-size:24px;font-weight:500;color:${C.body}">FR</div>
    <div style="position:absolute;left:80px;right:80px;bottom:120px;font-size:104px;line-height:1;font-weight:500">Elle parle<br/>français.</div>
  </div>
  <div style="position:absolute;left:0;right:0;bottom:0;height:${h / 2}px;background:${C.deep};color:#fff">
    <div style="position:absolute;left:80px;top:70px;font-size:24px;font-weight:500;color:${C.tintI}">NL</div>
    <div style="position:absolute;left:80px;right:80px;top:120px;font-size:104px;line-height:1;font-weight:500">Ze spreekt<br/>Nederlands.</div>
    <div style="position:absolute;left:80px;right:80px;bottom:80px;font-size:30px;line-height:1.35;color:rgba(255,255,255,.85)">And English. Une langue par ligne,<br/>choisie dans vos réglages.</div>
  </div>
</div>`;


/* ---------- 15 : réserver sans appeler, la page /reserver dans un iPhone entier ----------
   L'écran est recomposé aux textes et aux cotes de BookingPage.tsx (téléphone), mais posé
   directement sur le fond : pas de carte, pas de contour, rien de coupé par le bord. */
const statusIcons = path.resolve(root, '../video-promo/public/ios/status-right.svg');
const bookingScreen = () => {
  const cells = [];
  for (let i = 0; i < 35; i++) {
    const n = i - 3; // le 1er janvier 2027 est un vendredi, la grille part du lundi
    const inMonth = n >= 1 && n <= 31, open = inMonth && n >= 4 && i % 7 < 5, sel = n === 4;
    cells.push(`<div style="display:grid;place-items:center;height:42px"><div style="width:40px;height:40px;border-radius:99px;display:grid;place-items:center;font-size:15px;font-weight:${open ? 600 : 400};background:${sel ? C.deep : 'transparent'};color:${!inMonth ? 'transparent' : sel ? '#fff' : open ? C.ink : '#A8A49E'}">${inMonth ? n : ''}</div></div>`);
  }
  const slot = (t, on) => `<div style="height:44px;border-radius:12px;display:grid;place-items:center;font-size:15px;font-weight:500;background:${on ? C.deep : '#F1F0F0'};color:${on ? '#fff' : C.ink}">${t}</div>`;
  const row = (label, slots) => `<div style="margin-top:14px;font-size:13px;color:${C.body}">${label}</div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px">${slots.join('')}</div>`;
  const chev = (d, o) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${C.ink}" stroke-opacity="${o}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  return `<div style="position:relative;width:393px;height:852px;background:${C.canvas};color:${C.ink}">
    <div style="position:absolute;left:0;right:0;top:0;height:59px">
      <div style="position:absolute;left:44px;top:20px;width:54px;text-align:center;font-size:16px;font-weight:600">9:41</div>
      <div style="position:absolute;left:134px;top:11px;width:125px;height:37px;border-radius:99px;background:#000"></div>
      <img src="file://${statusIcons}" style="position:absolute;right:34px;top:23px;width:78.4px;height:13px"/>
    </div>
    <div style="position:absolute;left:26px;right:26px;top:80px">
      <div style="font-size:14px;color:${C.body}">Prendre rendez-vous</div>
      <div style="font-size:30px;line-height:1.15;font-weight:600;letter-spacing:-0.025em;margin-top:3px">Cabinet Lemaire</div>
      <div style="font-size:17px;font-weight:600;margin-top:26px">Choisissez un jour</div>
      <div style="display:flex;align-items:center;justify-content:space-between;height:42px;border-radius:99px;background:#F1F0F0;margin-top:12px;padding:0 14px;font-size:14px;font-weight:500">${chev('M15 5l-7 7 7 7', 0.3)}<span>Janvier 2027</span>${chev('M9 5l7 7-7 7', 1)}</div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);margin-top:14px">${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d) => `<div style="text-align:center;font-size:12px;font-weight:500;color:${C.body};padding-bottom:6px">${d}</div>`).join('')}${cells.join('')}</div>
      <div style="font-size:17px;font-weight:600;margin-top:20px">Choisissez une heure</div>
      ${row('Matin', [slot('08:30'), slot('09:30', true), slot('10:00')])}
      ${row('Après-midi', [slot('14:00'), slot('15:30'), slot('16:00')])}
      ${row('Soir', [slot('17:30')])}
    </div>
    <div style="position:absolute;left:50%;bottom:8px;width:134px;height:5px;margin-left:-67px;border-radius:99px;background:#000"></div>
  </div>`;
};
/** Le même boîtier que dans les vidéos (video-promo/src/pub3/ios.tsx, Device). */
const iphone = (x, y, s) => `<div style="position:absolute;left:${x}px;top:${y}px;width:419px;height:878px;transform-origin:0 0;transform:scale(${s})">
  ${[[-2, 150, 32], [-2, 210, 62], [-2, 290, 62], [418, 240, 96]].map(([l, t, hh]) => `<div style="position:absolute;left:${l}px;top:${t}px;width:3px;height:${hh}px;border-radius:2px;background:linear-gradient(90deg,#3c3c42,#8a8a92 50%,#3c3c42)"></div>`).join('')}
  <div style="position:absolute;inset:0;border-radius:68px;background:linear-gradient(145deg,#9a9aa2 0%,#4a4a50 22%,#2a2a2e 50%,#55555c 78%,#8e8e96 100%);box-shadow:0 34px 60px -18px rgba(20,8,70,.5)"></div>
  <div style="position:absolute;inset:2.5px;border-radius:65.5px;background:#0B0B0C"></div>
  <div style="position:absolute;left:13px;top:13px;width:393px;height:852px;border-radius:55px;overflow:hidden">${bookingScreen()}</div>
</div>`;
const reservation = (w, h) => {
  const tall = h > 1500;
  const s = tall ? 1.42 : 1.3;
  const x = tall ? (w - 419 * s) / 2 : w - 419 * s - 70;
  const y = tall ? 540 : (h - 878 * s) / 2;
  const sub = tall ? 'Une page de réservation à votre nom, reliée<br/>au même agenda que votre réceptionniste.' : 'Une page à votre nom,<br/>reliée au même agenda<br/>que votre réceptionniste.';
  return `<div class="art" style="background:${C.deep};color:#fff">
  <div style="position:absolute;left:${tall ? 80 : 64}px;top:${tall ? 80 : y + 8}px">${logoTag(true)}</div>
  <div style="position:absolute;left:${tall ? 80 : 64}px;top:${tall ? 180 : 440}px">
    <div style="font-size:${tall ? 104 : 80}px;line-height:1.02;font-weight:500;letter-spacing:-0.03em">Réserver,<br/>sans<br style="display:${tall ? 'none' : 'inline'}"/> appeler.</div>
    <div style="font-size:${tall ? 32 : 29}px;line-height:1.35;color:rgba(255,255,255,.85);margin-top:${tall ? 24 : 34}px">${sub}</div>
  </div>
  ${iphone(x, y, s)}
</div>`;
};

/* ---------- Affiliation : trois visuels, trois registres ---------- */
const affRate = (w, h) => `<div class="art" style="background:${C.void};color:#fff">
  <div style="position:absolute;left:80px;top:80px">${logoTag(true)}</div>
  <div style="position:absolute;left:80px;top:80px;right:80px;text-align:right;font-size:26px;font-weight:500;color:${C.lift}">Programme d'affiliation</div>
  <div style="position:absolute;left:66px;top:${Math.round(h * 0.2)}px;font-size:380px;line-height:1;font-weight:500;letter-spacing:-0.05em">30&nbsp;%</div>
  <div style="position:absolute;left:80px;right:80px;top:${Math.round(h * 0.2) + 400}px;font-size:58px;line-height:1.12;font-weight:500">de chaque facture payée<br/>par ceux que vous recommandez.<br/><span style="color:${C.lift}">Tant qu’ils restent clients.</span></div>
  <div style="position:absolute;left:80px;right:80px;bottom:90px;display:flex;justify-content:space-between;align-items:center">
    <div style="font-size:26px;color:rgba(255,255,255,.7)">Sans plafond · Cookie 90 jours</div>
    <span class="pill" style="background:${C.deep};color:#fff">qwillio.com/affiliate</span>
  </div>
</div>`;

const affCalc = (w, h) => {
  const line = (a, b, strong) => `<div style="display:flex;justify-content:space-between;align-items:baseline;padding:28px 0;border-top:1px solid ${C.plate}">
    <div style="font-size:31px;color:${strong ? C.ink : C.body};font-weight:${strong ? 500 : 400}">${a}</div><div style="font-size:${strong ? 46 : 31}px;font-weight:500;color:${strong ? C.deep : C.ink}">${b}</div></div>`;
  return `<div class="art" style="background:${C.tintI}">
  <div style="position:absolute;left:80px;top:80px">${logoTag()}</div>
  <div style="position:absolute;left:80px;right:80px;top:${Math.round(h * 0.17)}px;font-size:82px;line-height:1.04;font-weight:500">Vous connaissez<br/>trois commerces<br/>qui ratent des appels ?</div>
  <div class="card" style="position:absolute;left:80px;right:80px;bottom:90px;padding:20px 48px 22px">
    <div class="k" style="padding:18px 0 22px">Un exemple, au forfait Starter</div>
    ${line('Forfait Starter', '249 € / mois')}
    ${line('Votre part', '30 %')}
    ${line('Trois clients recommandés', '× 3')}
    ${line('Pour vous, chaque mois', '224,10 €', true)}
  </div>
</div>`;
};

const affWho = (w, h) => {
  const who = [['Fiduciaires et comptables', 'vos clients sont des indépendants'], ['Agences web', 'vous faites déjà leur site'], ['Consultants', 'vous parlez à des gérants'], ['Clients Qwillio', 'vous l\'utilisez déjà']];
  return `<div class="art" style="background:${C.canvas}">
  <div style="position:absolute;left:80px;top:80px">${logoTag()}</div>
  <div style="position:absolute;right:-180px;top:-180px;width:560px;height:560px;border-radius:999px;background:${C.tintV}"></div>
  <div style="position:absolute;left:80px;right:80px;top:${Math.round(h * 0.16)}px;font-size:86px;line-height:1.04;font-weight:500">Vous recommandez.<br/><span style="color:${C.deep}">On vous reverse 30&nbsp;%.</span></div>
  <div style="position:absolute;left:80px;right:80px;bottom:90px">
    <div class="k" style="margin-bottom:18px">Pensé pour</div>
    ${who.map(([a, b]) => `<div style="display:flex;justify-content:space-between;align-items:baseline;padding:26px 0;border-top:1px solid ${C.plate}"><div style="font-size:36px;font-weight:500">${a}</div><div style="font-size:26px;color:${C.body}">${b}</div></div>`).join('')}
  </div>
</div>`;
};

const jobs = [
  ...carousel.map((f, i) => ({ dir: '14_', name: `carrousel-${i + 1}.png`, w: 1080, h: 1350, f })),
  { dir: '14_', name: 'story-tiktok.png', w: 1080, h: 1920, f: carousel[0] },
  { dir: '15_', name: 'instagram-facebook-linkedin.png', w: 1080, h: 1350, f: reservation },
  { dir: '15_', name: 'story-tiktok.png', w: 1080, h: 1920, f: reservation },
  { dir: '16_', name: 'instagram-facebook-linkedin.png', w: 1080, h: 1350, f: poster },
  { dir: '16_', name: 'story-tiktok.png', w: 1080, h: 1920, f: poster },
  { dir: '18_', name: 'instagram-facebook-linkedin.png', w: 1080, h: 1350, f: europe },
  { dir: '18_', name: 'story-tiktok.png', w: 1080, h: 1920, f: europe },
  { dir: '19_', name: 'instagram-facebook-linkedin.png', w: 1080, h: 1350, f: bilingual },
  { dir: '19_', name: 'story-tiktok.png', w: 1080, h: 1920, f: bilingual },
  { dir: 'partenaires/visuels', name: '1-trente-pourcent.png', w: 1080, h: 1350, f: affRate },
  { dir: 'partenaires/visuels', name: '1-trente-pourcent-story.png', w: 1080, h: 1920, f: affRate },
  { dir: 'partenaires/visuels', name: '2-calcul.png', w: 1080, h: 1350, f: affCalc },
  { dir: 'partenaires/visuels', name: '2-calcul-story.png', w: 1080, h: 1920, f: affCalc },
  { dir: 'partenaires/visuels', name: '3-pour-qui.png', w: 1080, h: 1350, f: affWho },
  { dir: 'partenaires/visuels', name: '3-pour-qui-story.png', w: 1080, h: 1920, f: affWho },
];

const only = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const j of jobs) {
  const dir = fs.existsSync(path.join(root, j.dir))
    ? j.dir
    : fs.readdirSync(root).find((d) => d.startsWith(j.dir) && fs.statSync(path.join(root, d)).isDirectory());
  if (!dir || (only && !dir.startsWith(only))) continue;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>:root{--w:${j.w}px;--h:${j.h}px}${base}</style></head><body>${j.f(j.w, j.h)}</body></html>`;
  const file = path.join(tmp, `${dir.replaceAll('/', '-')}-${j.name}.html`);
  fs.writeFileSync(file, html);
  await page.setViewportSize({ width: j.w, height: j.h });
  await page.goto(`file://${file}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(root, dir, j.name) });
  console.log('ok', dir, j.name);
}
await browser.close();
