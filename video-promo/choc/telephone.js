/* « Appel manqué » : le produit en 3D. Un téléphone sonne dans le vide, les appels
   manqués s'empilent hors de l'écran, Qwillio décroche, l'agenda se remplit.
   Une seule scène three.js, une seule caméra, aucune coupe. */
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

await Promise.all(['Outfit', 'Inter'].flatMap((f) => [400, 500, 600].map((g) => document.fonts.load(`${g} 40px ${f}`))));
const image = async (src) => { // un SVG avec foreignObject (le flou du kit) rendrait la toile illisible pour WebGL
  const i = new Image();
  i.src = src.endsWith('.svg') ? `data:image/svg+xml,${encodeURIComponent((await (await fetch(src)).text()).replace(/<foreignObject[\s\S]*?<\/foreignObject>/g, ''))}` : src;
  await i.decode(); return i;
};
const logo = await image('../../frontend/public/qwillio-logo-512.svg');
// Les écrans suivent les cotes du kit iOS déjà utilisé par les autres films (src/pub3/ios.tsx) :
// 393 × 852 points, Inter à la place de SF Pro, icônes et fond d'écran du kit.
const kit = Object.fromEntries(await Promise.all(['wallpaper-iphone14-midnight.png', 'signal-dark.svg', 'status-right.svg', 'call-decline.svg', 'keypad-white.svg', 'flashlight.svg', 'camera.svg'].map(async (f) => [f.split('.')[0].split('-iphone')[0], await image(`../public/ios/${f}`)])));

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
const TRACE = new Path2D('M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.4 0 .7-.2 1z');
const combine = (x, cx, cy, e, tourne = 0) => {
  x.save(); x.translate(cx, cy); x.rotate(tourne); x.scale(e / 24, e / 24); x.translate(-12, -12); x.fillStyle = '#fff';
  x.fill(TRACE); x.restore();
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
const PX = 3, EL = 393 * PX, EH = 852 * PX, PT = (L - 0.5) / 393; // un point iOS, en pixels puis en unités 3D
let vu = { mode: 'sonne', t: 0, n: 0 };
const ecran = toile(EL, EH, (x) => window.infos && dessineEcran(x));
const dalle = new THREE.Mesh(plaque(L - 0.5, HT - 0.5, 0.95), new THREE.MeshBasicMaterial({ map: ecran, toneMapped: false }));
dalle.position.z = EP / 2 + 0.012; tel.add(dalle);
const reflet = new THREE.Mesh(plaque(L - 0.16, HT - 0.16, 1.12), new THREE.MeshPhysicalMaterial({ color: '#000', roughness: 0.1, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, envMapIntensity: 0.08, depthWrite: false }));
reflet.position.z = EP / 2 + 0.02; tel.add(reflet);
const dos = new THREE.Mesh(plaque(L - 0.2, HT - 0.2, 1.1), new THREE.MeshPhysicalMaterial({ color: '#38373d', roughness: 0.5, metalness: 0.35, clearcoat: 0.35, clearcoatRoughness: 0.45, envMapIntensity: 0.3 }));
dos.rotation.y = Math.PI; dos.position.z = -EP / 2 - 0.004; dos.receiveShadow = true; tel.add(dos);
{ // l'optique et les boutons
  const bloc = new THREE.Mesh(new RoundedBoxGeometry(3.3, 3.5, 0.34, 8, 0.16), new THREE.MeshPhysicalMaterial({ color: '#3d3c43', roughness: 0.28, metalness: 0.3, clearcoat: 0.8, envMapIntensity: 0.35 }));
  bloc.position.set(1.55, 5.3, -EP / 2 - 0.1); bloc.castShadow = true; tel.add(bloc);
  for (const [a, b] of [[2.3, 6.1], [2.3, 4.5], [0.85, 5.3]]) {
    const bague = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.24, 48), metal), oeil = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.26, 48), new THREE.MeshPhysicalMaterial({ color: '#07060d', roughness: 0.04, clearcoat: 1, envMapIntensity: 1 }));
    for (const m of [bague, oeil]) { m.rotation.x = Math.PI / 2; m.position.set(a, b, -EP / 2 - 0.34); tel.add(m); } oeil.position.z -= 0.02;
  }
  for (const [a, b, c, e] of [[0.62, 6.45, '#fff3d6', 0.26], [0.62, 4.15, '#0a0a0d', 0.24]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(e, e, 0.06, 32), new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.2, clearcoat: 1, envMapIntensity: 0.4 })); m.rotation.x = Math.PI / 2; m.position.set(a, b, -EP / 2 - 0.28); tel.add(m); }
  for (const [cx, cy, h] of [[L / 2, 2.6, 1.9], [-L / 2, 3.6, 1.1], [-L / 2, 2.1, 1.1], [-L / 2, 5, 0.6]]) { const b = new THREE.Mesh(new RoundedBoxGeometry(0.14, h, 0.26, 4, 0.06), metal); b.position.set(cx, cy, 0); tel.add(b); }
}

const parle = (t, i) => Math.abs(Math.sin(t * 9 + i * 0.7) * 0.55 + Math.sin(t * 15.3 - i * 1.1) * 0.35 + Math.sin(t * 5.1 + i * 0.27) * 0.3);
const ios = (x, txt, px, py, taille, { c = '#fff', g = 400, a = 'left', ls = -0.24 } = {}) => {
  x.font = `${g} ${taille}px Inter`; x.letterSpacing = `${ls}px`; x.fillStyle = c; x.textAlign = a; x.textBaseline = 'alphabetic'; x.fillText(txt, px, py);
};
const flou = document.createElement('canvas'); flou.width = 393; flou.height = 852;
{ const f = flou.getContext('2d'); f.filter = 'blur(26px) brightness(0.85) saturate(1.3)'; f.drawImage(kit.wallpaper, -40, -60, 473, 972); }
const telephoneIcone = (x, px, py, e = 38) => { // l'icône de l'app Téléphone
  const g = x.createLinearGradient(0, py, 0, py + e); g.addColorStop(0, '#5FF777'); g.addColorStop(1, '#2BCB45'); pave(x, px, py, e, e, e * 0.263, g); combine(x, px + e / 2, py + e / 2, e * 0.6);
};
const barre = (x, heure, clair) => {
  ios(x, heure, 60, 37, 16, { c: clair ? '#fff' : '#000', g: 600, a: 'center', ls: -0.32 });
  pave(x, 134, 11, 125, 37, 19, '#000'); x.drawImage(clair ? kit['signal-dark'] : kit['status-right'], 288, 24, 78.4, 13);
  pave(x, 129.5, 839, 134, 5, 3, clair ? '#fff' : '#000');
};
const HEURE0 = 214, HEURE = 62, MARGE = 50, COLONNE = (393 - MARGE - 4) / 5;
function dessineEcran(x) {
  const { mode, t, n } = vu; x.save(); x.scale(PX, PX);
  if (mode === 'sonne') { // iPhone verrouillé : le nom en haut, « glisser pour répondre » en bas
    x.drawImage(flou, 0, 0); barre(x, '12:47', true);
    ios(x, 'mobile', 196.5, 112, 20, { a: 'center', c: 'rgba(255,255,255,.75)' }); ios(x, 'Julie Lambert', 196.5, 156, 40, { a: 'center', g: 600, ls: -0.8 });
    const rond = (cx, label, dessin) => { x.fillStyle = 'rgba(255,255,255,.2)'; x.beginPath(); x.arc(cx, 652, 27, 0, 7); x.fill(); x.save(); x.translate(cx, 652); x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = 2.2; x.lineCap = 'round'; dessin(); x.restore(); ios(x, label, cx, 700, 13, { a: 'center' }); };
    rond(92, 'Rappel', () => { x.beginPath(); x.arc(0, 1, 11, 0, 7); x.moveTo(0, -5); x.lineTo(0, 1); x.lineTo(4, 3); x.stroke(); });
    rond(301, 'Message', () => { x.beginPath(); x.ellipse(0, -1, 13, 10.5, 0, 0, 7); x.moveTo(-9, 5); x.lineTo(-11, 12); x.lineTo(-2, 9); x.fill(); });
    pave(x, 42, 728, 309, 76, 38, 'rgba(255,255,255,.2)');
    const l = 128 + ((t * 0.55) % 1) * 300 - 60, g = x.createLinearGradient(l - 60, 0, l + 60, 0); g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, 'rgba(255,255,255,.5)');
    ios(x, 'glisser pour répondre', 232, 773, 20, { a: 'center', c: g, ls: -0.4 });
    x.fillStyle = '#fff'; x.beginPath(); x.arc(81, 766, 33, 0, 7); x.fill();
    x.save(); x.translate(81, 766); x.scale(1.25, 1.25); x.translate(-12, -12); x.fillStyle = '#34C759'; x.fill(TRACE); x.restore();
  } else if (mode === 'manque') { // écran verrouillé, l'heure avance d'un appel manqué au suivant
    x.drawImage(kit.wallpaper, 0, 0, 393, 852); barre(x, heures[Math.max(0, n - 1)], true);
    ios(x, 'mardi 12 janvier', 196.5, 108, 22, { a: 'center', g: 500, c: 'rgba(255,255,255,.85)', ls: 0.1 });
    ios(x, heures[Math.max(0, n - 1)], 196.5, 200, 98, { a: 'center', g: 600, c: 'rgba(255,255,255,.92)', ls: -3 });
    x.drawImage(kit.flashlight, 46, 752, 50, 50); x.drawImage(kit.camera, 297, 752, 50, 50);
  } else if (mode === 'fin') { // le même écran verrouillé, cette fois avec de bonnes nouvelles
    x.drawImage(kit.wallpaper, 0, 0, 393, 852); barre(x, '13:24', true);
    ios(x, 'mardi 12 janvier', 196.5, 100, 22, { a: 'center', g: 500, c: 'rgba(255,255,255,.85)', ls: 0.1 });
    ios(x, '13:24', 196.5, 190, 98, { a: 'center', g: 600, c: 'rgba(255,255,255,.92)', ls: -3 });
    [['Rendez-vous pris', 'Coupe, jeudi à 14 h 30', 'maintenant'], ['Appel terminé', 'Résumé et transcription prêts', 'maintenant']].forEach(([a, b, h], i) => {
      const u = Math.min(1, Math.max(0, (t - (FIN + 1.35 + i * 0.3)) / 0.35)), k = 1 - (1 - u) ** 3; if (!u) return;
      x.save(); x.globalAlpha = k; x.translate(196.5, 250 + i * 76 + (1 - k) * 40); x.scale(0.9 + 0.1 * k, 0.9 + 0.1 * k); x.translate(-185, -34);
      pave(x, 0, 0, 370, 68, 23, 'rgba(245,245,248,.82)'); pave(x, 14, 15, 38, 38, 10, '#fff'); x.drawImage(logo, 15, 16, 36, 36);
      ios(x, a, 62, 30, 15.5, { c: '#000', g: 600 }); ios(x, b, 62, 50, 15.5, { c: '#000' }); ios(x, h, 356, 29, 13, { c: 'rgba(60,60,67,.6)', a: 'right', ls: -0.08 }); x.restore();
    });
    x.drawImage(kit.flashlight, 46, 752, 50, 50); x.drawImage(kit.camera, 297, 752, 50, 50);
  } else if (mode === 'qwillio') { // l'app Téléphone pendant l'appel
    x.fillStyle = '#000'; x.fillRect(0, 0, 393, 852); barre(x, '', true);
    pave(x, 33, 21, 54, 21, 10.5, '#30D158'); const s = `00:0${Math.min(9, Math.floor(vu.appel))}`; ios(x, s, 60, 37, 16, { g: 600, a: 'center', ls: -0.32 });
    ios(x, s, 196.5, 114, 18, { a: 'center', c: 'rgba(235,235,245,.6)' }); ios(x, 'Salon Lina', 196.5, 157, 36, { a: 'center', ls: 0.2 });
    const b = 1 + 0.07 * parle(t, 3); x.drawImage(logo, 196.5 - 118 * b, 308 - 118 * b, 236 * b, 236 * b);
    ['Haut-parleur', 'FaceTime', 'Silence', 'Ajouter', 'Raccrocher', 'Clavier'].forEach((nom, i) => {
      const cx = 94.5 + (i % 3) * 102, cy = 509 + Math.floor(i / 3) * 128;
      if (i === 4) x.drawImage(kit['call-decline'], cx - 39, cy - 39, 78, 78); else { x.fillStyle = '#333'; x.beginPath(); x.arc(cx, cy, 39, 0, 7); x.fill(); }
      x.save(); x.translate(cx - 15, cy - 15); x.scale(30 / 24, 30 / 24); x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = 1.8; x.lineCap = 'round';
      if (i === 0) { x.fill(new Path2D('M3 9h4l5-4v14l-5-4H3z')); x.stroke(new Path2D('M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12')); }
      if (i === 1) { pave(x, 2, 6, 14, 12, 3, '#fff'); x.fill(new Path2D('M17 10.5l5-3v9l-5-3z')); }
      if (i === 2) { pave(x, 9, 3, 6, 11, 3, '#fff'); x.stroke(new Path2D('M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 4l16 16')); }
      if (i === 3) { x.lineWidth = 2; x.stroke(new Path2D('M12 5v14M5 12h14')); }
      x.restore(); if (i === 5) x.drawImage(kit['keypad-white'], cx - 13.5, cy - 13.5, 27, 27);
      ios(x, nom, cx, cy + 58, 13, { a: 'center', ls: -0.08 });
    });
  } else { // l'app Calendrier, vue semaine ; les événements, eux, sont en relief
    x.fillStyle = '#fff'; x.fillRect(0, 0, 393, 852); barre(x, '13:24', false);
    x.strokeStyle = '#FF3B30'; x.lineWidth = 2.6; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(23, 80); x.lineTo(15, 88); x.lineTo(23, 96); x.moveTo(371, 80); x.lineTo(371, 96); x.moveTo(363, 88); x.lineTo(379, 88); x.stroke();
    ios(x, 'janvier 2027', 32, 94, 18, { c: '#FF3B30', ls: -0.4 });
    for (let c = 0; c < 5; c++) { const cx = MARGE + (c + 0.5) * COLONNE, j = c === 1; ios(x, 'LMMJV'[c], cx, 134, 12, { a: 'center', g: 600, c: '#8a8a8e' }); if (j) { x.fillStyle = '#FF3B30'; x.beginPath(); x.arc(cx, 163, 19, 0, 7); x.fill(); } ios(x, String(11 + c), cx, 170, 20, { a: 'center', g: j ? 600 : 400, c: j ? '#fff' : '#000' }); }
    x.strokeStyle = '#dcdce0'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(0, 193); x.lineTo(393, 193);
    for (let h = 0; h < 10; h++) { const y = HEURE0 + h * HEURE; x.moveTo(MARGE, y); x.lineTo(393, y); ios(x, `${9 + h}:00`, MARGE - 7, y + 4, 11, { a: 'right', c: '#8a8a8e' }); }
    for (let c = 1; c < 5; c++) { x.moveTo(MARGE + c * COLONNE, 193); x.lineTo(MARGE + c * COLONNE, 820); } x.stroke();
  }
  x.restore();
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
const noms = ['Julie Lambert', 'Numéro inconnu', 'Karim B.', 'Mme Peeters', 'Numéro inconnu', 'Thomas', 'Julie Lambert', 'Sofia', 'Numéro inconnu', 'M. Dubois'];
va(tel.rotation, { y: -0.3, x: -0.14, z: 0.05 }, 3.1, 2.6, 'sine.inOut');
va(cam.position, { x: 3.6, y: 2.4, z: 43 }, 2.2, 3.5, 'sine.inOut');
teinte('#6d1a22', '#0c0506', 2.35, 2.4, 'power1.in');
/** Une notification iOS : 370 points de large, rayon 23, l'icône de l'app à gauche. */
function notification(titre, texte, heure, icone, l = 8.2) {
  const h = 68, u = l / 370, k = carte(l, h * u, (x) => { const e = x.canvas.width / 370; x.save(); x.scale(e, e); icone(x);
    ios(x, titre, 62, 30, 16.5, { c: '#000', g: 600 }); ios(x, texte, 62, 51, 16.5, { c: '#000' }); ios(x, heure, 354, 29, 13, { c: 'rgba(60,60,67,.6)', a: 'right', ls: -0.08 }); x.restore(); }, { fond: '#f3f2f7', r: 23 * u, ep: 0.16, px: 150 });
  return k;
}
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
const dit = [ // vu du téléphone de la cliente : la réceptionniste à gauche, elle à droite
  ['Salon Lina, bonjour. Je suis', 'la réceptionniste IA.', 1, 8.7],
  ['Une coupe jeudi,', 'c’est possible ?', 0, 5.7],
  ['Jeudi à 14 h 30 ?', null, 1, 5.7],
  ['Parfait, merci !', null, 0, 5.1],
];
const TD = [3, 5.2, 7.2, 8.8].map((b) => DEC + b * T);
const bulles = dit.map(([a, b, elle, l], i) => {
  const h = b ? 2.5 : 1.55, c = elle ? '#000' : '#fff', f = elle ? '#E9E9EB' : '#007AFF', k = carte(l, h, (x) => { ios(x, a, 58, b ? 112 : 104, 64, { c, ls: -1.4 }); if (b) ios(x, b, 58, 194, 64, { c, ls: -1.4 }); }, { fond: f, r: 0.72, ep: 0.3 });
  const q = new THREE.Shape(), z = elle ? -1 : 1; // la petite queue des bulles de Messages
  q.moveTo(0.1 * z, 0.75).quadraticCurveTo(0, 0.12, 0.42 * z, -0.02).quadraticCurveTo(-0.1 * z, -0.08, -0.5 * z, 0.16).lineTo(-0.5 * z, 0.75);
  const queue = new THREE.Mesh(new THREE.ExtrudeGeometry(q, { depth: 0.3, bevelSize: 0.03, bevelThickness: 0.04, curveSegments: 12 }), new THREE.MeshPhysicalMaterial({ color: f, roughness: 0.35, envMapIntensity: 0.03, side: THREE.DoubleSide }));
  queue.position.set(z * (l / 2 - 0.12), -h / 2 + 0.04, -0.3); queue.castShadow = true; k.add(queue);
  const x = elle ? -4.3 + l * 0.44 : 3.7 - l * 0.44, y0 = [4.6, 1.5, -1.2, -3.3][i];
  montre(k, TD[i], D4 + 0.42); son(TD[i], 'pop', 0.8); if (i < 3) son(TD[i] + 0.12, 'voix', elle ? 0.42 : 0.3);
  tl.fromTo(k.position, { x: 0, y: -3, z: 0.6 }, { x, y: y0, z: 5.5 + i * 0.5, duration: 0.62, ease: 'back.out(1.5)' }, TD[i])
    .fromTo(k.scale, { x: 0.1, y: 0.1, z: 0.1 }, { x: 0.88, y: 0.88, z: 0.88, duration: 0.55, ease: 'back.out(1.5)' }, TD[i])
    .fromTo(k.rotation, { x: -0.7, y: elle ? -1 : 1, z: elle ? 0.3 : -0.3 }, { x: 0, y: elle ? 0.12 : -0.12, z: elle ? -0.02 : 0.02, duration: 0.8 }, TD[i])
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
const pris = notification('Rendez-vous pris', 'Coupe, jeudi à 14 h 30', 'maintenant', (x) => { pave(x, 14, 15, 38, 38, 10, '#fff'); x.drawImage(logo, 15, 16, 36, 36); }, 9);
montre(pris, TR + 0.35, FIN + 0.5); son(TR + 0.38, 'pop', 0.9);
tl.fromTo(pris.position, { x: 1.6, y: -1.4, z: 4 }, { x: 0, y: 6.9, z: 4, duration: 0.7, ease: 'back.out(1.4)' }, TR + 0.35)
  .fromTo(pris.scale, { x: 0.1, y: 0.1, z: 0.1 }, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'back.out(1.5)' }, TR + 0.35)
  .fromTo(pris.rotation, { x: -1, y: 0.8, z: 0.3 }, { x: 0, y: 0.08, z: -0.03, duration: 0.9 }, TR + 0.35);
va(pris.position, { y: 17, z: 12 }, FIN - 0.05, 0.5, 'power3.in');

// 6. Un tour complet, et l'écran verrouillé revient : Qwillio a tout noté.
for (const m of cases) { va(m.h, { v: -0.1 }, FIN - 0.1 + (m.c + m.l) * 0.015, 0.4, 'power3.in'); tl.set(m, { visible: false }, FIN + 0.35); }
va(rdv.position, { z: -0.15 }, FIN - 0.1, 0.35, 'power3.in');
son(FIN + 0.1, 'souffle', 1);
teinte('#8d6bff', '#5a2df0', FIN + 0.2, 0.7);
va(tel.rotation, { x: 0.02, y: Math.PI * 4 - 0.3, z: 0 }, FIN + 0.05, 1.35, 'power3.inOut');
va(tel.position, { x: 0, y: -10.6, z: 0 }, FIN + 0.05, 1.35, 'power3.inOut'); va(tel.scale, { x: 1.25, y: 1.25, z: 1.25 }, FIN + 0.05, 1.35, 'power3.inOut');
va(cam.position, { x: 0, y: 0, z: 46 }, FIN + 0.05, 1.35, 'power3.inOut');
va(tel.rotation, { y: Math.PI * 4 + 0.2 }, FIN + 1.42, 3.4, 'sine.out');
va(tour, { y: 8.4 }, FIN, 4.6, 'power1.out');
const s = el('', `left:0;top:${H / 2 - 675}px;width:1080px;height:1350px;color:#fff`);
const F = FIN + 1.05;
const lg = el('<img src="../../frontend/public/qwillio-logo-512.svg" style="width:200px;height:200px;display:block">', 'left:440px;top:-40px;width:200px;height:200px;border-radius:46px;background:#fff;overflow:hidden', s);
tl.fromTo(lg, { scale: 0, rotation: -20 }, { scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(1.7)' }, F - 0.12);
monte(ligne('Qwillio', 190, 170, s), F); monte(ligne('La réceptionniste IA.', 375, 60, s), F + 0.15);
const u = el('Essai gratuit de 7 jours', `left:255px;top:485px;width:570px;height:108px;border-radius:99px;background:#fff;color:${C.encre};display:grid;place-items:center;font-size:44px;letter-spacing:-.01em`, s);
tl.fromTo(u, { scale: 0, rotation: -5 }, { scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(1.8)' }, F + 0.35);
monte(ligne('qwillio.com', 622, 46, s, 'color:#fff;letter-spacing:-.01em'), F + 0.5); son(F + 0.35, 'papier', 0.5); son(F + 0.65, 'papier', 0.5);
son(F - 0.1, 'logo', 1); son(F + 0.35, 'pop', 0.8);
duree = F + 3; couverture = DEC + 1.1; debutMusique = DEC;
const coupures = [];

const mode = [[0, 'sonne'], [TM[0], 'manque'], [DEC, 'qwillio'], [D4 + 0.6, 'agenda'], [FIN + 0.62, 'fin']];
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
    const r = m.d, v = dt > r * 0.07 && dt < 2 ? -Math.sin((dt - r * 0.07) * 13) * 0.4 * Math.exp(-(dt - r * 0.07) * 4) / (1 + r * 0.35) : 0;
    m.position.z = m.h.v + v;
  }
  cam.lookAt(vise); rendu.render(scene, cam);
});
// three ignore envMapIntensity quand le reflet vient de scene.environment : il se pose par matière.
scene.traverse((o) => { if (o.material?.isMeshStandardMaterial) { o.material.envMap = studio; brillants.push(o.material); } });
window.infos = { duree, couverture, debutMusique, coupures, sons };
window.temps = { T, DEC, D4, TR, FIN };
