const films = {};

/* 1. « Je ne suis pas humaine. J'ai quand même décroché. » */
films.humaine = () => {
  // Un mot par demi-temps, plein cadre.
  [['Je', C.mauve, '#fff'], ['ne suis', C.noir, '#fff'], ['pas', C.violet, C.noir]].forEach(([m, f, e], i) => {
    const t = i * T / 2, p = plan(t, t + T / 2, f, e);
    claque(gros(m, 675, p.scene, { max: 760 }), t, 1.2); son(t, 'coup', 0.7);
  });
  const t1 = 1.5 * T, p1 = plan(t1, 4 * T, C.mauve), h = gros('humaine.', 675, p1.scene, { largeur: 1010 });
  claque(h, t1, 1.5); son(t1, 'boum'); son(t1 + 0.2, 'voix', 0.8);
  // Les lettres parlent : chacune s'étire comme une barre d'onde.
  const L = [...h.querySelectorAll('.ch')];
  parImage.push((t) => {
    const k = Math.min(1, Math.max(0, (t - t1 - 0.3) * 4)) * Math.max(0, Math.min(1, (4 * T - t) * 5));
    L.forEach((c, i) => { c.style.transform = `scaleY(${1 + k * 1.5 * Math.abs(Math.sin(t * 10 + i * 1.3) * Math.sin(t * 4.3 + i * 0.6))})`; });
  });
  // Ce que je ne fais pas : le verbe roule, le fond change à chaque temps.
  [['mange pas.', C.creme, C.noir], ['dors pas.', C.noir, '#fff'], ['soupire pas.', C.violet, C.noir], ['raccroche pas.', C.creme, C.noir]].forEach(([m, f, e], i) => {
    const t = (4 + i) * T, p = plan(t, t + T, f, e);
    gros('Je ne', 520, p.scene, { max: 230 });
    const v = gros(m, 790, p.scene, { max: 300 });
    tl.fromTo(v.children, { yPercent: 120, rotation: 12, opacity: 0 }, { yPercent: 0, rotation: 0, opacity: 1, duration: 0.3, stagger: 0.012 }, t);
    son(t, i % 2 ? 'clac' : 'coup', 0.8);
  });
  // Le silence, puis le téléphone.
  const t2 = 8 * T, p2 = plan(t2, t2 + 4 * T, C.noir), a = appel(p2.scene, 700);
  son(t2, 'coupe'); couverture = 14.5 * T;
  tl.fromTo(a, { scale: 0.8, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2)' }, t2 + 0.1);
  a.sonne(t2 + 0.15); a.sonne(t2 + 2 * T + 0.1);
  const h12 = gros('12:47', 420, p2.scene, { max: 330 }); claque(h12, t2, 1.1);
  monte(ligne('Personne ne répond.', 960, 72, p2.scene, 'color:#8E8E93'), t2 + 0.6);
  tl.to(a.querySelector('.vert'), { scale: 0.82, duration: 0.1, yoyo: true, repeat: 1 }, t2 + 3.55 * T); son(t2 + 3.55 * T, 'pop');
  // La claque.
  const t3 = 12 * T, p3 = plan(t3, 0, C.mauve), s3 = p3.scene;
  onde(s3, 675, { n: 27, large: 1240, haut: 1500, couleur: '#8A66FF', amp: (t) => Math.min(1, Math.max(0, (t - t3) * 5)) * (t < t3 + 3 * T ? 1 : 0.35) });
  const x1 = gros('J’ai', 400, s3, { max: 250 }), x2 = gros('décroché.', 675, s3, { largeur: 1010 });
  claque(x1, t3, 1.6); claque(x2, t3, 1.6); secousse(s3, t3, 26); son(t3, 'boum', 1.2);
  const r = el(`<div style="font-size:34px;font-weight:400;color:#58534C">Rendez-vous pris</div><div style="font-size:64px;letter-spacing:-.03em;margin-top:6px">Jeudi, 14 h 30</div>`, `left:200px;top:900px;width:680px;background:${C.creme};color:${C.noir};border-radius:44px;padding:40px 48px`, s3);
  tl.fromTo(r, { y: 1300, rotation: 14 }, { y: 0, rotation: -3, duration: 0.7, ease: 'back.out(1.4)' }, t3 + 2 * T); son(t3 + 2 * T, 'pop');
  tl.fromTo(s3, { scale: 1 }, { scale: 1.05, duration: 5 * T, ease: 'none' }, t3 + 0.4);
  debutMusique = 0; coupures.push([t2, t3]);
  return fin(17 * T);
};

/* 2. Le faire-part. Chaque sonnerie épaissit le cadre noir. */
films.avis = () => {
  const p = plan(0, 0, C.creme, C.noir), s = p.scene, pas = 1.25 * T;
  const bord = el('', 'inset:0;border:0 solid #0A0A0A', p);
  ['Une', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six'].forEach((m, i) => {
    const t = i * pas, fini = t + pas;
    const n = gros(m, 610, s, { max: 430, largeur: 760 - i * 30 }), l = el(i ? 'sonneries.' : 'sonnerie.', 'top:830px;font-size:76px;letter-spacing:-.03em', s, 'abs c');
    [n, l].forEach((d) => { tl.set(d, { visibility: 'hidden' }, 0); tl.set(d, { visibility: 'visible' }, t); tl.set(d, { visibility: 'hidden' }, fini); });
    claque(n, t, 1.25); son(t, 'sonne', 1); son(t, 'coup', 0.3 + i * 0.12);
    tl.fromTo(bord, { borderWidth: [0, 16, 34, 56, 82, 112][i] }, { borderWidth: [16, 34, 56, 82, 112, 150][i], duration: 0.35, ease: 'claque', immediateRender: false }, t);
    secousse(s, t, 5 + i * 3, 0.45);
  });
  // Le silence. Le cadre devient celui d'un faire-part.
  const t0 = 6 * pas; son(t0, 'coupe');
  const marge = H > 1500 ? 250 : 56;
  tl.to(bord, { left: 56, right: 56, top: marge, bottom: marge, borderWidth: 14, duration: 1.1, ease: 'tiroir' }, t0);
  const f = [
    [ligne('Nous avons la tristesse', 215, 52, s, 'font-weight:400'), 0.9], [ligne('de vous annoncer la perte de', 280, 52, s, 'font-weight:400'), 1.15],
    [ligne('votre client', 420, 158, s), 1.9], [ligne('de 12 h 47,', 580, 158, s), 2.15],
    [ligne('parti chez votre concurrent.', 820, 56, s, 'font-weight:400'), 3.1],
    [ligne('Ni fleurs, ni message.', 1010, 74, s), 4.5],
  ];
  f.forEach(([d, t]) => monte(d, t0 + t, { pas: 0.07, duree: 0.9 }));
  son(t0 + 1.9, 'cloche', 1); son(t0 + 4.5, 'cloche', 0.7);
  const trait = el('', 'left:490px;top:945px;width:100px;height:4px;background:#0A0A0A', s);
  tl.fromTo(trait, { scaleX: 0 }, { scaleX: 1, duration: 0.7 }, t0 + 4.0);
  // Le suivant.
  couverture = t0 + 5.7;
  const t1 = t0 + 6.0, q = plan(t1, 0, C.mauve), a = appel(q.scene, 850, 'Client de 12 h 48');
  tl.fromTo(q, { yPercent: 100 }, { yPercent: 0, duration: 0.45, ease: 'power4.out' }, t1); son(t1, 'souffle');
  const u = gros('Une sonnerie.', 610, q.scene, { largeur: 940 }); claque(u, t1 + 0.1, 1.2); son(t1 + 0.3, 'coup');
  a.sonne(t1 + 0.35); tl.set(u, { visibility: 'hidden' }, t1 + 1.25);
  const d = gros('Elle décroche.', 610, q.scene, { largeur: 960 }); tl.set(d, { visibility: 'hidden' }, 0); tl.set(d, { visibility: 'visible' }, t1 + 1.25);
  claque(d, t1 + 1.25, 1.5); secousse(q.scene, t1 + 1.25, 22); son(t1 + 1.25, 'boum', 1.2);
  const ok = el('<div class="abs" style="left:46px;top:60px;font-size:54px;letter-spacing:-.02em;white-space:nowrap">Rendez-vous noté.</div>', `inset:0;background:${C.creme};color:${C.noir}`, a);
  tl.fromTo(ok, { clipPath: 'circle(0px at 860px 95px)' }, { clipPath: 'circle(1000px at 860px 95px)', duration: 0.5 }, t1 + 1.25);
  debutMusique = t1 + 1.25;
  return fin(t1 + 3.0, { x: 540, y: 945 });
};

/* 3. « Décrochez, pour voir. » Des mains occupées, montées de plus en plus vite. */
films.mains = () => {
  const p = plan(0, 0, '#000'), rush = el('<img style="position:absolute;height:100%;left:50%;transform:translateX(-50%)">', 'inset:0', p, 'plein'), img = rush.firstChild;
  el('', 'inset:0;background:linear-gradient(180deg,rgba(0,0,0,.6),rgba(0,0,0,0) 42%,rgba(0,0,0,.35))', p, 'plein');
  const s = el('', '', p, 'scene');
  const plans = [[0, 'pate', 0.43], [4, 'moteur', 0.38], [6, 'bouche', 0.32], [8, 'cheveux', 0.58], [10, 'cafe', 0.62], [10.5, 'pate', 0.43], [11, 'moteur', 0.38], [11.5, 'bouche', 0.32], [12, 'cheveux', 0.6], [12.25, 'cafe', 0.62], [12.5, 'pate', 0.43], [12.75, 'moteur', 0.38], [13, null]];
  const cache = {}; couverture = 4.0;
  parImage.push(async (t) => {
    const b = t / T + 1e-4; let i = plans.findIndex((x) => x[0] > b) - 1;
    if (i < 0) return;
    const [d, nom, cx] = plans[i], n = 1 + Math.min(100, Math.floor((t - d * T) * 30) + (i > 4 ? 40 : 0));
    const src = `images/${nom}/${String(n).padStart(3, '0')}.jpg`;
    if (cache.src !== src) { cache.src = src; img.src = src; await img.decode(); }
    const avance = (t - d * T) * 0.05;
    img.style.left = `${540 - H * 16 / 9 * cx}px`; img.style.transformOrigin = `${cx * 100}% ${nom === 'cheveux' ? 0 : 50}%`; img.style.transform = `scale(${(nom === 'cheveux' ? 1.5 : 1.06) + avance})`;
  });
  plans.slice(1, -1).forEach(([d], i) => son(d * T, i < 4 ? 'coup' : 'clac', 0.8));
  const texte = [[0, 'Décrochez,', 2], [2, 'pour voir.', 2], [4, 'Dans un moteur.', 2], [6, 'Dans une bouche.', 2], [8, 'Dans les cheveux.', 2]];
  texte.forEach(([d, m, n], i) => {
    const t = d * T, g = i < 2 ? gros(m, 330, s, { max: 260 }) : gros(m, 330, s, { max: 200 });
    tl.set(g, { visibility: 'hidden' }, 0); tl.set(g, { visibility: 'visible' }, t); tl.set(g, { visibility: 'hidden' }, t + n * T);
    claque(g, t, 1.18); if (i < 2) son(t, 'boum', 0.7);
  });
  const a = appel(s, 950);
  tl.fromTo(a, { y: 700 }, { y: 0, duration: 0.6, ease: 'back.out(1.5)' }, 0.1);
  [0.5, 3, 5.5, 8, 10].forEach((d) => a.sonne(d * T, 0.9));
  // Deux mains, pas trois.
  const t1 = 13 * T, q = plan(t1, 0, C.noir); son(t1, 'coupe'); coupures.push([t1, 17 * T]);
  const l1 = ligne('Vous avez deux mains.', 560, 92, q.scene), l2 = ligne('Elles sont prises.', 680, 92, q.scene, 'color:#77777E');
  monte(l1, t1 + 0.1); monte(l2, t1 + 0.95); sort(l1, 16.4 * T); sort(l2, 16.4 * T);
  const t2 = 17 * T, z = plan(t2, 0, C.mauve), y = z.scene;
  const g1 = gros('Elle n’en a pas.', 430, y, { largeur: 980 }), g2 = gros('Elle décroche.', 640, y, { largeur: 980 });
  claque(g1, t2, 1.5); son(t2, 'boum', 1.1); secousse(y, t2, 20);
  tl.set(g2, { visibility: 'hidden' }, 0); tl.set(g2, { visibility: 'visible' }, t2 + 2 * T); claque(g2, t2 + 2 * T, 1.3); son(t2 + 2 * T, 'coup');
  const b2 = appel(y, 860), ok = el('<div class="abs" style="left:46px;top:38px;font-size:30px;font-weight:400;color:#58534C">Qwillio a répondu</div><div class="abs" style="left:46px;top:78px;font-size:54px;letter-spacing:-.02em">Rendez-vous, jeudi 14 h 30</div>', `inset:0;background:${C.creme};color:${C.noir}`, b2);
  tl.fromTo(ok, { clipPath: 'circle(0px at 862px 95px)' }, { clipPath: 'circle(1000px at 862px 95px)', duration: 0.6 }, t2 + 2 * T); son(t2 + 2 * T, 'pop');
  return fin(22 * T, { x: 540, y: 955 });
};

/* 4. 23:14. La nuit tombe, il a mal, elle répond, le jour se lève. */
films.nuit = () => {
  const p = plan(0, 0, '#000', '#F5F5F7'), s = p.scene;
  const ciel = el('', 'inset:0;background:#F6B26B', p, 'plein'); p.insertBefore(ciel, s);
  tl.to(ciel, { backgroundColor: '#5B3BC9', duration: 0.8, ease: 'none' }, 0).to(ciel, { backgroundColor: '#000', duration: 1.0, ease: 'none' }, 0.8);
  const soleil = el('', `left:290px;top:${H / 2 - 500}px;width:500px;height:500px;border-radius:999px;background:#FFE3B0`, ciel);
  tl.to(soleil, { y: H, duration: 1.7, ease: 'power2.in' }, 0);
  // L'horloge à rouleaux.
  const horloge = el('', 'left:0;top:370px;width:1080px;height:400px', s), larg = 222, cols = [];
  [0, 1, 3, 4].forEach((c, i) => {
    const col = el(`<div>${Array.from({ length: 40 }, (_, k) => `<div style="height:400px;line-height:400px">${k % 10}</div>`).join('')}</div>`, `left:${70 + i * larg + (i > 1 ? 52 : 0)}px;width:${larg}px;height:400px;overflow:hidden;font-size:400px;text-align:center;letter-spacing:-.04em;font-variant-numeric:tabular-nums`, horloge);
    cols.push(col.firstChild);
  });
  const dp = el(':', `left:${70 + 2 * larg - 26}px;top:-26px;width:104px;height:400px;line-height:400px;font-size:360px;text-align:center`, horloge);
  const m = { v: 18 * 60 };
  tl.to(m, { v: 23 * 60 + 14, duration: 2.1, ease: 'power3.out' }, 0);
  for (let i = 0; i < 16; i++) son(2.0 * (1 - (1 - i / 16) ** 0.45), 'tic', 0.6);
  parImage.push((t) => {
    const v = m.v % 1440, min = v % 60, hh = Math.floor(v / 60) + Math.max(0, min - 59);
    const u = min % 10, d = Math.floor(min / 10) + Math.max(0, u - 9);
    [Math.floor(hh / 10) + Math.max(0, hh % 10 - 9) * (hh >= 9 ? 1 : 0), hh % 10, d, u].forEach((x, i) => { cols[i].style.transform = `translateY(${-x * 400}px)`; });
    dp.style.opacity = t % 1 < 0.5 ? 1 : 0.35;
  });
  son(2.1, 'boum', 0.6);
  const l = ligne('Vous dormez.', 850, 110, s, 'color:#77777E'); monte(l, 2.0, { duree: 0.9 });
  tl.to(horloge, { opacity: 0.32, duration: 0.8 }, 2.5);
  sort(l, 3.7);
  // La douleur bat.
  const t1 = 4.0, q = plan(t1, t1 + 4 * 0.62, C.rouge, C.noir), v = q.scene; son(t1, 'coupe');
  const a1 = gros('Lui, il a', 330, v, { max: 190 }), mal = gros('mal', 690, v, { largeur: 860, max: 620 }), a2 = gros('aux dents.', 1030, v, { max: 190 });
  for (let i = 0; i < 4; i++) {
    const t = t1 + i * 0.62; son(t, 'coeur', 1);
    tl.fromTo(mal, { scale: 1.32 }, { scale: 1, duration: 0.55, ease: 'power2.out', immediateRender: false }, t);
    tl.fromTo(q, { backgroundColor: '#FF6A5E' }, { backgroundColor: C.rouge, duration: 0.5, immediateRender: false }, t);
    secousse(v, t, 12, 0.25);
  }
  // Elle répond.
  const t2 = t1 + 4 * 0.62, z = plan(t2, 0, C.noir), y = z.scene, a = appel(y, 580, 'Numéro inconnu');
  tl.fromTo(a, { scale: 0.85, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(2)' }, t2); a.sonne(t2 + 0.05);
  const t3 = t2 + 1.0;
  const disque = el('', 'left:420px;top:55px;width:240px;height:240px;border-radius:999px;background:#7349FE', y);
  tl.fromTo(disque, { scale: 0 }, { scale: 1, duration: 0.6, ease: 'back.out(1.6)' }, t3); son(t3, 'boum', 0.9);
  tl.to(a, { scale: 0.2, y: -500, opacity: 0, duration: 0.35, ease: 'power3.in' }, t3 - 0.15);
  const o = onde(y, 175, { n: 9, large: 150, haut: 170 }); tl.fromTo(o, { opacity: 0 }, { opacity: 1, duration: 0.2 }, t3 + 0.2); couverture = t1 + 0.35;
  monte(ligne('Elle décroche.', 340, 96, y), t3 + 0.1);
  const bulles = [['J’ai très mal aux dents.', 0], ['Demain, 8 h 30, ça vous va ?', 1], ['Oui. Merci.', 0]];
  bulles.forEach(([x, elle], i) => {
    const t = t3 + 0.55 + i * 0.85, b = el(x, `${elle ? 'right:70px' : 'left:70px'};top:${570 + i * 150}px;background:${elle ? C.mauve : '#2A2A2E'};color:#fff;transform-origin:${elle ? '100%' : '0%'} 100%`, y, 'bulle');
    tl.fromTo(b, { scale: 0, y: 60 }, { scale: 1, y: 0, duration: 0.45, ease: 'back.out(1.6)' }, t); son(t, 'bulle', elle ? 1 : 0.7);
  });
  // Le jour se lève : le disque de la voix devient le soleil.
  const t4 = t3 + 3.3, j = plan(t4, 0, C.creme, C.noir), k = j.scene, cy = H / 2 - 675 + 175;
  tl.fromTo(j, { clipPath: `circle(0px at 540px ${cy}px)` }, { clipPath: `circle(1900px at 540px ${cy}px)`, duration: 0.8, ease: 'power3.inOut' }, t4); son(t4, 'souffle');
  const g = gros('7:00', 330, k, { max: 330 }); claque(g, t4 + 0.35, 1.25); son(t4 + 0.4, 'coup', 0.8);
  monte(ligne('Bien dormi ?', 510, 100, k), t4 + 0.6);
  const ag = el(['8 h 00|Libre', '8 h 30|Rage de dents|1', '9 h 00|Libre'].map((r) => { const [h, x, o] = r.split('|'); return `<div class="r${o || 0}" style="display:flex;align-items:center;height:140px;padding:0 44px;border-radius:44px;font-size:52px;letter-spacing:-.02em;${o ? `background:${C.mauve};color:#fff` : 'color:#8A857E'}"><span style="width:240px">${h}</span>${x}</div>`; }).join(''), 'left:80px;top:730px;width:920px;background:#EFEFEE;border-radius:56px;padding:12px', k);
  tl.fromTo(ag, { y: 260, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6 }, t4 + 0.8);
  tl.fromTo(ag.querySelector('.r1'), { clipPath: 'inset(0 100% 0 0 round 44px)' }, { clipPath: 'inset(0 0% 0 0 round 44px)', duration: 0.6 }, t4 + 1.2); son(t4 + 1.2, 'pop');
  debutMusique = t3;
  return fin(t4 + 3.0, { x: 540, y: 950 });
};

/* 5. Le concurrent d'en face vous remercie, encore et encore. */
films.merci = () => {
  const p = plan(0, 0, C.violet, C.noir), s = p.scene, tas = el('', 'inset:0', s);
  const carte = (html, x, y, r, w, h, taille) => {
    const d = el(`<div style="font-family:Main;color:#1B2A6B;font-size:${taille}px;line-height:1.3;-webkit-text-stroke:${taille / 45}px #1B2A6B">${html}</div>`, `left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px;background:#FFFEFA;padding:${taille * 0.5}px ${taille * 0.6}px;box-shadow:0 2px 5px rgba(60,10,90,.25),0 40px 80px rgba(60,10,90,.32)`, tas);
    d.r = r; return d;
  };
  const ecrit = (txt) => txt.split('|').map((l) => `<div style="white-space:nowrap">${lettres(l)}</div>`).join('');
  const tombe = (d, t, v = 1) => { tl.fromTo(d, { y: -2700, rotation: d.r - 26, scale: 1.35 }, { y: 0, rotation: d.r, scale: 1, duration: 0.34, ease: 'power3.in' }, t - 0.34); son(t, 'papier', v); secousse(s, t, 9 * v, 0.25); };
  const trace = (d, t, duree) => tl.fromTo(d.querySelectorAll('.ch'), { clipPath: 'inset(-30% 112% -40% -10%)' }, { clipPath: 'inset(-30% -30% -40% -10%)', duration: 0.12, ease: 'none', stagger: { amount: duree } }, t);
  const c1 = carte(ecrit('Merci|de ne pas|avoir|décroché.'), 540, 640, -4, 920, 980, 142);
  tombe(c1, 0.22); trace(c1, 0.35, 1.7); son(0.35, 'plume', 1); couverture = 3.6;
  const sig = el(ecrit('Votre concurrent|d’en face'), 'right:70px;bottom:50px;font-family:Main;color:#1B2A6B;font-size:56px;line-height:1.35;text-align:right;-webkit-text-stroke:1.2px #1B2A6B', c1);
  trace(sig, 2.4, 0.7); son(2.4, 'plume', 0.6);
  const t0 = 4.2;
  const suite = ['Encore merci !', 'Celui de 12 h 47 ?|Adorable.', 'Un samedi,|en plus !', 'Vous êtes|trop bons.', 'Et de six !', 'On agrandit.', 'Continuez|comme ça !', 'Merci !', 'Merci !', 'Merci !', 'Merci !', 'Merci !'];
  const pos = [[430, 420], [640, 860], [380, 700], [690, 400], [420, 1010], [600, 640], [320, 480], [760, 940], [300, 880], [740, 560], [480, 300], [560, 760]];
  let t = t0; const cartes = [c1];
  suite.forEach((x, i) => {
    const n = x.split('|').length, taille = x.length > 14 && n === 2 ? 84 : 104, d = carte(ecrit(x), pos[i][0], pos[i][1], hasard(-17, 17), 780, n * taille * 1.3 + 110, taille);
    tombe(d, t, 0.9); cartes.push(d); t += i < 3 ? 0.72 : i < 6 ? 0.42 : 0.16;
  });
  // Tout s'envole.
  const t1 = t + 0.5; son(t1, 'boum', 1.2); son(t1, 'souffle', 1);
  cartes.forEach((d, i) => { const an = hasard(0, 6.283); tl.to(d, { x: Math.cos(an) * 1700, y: Math.sin(an) * 2100, rotation: hasard(-500, 500), duration: 0.75, ease: 'power2.out', immediateRender: false }, t1 + i * 0.008); });
  const f = el('', 'inset:0;background:#7349FE', p, 'plein'); p.insertBefore(f, s); tl.set(f, { visibility: 'hidden' }, 0); tl.set(f, { visibility: 'visible' }, t1);
  const g1 = gros('Arrêtez', 480, s, { largeur: 960, couleur: '#fff' }), g2 = gros('de l’aider.', 760, s, { largeur: 960, couleur: '#fff' });
  s.insertBefore(g1, tas); s.insertBefore(g2, tas);
  tl.set([g1, g2], { visibility: 'hidden' }, 0).set([g1, g2], { visibility: 'visible' }, t1); claque(g1, t1, 0.4); claque(g2, t1 + 0.06, 0.4);
  const a = appel(s, 1010); tl.fromTo(a, { y: 700 }, { y: 0, duration: 0.55, ease: 'back.out(1.4)' }, t1 + 0.75); a.sonne(t1 + 1.1);
  const ok = el('<div class="abs" style="left:46px;top:60px;font-size:54px;letter-spacing:-.02em">Qwillio décroche.</div>', `inset:0;background:${C.creme};color:${C.noir}`, a);
  tl.fromTo(ok, { clipPath: 'circle(0px at 862px 95px)' }, { clipPath: 'circle(1000px at 862px 95px)', duration: 0.55 }, t1 + 1.75); son(t1 + 1.75, 'pop');
  debutMusique = t1;
  return fin(t1 + 3.1, { x: 540, y: 1105 });
};

/* 6. Bip. La ligne s'aplatit, puis quelqu'un répond. */
films.bip = () => {
  const p = plan(0, 0, C.creme, C.noir), s = p.scene;
  ['Vous êtes', 'bien sur la', 'messagerie', 'de votre', 'commerce.'].forEach((m, i) => {
    const d = el(mots(m), `left:60px;top:${270 + i * 158}px;font-size:172px;letter-spacing:-.05em;line-height:1;white-space:nowrap`, s);
    monte(d, 0.02 + i * 0.27, { duree: 0.5 }); son(0.05 + i * 0.27, 'tic', 1);
  });
  const rouge = (t, d, txt = 'Bip.') => { const q = plan(t, t + d, C.rouge, C.noir), g = gros(txt, 675, q.scene, { largeur: 1000, max: 640 }); claque(g, t, 1.25); son(t, d > 0.5 ? 'bip' : 'bipcourt', 1); return q; };
  const blanc = (t, d, txt) => { const q = plan(t, t + d, C.creme, C.noir); el(txt, 'top:645px;font-size:58px;letter-spacing:-.02em', q.scene, 'abs c'); son(t, 'clic', 1); };
  let t = 1.85; couverture = 2.3;
  rouge(t, 0.75); t += 0.75; blanc(t, 1.15, 'Il a raccroché.'); t += 1.15;
  rouge(t, 0.35); t += 0.35; blanc(t, 0.75, 'Elle aussi.'); t += 0.75;
  rouge(t, 0.28); t += 0.28; blanc(t, 0.5, 'Lui aussi.'); t += 0.5;
  ['Eux.', 'Elles.', 'Tous.'].forEach((x) => { rouge(t, 0.16); t += 0.16; blanc(t, 0.26, x); t += 0.26; });
  // Le bip s'étire jusqu'à la ligne plate.
  const t1 = t, q = plan(t1, 0, C.rouge, C.noir), g = gros('Bip.', 675, q.scene, { largeur: 1000, max: 640 });
  son(t1, 'plat', 1);
  tl.fromTo(g, { scaleX: 1, scaleY: 1 }, { scaleX: 9, scaleY: 0.02, duration: 0.75, ease: 'power4.in' }, t1);
  const plat = el('', `left:0;top:${H / 2 - 7}px;width:1080px;height:14px;background:#0A0A0A`, q);
  tl.fromTo(plat, { scaleX: 0 }, { scaleX: 1, duration: 0.3, ease: 'power4.in' }, t1 + 0.45); tl.set(g, { visibility: 'hidden' }, t1 + 0.75);
  const t2 = t1 + 1.75, z = plan(t2, 0, C.mauve), y = z.scene; son(t2, 'coupe'); son(t2, 'boum', 1);
  // La ligne plate se remet à vivre : une courbe, pas des barres.
  const svg = el(`<svg width="1080" height="900" viewBox="0 0 1080 900" style="overflow:visible"><path fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/></svg>`, `left:0;top:225px`, y), path = svg.querySelector('path');
  parImage.push((x) => {
    if (x < t2 - 0.1) return;
    const k = Math.min(1, Math.max(0, x - t2) * 3), pts = [];
    for (let i = -10; i <= 1090; i += 6) { const u = (i - 540) / 540, e = Math.exp(-u * u * 3.2); pts.push(`${i},${(450 + k * e * 270 * (Math.sin(i * 0.021 + x * 13) * 0.6 + Math.sin(i * 0.047 - x * 9) * 0.4) * (0.55 + 0.45 * Math.sin(x * 7))).toFixed(1)}`); }
    path.setAttribute('d', `M${pts.join('L')}`);
  });
  son(t2 + 0.1, 'voix', 1);
  const b1 = ligne('« Bonjour, je vous écoute. »', 190, 76, y); monte(b1, t2 + 0.15);
  const e1 = gros('Elle répond.', 1110, y, { largeur: 980 }); tl.set(e1, { visibility: 'hidden' }, 0); tl.set(e1, { visibility: 'visible' }, t2 + 2 * T); claque(e1, t2 + 2 * T, 1.35); son(t2 + 2 * T, 'coup', 1);
  debutMusique = t2;
  return fin(t2 + 5 * T);
};

const coupures = [];
document.fonts.load('200px Outfit').then(() => Promise.all(['400 20px Outfit', '500 20px Outfit', '20px Main'].map((f) => document.fonts.load(f, 'é')))).then(() => {
  duree = films[Q.get('film')]();
  tl.set({}, {}, duree); tl.time(0.0001, true);
  window.infos = { duree, couverture, debutMusique, coupures, sons: sons.sort((a, b) => a.t - b.t) };
  if (Q.has('voir')) { const d = performance.now(); (async function f() { await aller(((performance.now() - d) / 1000) % duree); requestAnimationFrame(f); })(); }
});
