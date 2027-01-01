import { ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { overlayHost } from './overlay-host';
import { X } from '../icons';
import { motion, AnimatePresence } from 'framer-motion';
import { t } from '../../styles/admin-theme';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  width?: string;
  footer?: ReactNode;
  /** Ce qui précède le titre (avatar, icône). */
  leading?: ReactNode;
  /** Un geste de l'en-tête, posé avant le bouton de fermeture. */
  headerAction?: ReactNode;
}

export default function SlideSheet({ open, onClose, title, subtitle, children, width = 'w-[480px]', footer, leading, headerAction }: Props) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  /* Au-dessus de la barre du bas : voir `overlay-host.ts`. */
  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`fixed right-0 top-0 bottom-0 z-[70] ${width} max-w-full flex flex-col shadow-2xl `}
            style={{ background: t.panelSolid, borderLeft: `1px solid ${t.border}` }}
            initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          >
            <div className="flex items-start justify-between gap-3 p-6" style={{ borderBottom: `1px solid ${t.border}` }}>
              <div className="flex min-w-0 items-center gap-3">
                {leading}
                <div className="min-w-0">
                  <h2 className="text-base font-semibold" style={{ color: t.text }}>{title}</h2>
                  {subtitle && <p className="text-xs mt-0.5" style={{ color: t.textSec }}>{subtitle}</p>}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {headerAction}
                <button onClick={onClose} aria-label="Fermer" className="transition-colors p-1 hover:opacity-80" style={{ color: t.textSec }}>
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6">{children}</div>
            {footer && (
              <div className="p-6 flex gap-3" style={{ borderTop: `1px solid ${t.border}` }}>{footer}</div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    overlayHost(),
  );
}
