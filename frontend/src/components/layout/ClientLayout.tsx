import {
  LayoutDashboard, Phone, Users, BarChart3, CreditCard,
  Bot, UserCircle, HelpCircle, Target, Activity, Link2, Calendar, Settings, Shield, UserPlus, Bell, CalendarDays,
} from '../icons';
import NotificationBell from '../client/NotificationBell';
import HelpMenu from '../client/HelpMenu';
import AiStatusPill from '../AiStatusPill';
import DashboardShell, { NavItem } from './DashboardShell';
import { useAuthStore } from '../../stores/authStore';
import { planAllows, type PlanCapability } from '../../lib/planCapabilities';
import { usePortalT, type PortalI18n } from '../../locales/portal';

/* Une entrée peut appartenir à un forfait. Absente d'un menu, elle reste
   défendue par le serveur: le filtrage ci-dessous évite d'offrir une porte qui
   répondra 403, il ne remplace pas la serrure. */
type PlanNavItem = NavItem & { capability?: PlanCapability };

const primaryNavFor = (t: PortalI18n['t']): PlanNavItem[] => [
  { path: '/dashboard',              icon: LayoutDashboard, label: t('nav.overview'), exact: true },
  { path: '/dashboard/calls',        icon: Phone,           label: t('nav.calls') },
  { path: '/dashboard/leads',        icon: Users,           label: t('nav.leads') },
  /* Les rendez-vous pris par l'agent, et le seul endroit où en annuler un
     (13/09/2026) : c'est la réservation en base que l'agent lit, pas
     l'agenda Google. */
  { path: '/dashboard/bookings',     icon: Calendar,        label: t('nav.bookings') },
  { path: '/dashboard/analytics',    icon: BarChart3,       label: t('nav.analytics'), capability: 'advancedAnalytics' },
  /* « Contacts » a disparu du menu: les leads et les contacts sont les mêmes
     personnes, puisqu'un contact naît de l'appel qui a produit le lead. Deux
     entrées pour une réalité, avec deux vocabulaires d'état, faisaient croire
     à deux répertoires. La fiche de contact reste, comme détail d'une ligne. */
  { path: '/dashboard/receptionist', icon: Bot,             label: t('nav.receptionist') },
  /* Pipeline et Activité étaient ROUTÉS mais sans aucun lien: on ne pouvait y
     arriver qu'en tapant l'adresse à la main. Deux écrans entretenus que
     personne ne pouvait voir.
     Ils ont désormais de quoi s'afficher: chaque appel crée un contact et
     l'activité qui va avec. Le pipeline, lui, se remplit à la main, ce qui est
     le propre d'un pipeline: c'est le client qui décide qu'une affaire existe. */
  { path: '/dashboard/crm/deals',      icon: Target,          label: t('nav.pipeline'), capability: 'crm' },
  { path: '/dashboard/crm/activities', icon: Activity,        label: t('nav.activity'), capability: 'crm' },
];

const settingsSubFor = (t: PortalI18n['t']): NavItem[] => [
  { path: '/dashboard/account',  icon: UserCircle, label: t('nav.account') },
  { path: '/dashboard/security', icon: Shield,     label: t('nav.security') },
  { path: '/dashboard/team',     icon: UserPlus,   label: t('nav.team') },
  { path: '/dashboard/notifications', icon: Bell, label: t('nav.notifications') },
  { path: '/dashboard/closures', icon: CalendarDays, label: t('nav.closures') },
  { path: '/dashboard/billing',  icon: CreditCard, label: t('nav.billing') },
  { path: '/dashboard/integrations', icon: Link2, label: t('nav.integrations') },
  { path: '/dashboard/support',  icon: HelpCircle, label: t('nav.support') },
];

const mobileNavFor = (t: PortalI18n['t']): PlanNavItem[] => [
  /* L'accueil revient, et il revient à GAUCHE (demande utilisateur): c'est la
     page d'arrivée, et un retour à la maison se cherche à gauche. `exact` est
     indispensable: sans lui, `/dashboard` resterait actif sur toutes les pages
     du portail. */
  { icon: LayoutDashboard, label: t('nav.home'), path: '/dashboard', exact: true },
  { icon: Phone,           label: t('nav.calls'),  path: '/dashboard/calls' },
  /* Les rendez-vous sont ce que le client vient CONSULTER le plus souvent
     depuis son téléphone (il vérifie son agenda du lendemain). Ils prennent la
     place des leads et de la vue d'ensemble: ces deux pages restent dans le
     tiroir, et le tiroir est à un geste.
     L'IA reste au troisième rang: c'est la seule entrée où l'on va pour AGIR
     sur l'agent, pas pour regarder ce qu'il a produit. */
  { icon: Calendar,        label: t('nav.bookings'), path: '/dashboard/bookings' },
  /* Vers la PAGE, pas vers un panneau (demande utilisateur): on arrive sur le
     hub, donc sur le chat, qui est ce qu'on vient faire ici neuf fois sur dix.
     La machinerie de fragment reste en place côté page: un lien peut viser
     `#identite` pour ouvrir un panneau directement, mais la barre ne le fait
     plus. */
  { icon: Bot,             label: t('nav.ai'),      path: '/dashboard/receptionist' },
  /* « Paramètres » (demande utilisateur) : la barre du bas n'en portait plus,
     et le tiroir le laissait sous la ligne de flottaison sur un téléphone
     court. Le compte, la facturation et le support doivent être à un geste.
     `match` fait suivre l'onglet actif sur TOUTES les pages de réglages, pas
     seulement sur celle vers laquelle il pointe. */
  { icon: Settings,        label: t('nav.settings'), path: '/dashboard/account',
    match: ['/dashboard/billing', '/dashboard/integrations', '/dashboard/developers', '/dashboard/support', '/dashboard/security', '/dashboard/team', '/dashboard/notifications', '/dashboard/closures'] },
];

const pageTitlesFor = (t: PortalI18n['t']): Record<string, string> => ({
  '/dashboard':              t('nav.overview'),
  '/dashboard/calls':        t('nav.calls'),
  '/dashboard/leads':        t('nav.leadsTitle'),
  '/dashboard/bookings':     t('nav.bookings'),
  '/dashboard/analytics':    t('nav.analytics'),
  '/dashboard/receptionist': t('nav.receptionist'),
  '/dashboard/crm/:id':        t('nav.contact'),
  '/dashboard/crm/deals':      t('nav.pipeline'),
  '/dashboard/crm/activities': t('nav.activity'),
  '/dashboard/account':      t('nav.account'),
  '/dashboard/security':     t('nav.security'),
  '/dashboard/team':         t('nav.team'),
  '/dashboard/billing':      t('nav.billing'),
  '/dashboard/integrations': t('nav.integrations'),
  '/dashboard/developers':   t('nav.developers'),
  '/dashboard/support':      t('nav.support'),
  '/dashboard/notifications': t('nav.notifications'),
  '/dashboard/closures':     t('nav.closures'),
});

export default function ClientLayout() {
  const { user } = useAuthStore();
  const { t } = usePortalT();
  const plan = (user as unknown as Record<string, unknown> | undefined)?.planType;

  /* Le forfait n'est pas encore chargé au premier rendu: on affiche alors les
     entrées ouvertes à tous, et les autres apparaissent dès qu'il arrive. Le
     contraire — tout montrer puis retirer — ferait clignoter le menu et
     laisserait cliquer sur une porte fermée. */
  const visible = (items: PlanNavItem[]) =>
    items.filter(item => !item.capability || planAllows(typeof plan === 'string' ? plan : null, item.capability));

  return (
    <DashboardShell
      scope="client"
      primaryNav={visible(primaryNavFor(t))}
      settingsSub={settingsSubFor(t)}
      settingsLabel={t('nav.settings')}
      pageTitles={pageTitlesFor(t)}
      mobileNav={visible(mobileNavFor(t))}
      shellLabels={{
        help: t('shell.help'), docs: t('shell.docs'), privacy: t('shell.privacy'),
        logout: t('shell.logout'), openMenu: t('shell.openMenu'), closeMenu: t('shell.closeMenu'),
        accountAndSettings: t('shell.accountAndSettings'),
      }}
      userFallbackName={t('shell.clientFallback')}
      userFallbackInitials="CL"
      topBarExtras={<><NotificationBell /><HelpMenu /><AiStatusPill /></>}
    />
  );
}
