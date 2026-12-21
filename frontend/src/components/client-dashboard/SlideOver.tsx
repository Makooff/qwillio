import React, { useEffect, useRef } from 'react';
import { usePortalT } from '../../locales/portal';
import { motion, useReducedMotion } from 'framer-motion';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { X } from '../icons';

interface SlideOverProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Nom accessible du panneau; par défaut le titre. */
  ariaLabel?: string;
  /**
   * `inline`: la fiche se pose À CÔTÉ de la liste (vue scindée du poste), sans
   * voile, sans verrou de défilement ni piège à Tab: la liste reste vivante,
   * un clic sur une autre ligne change simplement la fiche.
   * `overlay` (défaut): panneau par-dessus la page; sur téléphone, il monte du
   * bas et occupe tout l'écran, comme une page d'application.
   */
  variant?: 'overlay' | 'inline';
}

/**
 * Panneau latéral partagé par les fiches de détail (appel, lead).
 * Une seule définition du voile + du panneau + du comportement clavier,
 * pour que les deux écrans restent identiques sans se copier.
 *
 * Surface: #131313 à 65 % avec flou moyen (demande du 13/09, « légèrement
 * transparent et flou » ; à 80 % sur une page sombre, rien ne passait). Le
 * voile assombrit SANS flou pour que la page derrière reste nette. Le flou
 * fort tient le gris stable quoi qu'il y ait derrière ; `bg-portal-card`
 * sans flou laissait lire la liste au travers de la fiche. L'entête porte la
 * MÊME surface que le panneau : une entête opaque sur un panneau translucide
 * se lirait comme une bande rapportée.
 *
 * Accessibilité (mêmes garanties que ConfirmDialog): Echap ferme, le
 * défilement du document est verrouillé puis restitué, le focus entre dans
 * le panneau et revient au déclencheur à la fermeture, et la navigation Tab
 * reste dans le panneau.
 */
export default function SlideOver(props: SlideOverProps) {
  return props.variant === 'inline' ? <InlinePanel {...props} /> : <OverlayPanel {...props} />;
}

function InlinePanel({ title, onClose, children, ariaLabel }: SlideOverProps) {
  const { t } = usePortalT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key === 'Escape' && tag !== 'INPUT' && tag !== 'TEXTAREA') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <motion.div
      role="region"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      aria-label={ariaLabel ?? title}
      data-testid="detail-inline"
      className="sticky top-0 self-start max-h-[calc(100dvh-64px)] overflow-y-auto rounded-2xl border border-portal-line bg-portal-card"
    >
      <div className="sticky top-0 z-10 bg-[#111113] border-b border-portal-line px-5 py-3.5 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold text-portal-ink">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('ui.closePanel')}
          className="w-8 h-8 rounded-lg bg-portal-raise flex items-center justify-center hover:bg-portal-strong transition-colors text-portal-sec hover:text-portal-ink active:scale-[0.97]"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {children}
    </motion.div>
  );
}

function OverlayPanel({ title, onClose, children, ariaLabel }: SlideOverProps) {
  const { t } = usePortalT();
  const { isMobile } = useBreakpoint();
  const reduce = useReducedMotion();
  const from = reduce ? { opacity: 0 } : isMobile ? { y: '100%' } : { x: '100%' };
  const to = reduce ? { opacity: 1 } : isMobile ? { y: 0 } : { x: 0 };
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== 'Tab') return;
      const focusables = panel.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'
      );
      if (!focusables?.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keyboard);
    return () => {
      document.removeEventListener('keydown', keyboard);
      document.body.style.overflow = overflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);
  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/40 z-50"
        onClick={onClose}
        aria-hidden="true"
      />
      <motion.div
        initial={from}
        animate={to}
        exit={from}
        transition={isMobile ? { duration: 0.32, ease: [0.32, 0.72, 0, 1] } : { type: 'spring', damping: 30, stiffness: 300 }}
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel ?? title}
        className={isMobile
          ? 'fixed inset-0 bg-portal-panel z-[65] overflow-y-auto overscroll-contain'
          : 'fixed right-0 top-0 bottom-0 w-full max-w-md bg-portal-panel/65 backdrop-blur-xl border-l border-portal-line shadow-2xl z-50 overflow-y-auto'}
        style={isMobile ? { paddingBottom: 'env(safe-area-inset-bottom)' } : undefined}
      >
        <div
          className={`sticky top-0 z-10 border-b border-portal-line px-6 py-4 flex items-center justify-between ${isMobile ? 'bg-portal-panel' : 'bg-portal-panel/65 backdrop-blur-xl'}`}
          style={isMobile ? { paddingTop: 'calc(env(safe-area-inset-top) + 12px)' } : undefined}
        >
          <h2 className="text-base font-semibold text-portal-ink">{title}</h2>
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            aria-label={t('ui.closePanel')}
            className="w-11 h-11 md:w-8 md:h-8 rounded-lg bg-portal-raise flex items-center justify-center hover:bg-portal-strong transition-colors text-portal-sec hover:text-portal-ink active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {children}
      </motion.div>
    </>
  );
}
