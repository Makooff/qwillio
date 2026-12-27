/* « Je ne suis pas humaine. J'ai quand même décroché. » Des lettres en volume qui
   parlent, un verbe qui roule sur un prisme, puis le téléphone que personne ne prend. */
import { THREE, cam, scene, tel, tour, va, montre, toile, pave, ios, carte, derriere, texte3D, claque3D, dresse3D, envole3D, tremble, teinte, sonneries, revient, sen_va, tombe, camera, rendezVous, anneauVoix, bulle, avis, ecranA, decroche, finale, publier } from '../studio.js';

tl.set(tel.position, { y: -30 }, 0);
teinte('#8d6bff', '#5a2df0', 0, 0.01);
const a = texte3D('Je ne', { y: 6.6, max: 3.6 }), b = texte3D('suis pas', { y: 3.2, max: 3.6 }), h = texte3D('humaine.', { y: -1.6, larg: 12, max: 5, ep: 0.34 });
const t1 = 2 * T, t2 = 6 * T;
claque3D(a, 0.02, t2 + 0.8); claque3D(b, T, t2 + 0.8); claque3D(h, t1, t2 + 0.8, { v: 0.4 }); son(t1 + 0.1, 'boum', 1); son(t1 + 0.6, 'voix', 0.9);
tl.fromTo(cam.position, { x: -7, y: -4, z: 38 }, { x: 4, y: 2.5, z: 44, duration: t2, ease: 'sine.inOut' }, 0); va(tour, { y: 2 }, 0, t2, 'none');
parImage.push((t) => { // les lettres parlent : chacune s'étire comme une barre d'onde
  const k = Math.min(1, Math.max(0, (t - t1 - 0.6) * 4)) * Math.min(1, Math.max(0, (t2 - t) * 5));
  h.lettres.forEach((l, i) => { const v = Math.abs(Math.sin(t * 10 + i * 1.3) * Math.sin(t * 4.3 + i * 0.6)); l.children[0].scale.y = h.taille * (1 + k * 1.1 * v); l.children[0].scale.z = h.taille * (1 + k * 5 * v); });
});
for (const g of [a, b, h]) envole3D(g, t2 - 0.25);
// Le verbe roule : quatre faces, un quart de tour par temps.
const t3 = t2 + 0.45, pas = 1.5 * T, prisme = new THREE.Group(), R = 2.1; scene.add(prisme); prisme.position.set(0, -0.6, -R);
const jn = texte3D('Je ne', { y: 4.6, max: 3.2 }); dresse3D(jn, t3 - 0.1, t3 + 4 * pas + 0.75);
camera(t3 - 0.4, 0, 0.6, 45, 0.7, 'power3.inOut');
['mange pas.', 'dors pas.', 'soupire pas.', 'raccroche pas.'].forEach((m, i) => {
  const t = t3 + i * pas, f = new THREE.Group(), g = texte3D(m, { larg: 11.8, max: 3.3, ep: 0.3 }); f.rotation.x = -i * Math.PI / 2; g.position.z = R; f.add(g); prisme.add(f);
  montre(g, t - 0.05, i < 3 ? t + pas + 0.22 : t + pas + 0.75);
  if (i) tl.to(prisme.rotation, { x: i * Math.PI / 2, duration: 0.45, ease: 'back.out(1.7)' }, t); else tl.from(prisme.rotation, { x: -Math.PI / 2, duration: 0.5, ease: 'back.out(1.7)' }, t - 0.05);
  son(t, i % 2 ? 'clac' : 'coup', 0.9); teinte(...[['#CD6BFB', '#8a35c4'], ['#33256b', '#0d0a1c'], ['#CD6BFB', '#8a35c4'], ['#33256b', '#0d0a1c']][i], t, 0.15);
  if (i === 3) envole3D(g, t + pas - 0.05);
});
envole3D(jn, t3 + 4 * pas - 0.05);
// Le silence. Puis le téléphone.
const t4 = t3 + 4 * pas + 0.15, DEC = t4 + 5 * T; son(t4 - 0.15, 'coupe');
teinte('#241a4a', '#07060b', t4 - 0.1, 0.3); ecranA(0, 'sonne', { nom: 'Nouveau client' });
revient(t4, { y: -2.4 }); sonneries(t4 + 0.6, 2, 1.05); va(tel.rotation, { y: 0.32 }, t4 + 1, 1.7, 'sine.inOut');
const p1 = derriere('Personne', 9.6, 9.4, -3, '#ffffff', t4 + 0.9, DEC), p2 = derriere('ne répond.', 12, 6.8, -3, '#ffffff', t4 + 0.9, DEC);
[p1, p2].forEach((p, i) => tl.from(p.position, { z: -40, duration: 0.6, ease: 'expo.out' }, t4 + 0.9 + i * 0.1));
decroche(DEC);
const x1 = claque3D(texte3D('J’ai', { y: 9.7, z: -2.5, max: 3 }), DEC, DEC + 5 * T, { v: 0.5 }), x2 = claque3D(texte3D('décroché.', { y: 6.7, z: -2.5, larg: 12.4, max: 4 }), DEC + 0.08, DEC + 5 * T, { v: 0.5 });
const FIN = DEC + 10 * T; anneauVoix(DEC + 0.12, FIN - 0.4);
for (const g of [x1, x2]) va(g.position, { y: '+=10' }, DEC + 3.2 * T, 0.6, 'power3.in');
camera(DEC + 3 * T, -3, 1.2, 42, 3.5, 'sine.inOut'); va(tel.rotation, { y: Math.PI * 2 - 0.4, z: 0.06 }, DEC + 3 * T, 3.5, 'sine.inOut');
bulle(['Bonjour, je suis Marie,', 'la réceptionniste IA.'], 1, 8.3, 5, DEC + 3.6 * T, FIN - 0.4); son(DEC + 3.7 * T, 'voix', 0.4);
bulle(['Vous avez une place', 'jeudi ?'], 0, 7.2, 1.6, DEC + 5.8 * T, FIN - 0.4, 1);
bulle(['Oui, à 14 h 30.', null], 1, 5.7, -1.2, DEC + 7.6 * T, FIN - 0.4, 2);
finale(FIN, { heure: '12:49', notifs: [['Rendez-vous pris', 'Jeudi à 14 h 30'], ['Appel terminé', 'Résumé et transcription prêts']] });
publier({ couverture: t1 + 1.1, musique: DEC });
