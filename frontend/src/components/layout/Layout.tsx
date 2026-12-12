import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, Phone, Zap, Settings, ExternalLink, FlaskConical, PhoneForwarded, ListChecks, Sparkles,
} from '../icons';
import { t } from '../../styles/admin-theme';
import CommandPalette from '../ui/CommandPalette';
import CopilotPanel from '../admin/CopilotPanel';
import DashboardShell, { NavItem } from './DashboardShell';

const PRIMARY_NAV: NavItem[] = [
  { path: '/admin',          icon: LayoutDashboard, label: 'Dashboard', exact: true },
  { path: '/admin/leads',    icon: Zap,             label: 'Leads' },
  /* La file de travail du fondateur: les fiches choisies dans Leads. */
  { path: '/admin/call-list', icon: ListChecks,     label: 'À appeler' },
  { path: '/admin/calls',    icon: Phone,           label: 'Appels' },
  { path: '/admin/clients',  icon: Users,           label: 'Clients' },
  { path: '/admin/lab',      icon: FlaskConical,    label: 'Banc d\'essai' },
  /* Ne se lit que quand quelque chose cloche, mais doit se lire SANS qu'on
     pense à aller voir: un client injoignable ne se signale pas tout seul. */
  { path: '/admin/lignes',   icon: PhoneForwarded,  label: 'Lignes' },
  { path: '/admin/settings', icon: Settings,        label: 'Paramètres' },
];

/* Au téléphone, l'admin sert surtout en tournée : chercher, puis appeler.
   « À appeler » est donc dans la barre, à côté de Leads ; Paramètres reste
   dans le menu latéral, qu'on n'ouvre pas entre deux visites. */
const MOBILE_NAV: NavItem[] = [
  { icon: LayoutDashboard, label: 'Home',       path: '/admin',           exact: true },
  { icon: Zap,             label: 'Leads',      path: '/admin/leads' },
  { icon: ListChecks,      label: 'À appeler',  path: '/admin/call-list' },
  { icon: Phone,           label: 'Appels',     path: '/admin/calls' },
  { icon: Users,           label: 'Clients',    path: '/admin/clients' },
];

const PAGE_TITLES: Record<string, string> = {
  '/admin':          'Dashboard',
  '/admin/leads':    'Leads',
  '/admin/call-list': 'À appeler',
  '/admin/calls':    'Appels',
  '/admin/clients':  'Clients',
  '/admin/lab':      "Banc d'essai",
  '/admin/lignes':   'Lignes entrantes',
  '/admin/settings': 'Paramètres',
  // sub-routes that still exist
  '/admin/billing':  'Facturation',
};

export default function Layout() {
  const navigate = useNavigate();
  const [cmdOpen, setCmdOpen] = useState(false);
  /* L'agent : ouvert depuis la barre du haut, ou ⌘J / Ctrl+J de n'importe où. */
  const [agentOpen, setAgentOpen] = useState(false);

  // cmd+K command palette, cmd+J agent
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setCmdOpen(true);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'j') {
        e.preventDefault();
        setAgentOpen(open => !open);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Keyboard nav shortcuts: g then {o|c|l|p|a|b}
  useEffect(() => {
    let lastKey = '';
    const handler = (e: KeyboardEvent) => {
      if (cmdOpen) return;
      // Don't hijack typing in inputs/textareas/contenteditable
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
      }
      // Modifier keys mean the user is using a real shortcut (cmd+L, etc.)
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'g') { lastKey = 'g'; return; }
      if (lastKey === 'g') {
        const shortcuts: Record<string, string> = {
          o: '/admin', c: '/admin/clients', l: '/admin/leads',
          p: '/admin/agents', a: '/admin/calls', b: '/admin/settings',
          // `g` puis `e` pour « essai »: `l` et `b` sont déjà pris.
          e: '/admin/lab',
        };
        if (shortcuts[e.key]) navigate(shortcuts[e.key]);
        lastKey = '';
        return;
      }
      lastKey = '';
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [navigate, cmdOpen]);

  return (
    <DashboardShell
      scope="admin"
      brandSuffix="admin"
      primaryNav={PRIMARY_NAV}
      pageTitles={PAGE_TITLES}
      pageTitleFallback="Admin"
      mobileNav={MOBILE_NAV}
      showHelp={false}
      userFallbackName="Admin"
      userFallbackInitials="AD"
      topBarExtras={
        <>
        <button
          type="button"
          onClick={() => setAgentOpen(true)}
          className="h-10 md:h-8 px-3 inline-flex items-center gap-1.5 rounded-xl text-[13px] font-medium transition-[transform,background-color] hover:bg-white/[0.1] active:scale-[0.97]"
          style={{ background: 'rgba(255,255,255,0.06)', color: t.text }}
          title="Agent (⌘J)"
          aria-label="Ouvrir l’agent"
        >
          <Sparkles className="w-4 h-4" aria-hidden="true" />
          <span className="hidden sm:inline">Agent</span>
        </button>
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="w-10 h-10 md:w-8 md:h-8 grid place-items-center rounded-xl hover:bg-white/[0.06] transition-colors"
          style={{ color: t.textSec }}
          title="Voir le site"
          aria-label="Voir le site (nouvel onglet)"
        >
          <ExternalLink className="w-4 h-4" />
        </a>
        </>
      }
      overlay={
        <>
          <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
          <CopilotPanel open={agentOpen} onClose={() => setAgentOpen(false)} />
        </>
      }
    />
  );
}
