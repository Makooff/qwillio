/* 23:14. Le soleil se couche derrière le téléphone, il a mal, elle répond, le jour se lève. */
import { THREE, cam, scene, tel, tour, va, montre, toile, pave, ios, carte, derriere, texte3D, claque3D, dresse3D, envole3D, tremble, teinte, sonneries, revient, sen_va, tombe, camera, rendezVous, anneauVoix, bulle, avis, ecranA, decroche, finale, publier } from '../studio.js';

const astre = new THREE.Mesh(new THREE.SphereGeometry(4.6, 64, 48), new THREE.MeshBasicMaterial({ color: '#ffe0a3', toneMapped: false })); scene.add(astre);
const m = { v: 18 * 60 }, hh = (v) => `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
ecranA(0, 'verrou', { heure: () => hh(m.v) }); teinte('#ffb465', '#f0675a', 0, 0.01); teinte('#7a49c9', '#3a1f86', 0.3, 1, 'none'); teinte('#1a1440', '#05040c', 1.3, 1, 'none');
tl.set(tel.position, { y: -3.2 }, 0).fromTo(tel.rotation, { x: -0.06, y: -0.6, z: 0.05 }, { x: 0, y: 0.35, z: -0.03, duration: 3.9, ease: 'sine.inOut' }, 0);
tl.fromTo(cam.position, { x: 4, y: 2, z: 36 }, { x: -2, y: 0.5, z: 46, duration: 3.9, ease: 'sine.inOut' }, 0);
tl.fromTo(astre.position, { x: 2.6, y: 6, z: -8 }, { x: 3, y: -20, z: -8, duration: 2, ease: 'power1.in' }, 0); tl.to(m, { v: 23 * 60 + 14, duration: 2.2, ease: 'power2.out' }, 0.1);
for (let i = 0; i < 14; i++) son(0.1 + 2 * (1 - (1 - i / 14) ** 0.6), 'tic', 0.6); son(2.3, 'boum', 0.6);
const v = dresse3D(texte3D('Vous', { y: 9.3, z: -2, max: 2.7 }), 2.3, 4.1), w = dresse3D(texte3D('dormez.', { y: 6.4, z: -2, max: 3.6 }), 2.45, 4.1);
// La douleur bat.
const t1 = 4.1, B = 0.64, t2 = t1 + 4 * B; sen_va(t1 - 0.45); son(t1, 'coupe'); teinte('#ff5a4e', '#a3121c', t1, 0.12); camera(t1 - 0.1, 0, 0, 44, 0.5);
claque3D(texte3D('Lui, il a', { y: 6.8, max: 2.8 }), t1, t2, { v: 0.2 }); claque3D(texte3D('aux dents.', { y: -6.4, max: 2.6 }), t1, t2, { v: 0 });
const mal = claque3D(texte3D('mal', { y: 0.2, max: 9.5, larg: 12, ep: 0.4 }), t1, t2, { v: 0.6 });
for (let i = 0; i < 4; i++) { const t = t1 + i * B; son(t, 'coeur', 1); tl.fromTo(mal.scale, { x: 1.16, y: 1.16, z: 2.6 }, { x: 1, y: 1, z: 1, duration: 0.55, ease: 'power2.out', immediateRender: false }, t); tl.fromTo(mal.rotation, { y: i % 2 ? 0.3 : -0.3 }, { y: 0, duration: 0.6, immediateRender: false }, t); }
// Elle répond.
const DEC = t2 + 1.75; ecranA(t1, 'sonne', { nom: 'Numéro inconnu', heure: '23:14' }); teinte('#1a1440', '#05040c', t2, 0.15); revient(t2, { d: 0.6 }); sonneries(t2 + 0.5);
const n1 = claque3D(texte3D('23:14', { y: 7.6, z: -2, max: 4.6 }), t2 + 0.1, DEC, { v: 0.4 });
decroche(DEC, { a: '#6a48e8', b: '#1d1060', nom: 'Cabinet dentaire' }); const J = DEC + 11 * T; anneauVoix(DEC + 0.12, J - 0.1);
const e1 = claque3D(texte3D('Elle', { y: 9.7, z: -2.5, max: 3 }), DEC, DEC + 5 * T, { v: 0.4 }), e2 = claque3D(texte3D('décroche.', { y: 6.7, z: -2.5, larg: 12.4, max: 4 }), DEC + 0.08, DEC + 5 * T, { v: 0.4 });
for (const g of [e1, e2]) va(g.position, { y: '+=10' }, DEC + 2.7 * T, 0.6, 'power3.in');
va(tel.rotation, { y: Math.PI * 2 - 0.45, z: 0.07 }, DEC + 2.7 * T, 4, 'sine.inOut'); camera(DEC + 2.7 * T, -3, 1.2, 42, 4, 'sine.inOut');
bulle(['Cabinet dentaire, bonsoir.', 'Je suis la réceptionniste IA.'], 1, 9.6, 4.9, DEC + 3 * T, J - 0.05); son(DEC + 3.1 * T, 'voix', 0.4);
bulle(['J’ai très mal aux dents.', null], 0, 8, 2.2, DEC + 5.2 * T, J - 0.05, 1); bulle(['Demain à 8 h 30,', 'ça vous va ?'], 1, 5.9, -0.5, DEC + 6.9 * T, J - 0.05, 2); bulle(['Oui, merci !', null], 0, 4.4, -3.1, DEC + 8.8 * T, J - 0.05, 3);
// Le jour se lève.
const FIN = J + 5.6 * T; teinte('#ffd58a', '#f08a5d', J, 0.9); son(J, 'souffle', 1); ecranA(J + 0.35, 'verrou', { heure: '7:00', date: 'mercredi 13 janvier', notifs: [avis(J + 1.1, 'Rendez-vous pris', 'Rage de dents, 8 h 30')] }); son(J + 1.1, 'pop', 0.7);
va(tel.rotation, { x: -0.02, y: Math.PI * 4 - 0.35, z: 0.03 }, J, 1.1, 'power3.inOut'); camera(J, 0, 0.4, 45, 1.1, 'power3.inOut'); va(tel.rotation, { y: Math.PI * 4 + 0.2 }, J + 1.1, 2.4, 'sine.inOut'); va(tel.position, { y: -3.4 }, J, 1, 'power3.inOut');
tl.set(astre.position, { x: -2.6, y: -18 }, J - 0.5); va(astre.position, { y: 6.2 }, J + 0.1, 1.5, 'power3.out');
dresse3D(texte3D('Bien', { y: 9.4, z: -1.5, max: 2.8, c: '#3b1238' }), J + 0.7, FIN + 0.45); dresse3D(texte3D('dormi ?', { y: 6.5, z: -1.5, max: 3.6, c: '#3b1238' }), J + 0.85, FIN + 0.45); son(J + 0.8, 'coup', 0.7);
tl.set(astre, { visible: false }, FIN + 0.5); va(astre.position, { y: 24 }, FIN - 0.1, 0.6, 'power2.in');
finale(FIN, { heure: '7:00', date: 'mercredi 13 janvier', tours: Math.PI * 6, notifs: [['Rendez-vous pris', 'Rage de dents, 8 h 30'], ['Appel de 23:14', 'Résumé et transcription prêts']] });
publier({ couverture: t1 + 0.5, musique: DEC });
