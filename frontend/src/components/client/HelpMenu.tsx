import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HelpCircle, Mail, BookOpen, ExternalLink, Activity, X } from '../icons';
import { usePortalT, type PortalKey } from '../../locales/portal';
import { SUPPORT_EMAIL, DOCS_URL, STATUS_PAGE_URL } from '../../config/support';

/* « g » puis une lettre, comme Gmail et Linear. */
export const GOTO_SHORTCUTS: { key: string; path: string; label: PortalKey }[] = [
  { key: 'h', path: '/dashboard', label: 'help.sc.overview' },
  { key: 'c', path: '/dashboard/calls', label: 'help.sc.calls' },
  { key: 'l', path: '/dashboard/leads', label: 'help.sc.leads' },
  { key: 'r', path: '/dashboard/bookings', label: 'help.sc.bookings' },
  { key: 'a', path: '/dashboard/receptionist', label: 'help.sc.receptionist' },
  { key: 's', path: '/dashboard/account', label: 'help.sc.settings' },
];

function isTyping(el: EventTarget | null): boolean {
  const n = el as HTMLElement | null;
  if (!n) return false;
  const tag = n.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || n.isContentEditable;
}

const Kbd = ({ children }: { children: string }) => (
  <kbd className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-md border border-white/[0.12] bg-white/[0.04] text-[11px] text-[#F5F5F7] font-medium">{children}</kbd>
);

export default function HelpMenu() {
  const { t } = usePortalT();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (e.key === 'Escape') { setSheet(false); setOpen(false); return; }
      if (e.key === '?') { e.preventDefault(); setSheet(s => !s); return; }
      if (e.key === 'g') { pendingG = Date.now(); return; }
      if (pendingG && Date.now() - pendingG < 1200) {
        const hit = GOTO_SHORTCUTS.find(s => s.key === e.key.toLowerCase());
        pendingG = 0;
        if (hit) { e.preventDefault(); navigate(hit.path); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [navigate]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const item = 'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12.5px] text-[#A1A1A8] hover:text-[#F5F5F7] hover:bg-white/[0.04] transition-colors';

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={t('help.open')}
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="h-8 w-8 inline-flex items-center justify-center rounded-full text-[#A1A1A8] hover:text-[#F5F5F7] hover:bg-white/[0.05] transition-colors active:scale-[0.97]"
      >
        <HelpCircle className="w-[18px] h-[18px]" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 mt-2 w-[250px] p-1.5 rounded-2xl border border-white/[0.08] bg-[#111114] shadow-xl z-50">
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); navigate('/dashboard/support'); }}>
            <HelpCircle className="w-4 h-4" />{t('help.support')}
          </button>
          <a role="menuitem" className={item} href={`mailto:${SUPPORT_EMAIL}`}>
            <Mail className="w-4 h-4" />{t('help.email', { email: SUPPORT_EMAIL })}
          </a>
          <a role="menuitem" className={item} href={DOCS_URL} target="_blank" rel="noopener noreferrer">
            <BookOpen className="w-4 h-4" />{t('help.docs')}<ExternalLink className="w-3.5 h-3.5 ml-auto" />
          </a>
          {STATUS_PAGE_URL && (
            <a role="menuitem" className={item} href={STATUS_PAGE_URL} target="_blank" rel="noopener noreferrer">
              <Activity className="w-4 h-4" />{t('help.status')}<ExternalLink className="w-3.5 h-3.5 ml-auto" />
            </a>
          )}
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); setSheet(true); }}>
            <span className="w-4 text-center text-[12px]">?</span>{t('help.shortcuts')}
          </button>
        </div>
      )}
      {sheet && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onClick={() => setSheet(false)}>
          <div role="dialog" aria-modal="true" aria-label={t('help.shortcuts')} className="w-full max-w-[380px] rounded-2xl border border-white/[0.08] bg-[#111114] p-5" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[14px] font-medium text-[#F5F5F7]">{t('help.shortcuts')}</h2>
              <button type="button" aria-label={t('help.close')} onClick={() => setSheet(false)} className="h-7 w-7 inline-flex items-center justify-center rounded-full text-[#A1A1A8] hover:bg-white/[0.05] transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="space-y-2.5">
              <li className="flex items-center justify-between text-[12.5px] text-[#A1A1A8]">{t('help.sc.help')}<Kbd>?</Kbd></li>
              {GOTO_SHORTCUTS.map(s => (
                <li key={s.key} className="flex items-center justify-between text-[12.5px] text-[#A1A1A8]">
                  {t(s.label)}
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#6B6B75]"><Kbd>g</Kbd>{t('help.sc.then')}<Kbd>{s.key}</Kbd></span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
