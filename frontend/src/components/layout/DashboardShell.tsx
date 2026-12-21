import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, Outlet } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  LogOut, X, ChevronDown,
  Settings as SettingsIcon, LayoutDashboard,
  HelpCircle, BookOpen, ShieldCheck, Menu, ChevronLeft, ChevronRight, type LucideIcon,
} from '../icons';
import { useAuthStore } from '../../stores/authStore';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import QwillioLogo from '../QwillioLogo';
import { t } from '../../styles/admin-theme';
import GlassSkin, { GlassFilter } from '../v2/ui/liquid-glass';
import { DARK_GLASS } from '../v2/ui/glassTints';
import ErrorBoundary from '../ErrorBoundary';
import PageError from './PageError';

/**
 * Shared dashboard shell — sidebar, top bar, mobile bottom nav.
 * Dark Luxury AI direction: glassmorphism sidebar, purple accent glow.
 *
 * Every dashboard (admin, client, closeuse) uses this component.
 * Only the content of the nav arrays changes; design and animations
 * are identical everywhere.
 */

export interface NavItem {
  path: string;
  icon: LucideIcon;
  label: string;
  exact?: boolean;
  /** Chemins supplémentaires qui rendent cette entrée active (pages rattachées). */
  match?: string[];
}

export interface DashboardShellProps {
  /** Main sidebar nav — rendered at the top of the sidebar. */
  primaryNav: NavItem[];
  /**
   * Optional expandable "Settings" section — renders a chevron-collapsible
   * group at the bottom of the primary nav, with pl-9 sub-items.
   */
  settingsSub?: NavItem[];
  settingsLabel?: string;
  /** Exact-pathname â†’ page title map used in the top bar (md+). */
  pageTitles: Record<string, string>;
  pageTitleFallback?: string;
  /** 5-item list for the mobile bottom pill nav. */
  mobileNav: NavItem[];
  /** e.g. "admin", "closeuse" — shown next to the Qwillio wordmark. */
  brandSuffix?: string;
  /** Show the Help + Documentation links above the user footer (default true). */
  showHelp?: boolean;
  /** Unique id — used so each dashboard has its own motion scope. */
  scope: string;
  /** Fallback label if user.name is empty. */
  userFallbackName: string;
  /** Fallback initials if user.name is empty. */
  userFallbackInitials: string;
  /** Extra buttons rendered in the top bar, between the refresh and avatar. */
  topBarExtras?: React.ReactNode;
  /**
   * Extra markup rendered at the very bottom of the layout
   * (outside main/nav). Useful for modals like the Command Palette.
   */
  overlay?: React.ReactNode;
  /** Les libellés de la coque, pour un portail traduit. Français par défaut
   *  (admin et closer ne sont servis qu'en français). */
  shellLabels?: Partial<ShellLabels>;
  /**
   * Feuille « Plus » du téléphone. Présente, elle devient le dernier onglet de
   * la barre du bas et remplace le tiroir latéral: tout ce qui n'a pas
   * d'onglet y est à un geste, réglages compris. L'entête mobile affiche
   * alors le titre de la page à la place du bouton de menu.
   */
  moreNav?: MoreNav;
  /** Sur poste, un bouton replie la barre latérale en colonne d'icônes. */
  collapsible?: boolean;
  /**
   * Un geste qui n'est pas une page (l'agent admin): un onglet de la barre du
   * bas sur téléphone, et la première ligne de la barre latérale sur poste.
   * Il ouvre une fenêtre au lieu de naviguer.
   */
  navAction?: NavAction;
}

export interface NavAction {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  open: boolean;
  onOpen: () => void;
  /** Le raccourci affiché sur poste, ex. « ⌘J ». */
  hint?: string;
  /**
   * Sur poste, une bulle flottante en bas à droite au lieu de la première
   * ligne de la barre latérale (le chat du portail client, présent sur toutes
   * les pages). Au téléphone rien ne change: c'est un onglet de la barre.
   */
  fab?: boolean;
}

export interface MoreNav {
  label: string;
  title: string;
  sections: Array<{ title?: string; items: NavItem[] }>;
}

const COLLAPSE_KEY = 'qwillio-sidebar-collapsed';

export interface ShellLabels {
  help: string;
  docs: string;
  privacy: string;
  logout: string;
  openMenu: string;
  closeMenu: string;
  accountAndSettings: string;
  collapse: string;
  expand: string;
  skipToContent: string;
}

const DEFAULT_SHELL_LABELS: ShellLabels = {
  help: 'Aide',
  docs: 'Documentation',
  privacy: 'Confidentialité',
  logout: 'Déconnexion',
  openMenu: 'Ouvrir le menu',
  closeMenu: 'Fermer le menu',
  accountAndSettings: 'Compte et réglages',
  collapse: 'Réduire le menu',
  expand: 'Déplier le menu',
  skipToContent: 'Aller au contenu',
};

export default function DashboardShell(props: DashboardShellProps) {
  const {
    primaryNav, settingsSub, settingsLabel = 'Paramètres',
    pageTitles, pageTitleFallback = 'Qwillio',
    mobileNav, brandSuffix, scope,
    userFallbackName, userFallbackInitials,
    topBarExtras, overlay, showHelp = true, moreNav, collapsible = false, navAction,
  } = props;
  const L: ShellLabels = { ...DEFAULT_SHELL_LABELS, ...props.shellLabels };

  const { user, logout } = useAuthStore();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    if (!collapsible) return false;
    try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; }
  });
  const toggleCollapsed = () => setCollapsed(v => {
    try { localStorage.setItem(COLLAPSE_KEY, v ? '0' : '1'); } catch { /* stockage refusé: le choix vaut pour la session */ }
    return !v;
  });
  const [moreOpen, setMoreOpen] = useState(false);
  const { isMobile } = useBreakpoint();
  useEffect(() => { setMoreOpen(false); }, [location.pathname]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(
    (settingsSub || []).some(i => location.pathname.startsWith(i.path))
  );
  const mainRef = useRef<HTMLElement>(null);

  const scrollToTop = () => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
      mainRef.current.scrollLeft = 0;
    }
    window.scrollTo(0, 0);
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  };

  useEffect(() => {
    scrollToTop();
    const r = requestAnimationFrame(scrollToTop);
    return () => cancelAnimationFrame(r);
  }, [location.pathname]);

  const isActive = (path: string, exact?: boolean) =>
    exact ? location.pathname === path : location.pathname.startsWith(path);

  const pageTitle = pageTitles[location.pathname] ?? pageTitleFallback;
  const initials =
    user?.name?.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2)
    ?? userFallbackInitials;
  const settingsActive = (settingsSub || []).some(i => isActive(i.path));
  /* Où mène l'avatar: la première entrée des réglages, qui est le compte.
     Sans sous-menu de réglages (l'admin), il retombe sur la racine du scope,
     plutôt que sur une adresse inventée qui rendrait un 404. */
  const settingsPath = settingsSub?.[0]?.path ?? primaryNav[0]?.path ?? '/';

  const SidebarLink = ({ item }: { item: NavItem }) => {
    const active = isActive(item.path, item.exact);
    return (
      <Link
        to={item.path}
        onClick={() => { setMobileOpen(false); scrollToTop(); }}
        title={collapsed ? item.label : undefined}
        className={`relative flex items-center gap-3 rounded-[10px] transition-colors duration-150 group
          ${collapsed ? 'px-0 py-3 justify-center' : 'px-3 py-2.5'}`}
        style={active ? {
          background: 'oklch(100% 0 0 / 0.05)',
          color: t.text,
        } : {
          color: t.textSec,
        }}
      >
        {active && (
          <span
            className="absolute left-0 top-1/2 -translate-y-1/2 w-[2px] h-4 rounded-r-full"
            style={{ background: t.brand }}
          />
        )}
        <item.icon
          className="w-[18px] h-[18px] flex-shrink-0"
          style={active ? { color: t.brandHi } : undefined}
        />
        {!collapsed && (
          <span className="text-sm font-medium">{item.label}</span>
        )}
        {!active && !collapsed && (
          <span
            className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity"
            style={{ background: 'rgba(255,255,255,0.03)' }}
          />
        )}
        {collapsed && (
          <span
            className="absolute left-full ml-3 px-2 py-1 text-xs rounded-lg
              opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50 shadow-xl backdrop-blur-xl"
            style={{
              background: t.elevated,
              color: t.text,
              border: `1px solid ${t.borderHi}`,
              boxShadow: t.shadowFloat,
            }}
          >
            {item.label}
          </span>
        )}
      </Link>
    );
  };

  const SubLink = ({ item }: { item: NavItem }) => {
    const active = isActive(item.path);
    return (
      <Link
        to={item.path}
        onClick={() => { setMobileOpen(false); scrollToTop(); }}
        className={`flex items-center gap-3 py-2 rounded-xl transition-colors pl-9 pr-3
          ${active ? '' : 'hover:bg-white/[0.03]'}`}
        style={{ color: active ? t.brandHi : t.textSec }}
      >
        <item.icon className="w-4 h-4 flex-shrink-0" />
        <span className="text-[13px] font-medium">{item.label}</span>
      </Link>
    );
  };

  /* Bloc « Réglages » — rendu à DEUX endroits, jamais les deux à la fois:
     dans le flux du menu sur poste (il suit les entrées, comme avant), et
     ÉPINGLÉ au-dessus de l'aide dans le tiroir mobile.
     Pourquoi épinglé sur téléphone: la zone de menu y mesurait 209 px pour
     407 px de contenu, et « Paramètres » tombait sous la ligne de flottaison
     (bouton à 448 px dans un cadre finissant à 297 px, mesuré en 360x640),
     sans qu'aucun indice ne dise qu'il fallait faire défiler. Un réglage qu'on
     ne voit pas est un réglage qui n'existe pas.
     Déplié, il ne pousse rien dehors: le `<nav>` voisin est en `flex-1
     min-h-0`, donc il rétrécit. */
  const SettingsGroup = () => (
    <div className="flex-shrink-0 pt-1">
      <button
        onClick={() => { if (!collapsed) setSettingsOpen(v => !v); }}
        title={collapsed ? settingsLabel : undefined}
        aria-expanded={settingsOpen}
        className={`w-full relative flex items-center gap-3 rounded-[10px] transition-colors duration-150 group
          ${collapsed ? 'px-0 py-3 justify-center' : 'px-3 py-2.5'}`}
        style={settingsActive ? {
          background: 'oklch(100% 0 0 / 0.05)',
          color: t.text,
        } : {
          color: t.textSec,
        }}
      >
        {settingsActive && (
          <span
            className="absolute left-0 top-1/2 -translate-y-1/2 w-[2px] h-4 rounded-r-full"
            style={{ background: t.brand }}
          />
        )}
        <SettingsIcon className="w-[18px] h-[18px] flex-shrink-0" style={settingsActive ? { color: t.brandHi } : undefined} />
        {!collapsed && <span className="text-sm font-medium flex-1 text-left">{settingsLabel}</span>}
        {!collapsed && (
          <ChevronDown
            className={`w-4 h-4 flex-shrink-0 transition-transform duration-200 ${settingsOpen ? 'rotate-0' : '-rotate-90'}`}
            style={{ color: t.textTer }}
          />
        )}
        {collapsed && (
          <span
            className="absolute left-full ml-3 px-2 py-1 text-xs rounded-lg
              opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50 shadow-xl backdrop-blur-xl"
            style={{ background: t.elevated, color: t.text, border: `1px solid ${t.borderHi}` }}
          >
            {settingsLabel}
          </span>
        )}
      </button>

      <AnimatePresence initial={false}>
        {!collapsed && settingsOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="space-y-0.5 py-0.5 max-h-[38vh] overflow-y-auto scrollbar-hide">
              {(settingsSub || []).map(item => <SubLink key={item.path} item={item} />)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  const SidebarContent = ({ inlineSettings = false }: { inlineSettings?: boolean } = {}) => (
    <div className="flex flex-col h-full min-h-0" style={{ position: 'relative', zIndex: 1 }}>
      {/* Logo */}
      <div
        className={`flex items-center gap-3 mb-5 flex-shrink-0 pb-4 ${collapsed ? 'justify-center px-0' : 'px-1'}`}
        style={{ borderBottom: `1px solid ${t.border}` }}
      >
        <QwillioLogo size={32} />
        {!collapsed && (
          <span className="text-base font-medium tracking-tight" style={{ color: t.text }}>
            Qwillio{brandSuffix
              ? (
                <>
                  {' '}
                  <span style={{ color: t.brandHi }}>
                    {brandSuffix}
                  </span>
                </>
              )
              : null}
          </span>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-hide min-h-0 pb-2">
        {/* Plus de surtitre « MENU » au-dessus d'un groupe unique: il nommait
            ce que la colonne est déjà, en capitales espacées. */}
        {navAction && !navAction.fab && (
          <button
            type="button"
            onClick={() => { setMobileOpen(false); navAction.onOpen(); }}
            aria-haspopup="dialog"
            aria-expanded={navAction.open}
            title={collapsed ? navAction.label : undefined}
            className={`w-full mb-2 flex items-center gap-3 px-3 py-2 rounded-[10px] text-[13px] font-medium transition-[transform,background-color] hover:bg-white/[0.08] active:scale-[0.97]
              ${collapsed ? 'justify-center' : ''}`}
            style={{ background: 'rgba(255,255,255,0.05)', border: `1px solid ${t.border}`, color: t.text }}
          >
            <navAction.icon className="w-[18px] h-[18px] flex-shrink-0" />
            {!collapsed && <span className="flex-1 text-left">{navAction.label}</span>}
            {!collapsed && navAction.hint && <kbd className="text-[11px] font-sans" style={{ color: t.textTer }}>{navAction.hint}</kbd>}
          </button>
        )}
        <div className="space-y-0.5">
          {primaryNav.map(item => <SidebarLink key={item.path} item={item} />)}
        </div>
        {/* Sur poste: à la suite des entrées, comme autrefois. */}
        {inlineSettings && settingsSub && settingsSub.length > 0 && <SettingsGroup />}
      </nav>

      {/* Tiroir mobile: épinglé ici, donc visible à toutes les hauteurs. */}
      {!inlineSettings && settingsSub && settingsSub.length > 0 && <SettingsGroup />}

      {/* Aide, documentation et confidentialité: une RANGÉE d'icônes, pas
          trois lignes de menu (21/12/2026). En trois lignes elles prenaient
          la hauteur dont le menu a besoin, et Paramètres déplié passait sous
          la ligne de flottaison sans le moindre indice. Le lien vers la
          politique de confidentialité doit rester atteignable depuis
          l'interface (exigence de Google pour l'accès OAuth): il reste là,
          sur tous les écrans. */}
      {showHelp && !collapsed && (
        <div className="flex-shrink-0 flex items-center gap-1 px-1 pt-2">
          {[
            { href: 'mailto:support@qwillio.com', icon: HelpCircle, label: L.help, external: false },
            { href: 'https://qwillio.com', icon: BookOpen, label: L.docs, external: true },
          ].map(({ href, icon: Icon, label, external }) => (
            <a
              key={label}
              href={href}
              aria-label={label}
              title={label}
              {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className="grid h-9 w-9 place-items-center rounded-[10px] transition-colors hover:bg-white/[0.05]"
              style={{ color: t.textSec }}
            >
              <Icon className="h-[18px] w-[18px]" />
            </a>
          ))}
          <Link
            to="/privacy"
            aria-label={L.privacy}
            title={L.privacy}
            className="grid h-9 w-9 place-items-center rounded-[10px] transition-colors hover:bg-white/[0.05]"
            style={{ color: t.textSec }}
          >
            <ShieldCheck className="h-[18px] w-[18px]" />
          </Link>
        </div>
      )}

      {/* Bottom — user + logout */}
      <div className="flex-shrink-0 space-y-1 mt-3 pt-3" style={{ borderTop: `1px solid ${t.border}` }}>
        <div className={`flex items-center gap-3 px-3 py-2.5 rounded-xl ${collapsed ? 'justify-center' : ''}`}>
          <div
            className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
            style={{ background: t.accentGrad }}
          >
            <span className="text-[12px] font-semibold" style={{ color: '#0B0B0D' }}>{initials}</span>
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium truncate" style={{ color: t.text }}>{user?.name ?? userFallbackName}</p>
              <p className="text-[12px] truncate" style={{ color: t.textSec }}>{user?.email}</p>
            </div>
          )}
        </div>

        <button
          onClick={logout}
          title={collapsed ? L.logout : undefined}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:text-red-400 hover:bg-red-500/[0.08] transition-colors text-sm
            ${collapsed ? 'justify-center' : ''}`}
          style={{ color: t.textSec }}
        >
          <LogOut className="w-[18px] h-[18px] flex-shrink-0" />
          {!collapsed && L.logout}
        </button>
        {collapsible && inlineSettings && (
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? L.expand : L.collapse}
            title={collapsed ? L.expand : L.collapse}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-white/[0.03] transition-colors text-sm
              ${collapsed ? 'justify-center' : ''}`}
            style={{ color: t.textTer }}
          >
            {collapsed
              ? <ChevronRight className="w-[18px] h-[18px] flex-shrink-0" />
              : <ChevronLeft className="w-[18px] h-[18px] flex-shrink-0" />}
            {!collapsed && L.collapse}
          </button>
        )}
      </div>
    </div>
  );

  return (
    /* `data-dashboard` est le point d'accroche des styles qui doivent valoir
       pour TOUT le portail et rien d'autre (voir globals.css, bloc des menus
       déroulants). Le site public partage la même feuille: sans ce garde-fou,
       une règle écrite pour le sombre repeindrait aussi ses formulaires. */
    <div data-dashboard className="h-screen md:h-screen flex overflow-hidden" style={{ height: '100dvh', background: t.inset, color: t.text }}>
      <a
        href="#dashboard-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-lg focus:px-4 focus:py-2 focus:bg-white focus:text-black"
      >
        {L.skipToContent}
      </a>
      {/* Desktop Sidebar */}
      <aside
        className={`sidebar-surface hidden md:flex flex-col h-screen sticky top-0 flex-shrink-0
          backdrop-blur-xl transition-colors duration-300 ease-in-out
          ${collapsed ? 'w-[64px] px-2 py-5' : 'w-[220px] px-4 py-5'}`}
        style={{
          background: t.elevated,
          position: 'relative',
        }}
      >
        {/* Mesh gradient overlay */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: t.mesh,
            pointerEvents: 'none',
            zIndex: 0,
          }}
        />
        <SidebarContent inlineSettings />
      </aside>

      {/* Mobile Sidebar Overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside id="dashboard-mobile-sidebar"
              initial={{ x: -240 }} animate={{ x: 0 }} exit={{ x: -240 }}
              transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              className="sidebar-surface md:hidden fixed left-0 top-0 bottom-0 z-50 w-[240px] px-4 pt-5 pb-28"
              style={{
                background: t.elevated,
                borderRight: `1px solid ${t.border}`,
                position: 'fixed',
              }}
            >
              {/* Mesh gradient overlay */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: t.mesh,
                  pointerEvents: 'none',
                  zIndex: 0,
                }}
              />
              <button
                onClick={() => setMobileOpen(false)}
                className="absolute right-3 top-4"
                style={{ color: t.textSec, zIndex: 2 }}
              >
                <X className="w-5 h-5" />
              </button>
              <SidebarContent />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main — inset rounded panel against the darker sidebar gutter */}
      <div
        className="relative flex-1 flex flex-col min-w-0 overflow-hidden md:rounded-tl-[45px] md:border-l-2 md:border-t-2 border-white/[0.08]"
        style={{ background: t.panel }}
      >
        {/* Entête mobile en VIGNETTE (demande utilisateur).
         *
         * Elle portait une plaque opaque à 85 % et un filet en bas: deux traits
         * qui la découpaient du contenu et donnaient une barre posée dessus.
         * Elle n'a plus ni fond ni bord. À la place, un voile qui s'estompe:
         * très flou tout en haut, plus rien à mi-hauteur, si bien que le
         * contenu se dissout en montant au lieu de buter sur une ligne.
         *
         * DEUX éléments, et c'est le point technique. Sur WebKit, un
         * `-webkit-backdrop-filter` posé sur un élément qui porte aussi un
         * `-webkit-mask-image` n'est pas rendu: le voile devient une teinte
         * plate, sans flou. Le masque reste donc sur le parent, qui ne filtre
         * rien, et le filtre descend sur un enfant qui ne masque rien. Même
         * leçon que la barre du site, même correctif.
         *
         * Et elle est POSÉE SUR le contenu, pas au-dessus de lui.
         * `sticky` ne servait à rien ici: l'entête était la sœur de `<main>`,
         * qui est la zone de défilement. Le contenu commençait donc SOUS elle
         * et ne passait jamais derrière. Un voile qui n'a rien à dissoudre ne
         * se voit pas: on ne floutait que le fond plat du panneau, ce qui
         * revenait à ne rien faire, et la page butait sur un bord franc.
         * En `absolute`, le contenu glisse dessous et s'y efface, ce qui est
         * tout l'objet de la vignette. `<main>` réserve la hauteur en padding
         * pour que le haut de page reste lisible à l'arrêt. */}
        <header
          className="md:hidden absolute inset-x-0 top-0 z-30 h-14 box-content flex items-center gap-4 px-4"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 overflow-hidden"
            style={{
              /* Déborde SOUS la barre: c'est ce débordement qui fait la
                 dissolution. Un voile qui s'arrête à 56 px rendrait le bord
                 qu'on vient d'enlever. */
              height: '190%',
              maskImage: 'linear-gradient(to bottom, black 34%, rgba(0,0,0,0.45) 66%, transparent 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, black 34%, rgba(0,0,0,0.45) 66%, transparent 100%)',
            }}
          >
            <div
              className="absolute inset-0"
              style={{
                backdropFilter: 'blur(22px) saturate(140%)',
                WebkitBackdropFilter: 'blur(22px) saturate(140%)',
                /* `translateZ(0)` plutôt que `will-change: backdrop-filter`:
                   Safari ne connaît pas cette valeur comme indice et gardait la
                   couche photographiée au montage, donc figée au défilement. */
                transform: 'translateZ(0)',
                /* La teinte est un DÉGRADÉ, pas une valeur unique.
                 *
                 * À 0,42 partout, le texte de la page restait lisible à
                 * travers: on lisait « Volume d'appels » derrière la pastille,
                 * et l'entête avait l'air de défiler avec la page au lieu de
                 * la couvrir. Le flou seul ne suffit pas sur du texte clair
                 * posé sur du noir, il en garde le contraste.
                 * Opaque en haut, là où le contenu doit disparaître pour de
                 * bon, puis rendu au fur et à mesure. Le masque au-dessus
                 * continue d'effacer le bord. */
                background:
                  'linear-gradient(to bottom, rgba(10,10,10,0.97) 0%, rgba(10,10,10,0.88) 42%, rgba(10,10,10,0.45) 72%, rgba(10,10,10,0) 100%)',
              }}
            />
          </div>

          {/* `relative` sur ce qui doit rester LISIBLE: le voile est un
              élément positionné, donc peint au-dessus du contenu en flux. Sans
              ça, la grille, le titre et l'avatar passeraient dessous. */}
          {moreNav ? (
            <h1 className="relative text-[17px] font-semibold truncate min-w-0" style={{ color: t.text }}>{pageTitle}</h1>
          ) : (
          <button
            onClick={() => setMobileOpen(open => !open)}
                        type="button"
                        aria-label={mobileOpen ? L.closeMenu : L.openMenu}
                        aria-expanded={mobileOpen}
                        aria-controls="dashboard-mobile-sidebar"
                        /* 40 px de cible autour d'une icône de 20 : `-ml-2.5`
                           garde l'icône alignée sur la marge de la page. */
                        className="md:hidden relative -ml-2.5 w-10 h-10 grid place-items-center"
            style={{ color: t.textSec }}
          >
            <LayoutDashboard className="w-5 h-5" />
          </button>
          )}

          <div className="hidden md:block relative">
            <h1 className="text-sm font-semibold" style={{ color: t.text }}>{pageTitle}</h1>
          </div>

          <div className="relative flex items-center gap-2 ml-auto">
            {topBarExtras}

            {/*
              No refresh button. It reloaded the whole application to fetch
              numbers that now arrive on their own — on a timer, when the window
              regains focus, and when the app comes back from the background.
              A button whose job is done by the app itself is a button that
              teaches people the app cannot be trusted.
            */}

            {/* L'avatar MÈNE aux réglages.
                Il était décoratif, et c'était sans conséquence tant que la
                barre du bas portait « Params ». Depuis qu'Analytique y a pris
                sa place, c'est le seul chemin vers le compte, la facturation
                et la déconnexion sur téléphone: une pastille inerte y
                laisserait le client enfermé. */}
            <Link
              to={settingsPath}
              aria-label={L.accountAndSettings}
              className="w-10 h-10 md:w-8 md:h-8 rounded-full flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              style={{ background: t.accentGrad }}
            >
              <span className="text-xs font-semibold" style={{ color: '#0B0B0D' }}>{initials}</span>
            </Link>
          </div>
        </header>

        {/* `pt-[68px]`: les 56 px de l'entête, plus une respiration. C'est du
            padding et non une marge, donc le contenu défile bien SOUS le
            voile au lieu de s'arrêter à son bord. */}
        <main
          ref={mainRef}
          id="dashboard-main"
          tabIndex={-1}
          data-scroll-root
          className="flex-1 p-4 pt-[68px] md:p-8 pb-32 md:pb-8 overflow-auto overflow-x-hidden md:overflow-x-auto"
          style={isMobile ? {
            paddingTop: 'calc(68px + env(safe-area-inset-top))',
            paddingBottom: 'calc(128px + env(safe-area-inset-bottom))',
          } : undefined}
        >
          {/* Un filet PAR PAGE : une page qui plante garde le menu et la barre
              du bas autour d'elle, au lieu de tout emporter. Changer de page
              efface l'erreur (`resetKey`). */}
          <ErrorBoundary
            scope={`page:${scope}`}
            resetKey={location.pathname}
            fallback={({ retry }) => <PageError onRetry={retry} />}
          >
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>

      {/* Mobile bottom nav — floating pill with sliding bubble (scoped per dashboard) */}
      <MobileBottomNav
        items={mobileNav}
        pathname={location.pathname}
        scope={scope}
        onTap={scrollToTop}
        more={moreNav ? { label: moreNav.label, open: moreOpen, onOpen: () => setMoreOpen(true) } : undefined}
        action={navAction}
      />

      {moreNav && (
        <MobileMoreSheet
          open={moreOpen}
          onClose={() => setMoreOpen(false)}
          nav={moreNav}
          isActive={isActive}
          closeLabel={L.closeMenu}
          logoutLabel={L.logout}
          onLogout={logout}
        />
      )}

      {/* La bulle du chat sur poste: en bas à droite, sur toutes les pages,
          cachée tant que le panneau qu'elle ouvre est affiché. */}
      {navAction?.fab && !navAction.open && (
        <button
          type="button"
          onClick={navAction.onOpen}
          aria-label={navAction.label}
          aria-haspopup="dialog"
          title={navAction.hint ? `${navAction.label} (${navAction.hint})` : navAction.label}
          className="hidden md:grid fixed bottom-6 right-6 z-40 w-14 h-14 place-items-center rounded-full transition-transform duration-150 ease-out hover:scale-[1.04] active:scale-[0.97]"
          style={{ background: '#F5F5F7', color: '#0a0a0a', boxShadow: '0 10px 30px rgba(0,0,0,0.45), 0 1px 2px rgba(0,0,0,0.3)' }}
        >
          <navAction.icon className="w-[22px] h-[22px]" />
        </button>
      )}

      {overlay}
    </div>
  );
}

function MobileBottomNav({
  items, pathname, scope, onTap, more, action,
}: {
  items: NavItem[]; pathname: string; scope: string; onTap?: () => void;
  more?: { label: string; open: boolean; onOpen: () => void };
  action?: NavAction;
}) {
  /* Le fragment ne fait pas partie du chemin.
     Une entrée peut viser un panneau (`/dashboard/receptionist#identite`), et
     `pathname` ne contient jamais le `#`: comparer les chaînes telles quelles
     rendait l'onglet inactif et la bulle disparaissait alors qu'on est bien
     dessus. */
  const activeIdx = items.findIndex(item => {
    const paths = [item.path, ...(item.match ?? [])];
    return paths.some(p => {
      const base = p.split('#')[0];
      return item.exact ? pathname === base : pathname.startsWith(base);
    });
  });
  /* « Plus » est actif quand aucun onglet ne l'est (on est sur une page de la
     feuille) ou quand la feuille est ouverte. */
  const slots = items.length + (more ? 1 : 0) + (action ? 1 : 0);
  /* Le geste (le chat) passe AVANT « Plus »: la bulle de « Plus » se décale
     donc d'une case quand il est là. */
  const moreIdx = items.length + (action ? 1 : 0);
  const bubbleIdx = more && (more.open || activeIdx < 0) ? moreIdx : activeIdx;
  const itemPct = 100 / slots;
  const showBubble = bubbleIdx >= 0;
  const reduceMotion = useReducedMotion();

  return (
    <nav
      aria-label="Navigation"
      data-testid="mobile-tab-bar"
      className="fixed left-0 right-0 z-50 flex md:hidden flex-col items-center gap-2 px-4"
      style={{ bottom: 'calc(env(safe-area-inset-bottom) + 20px)' }}
    >
      <GlassFilter />
      {/* Le filet du bord vit sur la BOITE, pas sur le verre: `GlassSkin` est
          une couche en `inset-0` a laquelle un bord serait pose sans rayon,
          donc carre autour d'une pilule ronde. */}
      <div
        className="relative w-full flex items-center py-1.5 rounded-full border"
        style={{ borderColor: DARK_GLASS.border }}
      >
        {/* Barre en verre liquide : le fond est déformé par le filtre SVG,
            pas seulement flouté, et le biseau vient de ses inset box-shadow.

            La teinte est celle de la barre du SITE sur fond sombre, au
            caractère près (demande utilisateur): les deux barres sont le même
            objet et n'ont aucune raison d'avoir deux recettes. Celle d'ici
            partait d'un gris bleuté dense, exactement l'erreur déjà corrigée
            sur le site, où la barre se lisait comme une plaque grise posée sur
            du noir. Le filet du bord vient de la même source. */}
        <GlassSkin
          onDark
          radius={9999}
          tint={DARK_GLASS.tint}
          tintFallback={DARK_GLASS.tintFallback}
        />

        {/* Water-drop bubble — wobbly spring travel + continuous liquid morph */}
        {showBubble && (
          <motion.span
            key={scope}
            className="absolute pointer-events-none"
            initial={false}
            animate={{
              left: `${bubbleIdx * itemPct + itemPct / 2}%`,
              borderRadius: reduceMotion
                ? '50%'
                : [
                    '46% 54% 52% 48% / 52% 46% 54% 48%',
                    '54% 46% 48% 52% / 48% 56% 44% 52%',
                    '48% 52% 55% 45% / 54% 48% 52% 46%',
                    '46% 54% 52% 48% / 52% 46% 54% 48%',
                  ],
            }}
            transition={{
              // Near-critically damped so long jumps (first ↔ last) don't overshoot.
              left: { type: 'spring', stiffness: 280, damping: 30, mass: 0.8 },
              borderRadius: { duration: 5, repeat: Infinity, ease: 'easeInOut' },
            }}
            style={{
              width: 64, height: 64,
              top: '50%',
              x: '-50%', y: '-50%',
              background: 'linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.05) 60%, rgba(255,255,255,0.10) 100%)',
              backdropFilter: 'blur(6px)',
              WebkitBackdropFilter: 'blur(6px)',
              border: '1px solid rgba(255,255,255,0.22)',
              boxShadow: 'inset 0 2px 4px rgba(255,255,255,0.25), inset 0 -3px 6px rgba(0,0,0,0.20), 0 6px 18px rgba(0,0,0,0.25)',
            }}
          />
        )}

        {items.map((item, i) => {
          const active = i === bubbleIdx;
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => onTap?.()}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className="relative z-10 flex-1 flex items-center justify-center min-h-[52px] transition-transform active:scale-[0.97]"
              style={{ color: active ? '#fff' : 'rgba(255,255,255,0.40)' }}
            >
              {/* Icône SEULE, sur les cinq onglets, active comprise. Le nom
                 débordait de la pastille (« Rendez-vous ») quand l'onglet actif
                 l'affichait; la place réservée qui évitait le tressautement
                 n'est plus nécessaire puisque rien ne change de hauteur. Le
                 libellé vit dans `aria-label`, le lien garde un nom accessible.
                 La ligne est un centre unique: l'icône y est centrée en X ET
                 en Y, quel que soit l'état actif. */}
              {/* Vue d'ensemble: la marque Qwillio en noir et blanc, à la
                  place d'une grille générique (demande du propriétaire). */}
              {item.path === '/dashboard'
                ? <QwillioLogo mono size={30} className="relative z-10" />
                : <item.icon className="relative z-10 w-[22px] h-[22px]" />}
            </Link>
          );
        })}
        {/* Le geste (l'agent, le chat) avant « Plus »: il ouvre une fenêtre,
            il ne déplace pas la bulle, qui reste sur la page où l'on est. Une
            pastille pleine le distingue des onglets qui naviguent. */}
        {action && (
          <button
            type="button"
            onClick={action.onOpen}
            aria-label={action.label}
            aria-haspopup="dialog"
            aria-expanded={action.open}
            className="relative z-10 flex-1 flex items-center justify-center min-h-[52px] transition-transform active:scale-[0.97]"
          >
            <span
              className="relative z-10 w-10 h-10 grid place-items-center rounded-full"
              /* Moins blanche que la pastille pleine d'avant: une goutte claire
                 et translucide, du même verre que la barre, qui reste le geste
                 le plus visible sans éblouir sur fond noir. */
              style={{
                background: 'rgba(255,255,255,0.22)',
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.30)',
                boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.25)',
              }}
            >
              <action.icon className="w-[20px] h-[20px]" />
            </span>
          </button>
        )}
        {more && (
          <button
            type="button"
            onClick={more.onOpen}
            aria-label={more.label}
            aria-haspopup="dialog"
            aria-expanded={more.open}
            className="relative z-10 flex-1 flex items-center justify-center min-h-[52px] transition-transform active:scale-[0.97]"
            style={{ color: bubbleIdx === moreIdx ? '#fff' : 'rgba(255,255,255,0.40)' }}
          >
            <Menu className="relative z-10 w-[22px] h-[22px]" />
          </button>
        )}
      </div>
    </nav>
  );
}

/**
 * La feuille « Plus »: tout ce qui n'a pas d'onglet, à un geste.
 * Elle monte du bas (là où est le pouce), se ferme au voile, à Échap, ou en
 * choisissant une page. Les lignes font 48 px: une cible tactile, pas un menu
 * de poste rétréci.
 */
function MobileMoreSheet({
  open, onClose, nav, isActive, closeLabel, logoutLabel, onLogout,
}: {
  open: boolean; onClose: () => void; nav: MoreNav;
  isActive: (path: string, exact?: boolean) => boolean;
  closeLabel: string; logoutLabel: string; onLogout: () => void;
}) {
  const reduce = useReducedMotion();
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="md:hidden fixed inset-0 z-[60] bg-black/60"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={nav.title}
            data-testid="more-sheet"
            className="md:hidden fixed inset-x-0 bottom-0 z-[61] rounded-t-[24px] border-t border-white/[0.08] max-h-[85dvh] overflow-y-auto overscroll-contain"
            style={{ background: t.elevated, paddingBottom: 'calc(env(safe-area-inset-bottom) + 16px)' }}
            initial={reduce ? { opacity: 0 } : { y: '100%' }}
            animate={reduce ? { opacity: 1 } : { y: 0 }}
            exit={reduce ? { opacity: 0 } : { y: '100%' }}
            transition={{ duration: 0.32, ease: [0.32, 0.72, 0, 1] }}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between px-5 pt-3 pb-2" style={{ background: t.elevated }}>
              <span aria-hidden="true" className="absolute left-1/2 top-2 -translate-x-1/2 h-1 w-10 rounded-full bg-white/20" />
              <h2 className="pt-3 text-[17px] font-semibold" style={{ color: t.text }}>{nav.title}</h2>
              <button
                ref={closeBtn}
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                className="mt-3 w-11 h-11 -mr-2 rounded-full flex items-center justify-center hover:bg-white/[0.06] transition-colors active:scale-[0.97]"
                style={{ color: t.textSec }}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {nav.sections.map((section, si) => (
              <div key={si} className="px-3 pt-2">
                {section.title && (
                  <p className="px-3 pt-2 pb-1 text-[12px] font-medium" style={{ color: t.textTer }}>{section.title}</p>
                )}
                <ul>
                  {section.items.map(item => {
                    const active = isActive(item.path, item.exact);
                    return (
                      <li key={item.path}>
                        <Link
                          to={item.path}
                          onClick={onClose}
                          aria-current={active ? 'page' : undefined}
                          className="flex items-center gap-3 min-h-[48px] px-3 rounded-xl transition-colors active:bg-white/[0.06]"
                          style={{ color: active ? t.text : t.textSec, background: active ? 'oklch(100% 0 0 / 0.05)' : undefined }}
                        >
                          <item.icon className="w-5 h-5 flex-shrink-0" style={active ? { color: t.brandHi } : undefined} />
                          <span className="text-[15px] font-medium flex-1">{item.label}</span>
                          <ChevronRight className="w-4 h-4 flex-shrink-0" style={{ color: t.textTer }} />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            <div className="px-3 pt-3">
              <button
                type="button"
                onClick={() => { onClose(); onLogout(); }}
                className="w-full flex items-center gap-3 min-h-[48px] px-3 rounded-xl transition-colors active:bg-red-500/[0.08]"
                style={{ color: t.textSec }}
              >
                <LogOut className="w-5 h-5 flex-shrink-0" />
                <span className="text-[15px] font-medium">{logoutLabel}</span>
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
