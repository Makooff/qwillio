import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import api from '../../services/api';
import { fetchLive, invalidateLive } from '../../services/liveData';
import AssistantChat from './AssistantChat';
import { announceReceptionistChanged } from './assistant-events';
import { CheckCircle2, Clock, XCircle } from '../icons';
import { usePortalT } from '../../locales/portal';

/* Au-dessus de la barre du bas du téléphone (z-50), comme `SlideSheet`. */

/**
 * Le chat de configuration, ouvert de N'IMPORTE QUELLE page du portail
 * (demande du 21/12/2026: « le chat en coin de page, omniprésent »).
 *
 * Sur téléphone il s'ouvre depuis la barre du bas et prend l'écran; sur poste,
 * depuis la bulle en bas à droite, en panneau à droite. Il lit ce dont son
 * entête a besoin (entreprise, forfait, numéro, minutes, portrait) au premier
 * affichage seulement, depuis le même cache que les pages.
 *
 * Il écrit par le serveur, jamais par une page: une ligne de tarif confirmée
 * depuis une photo part par le PUT partiel des réglages, avec la seule clé
 * `items`, et la page Réceptionniste ouverte derrière est prévenue.
 */

interface Snapshot {
  businessName: string;
  planLabel: string;
  isTrial: boolean;
  phone: string | null;
  quota: { used: number; total: number };
  isFr: boolean;
  avatarUrl: string | null;
  setupComplete: boolean;
  transfer: 'ok' | 'pending' | 'off';
}

async function readSnapshot(): Promise<Snapshot> {
  const [ov, st, ch] = await Promise.all([
    fetchLive<any>('/my-dashboard/overview').catch(() => null),
    fetchLive<any>('/my-dashboard/settings').catch(() => null),
    fetchLive<any>('/my-dashboard/characters').catch(() => null),
  ]);
  const client = ov?.client ?? {};
  const plan = String(client.planType || 'starter');
  const characters: Array<{ id: string; avatar?: string }> = Array.isArray(ch?.characters) ? ch.characters : [];
  const character = characters.find(c => c.id === st?.characterId) ?? characters[0];
  return {
    businessName: st?.businessName || client.businessName || '',
    planLabel: plan.charAt(0).toUpperCase() + plan.slice(1),
    isTrial: !!client.isTrial,
    phone: client.vapiPhoneNumber || st?.vapiPhoneNumber || null,
    quota: { used: ov?.minutes?.used || 0, total: ov?.minutes?.quota || st?.monthlyMinutesQuota || 0 },
    isFr: (st?.agentLanguage || 'fr') !== 'en',
    avatarUrl: character?.avatar || null,
    setupComplete: !!(st?.businessName && st?.businessType && st?.hours),
    transfer: st?.forwardingVerifiedAt && st?.transferNumber ? 'ok' : st?.forwardingStatus === 'pending' ? 'pending' : 'off',
  };
}

export default function ClientAssistantPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = usePortalT();
  const reduceMotion = useReducedMotion();
  const [snap, setSnap] = useState<Snapshot | null>(null);

  const refresh = useCallback(() => {
    readSnapshot().then(setSnap).catch(() => { /* l'entête garde ses replis */ });
  }, []);

  useEffect(() => { if (open && !snap) refresh(); }, [open, snap, refresh]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const changed = useCallback(() => {
    invalidateLive('/my-dashboard/');
    announceReceptionistChanged();
    refresh();
  }, [refresh]);

  const addItems = useCallback(async (rows: { category: string; name: string; price: string }[]) => {
    try {
      /* Relue fraîche: la page Réceptionniste a pu changer la liste depuis. */
      invalidateLive('/my-dashboard/settings');
      const current = await fetchLive<any>('/my-dashboard/settings');
      const items = Array.isArray(current?.items) ? current.items : [];
      await api.put('/my-dashboard/settings', { items: [...items, ...rows] });
    } finally {
      changed();
    }
  }, [changed]);

  const badge = snap && (
    snap.transfer === 'ok' ? (
      <span className="flex items-center gap-1 text-[12px] text-emerald-400 flex-shrink-0">
        <CheckCircle2 size={12} aria-hidden="true" /> {t('rc.transfer')}
      </span>
    ) : snap.transfer === 'pending' ? (
      <span className="flex items-center gap-1 text-[12px] text-amber-400 flex-shrink-0">
        <Clock size={12} aria-hidden="true" /> {t('rc.transfer')}
      </span>
    ) : (
      <span className="flex items-center gap-1 text-[12px] text-portal-sec flex-shrink-0">
        <XCircle size={12} aria-hidden="true" /> {t('rc.transfer')}
      </span>
    )
  );

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="assistant-scrim"
            className="fixed inset-0 z-[60] bg-black/50 hidden md:block"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            key="assistant-panel"
            role="dialog"
            aria-modal="true"
            aria-label={t('nav.assistant')}
            className="fixed inset-0 z-[61] md:inset-y-3 md:right-3 md:left-auto md:w-[440px] md:rounded-2xl overflow-hidden border-white/[0.08] md:border bg-[#0a0a0a] shadow-[0_24px_64px_rgba(0,0,0,0.5)]"
            style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 24 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <AssistantChat
              variant="panel"
              onClose={onClose}
              isFr={snap?.isFr ?? true}
              avatarUrl={snap?.avatarUrl ?? null}
              businessName={snap?.businessName}
              planLabel={snap?.planLabel}
              isTrial={snap?.isTrial}
              phone={snap?.phone}
              quota={snap?.quota}
              numberBadge={badge}
              setupComplete={snap?.setupComplete ?? true}
              onConfigChanged={changed}
              onItemsExtracted={rows => { void addItems(rows); }}
            />
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
