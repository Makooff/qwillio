import { useSyncExternalStore } from 'react';

/**
 * LA lecture de la largeur d'écran pour le portail.
 *
 * Deux versions du portail, pas une version rétrécie: sous 768 px c'est une
 * application de téléphone (barre d'onglets, fiches en plein écran, cartes),
 * à partir de 1024 px c'est un poste de travail (tableaux, vue scindée,
 * raccourcis clavier). Entre les deux, la tablette garde la mise en page
 * poste sans la vue scindée, trop étroite pour deux colonnes lisibles.
 *
 * Les seuils sont ceux de Tailwind (`md` 768, `lg` 1024): un composant qui
 * se rend en double et un utilitaire `md:hidden` doivent basculer au même
 * pixel, sinon les deux versions coexistent ou disparaissent ensemble.
 */
export const BREAKPOINTS = { md: 768, lg: 1024 } as const;

export type Breakpoint = 'mobile' | 'tablet' | 'desktop';

function subscribeTo(query: string) {
  return (onChange: () => void) => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
    const mql = window.matchMedia(query);
    mql.addEventListener?.('change', onChange);
    return () => mql.removeEventListener?.('change', onChange);
  };
}

function snapshotOf(query: string, fallback: boolean) {
  return () => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return fallback;
    return window.matchMedia(query).matches;
  };
}

/** Vrai tant que la requête média correspond. Suit les changements en direct. */
export function useMediaQuery(query: string, fallback = false): boolean {
  return useSyncExternalStore(subscribeTo(query), snapshotOf(query, fallback), () => fallback);
}

export function breakpointFor(width: number): Breakpoint {
  if (width < BREAKPOINTS.md) return 'mobile';
  if (width < BREAKPOINTS.lg) return 'tablet';
  return 'desktop';
}

export function useBreakpoint(): { bp: Breakpoint; isMobile: boolean; isDesktop: boolean } {
  /* Sans `matchMedia` (rendu serveur, tests sans polyfill), on retombe sur le
     poste: c'est la version qui montre tout, jamais celle qui masque. */
  const mdUp = useMediaQuery(`(min-width: ${BREAKPOINTS.md}px)`, true);
  const lgUp = useMediaQuery(`(min-width: ${BREAKPOINTS.lg}px)`, true);
  const bp: Breakpoint = !mdUp ? 'mobile' : lgUp ? 'desktop' : 'tablet';
  return { bp, isMobile: bp === 'mobile', isDesktop: bp === 'desktop' };
}

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)', false);
}
