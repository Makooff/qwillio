import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HelpCircle, Mail, BookOpen, ExternalLink, Activity } from '../icons';
import { usePortalT } from '../../locales/portal';
import { SUPPORT_EMAIL, DOCS_URL, STATUS_PAGE_URL } from '../../config/support';

/* Les raccourcis clavier vivent dans PortalCommands, lu depuis PORTAL_NAV:
   une seule table, sinon deux écoutes de « ? » ouvraient deux fenêtres et
   « g r » menait à deux pages différentes. Ce menu ne fait que l'ouvrir. */
export const OPEN_SHORTCUTS_EVENT = 'qwillio:shortcuts';

export default function HelpMenu() {
  const { t } = usePortalT();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const item = 'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12.5px] text-portal-sec hover:text-portal-ink hover:bg-portal-field transition-colors';

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={t('help.open')}
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="h-8 w-8 inline-flex items-center justify-center rounded-full text-portal-sec hover:text-portal-ink hover:bg-portal-field transition-colors active:scale-[0.97]"
      >
        <HelpCircle className="w-[18px] h-[18px]" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 mt-2 w-[250px] p-1.5 rounded-2xl border border-portal-line bg-portal-panel shadow-xl z-50">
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
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); window.dispatchEvent(new Event(OPEN_SHORTCUTS_EVENT)); }}>
            <span className="w-4 text-center text-[12px]">?</span>{t('help.shortcuts')}
          </button>
        </div>
      )}
    </div>
  );
}
