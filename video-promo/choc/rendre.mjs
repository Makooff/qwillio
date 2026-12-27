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
const FPS = 30, FILMS = ['humaine', 'avis', 'mains', 'nuit', 'merci', 'bip', 'telephone'], FORMATS = { '9x16': 1920, '4x5': 1350 };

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
  await page.goto(`file://${ici}/${film === 'telephone' ? 'film3d' : 'film'}.html?film=${film}&h=${h}`);
  await page.waitForFunction(() => window.infos);
  return [page, await page.evaluate(() => window.infos)];
};
const nav = await chromium.launch({ args: ['--allow-file-access-from-files'] });
if (process.argv[2] === '--planche') {
  const [, , , film, n = 24, f = '9x16'] = process.argv, [page, infos] = await ouvrir(nav, film, FORMATS[f]), d = path.join(out, 'vignettes');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d);
  for (let i = 0; i < n; i++) { await page.evaluate((t) => aller(t), (i + 0.5) / n * infos.duree); await page.screenshot({ path: `${d}/${String(i).padStart(2, '0')}.jpg`, type: 'jpeg' }); }
  execFileSync('montage', [`${d}/*.jpg`, '-tile', '8x', '-geometry', '240x+4+4', path.join(out, `planche-${film}.jpg`)]);
  console.log(film, infos.duree);
} else if (process.argv[2] === 'telephone') { // la 3D : 60 images par seconde, quatre navigateurs se partagent le film
  const f = process.argv[3] || '9x16', IPS = 60, d = path.join(out, `telephone-${f}`), base = d;
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d);
  await Promise.all([0, 1, 2, 3].map(async (k) => {
    const n0 = await chromium.launch({ args: ['--allow-file-access-from-files'] }), [page, infos] = await ouvrir(n0, 'telephone', FORMATS[f]), n = Math.round(infos.duree * IPS);
    if (!k) { fs.writeFileSync(`${base}.json`, JSON.stringify(infos)); execFileSync('python3', [path.join(ici, 'son.py'), `${base}.json`, `${base}.wav`]); }
    for (let i = k; i < n; i += 4) { await page.evaluate((t) => aller(t), i / IPS); await page.screenshot({ path: `${d}/${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 95 }); }
    await n0.close();
  }));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(IPS), '-i', `${d}/%05d.jpg`, '-i', `${base}.wav`, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', `${base}.mp4`]);
  console.log('ok', base);
} else {
  const travaux = FILMS.filter((f) => !process.argv[2] || f === process.argv[2]).flatMap((f) => Object.keys(FORMATS).filter((x) => !process.argv[3] || x === process.argv[3]).map((x) => [f, x]));
  const ouvrier = async () => {
    for (let j; (j = travaux.shift());) {
      const [film, format] = j, [page, infos] = await ouvrir(nav, film, FORMATS[format]), n = Math.round(infos.duree * FPS), base = path.join(out, `${film}-${format}`);
      fs.writeFileSync(`${base}.json`, JSON.stringify(infos)); execFileSync('python3', [path.join(ici, 'son.py'), `${base}.json`, `${base}.wav`]);
      const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-i', `${base}.wav`, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', String(n / FPS), `${base}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
      for (let i = 0; i < n; i++) {
        await page.evaluate((t) => aller(t), i / FPS);
        if (!ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 96 }))) await once(ff.stdin, 'drain');
      }
      if (format === '9x16') { await page.evaluate((t) => aller(t), infos.couverture); await page.screenshot({ path: `${base.replace('-9x16', '')}-couverture.jpg`, type: 'jpeg', quality: 92 }); }
      ff.stdin.end(); await once(ff, 'close'); await page.close(); console.log('ok', film, format, infos.duree.toFixed(2));
    }
  };
  await Promise.all(Array.from({ length: 4 }, ouvrier));
}
await nav.close();
