// Rend la série choc : image par image dans Chromium, puis le son, puis le MP4.
//   node choc/rendre.mjs [film] [9x16|4x5]      tout, ou un film
//   node choc/rendre.mjs --planche film 24      24 vignettes pour relire un film
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const ici = path.dirname(fileURLToPath(import.meta.url)), out = path.join(ici, 'out');
fs.mkdirSync(out, { recursive: true });
const FILMS = ['humaine', 'avis', 'mains', 'nuit', 'merci', 'bip', 'telephone'], FORMATS = { '9x16': 1920, '4x5': 1350 };

// Les rushs viennent du site (Mixkit Free License, voir frontend/public/marketing/SECTOR-VIDEO-SOURCES.md).
const rushs = { pate: 'sector-bakery', moteur: 'sector-garage', bouche: 'sector-dentist', cheveux: 'sector-salon', cafe: 'service-cafe' };
for (const [nom, f] of Object.entries(rushs)) {
  const d = path.join(ici, 'images', nom);
  if (fs.existsSync(d)) continue;
  fs.mkdirSync(d, { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-ss', nom === 'pate' ? '4.3' : '0', '-i', path.join(ici, `../../frontend/public/marketing/${f}.mp4`), '-vf', nom === 'pate' ? 'fps=30,eq=gamma=1.5:contrast=1.12:saturation=1.25' : 'fps=30,eq=gamma=1.12', '-frames:v', '101', '-q:v', '2', path.join(d, '%03d.jpg')]);
}
const ouvrir = async (nav, film, h) => {
  const page = await nav.newPage({ viewport: { width: 1080, height: h } });
  page.on('pageerror', (e) => { console.error(film, e.message); process.exit(1); });
  await page.goto(`file://${ici}/film.html?film=${film}&h=${h}`);
  await page.waitForFunction(() => window.infos);
  return [page, await page.evaluate(() => window.infos)];
};
const nav = await chromium.launch({ args: ['--allow-file-access-from-files'] });
if (process.argv[2] === '--planche') {
  const [, , , film, n = 24, f = '9x16'] = process.argv, [page, infos] = await ouvrir(nav, film, FORMATS[f]), d = path.join(out, `vignettes-${film}`);
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d);
  for (let i = 0; i < n; i++) { await page.evaluate((t) => aller(t), (i + 0.5) / n * infos.duree); await page.screenshot({ path: `${d}/${String(i).padStart(2, '0')}.jpg`, type: 'jpeg' }); }
  execFileSync('montage', [`${d}/*.jpg`, '-tile', '8x', '-geometry', '240x+4+4', path.join(out, `planche-${film}.jpg`)]);
  console.log(film, infos.duree);
} else { // 60 images par seconde ; quatre navigateurs se partagent chaque film
  const IPS = 60;
  for (const film of FILMS.filter((x) => !process.argv[2] || x === process.argv[2])) for (const f of Object.keys(FORMATS).filter((x) => !process.argv[3] || x === process.argv[3])) {
    const base = path.join(out, `${film}-${f}`), d = base; let couverture;
    fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d);
    await Promise.all([0, 1, 2, 3].map(async (k) => {
      const n0 = await chromium.launch({ args: ['--allow-file-access-from-files'] }), [page, infos] = await ouvrir(n0, film, FORMATS[f]), n = Math.round(infos.duree * IPS);
      if (!k) { fs.writeFileSync(`${base}.json`, JSON.stringify(infos)); execFileSync('python3', [path.join(ici, 'son.py'), `${base}.json`, `${base}.wav`]); couverture = Math.round(infos.couverture * IPS); }
      for (let i = k; i < n; i += 4) { await page.evaluate((t) => aller(t), i / IPS); await page.screenshot({ path: `${d}/${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 95 }); }
      await n0.close();
    }));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(IPS), '-i', `${d}/%05d.jpg`, '-i', `${base}.wav`, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-maxrate', '8M', '-bufsize', '16M', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', `${base}.mp4`]);
    if (f === '9x16') fs.copyFileSync(`${d}/${String(couverture).padStart(5, '0')}.jpg`, path.join(out, `${film}-couverture.jpg`));
    fs.rmSync(d, { recursive: true }); console.log('ok', film, f);
  }
}
await nav.close();
