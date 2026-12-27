/* Le faire-part. Six sonneries, puis l'annonce encadrée de noir, posée comme un vrai carton. */
import { THREE, cam, scene, tel, tour, va, montre, toile, pave, ios, carte, derriere, texte3D, claque3D, dresse3D, envole3D, tremble, teinte, sonneries, revient, sen_va, tombe, camera, rendezVous, anneauVoix, bulle, avis, ecranA, decroche, finale, publier } from '../studio.js';

const pas = 1.7 * T, S = 0.35; ecranA(0, 'sonne', { nom: 'Nouveau client', heure: '12:47' });
teinte('#CD6BFB', '#7349FE', 0, 0.01); tombe(0, { y: -3 }); tl.from(cam.position, { z: 50, duration: 6 * pas, ease: 'none' }, 0);
const noirs = [['#b45cf0', '#6a3ff0'], ['#8a48c8', '#4c2bb0'], ['#6a3a9c', '#33207a'], ['#472a6c', '#1f1548'], ['#2c1c46', '#120c28'], ['#17101f', '#06050a']];
['Une.', 'Deux.', 'Trois.', 'Quatre.', 'Cinq.', 'Six.'].forEach((m, i) => {
  const t = S + i * pas, g = claque3D(texte3D(m, { y: 8, z: -1, max: 5.2, larg: 11, ep: 0.35 }), t, t + pas - 0.02, { v: 0.3 + i * 0.12 });
  sonneries(t, 1); teinte(...noirs[i], t, 0.3); va(g.rotation, { y: i % 2 ? 0.25 : -0.25 }, t, pas, 'none');
  va(tel.rotation, { y: i % 2 ? 0.34 : -0.34, z: i % 2 ? -0.05 : 0.05 }, t, pas, 'sine.inOut'); va(tel.position, { y: -3 - i * 0.18 }, t, pas, 'sine.out');
});
// Le silence. Le téléphone s'éteint et tombe, le carton arrive.
const t0 = S + 6 * pas; son(t0, 'coupe'); ecranA(t0, 'verrou', { heure: '12:48', notifs: [avis(t0, 'Nouveau client', 'Appel manqué', 'telephone')] });
sen_va(t0 + 0.55); teinte('#2b2733', '#050407', t0, 0.6); camera(t0 + 0.4, 0, 0, 46, 1);
const l = 11.2, h = 14.6, texte = (x, m, y, s, g = 400) => { x.font = `${g} ${s}px Outfit`; x.letterSpacing = `${-0.03 * s}px`; x.fillStyle = '#0A0A0A'; x.textAlign = 'center'; x.fillText(m, l * 55, y); };
const fp = carte(l, h, (x) => {
  x.strokeStyle = '#0A0A0A'; x.lineWidth = 26; x.strokeRect(58, 58, l * 110 - 116, h * 110 - 116); x.lineWidth = 3; x.strokeRect(92, 92, l * 110 - 184, h * 110 - 184);
  texte(x, 'Nous avons la tristesse', 330, 66); texte(x, 'de vous annoncer la perte de', 412, 66);
  texte(x, 'votre client', 620, 168, 500); texte(x, 'de 12 h 47,', 795, 168, 500); texte(x, 'parti chez votre concurrent.', 945, 70);
  x.fillStyle = '#0A0A0A'; x.fillRect(l * 55 - 60, 1080, 120, 5); texte(x, 'Ni fleurs, ni message.', 1250, 92, 500);
}, { fond: '#fdfcfc', r: 0.08, ep: 0.16 });
const t1 = t0 + 0.85, t2 = t1 + 5.4; montre(fp, t1, t2 + 0.65); son(t1 + 0.1, 'souffle', 0.5); son(t1 + 0.75, 'cloche', 1); son(t1 + 3.2, 'cloche', 0.7);
tl.fromTo(fp.position, { x: 0, y: 17, z: 12 }, { x: 0, y: 0, z: 0, duration: 1.1, ease: 'power3.out' }, t1).fromTo(fp.rotation, { x: -1.5, y: Math.PI, z: 0.7 }, { x: -0.08, y: -0.3, z: 0.03, duration: 1.35, ease: 'power3.out' }, t1);
va(fp.rotation, { x: 0.03, y: 0.2, z: -0.02 }, t1 + 1.3, 4, 'sine.inOut'); camera(t1 + 1, 0, 0, 40, 4.4, 'sine.inOut');
// Le client de 12 h 48.
teinte('#241a4a', '#07060b', t2, 0.4); va(fp.position, { y: 24, z: 10 }, t2, 0.6, 'power3.in'); va(fp.rotation, { x: 1.6, z: -0.8 }, t2, 0.6, 'power2.in');
ecranA(t2, 'sonne', { nom: 'Client de 12 h 48', heure: '12:48' }); camera(t2, 0, 0, 46, 0.8); revient(t2 + 0.2);
const u = claque3D(texte3D('Une', { y: 9.7, z: -2, max: 3 }), t2 + 0.6, t2 + 2.3, { v: 0.5 }), v = claque3D(texte3D('sonnerie.', { y: 6.4, z: -2, max: 3.4 }), t2 + 0.7, t2 + 2.3, { v: 0.2 }); sonneries(t2 + 1);
const DEC = t2 + 2.3, FIN = DEC + 7.5 * T; decroche(DEC); anneauVoix(DEC + 0.12, FIN - 0.4);
claque3D(texte3D('Elle', { y: 9.7, z: -2.5, max: 3 }), DEC, FIN, { v: 0.4 }); claque3D(texte3D('décroche.', { y: 6.7, z: -2.5, larg: 12.4, max: 4 }), DEC + 0.08, FIN, { v: 0.4 });
va(tel.rotation, { y: Math.PI * 2 - 0.35 }, DEC + 1.2, 2.8, 'sine.inOut'); camera(DEC + 1.1, -2, 0.8, 43, 2.8, 'sine.inOut');
rendezVous(DEC + 3.5 * T, FIN, 'Jeudi à 14 h 30', 1.6);
finale(FIN, { heure: '12:49', notifs: [['Rendez-vous pris', 'Jeudi à 14 h 30'], ['Appel terminé', 'Résumé et transcription prêts']] });
publier({ couverture: t1 + 2.2, musique: DEC });
