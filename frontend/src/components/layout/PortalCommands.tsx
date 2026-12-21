import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Search, Phone, CornerDownLeft } from '../icons';
import api from '../../services/api';
import { usePortalT } from '../../locales/portal';
import type { PortalNavEntry } from './portalNav';
import { OPEN_SHORTCUTS_EVENT } from '../client/HelpMenu';

/**
 * Le clavier du portail: palette de commandes (Ctrl/Cmd+K), « g » puis une
 * touche pour changer de page, « / » pour la recherche de la page, « ? » pour
 * l'aide. Pensé pour le poste; sur téléphone, sans clavier, rien ne s'affiche.
 *
 * Les raccourcis ne s'ANIMENT pas: un geste répété cent fois par jour doit
 * répondre tout de suite. Seule la palette fait un fondu court à l'ouverture.
 */

interface CallerHit { key: string; name: string; number: string }

const isTyping = (el: EventTarget | null) => {
  const node = el as HTMLElement | null;
  if (!node) return false;
  const tag = node.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable;
};

/** Normalise pour comparer sans accents ni casse. */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function PortalCommands({ entries }: { entries: PortalNavEntry[] }) {
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const pendingG = useRef<number | null>(null);

  const go = useCallback((path: string) => {
    setPaletteOpen(false);
    setHelpOpen(false);
    navigate(path);
  }, [navigate]);

  useEffect(() => {
    const open = () => { setPaletteOpen(false); setHelpOpen(true); };
    window.addEventListener(OPEN_SHORTCUTS_EVENT, open);
    return () => window.removeEventListener(OPEN_SHORTCUTS_EVENT, open);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setHelpOpen(false);
        setPaletteOpen(v => !v);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (paletteOpen) return;
      if (e.key === 'Escape' && helpOpen) { setHelpOpen(false); return; }

      if (pendingG.current !== null) {
        window.clearTimeout(pendingG.current);
        pendingG.current = null;
        const target = entries.find(x => x.shortcut === e.key.toLowerCase());
        if (target) { e.preventDefault(); go(target.path); }
        return;
      }
      if (e.key === 'g') {
        pendingG.current = window.setTimeout(() => { pendingG.current = null; }, 1200);
        return;
      }
      if (e.key === '/') {
        const field = document.querySelector<HTMLInputElement>('[data-scroll-root] input[type="search"]');
        if (field) { e.preventDefault(); field.focus(); }
        return;
      }
      if (e.key === '?') { e.preventDefault(); setHelpOpen(v => !v); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (pendingG.current !== null) window.clearTimeout(pendingG.current);
    };
  }, [entries, go, paletteOpen, helpOpen]);

  return (
    <>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} entries={entries} onGo={go} />
      <ShortcutHelp open={helpOpen} onClose={() => setHelpOpen(false)} entries={entries} />
    </>
  );
}

export function CommandPalette({
  open, onClose, entries, onGo,
}: { open: boolean; onClose: () => void; entries: PortalNavEntry[]; onGo: (path: string) => void }) {
  const { t } = usePortalT();
  const reduce = useReducedMotion();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [cursor, setCursor] = useState(0);
  const [callers, setCallers] = useState<CallerHit[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQ(''); setCursor(0); setCallers([]);
    const r = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(r);
  }, [open]);

  /* Les appelants viennent du SERVEUR (`q` de la liste des appels): filtrer en
     mémoire ne verrait que la page chargée. */
  useEffect(() => {
    const term = q.trim();
    if (!open || term.length < 2) { setCallers([]); setSearching(false); return; }
    setSearching(true);
    let live = true;
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await api.get('/my-dashboard/calls', { params: { q: term, limit: 8, page: 1 } });
        if (!live) return;
        const seen = new Set<string>();
        const hits: CallerHit[] = [];
        for (const c of (data?.data ?? []) as Array<{ callerName?: string; callerNumber?: string }>) {
          const number = c.callerNumber ?? '';
          const key = number || c.callerName || '';
          if (!key || seen.has(key)) continue;
          seen.add(key);
          hits.push({ key, name: c.callerName || number, number });
        }
        setCallers(hits.slice(0, 5));
      } catch {
        if (live) setCallers([]);
      } finally {
        if (live) setSearching(false);
      }
    }, 250);
    return () => { live = false; window.clearTimeout(timer); };
  }, [q, open]);

  const pages = useMemo(() => {
    const term = fold(q.trim());
    return entries.filter(e => !term || fold(t(e.label)).includes(term));
  }, [entries, q, t]);

  const items = useMemo(() => [
    ...pages.map(p => ({ id: p.path, kind: 'page' as const, label: t(p.label), icon: p.icon, path: p.path })),
    ...callers.map(c => ({
      id: `caller:${c.key}`, kind: 'caller' as const, label: c.name, sub: c.number !== c.name ? c.number : '',
      icon: Phone, path: c.number ? `/dashboard/calls?phone=${encodeURIComponent(c.number)}` : '/dashboard/calls',
    })),
  ], [pages, callers, t]);

  useEffect(() => { setCursor(c => Math.min(c, Math.max(items.length - 1, 0))); }, [items.length]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => (items.length ? (c + 1) % items.length : 0)); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => (items.length ? (c - 1 + items.length) % items.length : 0)); return; }
    if (e.key === 'Enter' && items[cursor]) { e.preventDefault(); onGo(items[cursor].path); }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] px-4" onKeyDown={onKeyDown}>
          <motion.div
            className="absolute inset-0 bg-black/60"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={t('palette.open')}
            className="relative w-full max-w-[560px] rounded-2xl border border-portal-line bg-portal-panel shadow-2xl overflow-hidden"
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: -4 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'top center' }}
          >
            <div className="flex items-center gap-3 px-4 h-14 border-b border-portal-line">
              <Search size={18} className="text-portal-ter flex-shrink-0" aria-hidden="true" />
              <input
                ref={input}
                value={q}
                onChange={e => { setQ(e.target.value); setCursor(0); }}
                placeholder={t('palette.placeholder')}
                aria-label={t('palette.placeholder')}
                role="combobox"
                aria-expanded="true"
                aria-controls="portal-palette-list"
                aria-activedescendant={items[cursor] ? `pp-${cursor}` : undefined}
                className="flex-1 bg-transparent text-[15px] text-white placeholder:text-portal-ter outline-none focus-visible:outline-none"
              />
              <kbd className="text-[11px] text-portal-ter border border-portal-line-strong rounded px-1.5 py-0.5">Esc</kbd>
            </div>
            <ul id="portal-palette-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
              {pages.length > 0 && <li role="presentation" className="px-3 pt-1 pb-1 text-[11px] font-medium text-portal-ter">{t('palette.pages')}</li>}
              {items.map((item, i) => (
                <PaletteRow key={item.id} index={i} active={i === cursor} item={item}
                  onHover={() => setCursor(i)} onPick={() => onGo(item.path)}
                  header={item.kind === 'caller' && i === pages.length ? t('palette.callers') : undefined} />
              ))}
              {searching && <li role="presentation" className="px-3 py-2 text-[13px] text-portal-ter">{t('palette.searching')}</li>}
              {!searching && items.length === 0 && (
                <li role="presentation" className="px-3 py-6 text-center text-[13px] text-white/45">{t('palette.noResult', { q: q.trim() })}</li>
              )}
            </ul>
            <div className="flex items-center gap-2 px-4 h-10 border-t border-portal-line text-[11.5px] text-portal-ter">
              <CornerDownLeft size={12} aria-hidden="true" /> {t('palette.hint')}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function PaletteRow({
  item, index, active, onHover, onPick, header,
}: {
  item: { label: string; sub?: string; icon: React.ComponentType<{ size?: number; className?: string }> };
  index: number; active: boolean; onHover: () => void; onPick: () => void; header?: string;
}) {
  const Icon = item.icon;
  return (
    <>
      {header && <li role="presentation" className="px-3 pt-3 pb-1 text-[11px] font-medium text-portal-ter">{header}</li>}
      <li
        id={`pp-${index}`}
        role="option"
        aria-selected={active}
        onMouseMove={onHover}
        onClick={onPick}
        className={`flex items-center gap-3 h-10 px-3 rounded-lg cursor-pointer text-[14px] ${active ? 'bg-portal-raise text-white' : 'text-portal-sec'}`}
      >
        <Icon size={16} className={active ? 'text-portal-ink' : 'text-portal-ter'} />
        <span className="flex-1 truncate">{item.label}</span>
        {item.sub && <span className="text-[12px] text-portal-ter tabular-nums">{item.sub}</span>}
      </li>
    </>
  );
}

export function ShortcutHelp({ open, onClose, entries }: { open: boolean; onClose: () => void; entries: PortalNavEntry[] }) {
  const { t } = usePortalT();
  const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
  const rows: Array<{ keys: string[]; label: string }> = [
    { keys: [mod, 'K'], label: t('shortcuts.palette') },
    { keys: ['/'], label: t('shortcuts.search') },
    { keys: ['?'], label: t('shortcuts.help') },
    ...entries.filter(e => e.shortcut).map(e => ({ keys: ['g', e.shortcut as string], label: t('shortcuts.goTo', { page: t(e.label) }) })),
  ];
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label={t('shortcuts.title')}
        className="relative w-full max-w-[420px] rounded-2xl border border-portal-line bg-portal-panel shadow-2xl p-5">
        <h2 className="text-[15px] font-semibold text-white mb-3">{t('shortcuts.title')}</h2>
        <dl className="space-y-2">
          {rows.map(r => (
            <div key={r.label} className="flex items-center justify-between gap-4 text-[13.5px]">
              <dt className="text-portal-sec">{r.label}</dt>
              <dd className="flex items-center gap-1">
                {r.keys.map((k, i) => (
                  <span key={i} className="flex items-center gap-1">
                    {i > 0 && r.keys[0] === 'g' && <span className="text-[11px] text-portal-ter">{t('shortcuts.then')}</span>}
                    <kbd className="min-w-[22px] text-center text-[11.5px] text-portal-sec border border-portal-line-strong rounded px-1.5 py-0.5">{k}</kbd>
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
