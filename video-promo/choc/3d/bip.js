/* Bip. Le même commerce vu par ceux qui l'appellent : la messagerie, le bip, on raccroche.
   Le bip s'étire en ligne plate, puis quelqu'un répond et la ligne se remet à vivre. */
import { THREE, cam, scene, tel, tour, va, montre, toile, pave, ios, carte, derriere, texte3D, claque3D, dresse3D, envole3D, tremble, teinte, sonneries, revient, sen_va, tombe, camera, rendezVous, anneauVoix, bulle, avis, ecranA, decroche, finale, publier } from '../studio.js';

const O = { nom: 'Votre commerce', sansLogo: 'VC', heure: '12:47' }; ecranA(0, 'appel', { ...O, debut: -1 });
teinte('#ffffff', '#e4defc', 0, 0.01); tombe(0, { y: -2.6 }); va(tel.rotation, { y: 0.3 }, 1, 1.9, 'sine.inOut'); va(tour, { y: 1.5 }, 0, 4, 'none');
const M = 3.05; bulle(['Vous êtes bien sur la', 'messagerie de votre commerce.'], 1, 10.2, 5.4, 0.55, M - 0.2); bulle(['Laissez un message', 'après le bip.'], 1, 6.8, 1.9, 1.65, M - 0.2, 1);
const bip = (t, d) => { teinte('#ff5a4e', '#c2141f', t, 0.03); son(t, d > 0.5 ? 'bip' : 'bipcourt', 1); const g = claque3D(texte3D('Bip.', { y: 0.4, z: 5, larg: 9.8, max: 7, ep: 0.4 }), t, t + d, { v: 0, pas: 0.008 }); tl.set(tremble, { v: 0.7 }, t).to(tremble, { v: 0, duration: 0.2 }, t + d * 0.6); return g; };
let sens = 1;
const parti = (t, d, m) => { teinte('#ffffff', '#e4defc', t, 0.03); son(t, 'clic', 1); ecranA(t, 'appel', { ...O, fini: true }); ecranA(t + d, 'appel', { ...O, depuis: 8 });
  claque3D(texte3D(m, { y: 7.6, z: 0, larg: 11.4, max: 3.4, c: '#1a1433' }), t, t + d, { v: 0.3, pas: 0.01 }); sens = -sens; va(tel.rotation, { y: 0.4 * sens, z: 0.06 * sens }, t, Math.min(d, 0.6), 'power2.out'); };
let t = M; for (const [m, b, d] of [['Il a raccroché.', 0.75, 1.3], ['Elle aussi.', 0.4, 0.95], ['Lui aussi.', 0.3, 0.7], ['Eux.', 0.2, 0.36], ['Elles.', 0.2, 0.36], ['Tous.', 0.2, 0.5]]) { bip(t, b); t += b; parti(t, d, m); t += d; }
// La ligne plate.
const t1 = t, DEC = t1 + 1.9, g = bip(t1, 1.9); son(t1, 'plat', 1); sen_va(t1 + 0.1);
va(g.scale, { y: 0.02, x: 6 }, t1 + 0.15, 0.6, 'power4.in'); va(g.position, { y: -0.2 }, t1 + 0.15, 0.6); tl.set(g, { visible: false }, t1 + 0.76);
const fil = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.25, clearcoat: 1, envMapIntensity: 0.12 })); fil.castShadow = true; fil.frustumCulled = false; fil.visible = false; scene.add(fil);
const FIN = DEC + 9 * T, vie = { v: 0, y: 0.2, z: 5 }; montre(fil, t1 + 0.6, FIN + 0.4);
va(vie, { v: 1 }, DEC, 0.5, 'back.out(2)'); va(vie, { y: 0.4, z: 5.2 }, DEC, 0.9); va(vie, { v: 0, y: -14 }, FIN - 0.05, 0.45, 'power3.in');
parImage.push((x) => { // une corde qui vibre au rythme de la voix
  if (x < t1 + 0.55 || x > FIN + 0.45) return;
  const n = Math.min(1, (x - t1 - 0.55) / 0.25), pts = []; for (let i = 0; i <= 120; i++) { const u = (i / 60 - 1) * n, e = Math.exp(-u * u * 4.2); pts.push(new THREE.Vector3(u * 11, vie.y + vie.v * e * 2.5 * (Math.sin(u * 11 + x * 13) * 0.6 + Math.sin(u * 25 - x * 9) * 0.4) * (0.55 + 0.45 * Math.sin(x * 7)), vie.z + vie.v * e * Math.sin(u * 9 + x * 6) * 0.8)); }
  fil.geometry.dispose(); fil.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, 0.13, 12);
});
son(DEC, 'coupe'); ecranA(DEC - 0.6, 'appel', { nom: 'Votre commerce' }); revient(DEC - 0.45, { y: -2.4, d: 0.5 }); decroche(DEC, { nom: 'Votre commerce' }); son(DEC + 0.2, 'voix', 1);
claque3D(texte3D('Elle', { y: 9.7, z: -2.5, max: 3 }), DEC, FIN, { v: 0.4 }); claque3D(texte3D('répond.', { y: 6.7, z: -2.5, larg: 12, max: 4 }), DEC + 0.08, FIN, { v: 0.4 });
va(tel.rotation, { y: Math.PI * 2 - 0.35 }, DEC + 1.2, 3.4, 'sine.inOut'); camera(DEC + 1.1, -2, 0.8, 43, 3.4, 'sine.inOut');
bulle(['Bonjour, je suis Marie,', 'la réceptionniste IA.'], 1, 8.3, -3.6, DEC + 3 * T, FIN - 0.1); son(DEC + 3.1 * T, 'voix', 0.5);
bulle(['Enfin quelqu’un !', null], 0, 6, -6.2, DEC + 5.6 * T, FIN - 0.1, 1);
finale(FIN, { heure: '12:49', notifs: [['Rendez-vous pris', 'Jeudi à 14 h 30'], ['Appel terminé', 'Résumé et transcription prêts']] });
publier({ couverture: M + 0.4, musique: DEC });
