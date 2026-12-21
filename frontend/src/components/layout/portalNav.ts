import {
  LayoutDashboard, Phone, Users, BarChart3, CreditCard, BookOpen,
  Bot, UserCircle, HelpCircle, Target, Activity, Link2, Calendar, Shield, UserPlus, Bell, CalendarDays, MapPin, MessagesSquare,
  type LucideIcon,
} from '../icons';
import type { PortalKey } from '../../locales/portal';
import type { PlanCapability } from '../../lib/planCapabilities';

/**
 * LE menu du portail, en UN tableau.
 *
 * La barre latérale, la barre d'onglets du téléphone, la feuille « Plus », la
 * palette de commandes et les titres de page en sont tous DÉRIVÉS. Ajouter une
 * page, c'est ajouter une ligne ici (deux agents ajoutent des pages en
 * parallèle: un seul endroit à fusionner, pas cinq listes qui divergent).
 *
 * - `group: 'main'` est rendu dans le menu, `'settings'` dans le groupe
 *   Paramètres (et dans la section Paramètres de la feuille « Plus »).
 * - `tab` met l'entrée dans la barre d'onglets du téléphone, dans cet ordre.
 *   Tout le reste vit dans la feuille « Plus », toujours en dernier onglet.
 * - `shortcut` est la seconde touche de « g + touche » au clavier.
 * - `capability` cache l'entrée aux forfaits qui ne l'ouvrent pas (le serveur
 *   reste la serrure, le menu évite seulement d'offrir une porte fermée).
 */
export interface PortalNavEntry {
  path: string;
  icon: LucideIcon;
  label: PortalKey;
  /** Libellé court pour l'onglet du téléphone, s'il diffère. */
  tabLabel?: PortalKey;
  /** Titre de l'entête, s'il diffère du libellé. */
  title?: PortalKey;
  group: 'main' | 'settings';
  exact?: boolean;
  match?: string[];
  tab?: number;
  shortcut?: string;
  capability?: PlanCapability;
}

export const PORTAL_NAV: PortalNavEntry[] = [
  { path: '/dashboard', icon: LayoutDashboard, label: 'nav.overview', tabLabel: 'nav.home', group: 'main', exact: true, tab: 1, shortcut: 'h' },
  { path: '/dashboard/calls', icon: Phone, label: 'nav.calls', group: 'main', tab: 2, shortcut: 'c' },
  { path: '/dashboard/leads', icon: Users, label: 'nav.leads', title: 'nav.leadsTitle', group: 'main', shortcut: 'l' },
  { path: '/dashboard/conversations', icon: MessagesSquare, label: 'nav.conversations', group: 'main', shortcut: 'w' },
  /* Les rendez-vous: ce que le client vient le plus CONSULTER depuis son
     téléphone (l'agenda du lendemain), d'où l'onglet. */
  { path: '/dashboard/bookings', icon: Calendar, label: 'nav.bookings', group: 'main', tab: 3, shortcut: 'b' },
  { path: '/dashboard/analytics', icon: BarChart3, label: 'nav.analytics', group: 'main', capability: 'advancedAnalytics', shortcut: 'a' },
  { path: '/dashboard/crm/deals', icon: Target, label: 'nav.pipeline', group: 'main', capability: 'crm', shortcut: 'p' },
  { path: '/dashboard/crm/activities', icon: Activity, label: 'nav.activity', group: 'main', capability: 'crm' },
  /* Réglages. La réceptionniste EN TÊTE (21/12/2026): c'est ce que le client
     vient régler le plus souvent. Le chat, lui, n'est plus une page: il
     s'ouvre de partout (`ClientAssistantPanel`). Puis du plus personnel au
     plus technique: moi, mes alertes, ma sécurité, mon équipe, mon
     abonnement, puis l'organisation du commerce. */
  { path: '/dashboard/receptionist', icon: Bot, label: 'nav.receptionistSettings', title: 'nav.receptionist', group: 'settings', shortcut: 'r' },
  { path: '/dashboard/account', icon: UserCircle, label: 'nav.account', group: 'settings', shortcut: 's' },
  { path: '/dashboard/notifications', icon: Bell, label: 'nav.notifications', group: 'settings' },
  { path: '/dashboard/security', icon: Shield, label: 'nav.security', group: 'settings' },
  { path: '/dashboard/team', icon: UserPlus, label: 'nav.team', group: 'settings' },
  { path: '/dashboard/billing', icon: CreditCard, label: 'nav.billing', group: 'settings' },
  { path: '/dashboard/closures', icon: CalendarDays, label: 'nav.closures', group: 'settings' },
  { path: '/dashboard/sites', icon: MapPin, label: 'nav.sites', group: 'settings', capability: 'multiSite' },
  { path: '/dashboard/integrations', icon: Link2, label: 'nav.integrations', group: 'settings' },
  { path: '/dashboard/developers', icon: BookOpen, label: 'nav.developers', group: 'settings' },
  { path: '/dashboard/support', icon: HelpCircle, label: 'nav.support', group: 'settings' },
];

/** Titres qui ne sont pas une entrée de menu (pages de détail ou de parcours). */
export const EXTRA_TITLES: Record<string, PortalKey> = {
  '/dashboard/crm/:id': 'nav.contact',
};

export const visibleFor = (plan: string | null, allows: (plan: string | null, c: PlanCapability) => boolean) =>
  PORTAL_NAV.filter(e => !e.capability || allows(plan, e.capability));

export const tabEntries = (entries: PortalNavEntry[]) =>
  entries.filter(e => e.tab != null).sort((a, b) => (a.tab ?? 0) - (b.tab ?? 0));

export const moreEntries = (entries: PortalNavEntry[]) => {
  const rest = entries.filter(e => e.tab == null);
  return {
    main: rest.filter(e => e.group === 'main'),
    settings: rest.filter(e => e.group === 'settings'),
  };
};
