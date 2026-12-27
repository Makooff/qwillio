/* Petit moteur : chaque film est une timeline GSAP en pause, que le rendu avance
   image par image (window.aller). Rien ne dépend de l'horloge, donc deux rendus
   donnent la même vidéo. `son()` note les bruitages au même endroit que l'image. */
const Q = new URLSearchParams(location.search);
const W = 1080, H = +(Q.get('h') || 1920);
const T = 60 / 108; // un temps de la musique (public/music-minimal.mp3, 108 bpm)
const C = { mauve: '#7349FE', violet: '#CD6BFB', noir: '#0A0A0A', encre: '#0A0A0A', creme: '#FDFCFC', rouge: '#EF4444', vert: '#22C55E', lift: '#B9A8FF' };
gsap.registerPlugin(CustomEase);
CustomEase.create('claque', 'M0,0 C0.05,0.9 0.12,1 1,1');
CustomEase.create('doux', '0.16,1,0.3,1');
CustomEase.create('tiroir', '0.77,0,0.175,1');
const cadre = document.getElementById('cadre');
const sons = [], parImage = [];
const son = (t, type, v = 1) => sons.push({ t: +t.toFixed(4), type, v });
let graine = 7;
const hasard = (a = 0, b = 1) => { graine = (graine * 16807) % 2147483647; return a + (graine / 2147483647) * (b - a); };
const tl = gsap.timeline({ paused: true, defaults: { ease: 'doux', duration: 0.6 } });

function el(html, style = '', parent = cadre, cls = 'abs') {
  const d = document.createElement('div');
  d.className = cls; d.style.cssText = style; d.innerHTML = html; parent.appendChild(d); return d;
}
/** Un plan : fond plein cadre et scène centrée, visible de t0 à t1. */
function plan(t0, t1, fond, encre = '#fff') {
  const p = el('', `background:${fond};color:${encre};visibility:hidden`, cadre, 'plein');
  p.scene = el('', '', p, 'scene');
  tl.set(p, { visibility: 'visible' }, t0);
  if (t1) tl.set(p, { visibility: 'hidden' }, t1);
  return p;
}
const mots = (t) => t.split(' ').map((w) => `<span class="m"><i>${w}</i></span>`).join(' ');
const lettres = (t) => [...t].map((c) => `<span class="ch">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
/** Un texte qui remplit exactement la largeur demandée. */
function gros(txt, y, parent, { largeur = 980, max = 520, couleur = 'inherit', cls = '', x = 540 } = {}) {
  const d = el(lettres(txt), `color:${couleur};font-size:200px;left:0`, parent, `abs gros ${cls}`);
  const taille = Math.min(max, 200 * largeur / d.getBoundingClientRect().width);
  d.style.fontSize = `${taille}px`;
  const w = d.getBoundingClientRect().width;
  d.style.left = `${x - w / 2 - taille * 0.02}px`;
  d.style.top = `${y - taille * 0.45}px`;
  return d;
}
const ligne = (txt, y, taille, parent, style = '') => el(mots(txt), `top:${y}px;font-size:${taille}px;letter-spacing:-.035em;line-height:1.08;${style}`, parent, 'abs c');
const monte = (d, t, { pas = 0.05, duree = 0.6 } = {}) => tl.fromTo(d.querySelectorAll('.m>i'), { yPercent: 115 }, { yPercent: 0, duration: duree, stagger: pas }, t);
const sort = (d, t, duree = 0.28) => tl.to(d.querySelectorAll('.m>i'), { yPercent: -115, duration: duree, ease: 'power3.in', stagger: 0.02 }, t);
const claque = (d, t, de = 1.35) => tl.fromTo(d, { scale: de }, { scale: 1, duration: 0.45, ease: 'claque' }, t);
function secousse(cible, t, force = 18, duree = 0.35) {
  const n = Math.round(duree * 30);
  for (let i = 0; i <= n; i++) {
    const k = force * (1 - i / n) ** 1.6;
    tl.set(cible, { x: i === n ? 0 : hasard(-k, k), y: i === n ? 0 : hasard(-k, k) }, t + i / 30);
  }
}
const TEL = '<svg width="50" height="50" viewBox="0 0 24 24" fill="#fff"><path d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.4 0 .7-.2 1z"/></svg>';
/** L'appel entrant. `sonne(t)` le fait vibrer. */
function appel(parent, y, nom = 'Nouveau client') {
  const c = el(`<div class="abs" style="left:46px;top:38px;font-size:30px;font-weight:400;color:#C7C7CC">Appel entrant</div>
    <div class="abs" style="left:46px;top:78px;font-size:54px;letter-spacing:-.02em;white-space:nowrap">${nom}</div>
    <div class="rond" style="right:178px;background:${C.rouge}"><div style="transform:rotate(135deg);height:50px">${TEL}</div></div>
    <div class="rond vert" style="right:46px;background:${C.vert}"><div style="height:50px">${TEL}</div></div>`, `top:${y}px`, parent, 'carte');
  c.sonne = (t, v = 1) => {
    son(t, 'sonne', v);
    for (let i = 0; i < 14; i++) tl.set(c, { rotation: i === 13 ? 0 : (i % 2 ? 1 : -1) * 1.7 * (1 - i / 16), x: i === 13 ? 0 : (i % 2 ? 7 : -7) }, t + i / 30);
  };
  return c;
}
/** Une onde de voix, dessinée à chaque image. `amp(t)` va de 0 à 1. */
function onde(parent, y, { n = 41, large = 900, haut = 260, couleur = '#fff', amp = () => 1, x = 540 } = {}) {
  const pas = large / n, g = el('', `left:${x - large / 2}px;top:${y}px;width:${large}px;height:0`, parent);
  const b = Array.from({ length: n }, (_, i) => el('', `left:${i * pas + pas * 0.2}px;width:${pas * 0.6}px;border-radius:99px;background:${couleur}`, g));
  parImage.push((t) => {
    const a = amp(t);
    b.forEach((e, i) => {
      const u = i / (n - 1) * 2 - 1, enveloppe = Math.exp(-u * u * 2.6);
      const v = Math.abs(Math.sin(t * 9 + i * 0.7) * 0.55 + Math.sin(t * 15.3 - i * 1.1) * 0.35 + Math.sin(t * 5.1 + i * 0.27) * 0.3);
      const h = Math.max(pas * 0.6, haut * enveloppe * v * a);
      e.style.height = `${h}px`; e.style.top = `${-h / 2}px`;
    });
  });
  return g;
}
/** La fin commune : un disque recouvre l'image, les deux lobes du logo se rejoignent. */
function fin(t, { x = 540, y = 675, fond = C.creme, encre = C.encre } = {}) {
  const p = plan(t, 0, fond, encre), cy = H / 2 - 675 + y;
  tl.fromTo(p, { clipPath: `circle(0px at ${x}px ${cy}px)` }, { clipPath: `circle(1800px at ${x}px ${cy}px)`, duration: 0.7, ease: 'power3.inOut' }, t);
  const s = p.scene, r = 118, Y = 470;
  const a = el('', `left:${540 - 58 - r}px;top:${Y - r}px;width:${2 * r}px;height:${2 * r}px;border-radius:999px;background:#7A5FFF;mix-blend-mode:multiply`, s);
  const b = el('', `left:${540 + 58 - r}px;top:${Y - r}px;width:${2 * r}px;height:${2 * r}px;border-radius:999px;background:#CD6BFB;mix-blend-mode:multiply`, s);
  const l = el('<img src="../../frontend/public/qwillio-logo-512.svg" style="width:388px;height:388px;display:block">', `left:346px;top:${Y - 194}px`, s);
  tl.fromTo(a, { x: -760, scaleX: 1.5 }, { x: 0, scaleX: 1, duration: 0.75, ease: 'claque' }, t + 0.35)
    .fromTo(b, { x: 760, scaleX: 1.5 }, { x: 0, scaleX: 1, duration: 0.75, ease: 'claque' }, t + 0.35)
    .fromTo(l, { opacity: 0 }, { opacity: 1, duration: 0.18, ease: 'none' }, t + 0.72)
    .to([a, b], { opacity: 0, duration: 0.1 }, t + 0.9)
    .fromTo(l, { scale: 1.1 }, { scale: 1, duration: 0.7 }, t + 0.72);
  monte(ligne('Qwillio', 640, 150, s), t + 0.75);
  monte(ligne('La réceptionniste IA.', 815, 54, s), t + 0.95);
  const u = el('Essai gratuit de 7 jours', `left:265px;top:945px;width:550px;height:104px;border-radius:99px;background:${encre};color:${fond};display:grid;place-items:center;font-size:42px;letter-spacing:-.01em`, s);
  tl.fromTo(u, { scale: 0, rotation: -5 }, { scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(1.8)' }, t + 1.2);
  monte(ligne('qwillio.com', 1085, 44, s, 'color:#58534C;letter-spacing:-.01em'), t + 1.35);
  son(t, 'souffle', 1); son(t + 0.6, 'logo', 1); son(t + 1.2, 'pop', 0.8);
  return t + 3.3;
}
let duree = 0, couverture = 0, debutMusique = 0;
window.aller = async (t) => {
  tl.time(t, true);
  for (const f of parImage) await f(t);
};
