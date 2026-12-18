/**
 * « La page est-elle en train de défiler ? » — une seule écoute passive pour
 * tout l'accueil.
 *
 * Pendant un défilement, le navigateur doit composer chaque image à temps,
 * et les deux rendus WebGL de l'accueil (le ciel, les iPhones) se disputaient
 * la carte graphique avec lui : c'est ce qui faisait « ramer » le scroll.
 * Le ciel bouge lentement et les écrans des iPhones changent par mots :
 * suspendre leur travail le temps du geste ne se voit pas, et rend toute la
 * marge au défilement. On reprend `IDLE_MS` après le dernier événement.
 */
const IDLE_MS = 140;
let last = -Infinity;
let listening = false;

function listen() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  const mark = () => { last = performance.now(); };
  window.addEventListener('scroll', mark, { passive: true });
  window.addEventListener('wheel', mark, { passive: true });
  window.addEventListener('touchmove', mark, { passive: true });
}

export function isScrolling(now = performance.now()): boolean {
  listen();
  return now - last < IDLE_MS;
}
