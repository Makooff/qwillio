/* Le concurrent d'en face vous remercie, encore et encore : de vraies cartes, écrites à
   la main, qui s'empilent, puis que le téléphone décroché souffle d'un coup. */
import { THREE, cam, scene, tel, tour, va, montre, toile, pave, ios, carte, derriere, texte3D, claque3D, dresse3D, envole3D, tremble, teinte, sonneries, revient, sen_va, tombe, camera, rendezVous, anneauVoix, bulle, avis, ecranA, decroche, finale, publier } from '../studio.js';

teinte('#d98bff', '#a743dd', 0, 0.01); tl.set(tel.position, { y: -34 }, 0);
const main = (txt, l, h, s, signe) => carte(l, h, (x) => {
  x.fillStyle = x.strokeStyle = '#1B2A6B'; x.lineWidth = s / 40; x.font = `${s}px Main`; x.textAlign = 'left';
  txt.split('|').forEach((m, i) => { x.fillText(m, s * 0.6, s * (1.35 + i * 1.18)); x.strokeText(m, s * 0.6, s * (1.35 + i * 1.18)); });
  if (signe) { x.font = '74px Main'; x.lineWidth = 2; x.textAlign = 'right'; ['Votre concurrent', 'd’en face'].forEach((m, i) => { x.fillText(m, l * 110 - 80, h * 110 - 160 + i * 92); x.strokeText(m, l * 110 - 80, h * 110 - 160 + i * 92); }); }
}, { fond: '#fffefa', r: 0.12, ep: 0.12 });
const cartes = [], pose = (k, t, x, y, r, v = 1) => {
  const z = cartes.length * 0.36 - 1, s = cartes.length % 2 ? 1 : -1; cartes.push(k); montre(k, t - 0.42); son(t, 'papier', v);
  tl.fromTo(k.position, { x: x + s * 5, y: y + 9, z: 30 }, { x, y, z, duration: 0.42, ease: 'power2.in' }, t - 0.42).fromTo(k.rotation, { x: -1.5, y: s * 1.1, z: r + s }, { x: 0, y: 0, z: r, duration: 0.44, ease: 'power2.in' }, t - 0.42);
  tl.set(tremble, { v: 1 }, t); tl.to(cam.position, { z: `-=${0.5}`, duration: 0.07, yoyo: true, repeat: 1 }, t);
};
pose(main('Merci|de ne pas|avoir|décroché.', 10.8, 12.6, 190, true), 0.45, 0, 0.6, -0.07); son(0.6, 'plume', 0.8);
tl.fromTo(cam.position, { x: -4, y: -6, z: 40 }, { x: 0, y: 0, z: 44, duration: 3, ease: 'sine.inOut' }, 0); va(tour, { y: 1.4 }, 0, 6, 'none');
const mots3 = ['Encore merci !', 'Celui de 12 h 47 ?|Adorable.', 'Un samedi,|en plus !', 'Vous êtes|trop bons.', 'Et de six !', 'On agrandit.', 'Continuez|comme ça !', 'Merci !', 'Merci !', 'Merci !', 'Merci !', 'Merci !', 'Merci !'];
const pos = [[-1.3, 4.6], [0.7, -1], [-1.4, 1.6], [1.4, 5.4], [-1, -5], [0.6, 1.4], [-1.6, 6.2], [1.5, -4], [-1.7, -0.6], [1.6, 2.8], [-1.2, 7.6], [0.7, -6.4], [0, 0.6]];
let t = 3.75;
mots3.forEach((x, i) => { const n = x.split('|').length, s = Math.max(...x.split('|').map((m) => m.length)) > 13 ? 104 : 140; pose(main(x, 8.8, (n * s * 1.18 + 120) / 110, s), t, ...pos[i], hasard(-0.26, 0.26), 0.9); t += i < 3 ? 0.78 : i < 6 ? 0.46 : 0.17; });
// Tout s'envole.
const E = t + 0.45; son(E, 'boum', 1.2); son(E, 'souffle', 1); teinte('#8d6bff', '#5a2df0', E, 0.15); camera(E, 0, 0, 46, 0.6);
cartes.forEach((k, i) => { const a = hasard(0, 6.283); tl.to(k.position, { x: Math.cos(a) * 21, y: Math.sin(a) * 27, z: `+=${hasard(6, 24)}`, duration: 0.8, ease: 'power2.out' }, E + i * 0.006).to(k.rotation, { x: hasard(-6, 6), y: hasard(-6, 6), z: hasard(-4, 4), duration: 0.8, ease: 'power1.out' }, E).set(k, { visible: false }, E + 0.85); });
const a1 = claque3D(texte3D('Arrêtez', { y: 2.6, larg: 11.8, max: 4 }), E, E + 2.4, { v: 0.6 }), a2 = claque3D(texte3D('de l’aider.', { y: -1.5, larg: 11.8, max: 4 }), E + 0.12, E + 2.4, { v: 0.3 });
const R = E + 1.6, DEC = R + 1.6; for (const g of [a1, a2]) { va(g.position, { y: '+=5.4', z: -2.5 }, R - 0.1, 0.6, 'power3.inOut'); } envole3D(a1, DEC - 0.35); envole3D(a2, DEC - 0.35);
for (const g of [a1, a2]) tl.set(g, { visible: true }, E + 2.4);
ecranA(0, 'sonne', { nom: 'Nouveau client' }); revient(R, { y: -4.4 }); sonneries(R + 0.55);
const FIN = DEC + 8.5 * T; decroche(DEC); anneauVoix(DEC + 0.12, FIN - 0.4);
claque3D(texte3D('Qwillio', { y: 9.7, z: -2.5, max: 3 }), DEC + 0.1, FIN, { v: 0.4 }); claque3D(texte3D('décroche.', { y: 6.7, z: -2.5, larg: 12.4, max: 4 }), DEC + 0.2, FIN, { v: 0.4 });
va(tel.rotation, { y: Math.PI * 2 - 0.35 }, DEC + 1.2, 3.2, 'sine.inOut'); camera(DEC + 1.1, -2, 0.8, 43, 3.2, 'sine.inOut');
rendezVous(DEC + 4 * T, FIN, 'Jeudi à 14 h 30', 1.6);
finale(FIN, { heure: '12:49', notifs: [['Rendez-vous pris', 'Jeudi à 14 h 30'], ['Appel terminé', 'Résumé et transcription prêts']] });
publier({ couverture: 2.2, musique: DEC });
