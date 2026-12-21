import {
  LayoutDashboard, Phone, Users, BarChart3, CreditCard,
  Headphones, UserCircle, Target, Activity, Link2, Calendar, UserPlus, MapPin, MessagesSquare,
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
  /* Réglages, en deux temps (21/12/2026, « on s'y perd »): ce que fait la
     réceptionniste (elle, puis les outils qu'elle utilise), puis le compte
     (moi, mon équipe, mon abonnement, mes sites). Compte porte trois
     onglets: profil et entreprise, notifications, sécurité (`AccountTabs`).
     Sortis du menu, parce qu'ils faisaient doublon: les Fermetures vivent
     dans la page Réceptionniste, sous les horaires qu'elles corrigent;
     l'Aide est le « ? » de l'entête, présent sur toutes les pages; la doc
     Développeurs s'ouvre depuis Intégrations, seul endroit où on en a
     besoin. Leurs adresses répondent toujours. */
  { path: '/dashboard/receptionist', icon: Headphones, label: 'nav.receptionistSettings', title: 'nav.receptionist', group: 'settings', shortcut: 'r' },
  { path: '/dashboard/integrations', icon: Link2, label: 'nav.integrations', group: 'settings' },
  { path: '/dashboard/account', icon: UserCircle, label: 'nav.account', group: 'settings', shortcut: 's', match: ['/dashboard/notifications', '/dashboard/security'] },
  { path: '/dashboard/team', icon: UserPlus, label: 'nav.team', group: 'settings' },
  { path: '/dashboard/billing', icon: CreditCard, label: 'nav.billing', group: 'settings' },
  { path: '/dashboard/sites', icon: MapPin, label: 'nav.sites', group: 'settings', capability: 'multiSite' },
];

/** Titres qui ne sont pas une entrée de menu (pages de détail ou de parcours). */
export const EXTRA_TITLES: Record<string, PortalKey> = {
  '/dashboard/crm/:id': 'nav.contact',
  '/dashboard/notifications': 'nav.notifications',
  '/dashboard/security': 'nav.security',
  '/dashboard/support': 'nav.support',
  '/dashboard/developers': 'nav.developers',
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
