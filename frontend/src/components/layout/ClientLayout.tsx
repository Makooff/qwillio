import AiStatusPill from '../AiStatusPill';
import DashboardShell, { NavItem } from './DashboardShell';
import { useAuthStore } from '../../stores/authStore';
import { planAllows } from '../../lib/planCapabilities';
import { usePortalT } from '../../locales/portal';
import { PORTAL_NAV, EXTRA_TITLES, visibleFor, tabEntries, moreEntries, type PortalNavEntry } from './portalNav';
import PortalCommands from './PortalCommands';
import { useDocumentLang } from '../../hooks/useDocumentLang';
import NotificationBell from '../client/NotificationBell';
import HelpMenu from '../client/HelpMenu';

export default function ClientLayout() {
  const { user } = useAuthStore();
  const { t } = usePortalT();
  useDocumentLang();
  const plan = (user as unknown as Record<string, unknown> | undefined)?.planType;

  /* Le forfait n'est pas encore chargé au premier rendu: on affiche alors les
     entrées ouvertes à tous, et les autres apparaissent dès qu'il arrive. Le
     contraire, tout montrer puis retirer, ferait clignoter le menu et
     laisserait cliquer sur une porte fermée.
     Tout est DÉRIVÉ de `PORTAL_NAV` (portalNav.ts): un seul tableau à modifier. */
  const entries = visibleFor(typeof plan === 'string' ? plan : null, planAllows);
  const toItem = (e: PortalNavEntry, short = false): NavItem => ({
    path: e.path, icon: e.icon, exact: e.exact, match: e.match,
    label: t(short && e.tabLabel ? e.tabLabel : e.label),
  });
  const more = moreEntries(entries);
  const pageTitles: Record<string, string> = Object.fromEntries([
    ...PORTAL_NAV.map(e => [e.path, t(e.title ?? e.label)]),
    ...Object.entries(EXTRA_TITLES).map(([path, key]) => [path, t(key)]),
  ]);

  return (
    <DashboardShell
      scope="client"
      primaryNav={entries.filter(e => e.group === 'main').map(e => toItem(e))}
      settingsSub={entries.filter(e => e.group === 'settings').map(e => toItem(e))}
      settingsLabel={t('nav.settings')}
      pageTitles={pageTitles}
      mobileNav={tabEntries(entries).map(e => toItem(e, true))}
      moreNav={{
        label: t('nav.more'),
        title: t('nav.moreTitle'),
        sections: [
          { items: more.main.map(e => toItem(e)) },
          { title: t('nav.settings'), items: more.settings.map(e => toItem(e)) },
        ],
      }}
      collapsible
      overlay={<PortalCommands entries={entries} />}
      shellLabels={{
        help: t('shell.help'), docs: t('shell.docs'), privacy: t('shell.privacy'),
        logout: t('shell.logout'), openMenu: t('shell.openMenu'), closeMenu: t('shell.closeMenu'),
        accountAndSettings: t('shell.accountAndSettings'),
        collapse: t('shell.collapse'), expand: t('shell.expand'), skipToContent: t('shell.skip'),
      }}
      userFallbackName={t('shell.clientFallback')}
      userFallbackInitials="CL"
      topBarExtras={<><NotificationBell /><HelpMenu /><AiStatusPill /></>}
    />
  );
}
