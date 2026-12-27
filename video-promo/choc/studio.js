/* Le studio 3D des pubs : la lumière, l'iPhone, ses écrans au gabarit iOS, les
   lettres en volume et la fin commune. Un film l'importe, écrit sa timeline, puis
   appelle `publier()`. Tout se place en unités : la vue fait 22,9 de haut et au
   moins 12,9 de large, dans les deux formats. */
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { parse } from './vendor/opentype.module.js';
export { THREE, RoundedBoxGeometry };

const police = parse(await (await fetch('vendor/outfit-latin-500-normal.woff')).arrayBuffer());
await document.fonts.load('40px Main');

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
export const scene = new THREE.Scene();
export const cam = new THREE.PerspectiveCamera(28, W / H, 1, 200);
export const vise = new THREE.Vector3(0, 0, 0);
cam.position.set(0, 0, 46);

/* ------------------------------------------------------------ la lumière */
let studio; export const tour = { y: 0 }, brillants = [];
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
export const toile = (l, h, dessine) => {
  const c = document.createElement('canvas'); c.width = l; c.height = h;
  const x = c.getContext('2d'), t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.redessine = (...a) => { x.clearRect(0, 0, l, h); dessine(x, ...a); t.needsUpdate = true; };
  t.redessine(); return t;
};
export const ecrit = (x, txt, px, py, taille, { c = '#fff', g = 500, a = 'left', ls = -0.02 } = {}) => {
  x.font = `${g} ${taille}px Outfit`; x.letterSpacing = `${ls * taille}px`; x.fillStyle = c; x.textAlign = a; x.textBaseline = 'alphabetic'; x.fillText(txt, px, py);
};
export const pave = (x, px, py, l, h, r, c) => { x.fillStyle = c; x.beginPath(); x.roundRect(px, py, l, h, r); x.fill(); };
const TRACE = new Path2D('M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.4 0 .7-.2 1z');
export const combine = (x, cx, cy, e, tourne = 0) => {
  x.save(); x.translate(cx, cy); x.rotate(tourne); x.scale(e / 24, e / 24); x.translate(-12, -12); x.fillStyle = '#fff';
  x.fill(TRACE); x.restore();
};
/** Une carte épaisse avec une image devant. Elle porte et reçoit une ombre. */
export function carte(l, h, dessine, { fond = '#ffffff', ep = 0.22, r = 0.55, px = 110 } = {}) {
  const g = new THREE.Group();
  const corps = new THREE.Mesh(new THREE.ExtrudeGeometry(arrondi(l - 0.08, h - 0.08, r), { depth: ep, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 4, curveSegments: 20 }),
    new THREE.MeshPhysicalMaterial({ color: fond, roughness: 0.35, envMapIntensity: 0.03 }));
  corps.position.z = -ep; corps.castShadow = corps.receiveShadow = true;
  const t = toile(Math.round(l * px), Math.round(h * px), dessine);
  const face = new THREE.Mesh(plaque(l - 0.1, h - 0.1, r), new THREE.MeshPhysicalMaterial({ map: t, transparent: true, roughness: 0.8, envMapIntensity: 0.02 }));
  face.position.z = 0.05; face.receiveShadow = true;
  g.add(corps, face); g.visible = false; scene.add(g); return g;
}
export const montre = (o, t0, t1) => { tl.set(o, { visible: true }, t0); if (t1) tl.set(o, { visible: false }, t1); };
export const va = (o, v, t, d = 0.6, ease = 'doux') => tl.to(o, { ...v, duration: d, ease }, t);

/* ----------------------------------------------------------- le téléphone */
/** `tel` porte la pose animée, `boitier` la vibration par-dessus. */
export const tel = new THREE.Group(), boitier = new THREE.Group(); scene.add(tel); tel.add(boitier);
const L = 7.2, HT = 15, EP = 0.72;
const metal = new THREE.MeshPhysicalMaterial({ color: '#a7a2b8', metalness: 1, roughness: 0.2, envMapIntensity: 1.15 });
const chassis = new THREE.Mesh(new THREE.ExtrudeGeometry(arrondi(L - 0.24, HT - 0.24, 1.08), { depth: EP - 0.24, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 10, curveSegments: 40 }), metal);
chassis.position.z = -EP / 2 + 0.12; chassis.castShadow = true; boitier.add(chassis);
const verre = new THREE.Mesh(plaque(L - 0.16, HT - 0.16, 1.12), new THREE.MeshPhysicalMaterial({ color: '#050507', roughness: 0.12, envMapIntensity: 0.3 }));
verre.position.z = EP / 2 + 0.004; verre.receiveShadow = true; boitier.add(verre);
const PX = 3, EL = 393 * PX, EH = 852 * PX; export const PT = (L - 0.5) / 393; // un point iOS, en pixels puis en unités 3D
let vu = { mode: 'sonne', t: 0 };
/** À partir de `t`, l'écran montre `mode` : sonne, verrou, appel ou agenda. */
const suite = []; export const ecranA = (t, mode, o = {}) => suite.push({ t0: t, mode, ...o });
/** Une notification sur l'écran verrouillé, qui arrive à `t`. */
export const avis = (t, titre, texte, app = 'qwillio') => ({ t, titre, texte, app });
const ecran = toile(EL, EH, (x) => window.infos && dessineEcran(x));
const dalle = new THREE.Mesh(plaque(L - 0.5, HT - 0.5, 0.95), new THREE.MeshBasicMaterial({ map: ecran, toneMapped: false }));
dalle.position.z = EP / 2 + 0.012; boitier.add(dalle);
const reflet = new THREE.Mesh(plaque(L - 0.16, HT - 0.16, 1.12), new THREE.MeshPhysicalMaterial({ color: '#000', roughness: 0.1, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, envMapIntensity: 0.08, depthWrite: false }));
reflet.position.z = EP / 2 + 0.02; boitier.add(reflet);
const dos = new THREE.Mesh(plaque(L - 0.2, HT - 0.2, 1.1), new THREE.MeshPhysicalMaterial({ color: '#38373d', roughness: 0.5, metalness: 0.35, clearcoat: 0.35, clearcoatRoughness: 0.45, envMapIntensity: 0.3 }));
dos.rotation.y = Math.PI; dos.position.z = -EP / 2 - 0.004; dos.receiveShadow = true; boitier.add(dos);
{ // l'optique et les boutons
  const bloc = new THREE.Mesh(new RoundedBoxGeometry(3.3, 3.5, 0.34, 8, 0.16), new THREE.MeshPhysicalMaterial({ color: '#3d3c43', roughness: 0.28, metalness: 0.3, clearcoat: 0.8, envMapIntensity: 0.35 }));
  bloc.position.set(1.55, 5.3, -EP / 2 - 0.1); bloc.castShadow = true; boitier.add(bloc);
  for (const [a, b] of [[2.3, 6.1], [2.3, 4.5], [0.85, 5.3]]) {
    const bague = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.24, 48), metal), oeil = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.26, 48), new THREE.MeshPhysicalMaterial({ color: '#07060d', roughness: 0.04, clearcoat: 1, envMapIntensity: 1 }));
    for (const m of [bague, oeil]) { m.rotation.x = Math.PI / 2; m.position.set(a, b, -EP / 2 - 0.34); boitier.add(m); } oeil.position.z -= 0.02;
  }
  for (const [a, b, c, e] of [[0.62, 6.45, '#fff3d6', 0.26], [0.62, 4.15, '#0a0a0d', 0.24]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(e, e, 0.06, 32), new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.2, clearcoat: 1, envMapIntensity: 0.4 })); m.rotation.x = Math.PI / 2; m.position.set(a, b, -EP / 2 - 0.28); boitier.add(m); }
  for (const [cx, cy, h] of [[L / 2, 2.6, 1.9], [-L / 2, 3.6, 1.1], [-L / 2, 2.1, 1.1], [-L / 2, 5, 0.6]]) { const b = new THREE.Mesh(new RoundedBoxGeometry(0.14, h, 0.26, 4, 0.06), metal); b.position.set(cx, cy, 0); boitier.add(b); }
}

export const parle = (t, i) => Math.abs(Math.sin(t * 9 + i * 0.7) * 0.55 + Math.sin(t * 15.3 - i * 1.1) * 0.35 + Math.sin(t * 5.1 + i * 0.27) * 0.3);
export const ios = (x, txt, px, py, taille, { c = '#fff', g = 400, a = 'left', ls = -0.24 } = {}) => {
  x.font = `${g} ${taille}px Inter`; x.letterSpacing = `${ls}px`; x.fillStyle = c; x.textAlign = a; x.textBaseline = 'alphabetic'; x.fillText(txt, px, py);
};
const flou = document.createElement('canvas'); flou.width = 393; flou.height = 852;
{ const f = flou.getContext('2d'); f.filter = 'blur(26px) brightness(0.85) saturate(1.3)'; f.drawImage(kit.wallpaper, -40, -60, 473, 972); }
export const telephoneIcone = (x, px, py, e = 38) => { // l'icône de l'app Téléphone
  const g = x.createLinearGradient(0, py, 0, py + e); g.addColorStop(0, '#5FF777'); g.addColorStop(1, '#2BCB45'); pave(x, px, py, e, e, e * 0.263, g); combine(x, px + e / 2, py + e / 2, e * 0.6);
};
const barre = (x, heure, clair) => {
  ios(x, heure, 60, 37, 16, { c: clair ? '#fff' : '#000', g: 600, a: 'center', ls: -0.32 });
  pave(x, 134, 11, 125, 37, 19, '#000'); x.drawImage(clair ? kit['signal-dark'] : kit['status-right'], 288, 24, 78.4, 13);
  pave(x, 129.5, 839, 134, 5, 3, clair ? '#fff' : '#000');
};
export const HEURE0 = 214, HEURE = 62, MARGE = 50, COLONNE = (393 - MARGE - 4) / 5;
const duree0 = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
export const APPS = {
  telephone: (x) => telephoneIcone(x, 14, 15),
  qwillio: (x) => { pave(x, 14, 15, 38, 38, 10, '#fff'); x.drawImage(logo, 15, 16, 36, 36); },
  calendrier: (x) => { pave(x, 14, 15, 38, 38, 10, '#fff'); ios(x, 'MAR.', 33, 27, 8.5, { a: 'center', g: 600, c: '#FF3B30', ls: 0 }); ios(x, '12', 33, 48, 22, { a: 'center', c: '#000', ls: -0.6 }); },
};
function dessineEcran(x) {
  const { mode, t, t0, nom = 'Julie Lambert', heure = '12:47', date = 'mardi 12 janvier', notifs = [] } = vu, h = typeof heure === 'function' ? heure(t) : heure; x.save(); x.scale(PX, PX);
  if (mode === 'sonne') { // iPhone verrouillé : le nom en haut, « glisser pour répondre » en bas
    x.drawImage(flou, 0, 0); barre(x, h, true);
    ios(x, 'mobile', 196.5, 112, 20, { a: 'center', c: 'rgba(255,255,255,.75)' }); ios(x, nom, 196.5, 156, 40, { a: 'center', g: 600, ls: -0.8 });
    const rond = (cx, label, dessin) => { x.fillStyle = 'rgba(255,255,255,.2)'; x.beginPath(); x.arc(cx, 652, 27, 0, 7); x.fill(); x.save(); x.translate(cx, 652); x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = 2.2; x.lineCap = 'round'; dessin(); x.restore(); ios(x, label, cx, 700, 13, { a: 'center' }); };
    rond(92, 'Rappel', () => { x.beginPath(); x.arc(0, 1, 11, 0, 7); x.moveTo(0, -5); x.lineTo(0, 1); x.lineTo(4, 3); x.stroke(); });
    rond(301, 'Message', () => { x.beginPath(); x.ellipse(0, -1, 13, 10.5, 0, 0, 7); x.moveTo(-9, 5); x.lineTo(-11, 12); x.lineTo(-2, 9); x.fill(); });
    pave(x, 42, 728, 309, 76, 38, 'rgba(255,255,255,.2)');
    const l = 128 + ((t * 0.55) % 1) * 300 - 60, g = x.createLinearGradient(l - 60, 0, l + 60, 0); g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, 'rgba(255,255,255,.5)');
    ios(x, 'glisser pour répondre', 232, 773, 20, { a: 'center', c: g, ls: -0.4 });
    x.fillStyle = '#fff'; x.beginPath(); x.arc(81, 766, 33, 0, 7); x.fill();
    x.save(); x.translate(81, 766); x.scale(1.25, 1.25); x.translate(-12, -12); x.fillStyle = '#34C759'; x.fill(TRACE); x.restore();
  } else if (mode === 'verrou') {
    x.drawImage(kit.wallpaper, 0, 0, 393, 852); if (vu.nuit) { x.fillStyle = 'rgba(4,3,14,.62)'; x.fillRect(0, 0, 393, 852); } barre(x, h, true);
    ios(x, date, 196.5, 104, 22, { a: 'center', g: 500, c: 'rgba(255,255,255,.85)', ls: 0.1 }); ios(x, h, 196.5, 195, 98, { a: 'center', g: 600, c: 'rgba(255,255,255,.92)', ls: -3 });
    notifs.forEach(({ t: tn, titre, texte, app }, i) => {
      const u = Math.min(1, Math.max(0, (t - tn) / 0.35)), k = 1 - (1 - u) ** 3; if (!u) return;
      x.save(); x.globalAlpha = k; x.translate(196.5, 256 + i * 76 + (1 - k) * 40); x.scale(0.9 + 0.1 * k, 0.9 + 0.1 * k); x.translate(-185, -34);
      pave(x, 0, 0, 370, 68, 23, 'rgba(245,245,248,.86)'); APPS[app](x);
      ios(x, titre, 62, 30, 15.5, { c: '#000', g: 600 }); ios(x, texte, 62, 50, 15.5, { c: '#000' }); ios(x, 'maintenant', 356, 29, 13, { c: 'rgba(60,60,67,.6)', a: 'right', ls: -0.08 }); x.restore();
    });
    x.drawImage(kit.flashlight, 46, 752, 50, 50); x.drawImage(kit.camera, 297, 752, 50, 50);
  } else if (mode === 'appel') { // l'app Téléphone pendant l'appel
    x.fillStyle = '#000'; x.fillRect(0, 0, 393, 852); barre(x, '', true);
    const s = vu.fini ? 'Appel terminé' : duree0(Math.floor((vu.depuis || 0) + t - (vu.debut ?? t0))); if (!vu.fini) pave(x, 33, 21, 54, 21, 10.5, '#30D158'); ios(x, vu.fini ? h : s, 60, 37, 16, { g: 600, a: 'center', ls: -0.32 });
    ios(x, s, 196.5, 114, 18, { a: 'center', c: 'rgba(235,235,245,.6)' }); ios(x, nom === 'Julie Lambert' ? 'Salon Lina' : nom, 196.5, 157, 36, { a: 'center', ls: 0.2 });
    const b = 1 + (vu.fini ? 0 : 0.07) * parle(t, 3);
    if (vu.sansLogo) { const g = x.createLinearGradient(0, 230, 0, 390); g.addColorStop(0, '#A5AAB5'); g.addColorStop(1, '#858A95'); x.fillStyle = g; x.beginPath(); x.arc(196.5, 308, 78, 0, 7); x.fill(); ios(x, vu.sansLogo, 196.5, 330, 62, { a: 'center', g: 600, ls: -1 }); }
    else x.drawImage(logo, 196.5 - 118 * b, 308 - 118 * b, 236 * b, 236 * b);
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
export function derriere(txt, larg, y, z, couleur, t0, t1) {
  const t = toile(2048, 620, (x) => { x.font = '500 400px Outfit'; x.letterSpacing = '-20px'; const s = Math.min(1.1, 1980 / x.measureText(txt).width); ecrit(x, txt, 1024 - 10, 440, 400 * s, { c: couleur, a: 'center', ls: -0.05 }); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(larg, larg * 620 / 2048), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false }));
  m.position.set(0, y, z); m.visible = false; m.renderOrder = -1; scene.add(m); montre(m, t0, t1); return m;
}


/* ------------------------------------------------------ fond, sonnerie */
export const fond = { a: '#241a4a', b: '#07060b' };
export const teinte = (a, b, t, d = 0.5, ease = 'power2.out') => tl.to(fond, { a, b, duration: d, ease }, t);
const divFond = document.getElementById('fond');

export const tremble = { v: 0 };
export const sonne = (t, d = 0.45, v = 1) => { son(t, 'sonne', v); tl.set(tremble, { v: 1 }, t).to(tremble, { v: 0, duration: d, ease: 'power1.in' }, t + 0.03); };
/** Une notification iOS : 370 points de large, rayon 23, l'icône de l'app à gauche. */
export function notification(titre, texte, heure, icone, l = 8.2) {
  const h = 68, u = l / 370, k = carte(l, h * u, (x) => { const e = x.canvas.width / 370; x.save(); x.scale(e, e); icone(x);
    ios(x, titre, 62, 30, 16.5, { c: '#000', g: 600 }); ios(x, texte, 62, 51, 16.5, { c: '#000' }); ios(x, heure, 354, 29, 13, { c: 'rgba(60,60,67,.6)', a: 'right', ls: -0.08 }); x.restore(); }, { fond: '#f3f2f7', r: 23 * u, ep: 0.16, px: 150 });
  return k;
}
// l'anneau de voix qui tourne autour du téléphone
const NB = 110, anneau = new THREE.InstancedMesh(new RoundedBoxGeometry(0.2, 1, 0.2, 3, 0.09), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.5, envMapIntensity: 0.04 }), NB);
anneau.castShadow = true; anneau.frustumCulled = false; const axe = new THREE.Group(); axe.add(anneau); axe.position.y = -2.6; axe.rotation.set(0.2, 0, -0.2); scene.add(axe);
export const bague = { r: 0.1, v: 0 }, pose = new THREE.Object3D(); axe.visible = false;

/** L'anneau de voix s'ouvre à `t` et se referme à `t1`. */
export function anneauVoix(t, t1, y = -2.6) {
  montre(axe, t + 0.24, t1 + 0.55); tl.set(axe.position, { y }, t);
  tl.to(bague, { r: 6.7, v: 1, duration: 0.95, ease: 'back.out(1.5)' }, t + 0.2).to(bague, { r: 0.1, v: 0, duration: 0.5, ease: 'power3.in' }, t1);
}

/** Une bulle de Messages qui sort de l'écran. `elle` : à gauche, en gris. */
export function bulle(lignes, elle, l, y0, t, t1, i = 0) {
  const b = lignes[1], h = b ? 2.5 : 1.55, c = elle ? '#000' : '#fff', f = elle ? '#E9E9EB' : '#007AFF';
  const k = carte(l, h, (x) => { ios(x, lignes[0], 58, b ? 112 : 104, 64, { c, ls: -1.4 }); if (b) ios(x, b, 58, 194, 64, { c, ls: -1.4 }); }, { fond: f, r: 0.72, ep: 0.3 });
  const q = new THREE.Shape(), z = elle ? -1 : 1; // la petite queue
  q.moveTo(0.1 * z, 0.75).quadraticCurveTo(0, 0.12, 0.42 * z, -0.02).quadraticCurveTo(-0.1 * z, -0.08, -0.5 * z, 0.16).lineTo(-0.5 * z, 0.75);
  const queue = new THREE.Mesh(new THREE.ExtrudeGeometry(q, { depth: 0.3, bevelSize: 0.03, bevelThickness: 0.04, curveSegments: 12 }), new THREE.MeshPhysicalMaterial({ color: f, roughness: 0.35, envMapIntensity: 0.03, side: THREE.DoubleSide }));
  queue.position.set(z * (l / 2 - 0.12), -h / 2 + 0.04, -0.3); queue.castShadow = true; k.add(queue);
  const x = elle ? -4.3 + l * 0.44 : 3.7 - l * 0.44;
  montre(k, t, t1 + 0.47); son(t, 'pop', 0.8);
  tl.fromTo(k.position, { x: 0, y: -3, z: 0.6 }, { x, y: y0, z: 5.5 + i * 0.5, duration: 0.62, ease: 'back.out(1.5)' }, t)
    .fromTo(k.scale, { x: 0.1, y: 0.1, z: 0.1 }, { x: 0.88, y: 0.88, z: 0.88, duration: 0.55, ease: 'back.out(1.5)' }, t)
    .fromTo(k.rotation, { x: -0.7, y: elle ? -1 : 1, z: elle ? 0.3 : -0.3 }, { x: 0, y: elle ? 0.12 : -0.12, z: elle ? -0.02 : 0.02, duration: 0.8 }, t)
    .to(k.position, { y: '+=0.7', duration: t1 - t - 0.65, ease: 'none' }, t + 0.64)
    .to(k.position, { x: 0, y: -2.4, z: 0.5, duration: 0.42, ease: 'power3.in' }, t1 + i * 0.03)
    .to(k.scale, { x: 0.05, y: 0.05, z: 0.05, duration: 0.42, ease: 'power3.in' }, t1 + i * 0.03);
  return k;
}

/** Des lettres en volume. `larg` borne la largeur, `max` la taille. */
export function texte3D(txt, { larg = 11.4, max = 4, y = 0, z = 0, ep = 0.22, c = '#ffffff', brillant = 0.12 } = {}) {
  const g = new THREE.Group(), l1 = police.getAdvanceWidth(txt, 1) - 0.05 * (txt.length - 1), taille = Math.min(max, larg / l1), k = 1 / 100;
  const matiere = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.15, envMapIntensity: brillant });
  let x = -l1 * taille / 2; g.lettres = []; g.taille = taille; g.matiere = matiere;
  police.stringToGlyphs(txt).forEach((gl, i, tous) => {
    const s = new THREE.ShapePath();
    for (const o of gl.getPath(0, 0, 100).commands) {
      if (o.type === 'M') s.moveTo(o.x * k, -o.y * k); else if (o.type === 'L') s.lineTo(o.x * k, -o.y * k);
      else if (o.type === 'Q') s.quadraticCurveTo(o.x1 * k, -o.y1 * k, o.x * k, -o.y * k); else if (o.type === 'C') s.bezierCurveTo(o.x1 * k, -o.y1 * k, o.x2 * k, -o.y2 * k, o.x * k, -o.y * k);
    }
    const formes = s.toShapes(), av = gl.advanceWidth / police.unitsPerEm + (tous[i + 1] ? police.getKerningValue(gl, tous[i + 1]) / police.unitsPerEm : 0) - 0.05;
    if (formes.length) {
      const geo = new THREE.ExtrudeGeometry(formes, { depth: ep, bevelSize: 0.008, bevelThickness: 0.014, bevelSegments: 3, curveSegments: 10 });
      const m = new THREE.Mesh(geo, matiere), a = av * taille;
      geo.translate(-av / 2, -0.35, -ep); m.scale.setScalar(taille); m.castShadow = true; m.receiveShadow = true;
      const n = new THREE.Group(); n.add(m); n.position.x = x + a / 2; g.add(n); g.lettres.push(n);
    }
    x += av * taille;
  });
  g.position.set(0, y, z); g.visible = false; scene.add(g); return g;
}
const chaque = (g, f) => g.lettres.forEach(f);
/** Les lettres arrivent de l'avant, une par une, et claquent en place. */
export function claque3D(g, t, t1, { pas = 0.03, v = 1 } = {}) {
  montre(g, t, t1); son(t, 'coup', v);
  chaque(g, (l, i) => tl.from(l.position, { z: 34, y: hasard(-3, 3), duration: 0.42, ease: 'power4.out' }, t + i * pas).from(l.rotation, { x: hasard(-2, 2), y: hasard(-2.4, 2.4), z: hasard(-0.8, 0.8), duration: 0.6, ease: 'power3.out' }, t + i * pas));
  return g;
}
/** Les lettres montent en tournant sur elles-mêmes, comme un tableau d'aéroport. */
export function dresse3D(g, t, t1, { pas = 0.035 } = {}) {
  montre(g, t, t1);
  chaque(g, (l, i) => tl.from(l.rotation, { x: -Math.PI / 2, duration: 0.6, ease: 'back.out(1.6)' }, t + i * pas).from(l.position, { y: -g.taille, z: -6, duration: 0.5 }, t + i * pas).from(l.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.3 }, t + i * pas));
  return g;
}
/** Elles s'envolent. */
export function envole3D(g, t, force = 1) {
  chaque(g, (l) => { const a = hasard(0, 6.28); tl.to(l.position, { x: `+=${Math.cos(a) * 20 * force}`, y: `+=${Math.sin(a) * 24 * force}`, z: `+=${hasard(6, 26)}`, duration: 0.75, ease: 'power2.in' }, t).to(l.rotation, { x: hasard(-6, 6), y: hasard(-6, 6), z: hasard(-3, 3), duration: 0.75, ease: 'power1.in' }, t); });
  tl.set(g, { visible: false }, t + 0.76);
}

/** La fin commune : un tour complet, l'écran verrouillé revient, la marque au-dessus.
    `tours` est l'angle où le téléphone s'arrête de face. */
export function finale(FIN, { heure = '13:24', date, notifs = [], tours = Math.PI * 4, fondA = '#8d6bff', fondB = '#5a2df0' } = {}) {
son(FIN + 0.1, 'souffle', 1);
teinte(fondA, fondB, FIN + 0.2, 0.7);
va(tel.rotation, { x: 0.02, y: tours - 0.3, z: 0 }, FIN + 0.05, 1.35, 'power3.inOut');
va(tel.position, { x: 0, y: H > 1500 ? -10.6 : -11.6, z: 0 }, FIN + 0.05, 1.35, 'power3.inOut'); va(tel.scale, { x: 1.25, y: 1.25, z: 1.25 }, FIN + 0.05, 1.35, 'power3.inOut');
va(cam.position, { x: 0, y: 0, z: 46 }, FIN + 0.05, 1.35, 'power3.inOut');
va(tel.rotation, { y: tours + 0.2 }, FIN + 1.42, 3.4, 'sine.out');
va(tour, { y: 8.4 }, FIN, 4.6, 'power1.out');
const s = el('', `left:0;top:${H / 2 - 675 + (H > 1500 ? 0 : 62)}px;width:1080px;height:1350px;color:#fff`);
const F = FIN + 1.05;
const lg = el('<img src="../../frontend/public/qwillio-logo-512.svg" style="width:200px;height:200px;display:block">', 'left:440px;top:-40px;width:200px;height:200px;border-radius:46px;background:#fff;overflow:hidden', s);
tl.fromTo(lg, { scale: 0, rotation: -20 }, { scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(1.7)' }, F - 0.12);
monte(ligne('Qwillio', 190, 170, s), F); monte(ligne('La réceptionniste IA.', 375, 60, s), F + 0.15);
const u = el('Essai gratuit de 7 jours', `left:255px;top:485px;width:570px;height:108px;border-radius:99px;background:#fff;color:${C.encre};display:grid;place-items:center;font-size:44px;letter-spacing:-.01em`, s);
tl.fromTo(u, { scale: 0, rotation: -5 }, { scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(1.8)' }, F + 0.35);
monte(ligne('qwillio.com', 622, 46, s, 'color:#fff;letter-spacing:-.01em'), F + 0.5); son(F + 0.35, 'papier', 0.5); son(F + 0.65, 'papier', 0.5);
son(F - 0.1, 'logo', 1); son(F + 0.35, 'pop', 0.8);
  duree = F + 3;
  ecranA(FIN + 0.62, 'verrou', { heure, date, notifs: notifs.map(([a, b, app], i) => avis(FIN + 1.35 + i * 0.3, a, b, app)) });
}

/** À appeler en dernier : la boucle d'image, puis `window.infos` pour le rendu. */
export function publier({ couverture: c, musique, coupures = [] }) {
  couverture = c; debutMusique = musique;
  parImage.push((t) => {
    vu = { ...suite.filter((e) => t >= e.t0).sort((a, b) => a.t0 - b.t0).pop(), t }; ecran.redessine();
    divFond.style.background = `radial-gradient(circle at 50% 42%, ${fond.a} 0%, ${fond.b} 78%)`;
    const k = tremble.v, n = Math.round(t * 60);
    boitier.position.x = Math.sin(n * 2.3) * 0.13 * k; boitier.rotation.z = Math.sin(n * 2.9) * 0.018 * k;
    axe.rotation.y = t * 1.1; for (const m of brillants) m.envMapRotation.y = tour.y;
    for (let i = 0; i < NB; i++) {
      const a = i / NB * Math.PI * 2, h = 0.22 + 2.7 * bague.v * parle(t, i * 0.9) ** 1.3 * (0.55 + 0.45 * Math.sin(a * 3 + t * 2));
      pose.position.set(Math.cos(a) * bague.r, 0, Math.sin(a) * bague.r); pose.rotation.y = -a; pose.scale.set(1, h, 1); pose.updateMatrix(); anneau.setMatrixAt(i, pose.matrix);
    }
    anneau.instanceMatrix.needsUpdate = true; cam.lookAt(vise); rendu.render(scene, cam);
  });
  // three ignore envMapIntensity quand le reflet vient de scene.environment : il se pose par matière.
  scene.traverse((o) => { if (o.material?.isMeshStandardMaterial) { o.material.envMap = studio; brillants.push(o.material); } });
  window.infos = { duree, couverture, debutMusique, coupures, sons };
}

/** Le décroché : l'image éclate en mauve, le téléphone fait un tour, la voix l'entoure. */
export function decroche(DEC, { tours = Math.PI * 2, y = -3.7, a = '#8d6bff', b = '#5a2df0', nom = 'Votre commerce', debut } = {}) {
  teinte(a, b, DEC, 0.22); son(DEC, 'boum', 1.1); son(DEC, 'cloche', 0.5); son(DEC - 0.3, 'souffle', 0.7);
  va(tel.scale, { x: 0.93, y: 0.93, z: 0.93 }, DEC - 0.35, 0.33);
  tl.to(tel.rotation, { y: tours + 0.36, x: 0.04, z: -0.05, duration: 1.15, ease: 'power3.out' }, DEC - 0.05)
    .to(tel.scale, { x: 1, y: 1, z: 1, duration: 0.8, ease: 'back.out(2.4)' }, DEC);
  va(tel.position, { x: 0, y, z: 0 }, DEC, 0.9, 'power3.out'); va(cam.position, { x: 0, y: 0.5, z: 45 }, DEC, 1, 'power3.out'); va(tour, { y: '+=3.4' }, DEC, 2.4, 'power2.out');
  ecranA(DEC, 'appel', { nom, debut });
}
/** Le téléphone tombe dans l'image. */
export function tombe(t, { y = -1.2, s = 1, ry = -0.42 } = {}) {
  tl.set(tel.scale, { x: s, y: s, z: s }, 0).fromTo(tel.position, { x: 3, y: 22, z: 6 }, { x: 0, y, z: 0, duration: 0.6, ease: 'power3.out' }, t)
    .fromTo(tel.rotation, { x: -1.6, y: 2.4, z: 0.9 }, { x: -0.12, y: ry, z: 0.06, duration: 0.95, ease: 'power4.out' }, t);
  son(t, 'souffle', 0.9); son(t + 0.4, 'boum', 0.8);
}

/** La vibration et la sonnerie, `n` fois à partir de `t`. */
export const sonneries = (t, n = 1, pas = 0.93) => { for (let i = 0; i < n; i++) sonne(t + i * pas); };
/** Le téléphone revient du bas de l'image. `tours` : un multiple de deux pi. */
export function revient(t, { y = -2.6, s = 1, tours = 0, d = 0.8 } = {}) {
  tl.set(tel.scale, { x: s, y: s, z: s }, t).set(tel.position, { x: 0, y: -26, z: 4 }, t).set(tel.rotation, { x: 1.2, y: tours - 1.6, z: -0.5 }, t);
  va(tel.position, { y, z: 0 }, t + 0.01, d, 'power4.out'); va(tel.rotation, { x: -0.05, y: tours - 0.25, z: 0.04 }, t + 0.01, d + 0.15, 'power3.out'); son(t, 'souffle', 0.8);
}
/** Il sort de l'image. */
export const sen_va = (t, v = {}) => { va(tel.position, { y: -30, z: 6, ...v }, t, 0.55, 'power3.in'); va(tel.rotation, { x: 1.3, z: 0.6 }, t, 0.55, 'power2.in'); };
export const camera = (t, x, y, z, d = 0.7, ease = 'power3.out') => va(cam.position, { x, y, z }, t, d, ease);
/** « Rendez-vous pris » jaillit de l'écran. */
export function rendezVous(t, t1, texte, y = 6.9) {
  const k = notification('Rendez-vous pris', texte, 'maintenant', APPS.qwillio, 9);
  montre(k, t, t1 + 0.5); son(t, 'pop', 0.9);
  tl.fromTo(k.position, { x: 1.6, y: -1.4, z: 4 }, { x: 0, y, z: 5, duration: 0.7, ease: 'back.out(1.4)' }, t)
    .fromTo(k.scale, { x: 0.1, y: 0.1, z: 0.1 }, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'back.out(1.5)' }, t)
    .fromTo(k.rotation, { x: -1, y: 0.8, z: 0.3 }, { x: 0, y: 0.08, z: -0.03, duration: 0.9 }, t);
  va(k.position, { y: 18, z: 12 }, t1 - 0.05, 0.5, 'power3.in'); return k;
}
