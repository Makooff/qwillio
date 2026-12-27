/* « Appel manqué » : le produit en 3D. Un téléphone sonne dans le vide, les appels
   manqués s'empilent hors de l'écran, Qwillio décroche, l'agenda se remplit.
   Une seule scène three.js, une seule caméra, aucune coupe. */
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

await Promise.all([400, 500, 600].map((g) => document.fonts.load(`${g} 40px Outfit`)));
const image = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
const logo = await image('../../frontend/public/qwillio-logo-512.svg');

const rendu = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
rendu.setSize(W, H); rendu.setPixelRatio(+(Q.get('ppp') || 1));
rendu.toneMapping = THREE.NeutralToneMapping;
rendu.shadowMap.enabled = true; rendu.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('toile').appendChild(rendu.domElement);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(28, W / H, 1, 200);
const vise = new THREE.Vector3(0, 0, 0);
cam.position.set(0, 0, 46);

/* ------------------------------------------------------------ la lumière */
let studio; const tour = { y: 0 }, brillants = [];
{ // un studio : des boîtes à lumière, que les bords en métal reflètent
  const s = new THREE.Scene(), boite = (l, h, x, y, z, c, f) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(f), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  s.background = new THREE.Color('#15131f');
  boite(3, 16, -9, 2, 5, '#ffffff', 14); boite(2, 16, 10, 0, 2, '#b9a8ff', 14);
  boite(14, 3, 0, 11, 3, '#ffffff', 9); boite(6, 6, 0, 3, 14, '#ffffff', 1.4);
  boite(10, 3, 0, -11, 0, '#cd6bfb', 6); boite(3, 12, -6, 0, -10, '#ffffff', 6); boite(3, 12, 7, 0, -10, '#7349fe', 9);
  studio = new THREE.PMREMGenerator(rendu).fromScene(s, 0.02).texture;
}
const soleil = new THREE.DirectionalLight('#ffffff', 2.3);
scene.add(new THREE.AmbientLight('#ffffff', 1.6));
soleil.position.set(-9, 16, 22); soleil.castShadow = true;
soleil.shadow.mapSize.set(2048, 2048); soleil.shadow.radius = 9; soleil.shadow.bias = -0.0006;
Object.assign(soleil.shadow.camera, { left: -14, right: 14, top: 16, bottom: -16, near: 1, far: 70 });
scene.add(soleil);

/* ------------------------------------------------------------- les outils */
const arrondi = (l, h, r) => {
  const s = new THREE.Shape(), x = -l / 2, y = -h / 2;
  s.moveTo(x + r, y).lineTo(x + l - r, y).absarc(x + l - r, y + r, r, -Math.PI / 2, 0).lineTo(x + l, y + h - r).absarc(x + l - r, y + h - r, r, 0, Math.PI / 2)
    .lineTo(x + r, y + h).absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI).lineTo(x, y + r).absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
};
const plaque = (l, h, r) => { // une forme arrondie dont l'image couvre toute la surface
  const g = new THREE.ShapeGeometry(arrondi(l, h, r), 24), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / l + 0.5, p.getY(i) / h + 0.5);
  return g;
};
const toile = (l, h, dessine) => {
  const c = document.createElement('canvas'); c.width = l; c.height = h;
  const x = c.getContext('2d'), t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.redessine = (...a) => { x.clearRect(0, 0, l, h); dessine(x, ...a); t.needsUpdate = true; };
  t.redessine(); return t;
};
const ecrit = (x, txt, px, py, taille, { c = '#fff', g = 500, a = 'left', ls = -0.02 } = {}) => {
  x.font = `${g} ${taille}px Outfit`; x.letterSpacing = `${ls * taille}px`; x.fillStyle = c; x.textAlign = a; x.textBaseline = 'alphabetic'; x.fillText(txt, px, py);
};
const pave = (x, px, py, l, h, r, c) => { x.fillStyle = c; x.beginPath(); x.roundRect(px, py, l, h, r); x.fill(); };
const combine = (x, cx, cy, e, tourne = 0) => {
  x.save(); x.translate(cx, cy); x.rotate(tourne); x.scale(e / 24, e / 24); x.translate(-12, -12); x.fillStyle = '#fff';
  x.fill(new Path2D('M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.4 0 .7-.2 1z')); x.restore();
};
/** Une carte épaisse avec une image devant. Elle porte et reçoit une ombre. */
function carte(l, h, dessine, { fond = '#ffffff', ep = 0.22, r = 0.55, px = 110 } = {}) {
  const g = new THREE.Group();
  const corps = new THREE.Mesh(new THREE.ExtrudeGeometry(arrondi(l - 0.08, h - 0.08, r), { depth: ep, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 4, curveSegments: 20 }),
    new THREE.MeshPhysicalMaterial({ color: fond, roughness: 0.35, envMapIntensity: 0.03 }));
  corps.position.z = -ep; corps.castShadow = corps.receiveShadow = true;
  const t = toile(Math.round(l * px), Math.round(h * px), dessine);
  const face = new THREE.Mesh(plaque(l - 0.1, h - 0.1, r), new THREE.MeshPhysicalMaterial({ map: t, transparent: true, roughness: 0.8, envMapIntensity: 0.02 }));
  face.position.z = 0.05; face.receiveShadow = true;
  g.add(corps, face); g.visible = false; scene.add(g); return g;
}
const montre = (o, t0, t1) => { tl.set(o, { visible: true }, t0); if (t1) tl.set(o, { visible: false }, t1); };
const va = (o, v, t, d = 0.6, ease = 'doux') => tl.to(o, { ...v, duration: d, ease }, t);

/* ----------------------------------------------------------- le téléphone */
const tel = new THREE.Group(); scene.add(tel);
const L = 7.2, HT = 15, EP = 0.72;
const metal = new THREE.MeshPhysicalMaterial({ color: '#a7a2b8', metalness: 1, roughness: 0.2, envMapIntensity: 1.15 });
const chassis = new THREE.Mesh(new THREE.ExtrudeGeometry(arrondi(L - 0.24, HT - 0.24, 1.08), { depth: EP - 0.24, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 10, curveSegments: 40 }), metal);
chassis.position.z = -EP / 2 + 0.12; chassis.castShadow = true; tel.add(chassis);
const verre = new THREE.Mesh(plaque(L - 0.16, HT - 0.16, 1.12), new THREE.MeshPhysicalMaterial({ color: '#050507', roughness: 0.12, envMapIntensity: 0.3 }));
verre.position.z = EP / 2 + 0.004; verre.receiveShadow = true; tel.add(verre);
const EL = 900, EH = Math.round(900 * (HT - 0.5) / (L - 0.5));
let vu = { mode: 'sonne', t: 0, n: 0 };
const ecran = toile(EL, EH, (x) => dessineEcran(x));
const dalle = new THREE.Mesh(plaque(L - 0.5, HT - 0.5, 0.95), new THREE.MeshBasicMaterial({ map: ecran, toneMapped: false }));
dalle.position.z = EP / 2 + 0.012; tel.add(dalle);
const reflet = new THREE.Mesh(plaque(L - 0.16, HT - 0.16, 1.12), new THREE.MeshPhysicalMaterial({ color: '#000', roughness: 0.1, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, envMapIntensity: 0.08, depthWrite: false }));
reflet.position.z = EP / 2 + 0.02; tel.add(reflet);
const dos = new THREE.Mesh(plaque(L - 0.2, HT - 0.2, 1.1), new THREE.MeshPhysicalMaterial({ color: '#f4f2fa', roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.16 }));
dos.rotation.y = Math.PI; dos.position.z = -EP / 2 - 0.004; dos.receiveShadow = true; tel.add(dos);
const marque = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: toile(800, 800, (x) => { x.drawImage(logo, 0, 0, 800, 800); }) }));
marque.rotation.y = Math.PI; marque.position.set(0, -0.6, -EP / 2 - 0.02); tel.add(marque);
{ // l'optique et les boutons
  const bloc = new THREE.Mesh(new RoundedBoxGeometry(3.3, 3.5, 0.34, 8, 0.16), new THREE.MeshPhysicalMaterial({ color: '#e9e6f3', roughness: 0.3, clearcoat: 1, envMapIntensity: 0.2 }));
  bloc.position.set(1.55, 5.3, -EP / 2 - 0.1); bloc.castShadow = true; tel.add(bloc);
  for (const [a, b] of [[2.3, 6.1], [2.3, 4.5], [0.85, 5.3]]) {
    const bague = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.24, 48), metal), oeil = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.26, 48), new THREE.MeshPhysicalMaterial({ color: '#07060d', roughness: 0.04, clearcoat: 1, envMapIntensity: 1 }));
    for (const m of [bague, oeil]) { m.rotation.x = Math.PI / 2; m.position.set(a, b, -EP / 2 - 0.34); tel.add(m); } oeil.position.z -= 0.02;
  }
  for (const [cx, cy, h] of [[L / 2, 2.6, 1.9], [-L / 2, 3.6, 1.1], [-L / 2, 2.1, 1.1], [-L / 2, 5, 0.6]]) { const b = new THREE.Mesh(new RoundedBoxGeometry(0.14, h, 0.26, 4, 0.06), metal); b.position.set(cx, cy, 0); tel.add(b); }
}

const parle = (t, i) => Math.abs(Math.sin(t * 9 + i * 0.7) * 0.55 + Math.sin(t * 15.3 - i * 1.1) * 0.35 + Math.sin(t * 5.1 + i * 0.27) * 0.3);
function dessineEcran(x) {
  const { mode, t, n } = vu, m = EL / 2, g = x.createLinearGradient(0, 0, 0, EH);
  const couleurs = { sonne: ['#2a1e55', '#0d0b16'], manque: ['#4a1218', '#0d0709'], qwillio: ['#17103a', '#07060d'], agenda: ['#cfc5f5', '#bdb0f0'] }[mode];
  g.addColorStop(0, couleurs[0]); g.addColorStop(1, couleurs[1]); x.fillStyle = g; x.fillRect(0, 0, EL, EH);
  const encre = mode === 'agenda' ? '#0A0A0A' : '#fff';
  ecrit(x, mode === 'qwillio' || mode === 'agenda' ? '13:04' : '12:47', 110, 92, 40, { c: encre, g: 600 });
  pave(x, m - 130, 40, 260, 74, 37, '#000');
  if (mode === 'sonne' || mode === 'manque') {
    ecrit(x, 'Appel entrant', m, 330, 46, { c: '#B9B4CC', g: 400, a: 'center' });
    ecrit(x, 'Nouveau client', m, 440, 100, { a: 'center', ls: -0.04 });
    for (let i = 0; i < 3; i++) { const u = (t * 0.9 + i / 3) % 1; x.strokeStyle = mode === 'manque' ? `rgba(239,68,68,${0.6 * (1 - u)})` : `rgba(185,168,255,${0.6 * (1 - u)})`; x.lineWidth = 7; x.beginPath(); x.arc(m, 930, 150 + u * 230, 0, 7); x.stroke(); }
    x.fillStyle = mode === 'manque' ? '#7a1f26' : '#7349FE'; x.beginPath(); x.arc(m, 930, 150, 0, 7); x.fill();
    if (n) ecrit(x, String(n), m, 990, 170, { a: 'center', g: 600 }); else combine(x, m, 930, 150);
    x.fillStyle = C.rouge; x.beginPath(); x.arc(215, 1640, 105, 0, 7); x.fill(); combine(x, 215, 1640, 104, Math.PI * 0.75);
    x.fillStyle = C.vert; x.beginPath(); x.arc(EL - 215, 1640, 105 * (1 + 0.06 * Math.sin(t * 14)), 0, 7); x.fill(); combine(x, EL - 215, 1640, 104);
  } else if (mode === 'qwillio') {
    ecrit(x, 'Qwillio répond', m, 330, 84, { a: 'center', ls: -0.04 });
    ecrit(x, `00:0${Math.min(9, Math.floor(vu.appel))}`, m, 410, 46, { c: '#B9A8FF', g: 400, a: 'center' });
    const b = 1 + 0.12 * parle(t, 3); x.drawImage(logo, m - 330 * b, 850 - 330 * b, 660 * b, 660 * b);
    for (let i = 0; i < 27; i++) { const u = i / 13 - 1, h = 22 + 240 * Math.exp(-u * u * 2.6) * parle(t, i); pave(x, 90 + i * 27, 1400 - h / 2, 15, h, 8, '#fff'); }
    x.fillStyle = C.rouge; x.beginPath(); x.arc(m, 1690, 95, 0, 7); x.fill(); combine(x, m, 1690, 94, Math.PI * 0.75);
  }
}

/* ------------------------------------------------- les textes derrière lui */
function derriere(txt, larg, y, z, couleur, t0, t1) {
  const t = toile(2048, 620, (x) => { x.font = '500 400px Outfit'; x.letterSpacing = '-20px'; const s = Math.min(1.1, 1980 / x.measureText(txt).width); ecrit(x, txt, 1024 - 10, 440, 400 * s, { c: couleur, a: 'center', ls: -0.05 }); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(larg, larg * 620 / 2048), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false }));
  m.position.set(0, y, z); m.visible = false; m.renderOrder = -1; scene.add(m); montre(m, t0, t1); return m;
}

/* ================================================================ LE FILM */
const fond = { a: '#241a4a', b: '#07060b' };
const teinte = (a, b, t, d = 0.5, ease = 'power2.out') => tl.to(fond, { a, b, duration: d, ease }, t);
const divFond = document.getElementById('fond');

// 1. Il tombe dans l'image et il sonne.
const T1 = 0.42, DEC = 11 * T + 0.1; // le choc, puis le décroché
tl.fromTo(tel.position, { x: 3, y: 20, z: 6 }, { x: 0, y: -1.2, z: 0, duration: 0.6, ease: 'power3.out' }, 0)
  .fromTo(tel.rotation, { x: -1.6, y: 2.4, z: 0.9 }, { x: -0.12, y: -0.42, z: 0.06, duration: 0.95, ease: 'power4.out' }, 0);
va(tel.rotation, { y: 0.3, x: 0.02, z: -0.03 }, 0.95, 2.3, 'sine.inOut');
va(tour, { y: 1.6 }, 0, 3.4, 'none');
son(0, 'souffle', 0.9); son(T1, 'boum', 0.9);
const heure = derriere('12:47', 14.5, 8.3, -3, '#ffffff', 0.35, 2.95);
tl.from(heure.position, { y: 13, duration: 0.6 }, 0.35); va(heure.position, { y: 12.5 }, 2.6, 0.35, 'power3.in');
const tremble = { v: 0 };
const sonne = (t, d = 0.45, v = 1) => { son(t, 'sonne', v); tl.set(tremble, { v: 1 }, t).to(tremble, { v: 0, duration: d, ease: 'power1.in' }, t + 0.03); };
sonne(0.62); sonne(1.55); 

// 2. Les appels manqués sortent de l'écran et s'empilent, de plus en plus vite.
const TM = [2.35, 3.1, 3.7, 4.15, 4.5, 4.78, 5.0, 5.18, 5.34, 5.48];
const heures = ['12:47', '12:51', '12:58', '13:02', '13:09', '13:10', '13:14', '13:15', '13:21', '13:22'];
const noms = ['Nouveau client', 'Numéro inconnu', 'Nouveau client', 'Cliente fidèle', 'Numéro inconnu', 'Nouveau client', 'Encore lui', 'Nouveau client', 'Numéro inconnu', 'Nouveau client'];
va(tel.rotation, { y: -0.3, x: -0.14, z: 0.05 }, 3.1, 2.6, 'sine.inOut');
va(cam.position, { x: 3.6, y: 2.4, z: 43 }, 2.2, 3.5, 'sine.inOut');
teinte('#6d1a22', '#0c0506', 2.35, 2.4, 'power1.in');
const tas = TM.map((t, i) => {
  const k = carte(8.2, 2.15, (x) => {
    x.fillStyle = C.rouge; x.beginPath(); x.arc(125, 118, 66, 0, 7); x.fill(); combine(x, 125, 118, 66, Math.PI * 0.75);
    ecrit(x, 'Appel manqué', 228, 106, 66, { c: '#0A0A0A', ls: -0.035 }); ecrit(x, noms[i], 230, 172, 44, { c: '#6b665f', g: 400 });
    ecrit(x, heures[i], 852, 104, 44, { c: '#6b665f', g: 400, a: 'right' });
  }, { r: 0.7 });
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

// l'anneau de voix qui tourne autour du téléphone
const NB = 110, anneau = new THREE.InstancedMesh(new RoundedBoxGeometry(0.2, 1, 0.2, 3, 0.09), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.5, envMapIntensity: 0.04 }), NB);
anneau.castShadow = true; anneau.frustumCulled = false; const axe = new THREE.Group(); axe.add(anneau); axe.position.y = -2.6; axe.rotation.set(0.2, 0, -0.2); scene.add(axe);
const bague = { r: 0.1, v: 0 }, pose = new THREE.Object3D(); axe.visible = false;
const D4 = DEC + 11 * T; // l'agenda
montre(axe, DEC + 0.36, D4 + 0.5);
tl.to(bague, { r: 6.7, v: 1, duration: 0.95, ease: 'back.out(1.5)' }, DEC + 0.32).to(bague, { r: 0.1, v: 0, duration: 0.5, ease: 'power3.in' }, D4 - 0.05);

// 4. La conversation sort de l'écran.
va(tel.rotation, { y: Math.PI * 2 - 0.5, x: -0.05, z: 0.08 }, DEC + 2.9 * T, 4.4, 'sine.inOut');
va(cam.position, { x: -3.2, y: 1.4, z: 42 }, DEC + 2.9 * T, 4.4, 'sine.inOut');
const dit = [
  ['Salon Lina, bonjour.', 'Je suis la réceptionniste IA.', 1, 9.3],
  ['Une coupe jeudi,', 'c’est possible ?', 0, 7.4],
  ['Jeudi, 14 h 30 ?', null, 1, 7.2],
  ['Parfait !', null, 0, 4.6],
];
const TD = [3, 5.2, 7.2, 8.8].map((b) => DEC + b * T);
const bulles = dit.map(([a, b, elle, l], i) => {
  const h = b ? 2.7 : 1.7, k = carte(l, h, (x) => { const c = elle ? '#fff' : '#0A0A0A'; ecrit(x, a, 62, b ? 128 : 118, 78, { c, ls: -0.035 }); if (b) ecrit(x, b, 62, 222, 78, { c, ls: -0.035 }); }, { fond: elle ? '#0b0a12' : '#ffffff', r: 0.8, ep: 0.34 });
  const x = elle ? 3.9 - l * 0.44 : -4.7 + l * 0.44, y0 = [4.6, 1.2, -1.6, -3.9][i];
  montre(k, TD[i], D4 + 0.42); son(TD[i], 'pop', 0.8); if (i < 3) son(TD[i] + 0.12, 'voix', elle ? 0.42 : 0.3);
  tl.fromTo(k.position, { x: 0, y: -3, z: 0.6 }, { x, y: y0, z: 5.5 + i * 0.5, duration: 0.62, ease: 'back.out(1.5)' }, TD[i])
    .fromTo(k.scale, { x: 0.1, y: 0.1, z: 0.1 }, { x: 0.88, y: 0.88, z: 0.88, duration: 0.55, ease: 'back.out(1.5)' }, TD[i])
    .fromTo(k.rotation, { x: -0.7, y: elle ? 1 : -1, z: elle ? -0.3 : 0.3 }, { x: 0, y: elle ? -0.16 : 0.1, z: elle ? 0.02 : -0.025, duration: 0.8 }, TD[i])
    .to(k.position, { y: '+=0.7', duration: D4 - TD[i] - 0.65, ease: 'none' }, TD[i] + 0.64)
    .to(k.position, { x: 0, y: -2.4, z: 0.5, duration: 0.42, ease: 'power3.in' }, D4 - 0.05 + i * 0.03)
    .to(k.scale, { x: 0.05, y: 0.05, z: 0.05, duration: 0.42, ease: 'power3.in' }, D4 - 0.05 + i * 0.03);
  return k;
});

// 5. Le téléphone se couche, la semaine sort de l'écran, le rendez-vous tombe dedans.
teinte('#ffffff', '#e4defc', D4 + 0.25, 0.6);
son(D4, 'souffle', 0.9);
va(tel.rotation, { x: -0.86, y: Math.PI * 2, z: 0.4 }, D4 + 0.1, 1.1, 'power3.inOut');
va(tel.position, { x: -0.3, y: -1.5, z: 0 }, D4 + 0.1, 1.1, 'power3.inOut');
va(cam.position, { x: -1, y: 1, z: 45 }, D4 + 0.1, 1.1, 'power3.inOut');
const COL = 5, LIG = 7, cases = [], CX = 1.24, CY = 1.5, chute = { t: -1 };
const TC = D4 + 0.62, TR = D4 + 4 * T; // les cases montent, le rendez-vous tombe
const jours = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven'];
for (let c = 0; c < COL; c++) for (let l = 0; l < LIG; l++) {
  const pris = [[0, 2], [0, 4], [1, 2], [1, 3], [2, 5], [2, 2], [4, 2], [4, 5], [3, 5]].some(([a, b]) => a === c && b === l);
  const m = new THREE.Mesh(new RoundedBoxGeometry(CX - 0.14, CY - 0.14, 0.5, 5, 0.14), new THREE.MeshPhysicalMaterial({ color: l === 0 ? '#0b0a12' : pris ? '#cfc4ff' : '#ffffff', roughness: 0.35, envMapIntensity: 0.05 }));
  m.castShadow = m.receiveShadow = true; m.position.set((c - 2) * CX, 4.05 - l * CY, 0); m.c = c; m.l = l; m.h = { v: -0.1 }; m.visible = false;
  if (l === 0) { const f = new THREE.Mesh(new THREE.PlaneGeometry(CX - 0.14, CY - 0.14), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: toile(160, 198, (x) => ecrit(x, jours[c], 80, 118, 58, { a: 'center' })) })); f.position.z = 0.256; m.add(f); }
  tel.add(m); cases.push(m); const t = TC + (c + l) * 0.045;
  tl.set(m, { visible: true }, t).to(m.h, { v: 0.75 + (pris ? 0.55 : 0), duration: 0.7, ease: 'back.out(2.2)' }, t);
}
for (let i = 0; i < 6; i++) son(TC + i * 0.09, 'pop', 0.3);
const rdv = new THREE.Mesh(new RoundedBoxGeometry(CX - 0.1, CY - 0.1, 0.95, 6, 0.18), new THREE.MeshPhysicalMaterial({ color: '#7349FE', roughness: 0.25, clearcoat: 1, envMapIntensity: 0.25 }));
rdv.castShadow = true; rdv.visible = false; tel.add(rdv);
{ const f = new THREE.Mesh(new THREE.PlaneGeometry(CX - 0.14, CY - 0.14), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: toile(220, 272, (x) => { ecrit(x, '14:30', 110, 156, 72, { a: 'center', g: 600 }); }) })); f.position.z = 0.48; rdv.add(f); }
const FIN = TR + 4 * T;
montre(rdv, TR - 0.5, FIN + 0.3);
tl.fromTo(rdv.position, { x: CX, y: 4.05 - 3 * CY, z: 16 }, { z: 1.45, duration: 0.5, ease: 'power3.in' }, TR - 0.5)
  .fromTo(rdv.rotation, { x: 1.4, z: 2.2 }, { x: 0, z: 0, duration: 0.5, ease: 'power1.in' }, TR - 0.5)
  .fromTo(rdv.scale, { x: 1.25, y: 1.25, z: 0.6 }, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'elastic.out(1,0.45)', immediateRender: false }, TR);
son(TR, 'boum', 1); son(TR + 0.02, 'pop', 0.6);
va(cam.position, { x: 3, y: -1, z: 40 }, TR, 2.6, 'sine.out');
const pris = carte(8.4, 2.3, (x) => { x.fillStyle = C.vert; x.beginPath(); x.arc(130, 126, 64, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 15; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(100, 128); x.lineTo(122, 150); x.lineTo(162, 104); x.stroke();
  ecrit(x, 'Rendez-vous pris', 230, 112, 72, { c: '#0A0A0A', ls: -0.035 }); ecrit(x, 'Coupe, jeudi 14 h 30', 232, 182, 48, { c: '#6b665f', g: 400 }); }, { r: 0.75, ep: 0.34 });
montre(pris, TR + 0.35, FIN + 0.5); son(TR + 0.38, 'pop', 0.9);
tl.fromTo(pris.position, { x: 1.6, y: -1.4, z: 4 }, { x: 0, y: 6.6, z: 4, duration: 0.7, ease: 'back.out(1.4)' }, TR + 0.35)
  .fromTo(pris.scale, { x: 0.1, y: 0.1, z: 0.1 }, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'back.out(1.5)' }, TR + 0.35)
  .fromTo(pris.rotation, { x: -1, y: 0.8, z: 0.3 }, { x: 0, y: 0.08, z: -0.03, duration: 0.9 }, TR + 0.35);
va(pris.position, { y: 17, z: 12 }, FIN - 0.05, 0.5, 'power3.in');

// 6. Il se retourne : le dos porte la marque.
for (const m of cases) { va(m.h, { v: -0.1 }, FIN - 0.1 + (m.c + m.l) * 0.015, 0.4, 'power3.in'); tl.set(m, { visible: false }, FIN + 0.35); }
va(rdv.position, { z: -0.15 }, FIN - 0.1, 0.35, 'power3.in');
son(FIN + 0.1, 'souffle', 1);
teinte('#8d6bff', '#5a2df0', FIN + 0.2, 0.7);
va(tel.rotation, { x: 0.02, y: Math.PI * 5 - 0.32, z: 0 }, FIN + 0.05, 1.35, 'power3.inOut');
va(tel.position, { x: 0, y: 6.7, z: 0 }, FIN + 0.05, 1.35, 'power3.inOut');
va(cam.position, { x: 0, y: 0, z: 46 }, FIN + 0.05, 1.35, 'power3.inOut');
va(tel.rotation, { y: Math.PI * 5 + 0.22 }, FIN + 1.42, 3.4, 'sine.out');
va(tour, { y: 8.4 }, FIN, 4.6, 'power1.out');
const s = el('', `left:0;top:${H / 2 - 675}px;width:1080px;height:1350px;color:#fff`);
const F = FIN + 1.05;
monte(ligne('Qwillio', 830, 170, s), F); monte(ligne('La réceptionniste IA.', 1015, 60, s), F + 0.15);
const u = el('Essai gratuit de 7 jours', `left:255px;top:1125px;width:570px;height:108px;border-radius:99px;background:#fff;color:${C.encre};display:grid;place-items:center;font-size:44px;letter-spacing:-.01em`, s);
tl.fromTo(u, { scale: 0, rotation: -5 }, { scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(1.8)' }, F + 0.35);
monte(ligne('qwillio.com', 1262, 46, s, 'color:#fff;letter-spacing:-.01em'), F + 0.5);
son(F - 0.1, 'logo', 1); son(F + 0.35, 'pop', 0.8);
duree = F + 3; couverture = DEC + 1.1; debutMusique = DEC;
const coupures = [];

const mode = [[0, 'sonne'], [TM[0], 'manque'], [DEC, 'qwillio'], [D4 + 0.6, 'agenda']];
parImage.push((t) => {
  vu = { mode: mode.filter(([a]) => t >= a).pop()[1], t, n: TM.filter((a) => a <= t).length, appel: t - DEC };
  ecran.redessine();
  divFond.style.background = `radial-gradient(circle at 50% 42%, ${fond.a} 0%, ${fond.b} 78%)`;
  const k = tremble.v, n = Math.round(t * 60); // la vibration s'ajoute à la pose animée
  tel.position.x += Math.sin(n * 2.3) * 0.13 * k; tel.rotation.z += Math.sin(n * 2.9) * 0.018 * k;
  axe.rotation.y = t * 1.1; for (const m of brillants) m.envMapRotation.y = tour.y;
  for (let i = 0; i < NB; i++) {
    const a = i / NB * Math.PI * 2, h = 0.22 + 2.7 * bague.v * parle(t, i * 0.9) ** 1.3 * (0.55 + 0.45 * Math.sin(a * 3 + t * 2));
    pose.position.set(Math.cos(a) * bague.r, 0, Math.sin(a) * bague.r); pose.rotation.y = -a; pose.scale.set(1, h, 1); pose.updateMatrix(); anneau.setMatrixAt(i, pose.matrix);
  }
  anneau.instanceMatrix.needsUpdate = true;
  const dt = t - TR;
  for (const m of cases) { // la chute fait une vague dans la semaine
    const r = Math.hypot(m.c - 3, m.l - 3), v = dt > r * 0.07 && dt < 2 ? -Math.sin((dt - r * 0.07) * 13) * 0.55 * Math.exp(-(dt - r * 0.07) * 4) / (1 + r * 0.35) : 0;
    m.position.z = m.h.v + v;
  }
  cam.lookAt(vise); rendu.render(scene, cam);
});
// three ignore envMapIntensity quand le reflet vient de scene.environment : il se pose par matière.
scene.traverse((o) => { if (o.material?.isMeshStandardMaterial) { o.material.envMap = studio; brillants.push(o.material); } });
window.infos = { duree, couverture, debutMusique, coupures, sons };
window.temps = { T, DEC, D4, TR, FIN };
