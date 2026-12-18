/**
 * Le ciel du hero « Signal » en CSS pur : ce qui se voit AVANT le shader.
 *
 * Il est peint à trois moments et doit être identique aux trois, sinon le
 * chargement saute : l'écran d'attente de la route d'accueil (le code de la
 * page n'est pas encore arrivé), le fond du hero avant la première image
 * WebGL, et le fond de secours quand WebGL manque. Ce fichier ne dépend de
 * rien pour que `App.tsx` l'importe sans tirer la page entière.
 *
 * Mêmes masses que le shader : bande claire en diagonale, pervenche à gauche,
 * indigo à droite, bas bleu nuit. Il couvre UN écran de haut.
 */
const sky = (c: string[]) => [
  `radial-gradient(90% 60% at 0% 100%, ${c[0]} 0%, ${c[0]}00 70%)`,
  `linear-gradient(to bottom, ${c[1]}00 50%, ${c[1]} 100%)`,
  `linear-gradient(28deg, ${c[2]} 0%, ${c[3]} 28%, ${c[4]} 50%, ${c[5]} 68%, ${c[6]} 100%)`,
].join(', ');

/* Les teintes sombres sont les claires multipliées par (0,30 ; 0,30 ; 0,42),
   le même « night » que le shader : le ciel s'assombrit sans changer de forme. */
export const SKY_FALLBACK = sky(['#0b1a69', '#2a2470', '#5b6ae6', '#8a98ef', '#d9e1fb', '#a3a2f8', '#7271f3']);
export const SKY_FALLBACK_DARK = sky(['#03082c', '#0d0b2f', '#1b2061', '#292e64', '#414469', '#313168', '#222266']);

/** Le ciel de secours du thème en cours (réglé, ou hérité du système). */
export function skyFallback(): string {
  if (typeof document === 'undefined') return SKY_FALLBACK;
  const attr = document.documentElement.getAttribute('data-theme');
  const dark = attr ? attr === 'dark' : typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
  return dark ? SKY_FALLBACK_DARK : SKY_FALLBACK;
}
