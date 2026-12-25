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
  '4a-numero': `<div class="f" style="background:#7349FE;color:#fff"><div class="t">
      <div class="a" style="width:73mm;height:43mm;left:-9mm;top:21mm;transform:rotate(90deg)">
        <div style="position:absolute;left:0;right:0;top:0;display:flex;justify-content:space-between;align-items:flex-start"><div><div class="n">${C.nom}</div><div class="r">${C.role}, Qwillio</div></div><div class="r" style="padding-top:.9mm">${C.mail}</div></div>
        <div class="w" style="position:absolute;left:-.8mm;bottom:-2.3mm;font-size:58pt;line-height:.86;letter-spacing:-.045em;white-space:nowrap">${pays} ${n[0]}<br>${n.slice(1).join(' ')}</div></div></div></div>`,
  // Un échange, comme au téléphone: l'appelant en clair, elle en blanc plein.
  '4b-dialogue': `<div class="f" style="background:#7349FE;color:#fff"><div class="t">
      <div class="a w" style="left:6mm;right:5.5mm;top:5.6mm;font-size:14.5pt;line-height:1.14;letter-spacing:-.015em">
        <p style="color:#D9CFFF;margin-bottom:3.4mm">Allô, vous avez une place samedi ?</p>
        <p>Oui, à 10 h 30. Je vous la réserve ?</p>
        <p style="color:#D9CFFF;margin-top:3.4mm">Parfait, merci !</p></div>
      <div class="a" style="left:6mm;bottom:5.4mm"><div class="n">${C.nom}</div><div class="r" style="margin-bottom:1.6mm">${C.role}, Qwillio</div><div class="c">${C.tel}<br>${C.mail}</div></div></div></div>`,
  // La demi-sphère de la bannière, coordonnées au-dessus.
  '4c-orbe': `<div class="f" style="background:#FDFCFC"><div class="a" style="inset:0;clip-path:circle(39mm at 30.5mm 89mm);background:
        radial-gradient(circle at 50% 2%,#e2d8ff 0%,rgba(214,200,255,.85) 18%,rgba(200,180,255,0) 46%) -8.5mm 50mm/78mm 78mm no-repeat,
        radial-gradient(circle at 14% 42%,#d977fb 0%,rgba(205,107,251,.9) 20%,rgba(205,107,251,0) 52%) -8.5mm 50mm/78mm 78mm no-repeat,
        radial-gradient(circle at 80% 40%,#7349FE 0%,#7A5FFF 40%,#a58bff 78%) -8.5mm 50mm/78mm 78mm no-repeat"></div><div class="t">
      <div class="a w" style="left:6mm;top:5.6mm;font-size:22pt;line-height:1.04">${C.nom}</div>
      <div class="a r" style="left:6mm;top:14.6mm;font-size:9pt;color:#504B45">${C.role}, Qwillio</div>
      <div class="a c" style="left:6mm;top:25mm;font-size:9pt">${C.tel}<br>${C.mail}<br>${C.site}</div></div></div>`,
};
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
  const ids = Object.keys(VERSOS_4);
  await p.setContent(`<style>${css}body{background:#DCDBD9;padding:56px;width:1230px}section{margin-bottom:48px}section:last-child{margin:0}h2{font-size:22px;font-weight:500;margin-bottom:16px}section div{display:flex;gap:28px}img{border-radius:3px;box-shadow:0 1px 2px #0002,0 10px 28px #0000001f}</style><section><h2>1. Recto et verso</h2><div>${shots['1-parole'].map((s) => im(s, 340)).join('')}</div></section>
    <section><h2>4. Recto, puis trois versos au choix : 4a, 4b, 4c</h2><div>${im(shots[ids[0]][0], 400)}${ids.map((k) => im(shots[k][1], 400)).join('')}</div></section>`);
  await p.screenshot({ path: `${OUT}/apercu.png`, fullPage: true });
  await b.close();
})();
