import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Lang } from '../../../i18n';
import { pick } from '../../../lib/locale';
import { SCENES, WORD_MS, timing, type Scene } from '../HeroPhones';
import { prefersReducedMotion } from '../motion/reducedMotion';
import { HIDDEN, PX_H, PX_W, paintCall, paintLock, type LockItem, type Reveal } from './phone-screens';

/**
 * Deux iPhones « Pro Max » en vraie 3D, modélisés dans le code (aucun fichier
 * de modèle à télécharger) aux proportions du grand format : 77,6 × 163 ×
 * 8,25 mm, coins de 12,5 mm.
 *   - cadre métal poli, verre noir réfléchissant, Dynamic Island, boutons
 *     latéraux (Action, volume, alimentation, commande de l'appareil photo) ;
 *   - au dos, le plateau photo pleine largeur, trois objectifs, flash, LiDAR ;
 *   - un environnement de studio (RoomEnvironment) pour que le métal et le
 *     verre aient quelque chose à refléter : c'est ce qui fait « réel ».
 * Les écrans sont des canevas 2D (phone-screens.ts) qui rejouent les scènes
 * de HeroPhones : l'appel s'écrit mot à mot à gauche, l'issue tombe en
 * notification à droite.
 *
 * Les téléphones se tournent vers le curseur, amortis, et entrent en pivotant
 * la première fois qu'ils sont vus. Hors champ ou onglet caché, rien ne tourne.
 */

/* ce qu'une réplique montre `ms` après son début : même cadence que HeroPhones,
   mais le dernier mot arrive en fondu (WORD_FADE) au lieu d'apparaître d'un coup */
const WORD_FADE = 170;
const BUBBLE_IN = 280;
function reveal(text: string, ms: number): Reveal {
  if (ms < 0) return HIDDEN;
  const total = text.split(' ').length;
  const words = Math.min(total, Math.floor(ms / WORD_MS) + 1);
  return {
    words,
    tail: Math.min(1, (ms - (words - 1) * WORD_MS) / WORD_FADE),
    enter: Math.min(1, ms / BUBBLE_IN),
  };
}

/* unités : 1 = 10 mm */
const W = 7.76;
const H = 16.3;
const D = 0.825;
const R = 1.25;
const BEZEL = 0.15;
const BEVEL = 0.075;

const EASE_OUT = (t: number) => 1 - Math.pow(1 - t, 4);

function roundedRect(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Une forme plate dont les UV couvrent exactement 0..1, pour y poser l'écran. */
function flatShape(w: number, h: number, r: number) {
  const g = new THREE.ShapeGeometry(roundedRect(w, h, r), 32);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  }
  return g;
}

type Finish = { frame: string; back: string };
/* deux finitions, pour que le duo ne ressemble pas à une copie */
const FINISHES: Finish[] = [
  { frame: '#4a5068', back: '#2f3548' },   // bleu nuit
  { frame: '#d6d6db', back: '#e2e2e6' },   // argent
];

/**
 * Le reflet du verre : une large bande diagonale très douce, peinte une fois.
 * Elle est posée sur un plan additif dont on fait glisser les UV quand le
 * téléphone tourne : la lumière du studio passe sur l'écran au lieu d'y
 * rester collée, et c'est ce glissement que l'œil lit comme « du verre ».
 */
function glareTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 256, 512);
  grad.addColorStop(0.0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.34, 'rgba(255,255,255,0)');
  /* à peine visible : plus fort, il délavait l'écran au lieu de le faire
     paraître sous verre (retour du 18/12, « la lumière reflète trop ») */
  grad.addColorStop(0.43, 'rgba(255,255,255,0.02)');
  grad.addColorStop(0.47, 'rgba(255,255,255,0.03)');
  grad.addColorStop(0.56, 'rgba(255,255,255,0.006)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** L'ombre portée : un rectangle arrondi flou, peint une fois, posé derrière le téléphone. */
function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 448;
  const g = c.getContext('2d')!;
  g.filter = 'blur(26px)';
  g.fillStyle = 'rgba(0,0,0,1)';
  const pad = 60;
  g.beginPath();
  g.roundRect(pad, pad, 256 - pad * 2, 448 - pad * 2, 30);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildPhone(finish: Finish, screen: THREE.Texture, env: THREE.Texture, glare: THREE.Texture) {
  const phone = new THREE.Group();

  /* titane brossé : métal, mais pas miroir, et sans vernis par-dessus */
  const frameMat = new THREE.MeshPhysicalMaterial({
    color: finish.frame, metalness: 1, roughness: 0.38, envMapIntensity: 0.95,
  });
  /* le dos en verre dépoli : il diffuse la lumière au lieu de la refléter */
  const backMat = new THREE.MeshPhysicalMaterial({
    color: finish.back, metalness: 0.1, roughness: 0.62, clearcoat: 0.3, clearcoatRoughness: 0.7, envMapIntensity: 0.8,
  });

  /* le corps : un rectangle arrondi extrudé, chanfreiné sur ses deux faces */
  const body = new THREE.ExtrudeGeometry(roundedRect(W - BEVEL * 2, H - BEVEL * 2, R - BEVEL), {
    depth: D - BEVEL * 2, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 8, curveSegments: 48,
  });
  body.translate(0, 0, -(D - BEVEL * 2) / 2);
  phone.add(new THREE.Mesh(body, [backMat, frameMat]));

  /* la face avant : verre noir, puis l'écran, puis un reflet ajouté par-dessus */
  const front = D / 2;
  const glass = new THREE.Mesh(
    flatShape(W - 0.05, H - 0.05, R - 0.025),
    new THREE.MeshPhysicalMaterial({ color: '#050507', roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1 }),
  );
  glass.position.z = front + 0.002;
  phone.add(glass);

  const display = new THREE.Mesh(
    flatShape(W - BEZEL * 2, H - BEZEL * 2, R - BEZEL),
    /* un écran n'est jamais blanc pur : légèrement en dessous, il se lit comme
       une dalle allumée derrière un verre plutôt qu'un autocollant */
    new THREE.MeshBasicMaterial({ map: screen, toneMapped: false, color: new THREE.Color(0.86, 0.86, 0.87) }),
  );
  display.position.z = front + 0.004;
  phone.add(display);

  /* Dynamic Island */
  const island = new THREE.Mesh(
    flatShape(2.0, 0.6, 0.3),
    new THREE.MeshPhysicalMaterial({ color: '#000', roughness: 0.15, clearcoat: 1, envMapIntensity: 0.6 }),
  );
  island.position.set(0, H / 2 - BEZEL - 0.62, front + 0.006);
  phone.add(island);

  /* le reflet du verre : additif, il n'assombrit jamais l'écran, il y ajoute la lumière du studio */
  const sheen = new THREE.Mesh(
    flatShape(W - 0.05, H - 0.05, R - 0.025),
    new THREE.MeshStandardMaterial({
      color: '#000', roughness: 0.04, metalness: 0, envMap: env, envMapIntensity: 0.1,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  sheen.position.z = front + 0.008;
  phone.add(sheen);

  /* la bande de lumière qui glisse sur le verre (voir glareTexture) */
  const glareMap = glare.clone();
  glareMap.needsUpdate = true;
  glareMap.repeat.set(0.5, 0.5);
  const glareMesh = new THREE.Mesh(
    flatShape(W - 0.05, H - 0.05, R - 0.025),
    new THREE.MeshBasicMaterial({
      map: glareMap, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }),
  );
  glareMesh.position.z = front + 0.01;
  phone.add(glareMesh);
  phone.userData.glare = glareMap;

  /* boutons latéraux : des pilules couchées dans le cadre */
  const button = (side: -1 | 1, y: number, len: number, mat: THREE.Material = frameMat) => {
    const g = new THREE.CapsuleGeometry(0.055, len, 6, 16);
    const m = new THREE.Mesh(g, mat);
    m.scale.set(1, 1, 1.9);
    m.position.set(side * (W / 2 + 0.012), y, 0);
    phone.add(m);
  };
  button(-1, 4.9, 0.55);                 // Action
  button(-1, 3.65, 1.05);                // volume +
  button(-1, 2.35, 1.05);                // volume -
  button(1, 3.2, 1.65);                  // alimentation
  button(1, -1.6, 0.9, new THREE.MeshPhysicalMaterial({ color: '#1b1d24', roughness: 0.1, clearcoat: 1, metalness: 0.2 })); // commande photo

  /* le dos : plateau photo pleine largeur */
  const back = -D / 2;
  const plateauH = 3.35;
  const plateau = new THREE.ExtrudeGeometry(roundedRect(W - 0.3, plateauH, R - 0.15), {
    depth: 0.06, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 4, curveSegments: 32,
  });
  const plateauMesh = new THREE.Mesh(plateau, [backMat, frameMat]);
  plateauMesh.position.set(0, H / 2 - 0.15 - plateauH / 2, back - 0.1);
  phone.add(plateauMesh);

  const lensRing = new THREE.MeshPhysicalMaterial({ color: '#2a2c33', metalness: 1, roughness: 0.25, envMapIntensity: 1.2 });
  const lensGlass = new THREE.MeshPhysicalMaterial({ color: '#05060c', roughness: 0.02, clearcoat: 1, iridescence: 0.6, iridescenceIOR: 1.6, envMapIntensity: 1.4 });
  const lensZ = back - 0.16;
  const lensY = H / 2 - 0.15 - plateauH / 2;
  const lens = (x: number, y: number) => {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.64, 0.16, 48), lensRing);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y, lensZ);
    phone.add(ring);
    const g = new THREE.Mesh(new THREE.CircleGeometry(0.44, 48), lensGlass);
    g.rotation.y = Math.PI;
    g.position.set(x, y, lensZ - 0.081);
    phone.add(g);
  };
  /* vu de dos, le bloc est à gauche : il est donc à +x dans le repère du téléphone */
  lens(2.55, lensY + 0.75);
  lens(2.55, lensY - 0.75);
  lens(1.3, lensY);
  const dot = (x: number, y: number, r: number, color: string) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshPhysicalMaterial({ color, roughness: 0.2, clearcoat: 1 }));
    m.rotation.y = Math.PI;
    m.position.set(x, y, back - 0.165);
    phone.add(m);
  };
  dot(0.35, lensY + 0.7, 0.2, '#e8e2cf');   // flash
  dot(0.35, lensY - 0.7, 0.18, '#0b0c10');  // LiDAR

  return phone;
}

export default function Phones3D({ lang, onFail, className = '' }: { lang: Lang; onFail?: () => void; className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      onFail?.();
      return;
    }
    const reduced = prefersReducedMotion();
    const fine = typeof matchMedia !== 'undefined' && matchMedia('(hover: hover) and (pointer: fine)').matches;
    /* 1,5 et non 2 : le canevas couvre presque toute la largeur de la page, et en
       densité 2 il calculait quatre fois plus de pixels pour une netteté que les
       matériaux flous du métal et du verre ne montrent pas */
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    /* sous 1 : le titane et l'écran étaient surexposés (« trop éclairés », 19/12) */
    renderer.toneMappingExposure = 0.88;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
    scene.environment = env;

    const camera = new THREE.PerspectiveCamera(26, 1, 1, 200);
    camera.position.set(0, 0, 46);

    /* un éclairage de studio produit : une grande lumière douce en haut à gauche,
       un débouché froid à droite, et deux liserés derrière, teintés du ciel
       mais assez faibles pour que le titane reste du titane */
    const key = new THREE.DirectionalLight('#fff6ee', 0.85);
    key.position.set(-8, 12, 16);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#dfe6ff', 0.45);
    fill.position.set(12, -2, 10);
    scene.add(fill);
    const top = new THREE.DirectionalLight('#ffffff', 0.45);
    top.position.set(0, 20, 2);
    scene.add(top);
    const rim = new THREE.DirectionalLight('#b8a6ff', 0.95);
    rim.position.set(10, 4, -14);
    scene.add(rim);
    const rim2 = new THREE.DirectionalLight('#8a96ff', 0.55);
    rim2.position.set(-12, -6, -10);
    scene.add(rim2);

    /* les deux écrans */
    const makeScreen = () => {
      const c = document.createElement('canvas');
      c.width = PX_W;
      c.height = PX_H;
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return { c, ctx: c.getContext('2d')!, t };
    };
    const callScreen = makeScreen();
    const lockScreen = makeScreen();

    const glare = glareTexture();
    const left = buildPhone(FINISHES[0], callScreen.t, env, glare);
    const right = buildPhone(FINISHES[1], lockScreen.t, env, glare);
    const rig = new THREE.Group();
    const leftPivot = new THREE.Group();
    const rightPivot = new THREE.Group();
    /* l'ombre suit le pivot mais pas la flottaison : quand le téléphone monte,
       elle reste en place et s'éclaircit, comme une vraie ombre portée */
    const shadowTex = shadowTexture();
    const makeShadow = () => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(W * 1.55, H * 1.45),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.5, depthWrite: false, color: '#0b0a26' }),
      );
      m.position.set(0.9, -1.1, -3.2);
      return m;
    };
    const leftShadow = makeShadow();
    const rightShadow = makeShadow();
    leftPivot.add(leftShadow, left);
    rightPivot.add(rightShadow, right);
    rig.add(leftPivot, rightPivot);
    scene.add(rig);

    const layout = (aspect: number) => {
      /* sur un écran étroit les téléphones se rapprochent et se chevauchent un peu */
      const spread = aspect < 0.9 ? 3.4 : 5.1;
      leftPivot.position.set(-spread, 0.55, 0);
      rightPivot.position.set(spread, -0.55, -0.6);
      camera.position.z = aspect < 0.9 ? 54 : 46;
    };

    /* images de l'écran verrouillé */
    let wallpaper: HTMLImageElement | null = null;
    let icon: HTMLImageElement | null = null;
    let lockDirty = true;
    const load = (src: string, set: (i: HTMLImageElement) => void) => {
      const i = new Image();
      i.decoding = 'async';
      i.onload = () => { set(i); lockDirty = true; };
      i.src = src;
    };
    load('/ios-kit/wallpaper.webp', (i) => { wallpaper = i; });
    load('/app-icon.svg', (i) => { icon = i; });

    const scenes = SCENES[lang];
    /* les libellés des touches de l'app Téléphone, dans la langue de la page */
    const keyLabels = pick(lang,
      ['haut-parleur', 'FaceTime', 'silence', 'ajouter', 'fin', 'clavier'],
      ['speaker', 'FaceTime', 'mute', 'add', 'end', 'keypad'],
      ['luidspreker', 'FaceTime', 'stil', 'voeg toe', 'beëindig', 'toetsen']);
    const date = pick(lang, 'mardi 24 novembre', 'Tuesday 24 November', 'dinsdag 24 november');
    const now = pick(lang, 'maintenant', 'now', 'nu');
    const ago = (n: number) => pick(lang, `il y a ${n} min`, `${n}m ago`, `${n} min geleden`);

    /* l'horloge des scènes, comme HeroPhones : un appel, sa notification, le suivant */
    let k = 0;
    let ms = reduced ? 1e6 : 0;
    let lastCall = '';
    let lastLockKey = '';
    let notifEnter = 1;
    const paint = (dt: number) => {
      if (!reduced) {
        ms += dt;
        if (ms >= timing(scenes[k % scenes.length]).total) { k += 1; ms = 0; }
      }
      const cur: Scene = scenes[k % scenes.length];
      const t = timing(cur);
      const caller = reduced ? { words: 99, tail: 1, enter: 1 } : reveal(cur.caller, ms);
      const agent = reduced ? { words: 99, tail: 1, enter: 1 } : reveal(cur.agent, ms - t.agentAt);
      const secs = 14 + Math.floor(ms / 1000);
      /* pendant un fondu, l'écran est repeint à chaque image ; au repos, seulement quand il change */
      const moving = caller.tail < 1 || caller.enter < 1 || agent.tail < 1 || (agent.words > 0 && agent.enter < 1);
      const callKey = `${k}|${caller.words}|${agent.words}|${secs}`;
      if (moving || callKey !== lastCall) {
        paintCall(callScreen.ctx, cur, caller, agent, secs, keyLabels);
        callScreen.t.needsUpdate = true;
        lastCall = callKey;
      }
      const count = reduced ? scenes.length : (k % scenes.length) + (ms >= t.doneAt ? 1 : 0);
      const items: LockItem[] = scenes.slice(0, count).reverse().slice(0, 4).map((sc, pos) => ({
        top: sc.biz, title: sc.title, desc: sc.desc, time: pos === 0 ? now : ago(pos * 4),
      }));
      const lockKey = `${Math.floor(k / scenes.length)}|${count}`;
      if (lockKey !== lastLockKey) { notifEnter = reduced ? 1 : 0; lastLockKey = lockKey; lockDirty = true; }
      if (notifEnter < 1) { notifEnter = Math.min(1, notifEnter + dt / 560); lockDirty = true; }
      if (lockDirty) {
        paintLock(lockScreen.ctx, { date, items, wallpaper, icon, enter: notifEnter });
        lockScreen.t.needsUpdate = true;
        lockDirty = false;
      }
    };

    /* le curseur, lu sur toute la fenêtre : les téléphones regardent là où il est */
    const target = { x: 0, y: 0 };
    const look = { x: 0, y: 0 };
    /* la dernière fois que le curseur a bougé, et que la page a défilé : les
       téléphones ne tournent à pleine cadence que quand on les regarde bouger */
    let lastInput = -Infinity;
    let lastScroll = -Infinity;
    const onScroll = () => { lastScroll = performance.now(); };
    window.addEventListener('scroll', onScroll, { passive: true });
    const onMove = (e: PointerEvent) => {
      target.x = (e.clientX / window.innerWidth) * 2 - 1;
      target.y = (e.clientY / window.innerHeight) * 2 - 1;
      lastInput = performance.now();
    };
    if (fine && !reduced) window.addEventListener('pointermove', onMove, { passive: true });

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      layout(camera.aspect);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let visible = false;
    let raf = 0;
    let last = performance.now();
    let introStart = -1;
    let paintAcc = 30;
    const INTRO_MS = 1600;
    /* cadence adaptative, mesurée le 19/12 : le reste de la page défile à 60 i/s,
       seul le haut ralentit, là où le ciel et cette scène tournent ensemble.
       Pleine cadence pendant l'entrée et quand le curseur les fait tourner ;
       au repos (un balancement lent) et pendant un défilement, une image sur
       deux suffit à l'œil et rend la moitié de la carte graphique à la page. */
    let lastRender = -Infinity;
    const frame = (t: number) => {
      const lively = t - lastInput < 700 || introStart < 0 || t - introStart < INTRO_MS;
      const scrolling = t - lastScroll < 160;
      if (t - lastRender < (lively && !scrolling ? 0 : 31)) { raf = requestAnimationFrame(frame); return; }
      lastRender = t;
      const dt = Math.min(64, t - last);
      last = t;
      /* l'écran est une image de 1,7 Mpx renvoyée à la carte graphique à chaque
         repeinte : pendant un fondu de mots, une sur deux suffit à l'œil, et
         l'horloge garde le temps réel (dt cumulé) */
      paintAcc += dt;
      if (paintAcc >= 30) { paint(paintAcc); paintAcc = 0; }

      if (introStart < 0) introStart = t;
      const intro = reduced ? 1 : EASE_OUT(Math.min(1, (t - introStart) / INTRO_MS));

      /* amorti critique : réactif sans jamais sauter, même sur un geste brusque */
      const a = 1 - Math.exp(-dt / 140);
      look.x += (target.x - look.x) * a;
      look.y += (target.y - look.y) * a;
      const idle = reduced ? 0 : t / 1000;
      const sway = fine ? 0 : Math.sin(idle * 0.5) * 0.35;

      rig.rotation.y = (look.x + sway) * 0.42;
      rig.rotation.x = look.y * 0.22;
      leftPivot.rotation.set(0.04, 0.3 + (1 - intro) * -1.6, -0.035);
      rightPivot.rotation.set(0.04, -0.3 + (1 - intro) * 1.6, 0.035);
      left.position.y = Math.sin(idle * 0.95) * 0.18;
      right.position.y = Math.sin(idle * 0.85 + 1.4) * 0.18;
      (leftShadow.material as THREE.MeshBasicMaterial).opacity = 0.5 * intro - left.position.y * 0.12;
      (rightShadow.material as THREE.MeshBasicMaterial).opacity = 0.5 * intro - right.position.y * 0.12;
      rig.position.y = (1 - intro) * -2;

      /* le reflet glisse avec l'angle du téléphone face à la caméra */
      for (const [ph, pivot] of [[left, leftPivot], [right, rightPivot]] as const) {
        const g = ph.userData.glare as THREE.Texture;
        const yaw = rig.rotation.y + pivot.rotation.y;
        const pitch = rig.rotation.x + pivot.rotation.x;
        g.offset.set(0.25 - yaw * 0.32, 0.25 + pitch * 0.4 + ph.position.y * 0.02);
      }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    };
    const run = () => {
      cancelAnimationFrame(raf);
      if (visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
    };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }, { rootMargin: '120px' });
    io.observe(host);
    const onVis = () => run();
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('scroll', onScroll);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        mats.forEach((mat) => mat.dispose());
      });
      callScreen.t.dispose();
      glare.dispose();
      shadowTex.dispose();
      (left.userData.glare as THREE.Texture).dispose();
      (right.userData.glare as THREE.Texture).dispose();
      lockScreen.t.dispose();
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [lang, onFail]);

  return (
    <div
      ref={hostRef}
      className={className}
      role="img"
      aria-label={pick(
        lang,
        'Deux iPhones en 3D : à gauche, Qwillio répond à un appel mot à mot ; à droite, l’issue de chaque appel arrive en notification chez le gérant.',
        'Two 3D iPhones: on the left, Qwillio answers a call word by word; on the right, the outcome of each call lands as a notification on the owner’s phone.',
        'Twee 3D-iPhones: links beantwoordt Qwillio een oproep woord voor woord; rechts komt de uitkomst van elke oproep als melding binnen bij de zaakvoerder.',
      )}
    />
  );
}
