/* « Appel manqué » : un téléphone sonne dans le vide, les appels manqués s'empilent
   hors de l'écran, Qwillio décroche, l'agenda se remplit. Une seule caméra, aucune coupe. */
import { THREE, RoundedBoxGeometry, cam, tel, tour, va, montre, toile, pave, ios, derriere, notification, telephoneIcone, APPS, sonne, tremble, teinte, anneauVoix, bulle, ecranA, finale, publier, PT, HEURE0, HEURE, MARGE, COLONNE } from '../studio.js';

// 1. Il tombe dans l'image et il sonne.
const T1 = 0.42, DEC = 11 * T + 0.1; // le choc, puis le décroché
tl.fromTo(tel.position, { x: 3, y: 20, z: 6 }, { x: 0, y: -1.2, z: 0, duration: 0.6, ease: 'power3.out' }, 0)
  .fromTo(tel.rotation, { x: -1.6, y: 2.4, z: 0.9 }, { x: -0.12, y: -0.42, z: 0.06, duration: 0.95, ease: 'power4.out' }, 0);
va(tel.rotation, { y: 0.3, x: 0.02, z: -0.03 }, 0.95, 2.3, 'sine.inOut');
va(tour, { y: 1.6 }, 0, 3.4, 'none');
son(0, 'souffle', 0.9); son(T1, 'boum', 0.9);
const heure = derriere('12:47', 14.5, 8.3, -3, '#ffffff', 0.35, 2.95);
tl.from(heure.position, { y: 13, duration: 0.6 }, 0.35); va(heure.position, { y: 12.5 }, 2.6, 0.35, 'power3.in');
sonne(0.62); sonne(1.55); 

// 2. Les appels manqués sortent de l'écran et s'empilent, de plus en plus vite.
const TM = [2.35, 3.1, 3.7, 4.15, 4.5, 4.78, 5.0, 5.18, 5.34, 5.48];
const heures = ['12:47', '12:51', '12:58', '13:02', '13:09', '13:10', '13:14', '13:15', '13:21', '13:22'];
const noms = ['Julie Lambert', 'Numéro inconnu', 'Karim B.', 'Mme Peeters', 'Numéro inconnu', 'Thomas', 'Julie Lambert', 'Sofia', 'Numéro inconnu', 'M. Dubois'];
va(tel.rotation, { y: -0.3, x: -0.14, z: 0.05 }, 3.1, 2.6, 'sine.inOut');
va(cam.position, { x: 3.6, y: 2.4, z: 43 }, 2.2, 3.5, 'sine.inOut');
teinte('#6d1a22', '#0c0506', 2.35, 2.4, 'power1.in');
const tas = TM.map((t, i) => {
  const k = notification(noms[i], 'Appel manqué', heures[i], (x) => telephoneIcone(x, 14, 15));
  const y = [2.6, -1.5, 0.7, -4, 4.4, -2.6, 1.8, -0.4, 3.4, -3.4][i], a = hasard(-0.13, 0.13);
  montre(k, t, DEC + 0.75); son(t, 'papier', 0.9); son(t, 'bip', 0.35 + i * 0.03);
  tl.fromTo(k.position, { x: 0, y: -1.2, z: 0.6 }, { x: hasard(-1.1, 1.1), y: y - 1.6, z: 2.4 + i * 0.52, duration: 0.5, ease: 'back.out(1.5)' }, t)
    .fromTo(k.scale, { x: 0.2, y: 0.2, z: 0.2 }, { x: 1, y: 1, z: 1, duration: 0.42, ease: 'back.out(1.4)' }, t)
    .fromTo(k.rotation, { x: -0.9, y: hasard(-0.5, 0.5), z: a * 3 }, { x: 0, y: 0.05, z: a, duration: 0.55 }, t);
  tl.set(tremble, { v: 0.9 }, t).to(tremble, { v: 0, duration: 0.25 }, t + 0.02);
  // le décroché souffle le tas
  const ang = hasard(0, 6.28);
  tl.to(k.position, { x: Math.cos(ang) * 19, y: Math.sin(ang) * 24, z: `+=${hasard(4, 16)}`, duration: 0.7, ease: 'power2.out' }, DEC)
    .to(k.rotation, { x: hasard(-5, 5), y: hasard(-5, 5), z: hasard(-4, 4), duration: 0.7, ease: 'power1.out' }, DEC);
  return k;
});
const p1 = derriere('Personne', 9.6, 9.5, -3, '#ffffff', 2.85, DEC), p2 = derriere('ne décroche.', 12.6, 6.9, -3, '#ffffff', 2.85, DEC);
tl.from(p1.position, { z: -40, duration: 0.6, ease: 'expo.out' }, 2.85).from(p2.position, { z: -40, duration: 0.6, ease: 'expo.out' }, 2.95);

// 3. Une seconde de rien, puis elle décroche.
teinte('#8d6bff', '#5a2df0', DEC, 0.22);
son(DEC, 'boum', 1.1); son(DEC, 'cloche', 0.5); son(DEC - 0.3, 'souffle', 0.7);
tl.to(tel.rotation, { y: Math.PI * 2 + 0.36, x: 0.04, z: -0.05, duration: 1.15, ease: 'power3.out' }, DEC - 0.05)
  .fromTo(tel.scale, { x: 0.93, y: 0.93, z: 0.93 }, { x: 1, y: 1, z: 1, duration: 0.8, ease: 'back.out(2.4)', immediateRender: false }, DEC);
va(tel.scale, { x: 0.93, y: 0.93, z: 0.93 }, DEC - 0.35, 0.35);
va(tel.position, { y: -2.4 }, DEC, 0.9);
tl.to(cam.position, { x: 0, y: 0.5, z: 45, duration: 1, ease: 'power3.out' }, DEC);
va(tour, { y: 5.2 }, DEC, 2.4, 'power2.out');
const d1 = derriere('Elle', 9.2, 9.3, -4, '#ffffff', DEC + 0.02, DEC + 6.2 * T), d2 = derriere('décroche.', 15.2, 6.2, -4, '#ffffff', DEC + 0.02, DEC + 6.2 * T);
for (const [d, dt] of [[d1, 0.04], [d2, 0.12]]) { tl.from(d.position, { z: -40, duration: 0.6, ease: 'expo.out' }, DEC + dt); va(d.position, { y: 19 }, DEC + 2.9 * T, 0.6, 'power3.inOut'); }

const D4 = DEC + 11 * T; // l'agenda
anneauVoix(DEC + 0.12, D4 - 0.05);

// 4. La conversation sort de l'écran.
va(tel.rotation, { y: Math.PI * 2 - 0.5, x: -0.05, z: 0.08 }, DEC + 2.9 * T, 4.4, 'sine.inOut');
va(cam.position, { x: -3.2, y: 1.4, z: 42 }, DEC + 2.9 * T, 4.4, 'sine.inOut');
const dit = [ // vu du téléphone de la cliente : la réceptionniste à gauche, elle à droite
  ['Salon Lina, bonjour. Je suis', 'la réceptionniste IA.', 1, 8.7],
  ['Une coupe jeudi,', 'c’est possible ?', 0, 5.7],
  ['Jeudi à 14 h 30 ?', null, 1, 5.7],
  ['Parfait, merci !', null, 0, 5.1],
];
const TD = [3, 5.2, 7.2, 8.8].map((b) => DEC + b * T);
dit.forEach(([a, b, elle, l], i) => { bulle([a, b], elle, l, [4.6, 1.5, -1.2, -3.3][i], TD[i], D4 - 0.05, i); if (i < 3) son(TD[i] + 0.12, 'voix', elle ? 0.42 : 0.3); });

// 5. Le téléphone se couche, la semaine sort de l'écran, le rendez-vous tombe dedans.
teinte('#ffffff', '#e4defc', D4 + 0.25, 0.6);
son(D4, 'souffle', 0.9);
va(tel.rotation, { x: -0.86, y: Math.PI * 2, z: 0.4 }, D4 + 0.1, 1.1, 'power3.inOut');
va(tel.position, { x: -0.3, y: -1.5, z: 0 }, D4 + 0.1, 1.1, 'power3.inOut');
va(cam.position, { x: -1, y: 1, z: 45 }, D4 + 0.1, 1.1, 'power3.inOut');
const cases = [], TC = D4 + 0.62, TR = D4 + 4 * T; // les événements montent, le rendez-vous tombe
const teintes = [['#CFE6FF', '#1677E0'], ['#D3F3DB', '#1F9D43'], ['#FFE6C7', '#D97A00'], ['#FAD6E6', '#D02E72']];
const evenement = (c, debut, dureeH, titre, fondE, encreE, relief = 0.34) => {
  const l = (COLONNE - 5) * PT, h = (dureeH * HEURE - 4) * PT;
  const m = new THREE.Mesh(new RoundedBoxGeometry(l, h, relief, 5, Math.min(0.09, relief / 3)), new THREE.MeshPhysicalMaterial({ color: fondE, roughness: 0.4, envMapIntensity: 0.05 }));
  m.castShadow = m.receiveShadow = true; m.visible = false;
  m.position.set((MARGE + (c + 0.5) * COLONNE - 196.5) * PT, (426 - HEURE0 - (debut - 9 + dureeH / 2) * HEURE) * PT, 0);
  const lx = Math.round(l * 220), hx = Math.round(h * 220), e = 220 * PT;
  const f = new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: toile(lx, hx, (x) => { x.scale(e, e); pave(x, 4, 5, 3, hx / e - 10, 1.5, encreE); titre.forEach((s, i) => ios(x, s, 12, 18 + i * 15, 12.5, { c: encreE, g: 600, ls: -0.3 })); }) }));
  f.position.z = relief / 2 + 0.006; m.add(f); tel.add(m); return m;
};
[[0, 9.5, 1, ['Karim']], [0, 13, 2, ['Couleur', 'Sofia']], [1, 10.5, 1.5, ['Coupe', 'Léa']], [1, 15, 1, ['Barbe']], [2, 9, 1.5, ['Mèches', 'Nora']], [2, 12, 1, ['Coupe']], [2, 16, 1.5, ['Couleur', 'Inès']], [3, 9.5, 1.5, ['Coupe', 'Hugo']], [3, 12, 1, ['Barbe']], [3, 16.5, 1, ['Coupe']], [4, 11, 1, ['Coupe']], [4, 13.5, 2, ['Mèches', 'Julie']]].forEach(([c, d, du, nom], i) => {
  const m = evenement(c, d, du, nom, ...teintes[(i * 3 + c) % 4]); m.c = c; m.l = (d - 9) * 0.8; m.d = Math.hypot(c - 3, d + du / 2 - 15); m.h = { v: -0.1 }; cases.push(m);
  const t = TC + (m.c + m.l) * 0.05; tl.set(m, { visible: true }, t).to(m.h, { v: 0.5, duration: 0.7, ease: 'back.out(2.6)' }, t);
});
for (let i = 0; i < 6; i++) son(TC + i * 0.09, 'pop', 0.3);
const rdv = evenement(3, 14.5, 1, ['14:30', 'Coupe'], '#7349FE', '#ffffff', 0.6);
const FIN = TR + 4 * T;
montre(rdv, TR - 0.5, FIN + 0.3);
tl.fromTo(rdv.position, { z: 16 }, { z: 0.72, duration: 0.5, ease: 'power3.in' }, TR - 0.5)
  .fromTo(rdv.rotation, { x: 1.4, z: 2.2 }, { x: 0, z: 0, duration: 0.5, ease: 'power1.in' }, TR - 0.5)
  .fromTo(rdv.scale, { x: 1.3, y: 1.3, z: 0.5 }, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'elastic.out(1,0.45)', immediateRender: false }, TR);
son(TR, 'boum', 1); son(TR + 0.02, 'pop', 0.6);
va(cam.position, { x: 3, y: -1, z: 40 }, TR, 2.6, 'sine.out');
const pris = notification('Rendez-vous pris', 'Coupe, jeudi à 14 h 30', 'maintenant', APPS.qwillio, 9);
montre(pris, TR + 0.35, FIN + 0.5); son(TR + 0.38, 'pop', 0.9);
tl.fromTo(pris.position, { x: 1.6, y: -1.4, z: 4 }, { x: 0, y: 6.9, z: 4, duration: 0.7, ease: 'back.out(1.4)' }, TR + 0.35)
  .fromTo(pris.scale, { x: 0.1, y: 0.1, z: 0.1 }, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'back.out(1.5)' }, TR + 0.35)
  .fromTo(pris.rotation, { x: -1, y: 0.8, z: 0.3 }, { x: 0, y: 0.08, z: -0.03, duration: 0.9 }, TR + 0.35);
va(pris.position, { y: 17, z: 12 }, FIN - 0.05, 0.5, 'power3.in');

// 6. Un tour complet, et l'écran verrouillé revient : Qwillio a tout noté.
for (const m of cases) { va(m.h, { v: -0.1 }, FIN - 0.1 + (m.c + m.l) * 0.015, 0.4, 'power3.in'); tl.set(m, { visible: false }, FIN + 0.35); }
va(rdv.position, { z: -0.15 }, FIN - 0.1, 0.35, 'power3.in');
ecranA(0, 'sonne'); ecranA(TM[0], 'verrou', { heure: (t) => heures[TM.filter((a) => a <= t).length - 1] }); ecranA(DEC, 'appel'); ecranA(D4 + 0.6, 'agenda');
parImage.push((t) => {
  const dt = t - TR;
  for (const m of cases) { // la chute fait une vague dans la semaine
    const r = m.d, v = dt > r * 0.07 && dt < 2 ? -Math.sin((dt - r * 0.07) * 13) * 0.4 * Math.exp(-(dt - r * 0.07) * 4) / (1 + r * 0.35) : 0;
    m.position.z = m.h.v + v;
  }
});
finale(FIN, { heure: '13:24', notifs: [['Rendez-vous pris', 'Coupe, jeudi à 14 h 30'], ['Appel terminé', 'Résumé et transcription prêts']] });
publier({ couverture: DEC + 1.1, musique: DEC });
