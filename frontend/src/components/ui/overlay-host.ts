/**
 * Où rendre une fenêtre ou un panneau qui doit passer AU-DESSUS de la barre du
 * bas (z-50) du portail.
 *
 * Posés dans la page, `Modal` et `SlideSheet` passaient sous cette barre au
 * téléphone, qui couvrait justement leur pied, c'est-à-dire leur bouton
 * d'action. Rendus dans `body`, ils perdaient les styles écrits sous
 * `[data-dashboard]` (les gélules des boutons et des menus). La racine du
 * tableau de bord est donc la cible, `body` le repli hors portail.
 */
export function overlayHost(): HTMLElement {
  return (document.querySelector('[data-dashboard]') as HTMLElement | null) ?? document.body;
}
