import { NavLink } from 'react-router-dom';
import { usePortalT } from '../../locales/portal';

/* Compte, Notifications et Sécurité: trois pages, UNE entrée de menu
   (21/12/2026). Elles répondent à la même question, « moi et mon accès »,
   et occupaient trois lignes du menu Paramètres. Les adresses restent: un
   lien de courriel vers /dashboard/security mène toujours au bon onglet. */
const TABS = [
  { to: '/dashboard/account', key: 'nav.account' },
  { to: '/dashboard/notifications', key: 'nav.notifications' },
  { to: '/dashboard/security', key: 'nav.security' },
] as const;

export default function AccountTabs() {
  const { t } = usePortalT();
  return (
    <>
    {/* Sur téléphone le titre est dans l'entête du portail. */}
    <h1 className="max-md:sr-only mb-4 text-[22px] font-semibold tracking-tight text-portal-ink">{t('nav.account')}</h1>
    <nav aria-label={t('nav.account')} className="-mx-1 overflow-x-auto">
      <div className="inline-flex gap-1 rounded-full border border-portal-line bg-portal-card p-1 mx-1">
        {TABS.map(tab => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end
            className={({ isActive }) =>
              `whitespace-nowrap rounded-full px-4 h-9 inline-flex items-center text-[13px] font-medium transition-colors ${
                isActive ? 'bg-portal-ink text-portal-bg' : 'text-portal-sec active:bg-portal-raise sm:hover:text-portal-ink'
              }`}
          >
            {t(tab.key)}
          </NavLink>
        ))}
      </div>
    </nav>
    </>
  );
}
