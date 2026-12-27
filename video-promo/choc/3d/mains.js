/* « Décrochez, pour voir. » Des mains occupées sur de grands écrans épais qui se
   relaient de plus en plus vite, le téléphone qui sonne devant. Rushs : voir rendre.mjs. */
import { THREE, cam, scene, tel, tour, va, montre, toile, pave, ios, carte, derriere, texte3D, claque3D, dresse3D, envole3D, tremble, teinte, sonneries, revient, sen_va, tombe, camera, rendezVous, anneauVoix, bulle, avis, ecranA, decroche, finale, publier } from '../studio.js';

const plans = [[0, 'pate', 0.43], [4, 'moteur', 0.38], [6.5, 'bouche', 0.32], [9, 'cheveux', 0.58], [11.5, 'cafe', 0.62], [12.1, 'pate', 0.43], [12.6, 'moteur', 0.38], [13, 'bouche', 0.32], [13.4, 'cheveux', 0.6], [13.7, 'cafe', 0.62], [14, 'pate', 0.43]], T1 = 14.4 * T;
const l = 12.8, h = 21.4, ims = {}, charge = async (src) => { if (!ims[src]) { const i = new Image(); i.src = src; await i.decode(); ims[src] = i; } return ims[src]; };
ecranA(0, 'sonne', { nom: 'Nouveau client', heure: '10:26' }); teinte('#2a2140', '#07060b', 0, 0.01);
const panneaux = plans.map(([b, nom, cx], i) => {
  const t = b * T, t1 = plans[i + 1] ? plans[i + 1][0] * T : T1, vite = i > 3, k = i % 2 ? 1 : -1;
  const g = carte(l, h, () => {}, { fond: '#101014', r: 0.9, ep: 0.5, px: 90 }), face = g.children[1], tex = face.material.map, dernier = {};
  face.material.dispose(); face.material = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  montre(g, t, i < plans.length - 1 ? t1 + (vite ? 0.02 : 0.5) : T1 + 0.9);
  if (i) tl.fromTo(g.position, { x: 17 * k, y: 0, z: 10 }, { x: 0, y: 0, z: -6 + i * 0.06, duration: vite ? 0.2 : 0.55, ease: 'power4.out' }, t).fromTo(g.rotation, { y: -1.5 * k, z: 0.2 * k }, { y: 0.09 * k, z: 0, duration: vite ? 0.22 : 0.7, ease: 'power3.out' }, t);
  else { g.position.z = -6; tl.fromTo(g.rotation, { y: -0.18 }, { y: 0.06, duration: t1, ease: 'sine.out' }, 0); }
  if (i < plans.length - 1 && !vite) va(g.position, { x: 17 * k * (i ? 1 : 1), z: -16 }, t1, 0.5, 'power2.in');
  if (i) son(t, vite ? 'clac' : 'coup', 0.8);
  parImage.push(async (x) => {
    if (x < t - 0.05 || x > t1 + 1) return;
    const n = 1 + Math.min(100, Math.max(0, Math.floor((x - t) * 30)) + (vite ? 40 : 0)); if (dernier.n === n) return; dernier.n = n;
    const im = await charge(`images/${nom}/${String(n).padStart(3, '0')}.jpg`), c = tex.image, zoom = nom === 'cheveux' ? 1.35 : 1.04;
    const hs = im.height / zoom, ls = hs * l / h; c.getContext('2d').drawImage(im, Math.max(0, Math.min(im.width - ls, im.width * cx - ls / 2)), nom === 'cheveux' ? 0 : (im.height - hs) / 2, ls, hs, 0, 0, c.width, c.height); tex.needsUpdate = true;
  });
  return g;
});
[['Décrochez,', 0.05, 2 * T], ['pour voir.', 2 * T, 4 * T], ['Dans un moteur.', 4 * T, 6.5 * T], ['Dans une bouche.', 6.5 * T, 9 * T], ['Dans les cheveux.', 9 * T, 11.5 * T]].forEach(([m, t, t1], i) => claque3D(texte3D(m, { y: 7.6, z: 2, larg: 10.6, max: 3.4, ep: 0.3 }), t, t1, { v: i < 2 ? 1 : 0.4, pas: 0.018 }));
tombe(0.1, { y: -5.4, s: 0.66 }); sonneries(0.7, 1); [3, 5.5, 8, 10.4, 12.4].forEach((b) => sonneries(b * T));
va(tel.rotation, { y: 0.35, x: 0 }, 1.2, 3, 'sine.inOut'); va(tel.rotation, { y: -0.35 }, 4.3, 3.4, 'sine.inOut');
tl.fromTo(cam.position, { x: 2, y: 1, z: 47 }, { x: -2, y: 0, z: 43, duration: T1, ease: 'sine.inOut' }, 0);
// Deux mains, pas trois.
son(T1, 'coupe'); va(panneaux.at(-1).position, { y: -4, z: -90 }, T1, 0.8, 'power3.in'); va(panneaux.at(-1).rotation, { x: -1.2 }, T1, 0.8, 'power2.in'); teinte('#1d1730', '#050408', T1, 0.4); sen_va(T1);
camera(T1, 0, 0, 44, 0.8); const t2 = T1 + 0.45, DEC = T1 + 6 * T + 0.5;
const g1 = dresse3D(texte3D('Vous avez', { y: 4.6, max: 2.5 }), t2, DEC - 0.25), g2 = dresse3D(texte3D('deux mains.', { y: 1.9, max: 2.9 }), t2 + 0.12, DEC - 0.25);
const g3 = dresse3D(texte3D('Elles sont prises.', { y: -2.2, max: 2, larg: 11.4, c: '#b9a8ff' }), t2 + 1.1, DEC - 0.25); son(t2, 'pop', 0.4); son(t2 + 1.1, 'pop', 0.4);
for (const g of [g1, g2, g3]) envole3D(g, DEC - 0.75, 0.8);
revient(DEC - 0.7, { y: -2.4, d: 0.6 });
decroche(DEC); const FIN = DEC + 9 * T; anneauVoix(DEC + 0.12, FIN - 0.4);
const mid = DEC + 3 * T; claque3D(texte3D('Elle n’en', { y: 9.7, z: -2.5, max: 3 }), DEC, mid, { v: 0.4 }); claque3D(texte3D('a pas.', { y: 6.7, z: -2.5, max: 4 }), DEC + 0.08, mid, { v: 0.4 });
claque3D(texte3D('Elle', { y: 9.7, z: -2.5, max: 3 }), mid, FIN, { v: 0.6 }); claque3D(texte3D('décroche.', { y: 6.7, z: -2.5, larg: 12.4, max: 4 }), mid + 0.08, FIN, { v: 0.6 });
va(tel.rotation, { y: Math.PI * 2 - 0.35 }, DEC + 1.2, 3.4, 'sine.inOut'); camera(DEC + 1.1, -2, 0.8, 43, 3.4, 'sine.inOut');
rendezVous(DEC + 5.4 * T, FIN, 'Jeudi à 14 h 30', 1.6);
finale(FIN, { heure: '10:28', notifs: [['Rendez-vous pris', 'Jeudi à 14 h 30'], ['Appel terminé', 'Résumé et transcription prêts']] });
publier({ couverture: 1.0, musique: 0, coupures: [[T1, DEC]] });
