/* Cartes de visite: node generer.cjs [chemin node_modules avec qrcode-generator, jsqr, pngjs]
   Sort, par proposition, un PDF imprimeur (85 x 55 mm + 3 mm de fond perdu) et les aperçus PNG. */
const fs = require('fs'), path = require('path');
const mods = process.argv[2] || 'node_modules';
const need = (m) => require(path.resolve(mods, m));
const qrcode = need('qrcode-generator'), jsQR = need('jsqr'), { PNG } = need('pngjs');
const { chromium } = require('playwright');

/* ---- Les coordonnées, à changer ici seulement ---- */
const C = {
  nom: 'Mathieu P.', role: 'Fondateur',
  tel: '+32 483 62 09 80', mail: 'hello@qwillio.com', site: 'qwillio.com', ville: 'Bruxelles',
};
const SITE = 'https://qwillio.com/fr';

const ROOT = path.resolve(__dirname, '../../..'), OUT = path.resolve(__dirname, '..');
const font = fs.readFileSync(ROOT + '/frontend/public/fonts/outfit-latin.woff2').toString('base64');
const logoSvg = fs.readFileSync(ROOT + '/frontend/public/qwillio-logo-512.svg', 'utf8');
// Recadré sur la marque: la source laisse de l'air en haut et en bas.
const logo = (w) => logoSvg.replace(/viewBox="[^"]*" width="\d+" height="\d+"/, `viewBox="0 84 512 344" style="width:${w}mm;height:${(w * 344) / 512}mm;display:block"`);

/* Un seul tracé, sans joint blanc entre les modules à l'impression. */
function qr(data, mm, color, level = 'M') {
  const q = qrcode(0, level); q.addData(data); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) {
    let e = c; while (e + 1 < n && q.isDark(r, e + 1)) e++;
    d += `M${c} ${r}h${e - c + 1}v1h-${e - c + 1}z`; c = e;
  }
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" style="width:${mm}mm;height:${mm}mm;display:block"><path fill="${color}" d="${d}"/></svg>`;
}

const css = `@font-face{font-family:Outfit;font-weight:100 900;src:url(data:font/woff2;base64,${font})}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Outfit;-webkit-print-color-adjust:exact;color:#1D1D1F}
.f{position:relative;overflow:hidden;break-after:page}
.t{position:absolute;inset:3mm}
.a{position:absolute}
.n{font-size:12.5pt;font-weight:500;letter-spacing:-.01em;line-height:1.15}
.r{font-size:8pt;line-height:1.4}
.c{font-size:8pt;line-height:1.55;font-variant-numeric:tabular-nums}
.k{font-size:7.5pt;line-height:1.35;font-weight:500}
.w{font-weight:500;letter-spacing:-.02em}`;
const contact = `${C.tel}<br>${C.mail}<br>${C.site}`;

const L = [85, 55], P = [55, 85];
const RECTO_4 = `<div class="f" style="background:#FDFCFC;color:#7349FE"><div class="t">
      <div class="a" style="left:6mm;top:6mm">${qr(SITE, 43, '#7349FE')}</div>
      <div class="a w" style="left:6mm;bottom:5.6mm;font-size:22pt;line-height:1.04">Scannez,<br>parlez-lui.</div></div></div>`;
const [pays, ...n] = C.tel.split(' ');
const VERSOS_4 = {
  // Le numéro est l'image: il remplit la carte, qui se lit tournée d'un quart de tour.
  '4-portrait': `<div class="f" style="background:#7349FE;color:#fff"><div class="t">
      <div class="a" style="width:73mm;height:43mm;left:-9mm;top:21mm;transform:rotate(90deg)">
        <div style="position:absolute;left:0;right:0;top:-1.2mm;display:flex;justify-content:space-between;align-items:flex-start"><div><div class="n">${C.nom}</div><div class="r">${C.role}, Qwillio</div></div><div class="r" style="padding-top:1.1mm;text-align:right">${C.mail}<br>${C.site}</div></div>
        <div class="w" style="position:absolute;left:-.8mm;bottom:-2.8mm;font-size:58pt;line-height:.86;letter-spacing:-.045em;white-space:nowrap">${pays} ${n[0]}<br>${n.slice(1).join(' ')}</div></div></div></div>`,
};
const RECTO_9 =
    `<div class="f" style="background:#FDFCFC;color:#7349FE"><div class="t">
      <div class="a w" style="left:5.4mm;top:4.9mm;font-size:49pt;line-height:.88;letter-spacing:-.04em;white-space:nowrap">Ne quittez<br>pas.</div>
      <div class="a w" style="left:6mm;bottom:5.6mm;font-size:15pt;line-height:1;color:#1D1D1F">Elle, elle répond.</div><div class="a w" style="right:6mm;bottom:5.6mm;font-size:11pt;line-height:1;color:#1D1D1F">Qwillio</div></div></div>`;
const RECTO_12 =
    `<div class="f" style="background:#E8E3FF;color:#7349FE"><div class="w" style="position:absolute;left:56.5mm;top:6.6mm;transform-origin:0 0;transform:rotate(90deg);font-size:120pt;line-height:43mm;letter-spacing:-.02em;white-space:nowrap">Biiip</div></div>`;
const cards = [
  { id: '1-parole', size: L, qr: SITE, faces: [
    `<div class="f" style="background:#7349FE;color:#fff"><div class="t">
      <div class="a w" style="left:6mm;top:5.6mm;font-size:23pt;line-height:1.06">Elle répond<br>quand vous ne<br>pouvez pas.</div>
      <div class="a w" style="left:6mm;bottom:5.6mm;font-size:11pt;line-height:1">Qwillio</div>
      <div class="a r" style="right:6mm;bottom:5.6mm;line-height:1">Réceptionniste IA</div></div></div>`,
    `<div class="f" style="background:#FDFCFC"><div class="t">
      <div class="a" style="left:6mm;top:6mm">${logo(15)}</div>
      <div class="a" style="left:6mm;bottom:5.4mm"><div class="n">${C.nom}</div><div class="r" style="color:#504B45;margin-bottom:2.2mm">${C.role}, ${C.ville}</div><div class="c">${contact}</div></div>
      <div class="a" style="right:6mm;top:6mm">${qr(SITE, 27, '#1D1D1F')}</div>
      <div class="a k" style="right:6mm;width:27mm;bottom:5.8mm;color:#7349FE">Scannez et<br>parlez-lui en direct.</div></div></div>` ] },
  ...Object.entries(VERSOS_4).map(([id, verso]) => ({ id, size: P, qr: SITE, faces: [RECTO_4, verso] })),
  // Deuxième série
  { id: '5-allo', size: L, qr: SITE, faces: [
    `<div class="f" style="background:#7349FE;color:#fff"><div class="w" style="position:absolute;left:8.2mm;top:10.6mm;font-size:94pt;line-height:1;letter-spacing:-.045em;white-space:nowrap">Allô&thinsp;?</div>
      <div class="t"><div class="a w" style="left:6mm;bottom:5.6mm;font-size:11pt;line-height:1">Qwillio</div><div class="a r" style="right:6mm;bottom:5.6mm;line-height:1">Elle répond pour vous.</div></div></div>`,
    `<div class="f" style="background:#FDFCFC"><div class="t">
      <div class="a" style="left:6mm;top:6mm">${qr(SITE, 43, '#7349FE')}</div>
      <div class="a" style="left:53.5mm;top:5.4mm"><div class="n">${C.nom}</div><div class="r" style="color:#504B45">${C.role}</div></div>
      <div class="a" style="left:53.5mm;bottom:5.4mm"><div class="c" style="font-size:7.8pt">${contact}</div></div>
      <div class="a k" style="left:53.5mm;top:22mm;color:#7349FE;font-size:9pt">Scannez,<br>parlez-lui.</div></div></div>` ] },
  // Troisième série
  ...Object.entries({
    a:
    `<div class="f" style="background:#7349FE;color:#fff"><div class="t">
      <div class="a w" style="left:6mm;top:5.4mm;font-size:21pt;line-height:1.05">${C.nom}</div>
      <div class="a r" style="left:6mm;top:14.4mm;font-size:9pt">${C.role} de Qwillio,<br>la réceptionniste IA</div>
      <div class="a c" style="left:6mm;bottom:5.4mm;font-size:9pt">${contact}</div>
      <div class="a" style="right:6mm;bottom:6mm;background:#fff;border-radius:2.4mm;padding:3mm">${qr(SITE, 25, '#1D1D1F')}</div>
      <div class="a k" style="right:6mm;width:31mm;top:12.4mm">Scannez, parlez-lui.</div></div></div>`,
    b:
    // La suite de la phrase du recto.
    `<div class="f" style="background:#7349FE;color:#fff"><div class="t">
      <div class="a w" style="left:5.6mm;top:5mm;font-size:29pt;line-height:.95;letter-spacing:-.035em;white-space:nowrap">Elle a déjà<br>décroché.</div>
      <div class="a" style="left:6mm;bottom:5.4mm"><div class="n">${C.nom}</div><div class="r" style="margin-bottom:1mm">${C.role}, Qwillio</div><div class="c" style="line-height:1.45">${contact}</div></div>
      <div class="a" style="right:6mm;bottom:6mm;background:#fff;border-radius:2mm;padding:2.4mm">${qr(SITE, 21, '#1D1D1F')}</div></div></div>`,
    c:
    // Le numéro est l'image, le QR tient dans le coin.
    `<div class="f" style="background:#7349FE;color:#fff"><div class="t">
      <div class="a w" style="left:5.2mm;top:5mm;font-size:37pt;line-height:.9;letter-spacing:-.045em;white-space:nowrap">${pays} ${n[0]}<br>${n.slice(1).join(' ')}</div>
      <div class="a" style="left:6mm;bottom:5.4mm"><div class="n">${C.nom}</div><div class="r">${C.role}, Qwillio</div><div class="r">${C.mail}<br>${C.site}</div></div>
      <div class="a" style="right:6mm;bottom:6mm;background:#fff;border-radius:1.6mm;padding:1.8mm">${qr(SITE, 17.4, '#1D1D1F')}</div></div></div>`
  }).map(([v, verso]) => ({ id: `9${v}-ne-quittez-pas`, size: L, qr: SITE, faces: [RECTO_9, verso] })),
  ...Object.entries({
    a:
    `<div class="f" style="background:#7349FE;color:#fff"><div class="t">
      <div class="a w" style="left:6mm;top:5.4mm;font-size:17pt;line-height:1.08">Fini le<br>répondeur.</div>
      <div class="a" style="left:6mm;top:22mm;background:#fff;border-radius:2.4mm;padding:3mm">${qr(SITE, 25, '#1D1D1F')}</div>
      <div class="a" style="left:6mm;right:6mm;bottom:5.4mm"><div class="n">${C.nom}</div><div class="r" style="margin-bottom:1.6mm">${C.role}, Qwillio</div><div class="c">${contact}</div></div></div></div>`,
    b:
    // Le QR prend toute la largeur.
    `<div class="f" style="background:#7349FE;color:#fff"><div style="position:absolute;left:0;top:0;right:0;height:55mm;background:#FDFCFC"></div><div class="t">
      <div class="a" style="left:6mm;top:6mm">${qr(SITE, 43, '#7349FE')}</div>
      <div class="a n" style="left:6mm;top:56.6mm">${C.nom}</div><div class="a r" style="left:6mm;top:61.6mm">${C.role}, Qwillio</div>
      <div class="a c" style="left:6mm;bottom:5.4mm;line-height:1.4">${contact}</div></div></div>`,
    c:
    // Se lit tournée d'un quart de tour, comme le recto.
    `<div class="f" style="background:#7349FE;color:#fff"><div class="t">
      <div class="a" style="width:73mm;height:43mm;left:-9mm;top:21mm;transform:rotate(90deg)">
        <div class="w" style="position:absolute;left:-.6mm;top:-1.4mm;font-size:33pt;line-height:.95;letter-spacing:-.04em;white-space:nowrap">Fini le<br>répondeur.</div>
        <div style="position:absolute;left:0;bottom:-.6mm"><div class="n">${C.nom}</div><div class="c" style="line-height:1.45">${contact}</div></div>
        <div style="position:absolute;right:0;bottom:0;background:#fff;border-radius:1.6mm;padding:1.8mm">${qr(SITE, 17.4, '#1D1D1F')}</div></div></div></div>`
  }).map(([v, verso]) => ({ id: `12${v}-bip`, size: P, qr: SITE, faces: [RECTO_12, verso] })),
];

(async () => {
  const b = await chromium.launch();
  const shots = {};
  for (const card of cards) {
    const [w, h] = card.size, W = w + 7, H = h + 7; // 1 mm de trop à droite et en bas, rogné par zones.py (sinon un filet blanc au bord)
    const html = (i) => `<style>${css}@page{size:${W}mm ${H}mm;margin:0}.f{width:${W}mm;height:${H}mm}.t{inset:auto;left:3mm;top:3mm;width:${w}mm;height:${h}mm}.f:last-child{break-after:auto}</style>${i}`;
    const p = await b.newPage({ deviceScaleFactor: 4 });
    await p.setContent(html(card.faces.join(''))); await p.evaluate(() => document.fonts.ready);
    await p.pdf({ path: `${OUT}/${card.id}_imprimeur.pdf`, width: `${W}mm`, height: `${H}mm`, printBackground: true, preferCSSPageSize: true });
    const px = 96 / 25.4; shots[card.id] = [];
    const over = await p.evaluate(() => [...document.querySelectorAll('.t')].flatMap((t) => { const T = t.getBoundingClientRect(), m = 5 * 96 / 25.4; return [...t.querySelectorAll('.a')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < T.left + m - 1 && r.width < T.width - 1 || r.right > T.right - m + 1 && r.width < T.width - 1 || r.top < T.top + m - 1 || r.bottom > T.bottom - m + 1; }).map((e) => e.textContent.trim().slice(0, 30)); }));
    if (over.length) throw new Error(`${card.id}: hors zone de sécurité (5 mm): ${over}`);
    let read = 0;
    for (let i = 0; i < 2; i++) {
      const buf = await p.screenshot({ fullPage: true, clip: { x: 3 * px, y: (3 + i * H) * px, width: w * px, height: h * px } });
      fs.writeFileSync(`${OUT}/${card.id}_${i ? 'verso' : 'recto'}.png`, buf); shots[card.id].push(buf.toString('base64'));
      const g = PNG.sync.read(buf), r = jsQR(new Uint8ClampedArray(g.data), g.width, g.height);
      if (r) { if (r.data !== card.qr) throw new Error('QR différent: ' + r.data); read++; }
    }
    if (read !== 1) throw new Error(card.id + ': QR illisible');
    console.log(card.id, 'QR lu et exact');
    await p.close();
  }
  const p = await b.newPage({ viewport: { width: 1230, height: 900 }, deviceScaleFactor: 2 });
  const im = (s, h) => `<img style="height:${h}px" src="data:image/png;base64,${s}">`;
  const css2 = 'body{background:#DCDBD9;padding:56px;width:1230px}section{margin-bottom:48px}section:last-child{margin:0}h2{font-size:22px;font-weight:500;margin-bottom:16px}section>div{display:flex;flex-wrap:wrap;gap:28px}p{font-size:17px;margin-bottom:8px}img{display:block;border-radius:3px;box-shadow:0 1px 2px #0002,0 10px 28px #0000001f}';
  const board = async (file, items) => { // [titre, hauteur, [[légende, image]]]
    await p.setContent(`<style>${css}${css2}</style>${items.map(([t, h, l]) => `<section><h2>${t}</h2><div>${l.map(([k, x]) => `<figure>${k ? `<p>${k}</p>` : ''}${im(x, h)}</figure>`).join('')}</div></section>`).join('')}`);
    await p.screenshot({ path: `${OUT}/${file}`, fullPage: true });
  };
  const deux = (id) => shots[id].map((x) => ['', x]);
  await board('apercu-retenues.png', [['1. La phrase', 340, deux('1-parole')], ['4. Le QR en grand (le verso se lit en tournant la carte)', 480, deux('4-portrait')], ['5. Allô ?', 340, deux('5-allo')]]);
  const choix = (n) => [['Recto', shots[`9a-${n}`]?.[0] || shots[`12a-${n}`][0]], ...Object.keys(shots).filter((k) => k.endsWith(n)).map((k) => ['Dos ' + k.split('-')[0], shots[k][1]])];
  await board('apercu-dos-9-et-12.png', [['9. Ne quittez pas', 340, choix('ne-quittez-pas')], ['12. Biiip', 396, choix('bip')]]);
  await b.close();
})();
