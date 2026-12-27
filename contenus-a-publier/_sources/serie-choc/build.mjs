// Série « choc », janvier 2027 : une idée par post, presque pas de mots.
// Les films de la même série sont dans video-promo/choc.
// Usage : node build.mjs [nom]   (écrit les PNG dans autres-contenus/affiches-choc)
// petrin.jpg : image extraite de https://mixkit.co/free-stock-video/hands-of-a-baker-kneading-a-dough-42467/
// (Mixkit Free License). manuscrite.woff2 : « Nothing You Could Do », Google Fonts (SIL OFL 1.1).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(here, '../..');
const fonts = path.resolve(root, '../video-promo/public/fonts');
const logo = path.resolve(root, 'contenu-social/logo-transparent-2048.png');
const tmp = path.join(here, '.html');
fs.mkdirSync(tmp, { recursive: true });

const css = `
${[400, 500, 600].map((w) => `@font-face{font-family:Outfit;font-weight:${w};src:url(file://${fonts}/outfit-latin-${w}-normal.woff2)}`).join('')}
@font-face{font-family:Main;src:url(file://${here}/manuscrite.woff2)}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Outfit;font-weight:500;overflow:hidden;-webkit-font-smoothing:antialiased}
.art{position:relative;width:var(--w);height:var(--h);overflow:hidden}
.abs{position:absolute}
.logo{display:flex;align-items:center;gap:14px;font-size:36px;letter-spacing:-.01em}
.logo img{width:60px;height:60px;object-fit:contain}
`;
const brand = (color) => `<div class="logo" style="color:${color}"><img src="file://${logo}">Qwillio</div>`;
// En story, l'interface du réseau couvre le haut et le bas de l'écran.
const story = (h) => h > 1500;
const top = (h) => (story(h) ? 270 : 80);
const bottom = (h) => (story(h) ? 360 : 80);

const aveu = (w, h) => `<div class="art" style="background:#7349FE;color:#fff">
  <div class="abs" style="left:72px;top:${top(h)}px;font-size:56px;line-height:1.1;letter-spacing:-.02em">Je ne suis pas humaine.</div>
  <div class="abs" style="left:60px;bottom:${bottom(h) + 150}px;font-size:246px;line-height:.9;letter-spacing:-.055em">J’ai<br>quand<br>même<br>décroché.</div>
  <div class="abs" style="left:72px;right:72px;bottom:${bottom(h)}px;display:flex;justify-content:space-between;align-items:center;font-size:34px"><span>La réceptionniste IA</span><span style="font-size:40px">Qwillio</span></div>
</div>`;

const avis = (w, h) => `<div class="art" style="background:#FDFCFC;color:#0A0A0A">
  <div class="abs" style="inset:${story(h) ? '250px 56px 340px' : '56px'};border:14px solid #0A0A0A;display:flex;flex-direction:column;align-items:center;text-align:center;padding:84px 40px 56px">
    <div style="font-size:38px;line-height:1.35;font-weight:400">Nous avons la tristesse<br>de vous annoncer la perte de</div>
    <div style="font-size:134px;line-height:.98;letter-spacing:-.045em;margin-top:76px">votre client<br>de 12 h 47</div>
    <div style="font-size:38px;line-height:1.35;font-weight:400;margin-top:76px">parti chez votre concurrent<br>après six sonneries.</div>
    <div style="width:90px;height:3px;background:#0A0A0A;margin:64px 0 60px"></div>
    <div style="font-size:54px;letter-spacing:-.02em">Ni fleurs, ni message.</div>
    <div style="margin-top:auto">${brand('#0A0A0A')}</div>
  </div>
</div>`;

const petrin = (w, h) => {
  const H = story(h) ? 1330 : 1010;
  const x = story(h) ? 0.235 : 0.15;
  return `<div class="art" style="background:#0A0A0A;color:#fff">
  <img class="abs" src="file://${here}/petrin.jpg" style="height:${H}px;bottom:0;left:${-H * (16 / 9) * x}px;filter:brightness(1.45) contrast(1.12) saturate(1.1);-webkit-mask-image:linear-gradient(180deg,transparent,#000 26%)">
  <div class="abs" style="left:0;right:0;bottom:0;height:${bottom(h) + 330}px;background:linear-gradient(180deg,rgba(10,10,10,0),rgba(10,10,10,.94) 74%)"></div>
  <div class="abs" style="left:60px;right:40px;top:${top(h) - 10}px;font-size:172px;line-height:.92;letter-spacing:-.05em">Décrochez,<br>pour voir.</div>
  <div class="abs" style="left:60px;right:60px;bottom:${bottom(h) + 80}px;background:#111;border-radius:56px;padding:34px 38px;display:flex;align-items:center">
    <div><div style="font-size:28px;font-weight:400;color:#C7C7CC">Appel entrant</div><div style="font-size:48px;letter-spacing:-.02em;margin-top:4px">Nouveau client</div></div>
    <div style="margin-left:auto;display:flex;gap:24px">${[['#EF4444', 135], ['#22C55E', 0]].map(([c, r]) => `<div style="width:104px;height:104px;border-radius:99px;background:${c};display:grid;place-items:center"><svg width="50" height="50" viewBox="0 0 24 24" fill="#fff" style="transform:rotate(${r}deg)"><path d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.500c.6 0 1 .4 1 1 0 1.300.2 2.500.6 3.600.1.4 0 .7-.2 1z"/></svg></div>`).join('')}</div>
  </div>
  <div class="abs" style="left:72px;right:72px;bottom:${bottom(h) - 14}px;display:flex;justify-content:space-between;align-items:center;font-size:36px"><span>Ou laissez-la décrocher.</span><span style="font-size:40px">Qwillio</span></div>
</div>`;
};

const nuit = (w, h) => `<div class="art" style="background:#000;color:#F5F5F7">
  <div class="abs" style="left:0;right:0;top:${story(h) ? 420 : 150}px;text-align:center;font-size:400px;line-height:1;letter-spacing:-.06em;font-variant-numeric:tabular-nums">23:14</div>
  <div class="abs" style="left:72px;bottom:${bottom(h) + 170}px;font-size:104px;line-height:1.02;letter-spacing:-.04em"><span style="color:#55555C">Vous dormez.</span><br>Lui, il a mal<br>aux dents.</div>
  <div class="abs" style="left:72px;right:72px;bottom:${bottom(h)}px;display:flex;justify-content:space-between;align-items:center;font-size:34px">${brand('#F5F5F7')}<span style="color:#B9A8FF">Elle décroche.</span></div>
</div>`;

const merci = (w, h) => `<div class="art" style="background:#CD6BFB">
  <div class="abs" style="left:90px;top:${story(h) ? 420 : 150}px;width:900px;height:${story(h) ? 1000 : 960}px;background:#FFFEFA;transform:rotate(-4deg);box-shadow:0 2px 4px rgba(60,10,90,.25),0 50px 90px rgba(60,10,90,.35);padding:60px 80px;font-family:Main;color:#1B2A6B">
    <div style="font-size:136px;line-height:1.3;-webkit-text-stroke:3px #1B2A6B">Merci<br>de ne pas<br>avoir<br>décroché.</div>
    <div style="font-size:54px;line-height:1.4;-webkit-text-stroke:1.2px #1B2A6B;text-align:right;position:absolute;right:70px;bottom:56px">Votre concurrent<br>d’en face</div>
  </div>
  <div class="abs" style="left:72px;right:72px;bottom:${bottom(h) - 10}px;display:flex;justify-content:space-between;align-items:center;color:#0A0A0A;font-size:36px"><span>Ou alors, laissez-la décrocher.</span><span style="font-size:40px">Qwillio</span></div>
</div>`;

const bip = [
  (w, h) => `<div class="art" style="background:#FDFCFC;color:#0A0A0A"><div class="abs" style="left:72px;top:${top(h)}px;font-size:158px;line-height:.98;letter-spacing:-.05em">Vous êtes<br>bien sur la<br>messagerie<br>de votre<br>commerce.</div><div class="abs" style="left:72px;bottom:${bottom(h)}px;font-size:40px">Parlez après le bip.</div></div>`,
  () => `<div class="art" style="background:#EF4444;color:#0A0A0A;display:grid;place-items:center"><div style="font-size:640px;line-height:1;letter-spacing:-.06em;margin-top:-90px">Bip.</div></div>`,
  (w, h) => `<div class="art" style="background:#FDFCFC;color:#0A0A0A;display:grid;place-items:center"><div style="font-size:44px">Il a déjà raccroché.</div><div class="abs" style="left:72px;right:72px;bottom:${bottom(h)}px;display:flex;justify-content:space-between;align-items:center;font-size:34px">${brand('#0A0A0A')}<span>Elle, elle décroche.</span></div></div>`,
];

const both = (dir, f) => [
  { dir, name: 'instagram-facebook-linkedin.png', h: 1350, f },
  { dir, name: 'story-tiktok.png', h: 1920, f },
];
const jobs = [
  ...both('pas-humaine', aveu), ...both('avis', avis), ...both('decrochez-pour-voir', petrin), ...both('23h14', nuit), ...both('merci', merci),
  ...bip.flatMap((f, i) => [{ dir: 'bip', name: `carrousel-${i + 1}.png`, h: 1350, f }, { dir: 'bip', name: `story-tiktok-${i + 1}.png`, h: 1920, f }]),
];

const only = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const j of jobs) {
  const { dir } = j;
  if (only && dir !== only) continue;
  const file = path.join(tmp, `${dir}-${j.name}.html`);
  fs.writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>:root{--w:1080px;--h:${j.h}px}${css}</style>${j.f(1080, j.h)}`);
  await page.setViewportSize({ width: 1080, height: j.h });
  await page.goto(`file://${file}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(root, 'autres-contenus/affiches-choc', `${dir}-${j.name}`) });
  console.log('ok', dir, j.name);
}
await browser.close();
