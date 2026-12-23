import { useEffect, useState, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, Server, ScrollText, ChevronRight, Loader2 } from '../../components/icons';
import api from '../../services/api';
import { pro } from '../../styles/pro-theme';
import { Card, SectionHead, PageHeader } from '../../components/pro/ProBlocks';
import TabLogs from '../../components/admin/TabLogs';

/**
 * Paramètres de l'admin: l'état du serveur et ses journaux.
 *
 * Les réglages du bot d'appels de prospection (horaires, quota, villes,
 * marche/arrêt) ont disparu avec le bot lui-même: plus rien n'appelle de
 * prospect automatiquement.
 */

function fmtUptime(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}j ${h}h`;
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}

// ─── Primitives ──────────────────────────────────────────────────────────────

function Row({
  icon: Icon, label, hint, open, onClick,
}: {
  icon: typeof Clock; label: string; hint?: string; open: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      className="w-full flex items-center gap-3 px-4 h-[58px] text-left transition-colors"
    >
      <span className="w-8 h-8 rounded-lg grid place-items-center flex-shrink-0"
            style={{ background: 'rgba(255,255,255,0.05)', color: pro.text }}>
        <Icon size={15} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[13px] font-medium truncate" style={{ color: pro.text }}>{label}</span>
        {hint && <span className="block text-[12px] truncate" style={{ color: pro.textTer }}>{hint}</span>}
      </span>
      <ChevronRight
        size={15}
        className="transition-transform flex-shrink-0"
        style={{ color: pro.textTer, transform: open ? 'rotate(90deg)' : 'none' }}
      />
    </button>
  );
}

function Panel({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="overflow-hidden"
        >
          <div className="px-4 pb-5 pt-1">{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

type SectionKey = 'system' | 'logs';

export default function AdminSettings() {
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<SectionKey | null>('system');
  const [sysInfo, setSysInfo] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(async () => {
    try {
      const sys = await api.get('/admin/system').catch(() => ({ data: null }));
      setSysInfo(sys.data);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const toggle = (k: SectionKey) => setOpen(o => (o === k ? null : k));

  if (loading) {
    return (
      <div className="max-w-[720px] py-20 text-center">
        <Loader2 size={20} className=" mx-auto" style={{ color: pro.textTer }} />
      </div>
    );
  }

  const uptime = typeof sysInfo?.uptime === 'number' ? fmtUptime(sysInfo.uptime as number) : '—';

  return (
    <div className="max-w-[720px] space-y-6">
      <PageHeader title="Paramètres" subtitle="L’état du serveur et ses journaux." />

      <div>
        <SectionHead title="Serveur" />
        <Card>
          <Row icon={Server} label="État du serveur" open={open === 'system'} onClick={() => toggle('system')}
               hint={`En ligne depuis ${uptime}`} />
          <Panel open={open === 'system'}>
            {sysInfo ? (
              <div className="grid grid-cols-2 gap-2 text-[12.5px]" style={{ color: pro.textSec }}>
                <span>Base : {String(sysInfo.db ?? '—')}</span>
                <span>Node {String(sysInfo.nodeVersion ?? '—')}</span>
                <span>Env {String(sysInfo.env ?? '—')}</span>
                <span>{String(sysInfo.clients ?? '—')} clients</span>
                <span>{String(sysInfo.prospects ?? '—')} prospects</span>
              </div>
            ) : (
              <p className="text-[13px]" style={{ color: pro.textTer }}>État indisponible.</p>
            )}
          </Panel>

          <div style={{ borderTop: `1px solid ${pro.border}` }}>
            <Row icon={ScrollText} label="Journaux" open={open === 'logs'} onClick={() => toggle('logs')}
                 hint="Erreurs et activité du serveur" />
            <Panel open={open === 'logs'}>
              <TabLogs active={open === 'logs'} />
            </Panel>
          </div>
        </Card>
      </div>
    </div>
  );
}
