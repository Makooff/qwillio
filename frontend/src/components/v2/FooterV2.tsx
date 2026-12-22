import { Link } from 'react-router-dom';
import QwillioLogo from '../QwillioLogo';
import { useLang } from '../../stores/langStore';
import { localizedPath } from '../../lib/locale-routing';
import { pick } from '../../lib/locale';
import { pick as pickCopy } from '../../config/company';
import { openConsentPreferences } from '../../lib/consent';
import { COOKIE_PREFS_LABEL } from './CookieConsent';

/* Footer V2: crème compact, wordmark + tagline whisper, 3 colonnes hairline. */

interface FooterLink {
  to: string;
  label: string;
  external?: boolean;
}

export default function FooterV2() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);

  const columns: { heading: string; links: FooterLink[] }[] = [
    {
      heading: tr('Produit', 'Product', 'Product'),
      links: [
        { to: '/receptionist', label: tr('Réceptionniste IA', 'AI receptionist', 'AI-receptionist') },
        /* Plus de lien vers /agent: la route redirige vers l'accueil (App.tsx),
           donc le pied de page proposait un produit qui n'ouvre rien. Un lien
           mort dans le pied de page se remarque, et il se remarque mal. */
        { to: '/how-it-works', label: tr('Comment ça marche', 'How it works', 'Hoe het werkt') },
        { to: '/pricing', label: tr('Tarifs', 'Pricing', 'Prijzen') },
        { to: '/changelog', label: tr('Nouveautés', 'Changelog', 'Nieuw') },
        /* Une seule page de comparaison est liée: le libellé dit laquelle,
           « Comparatifs » au pluriel promettait une liste qui n'existe pas. */
        { to: '/vs/rosie', label: tr('Qwillio ou Rosie', 'Qwillio vs Rosie', 'Qwillio of Rosie') },
      ],
    },
    {
      heading: tr('Entreprise', 'Company', 'Bedrijf'),
      links: [
        { to: '/about', label: tr('À propos', 'About', 'Over ons') },
        { to: '/blog', label: 'Blog' },
        { to: '/faq', label: 'FAQ' },
        { to: '/contact', label: 'Contact' },
        { to: '/press', label: tr('Presse', 'Press', 'Pers') },
        { to: '/affiliate', label: tr('Affiliation', 'Affiliate', 'Doorverwijzen') },
      ],
    },
    {
      heading: tr('Informations légales', 'Legal', 'Juridisch'),
      links: [
        { to: '/confiance', label: tr('Centre de confiance', 'Trust center', 'Vertrouwenscentrum') },
        { to: '/privacy', label: tr('Confidentialité', 'Privacy', 'Privacy') },
        { to: '/cookies', label: tr('Cookies', 'Cookies', 'Cookies') },
        { to: '/terms', label: tr('Conditions', 'Terms', 'Voorwaarden') },
        { to: '/gdpr', label: tr('RGPD', 'GDPR', 'AVG') },
        { to: '/dpa', label: tr('Contrat de sous-traitance (DPA)', 'Data processing (DPA)', 'Verwerkersovereenkomst (DPA)') },
        { to: '/sous-traitants', label: tr('Sous-traitants', 'Sub-processors', 'Subverwerkers') },
        { to: '/securite', label: tr('Sécurité', 'Security', 'Beveiliging') },
        { to: '/sla', label: 'SLA' },
        { to: '/transparence-ia', label: tr('Transparence IA', 'AI transparency', 'Transparantie over AI') },
        { to: '/accessibilite', label: tr('Accessibilité', 'Accessibility', 'Toegankelijkheid') },
        { to: '/mentions-legales', label: tr('Mentions légales', 'Legal notice', 'Wettelijke vermeldingen') },
      ],
    },
  ];

  return (
    <footer
      aria-label={tr('Pied de page', 'Site footer', 'Voettekst')}
      className="bg-q2-canvas border-t border-q2-plate"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="max-w-[1200px] mx-auto px-5 sm:px-6 lg:px-10 pt-10 sm:pt-14 pb-8 sm:pb-10">
        <div className="grid md:grid-cols-[1.4fr_2fr] gap-8 sm:gap-10 md:gap-16 pb-9 sm:pb-12 border-b border-q2-plate">
          <div>
            <Link
              to={localizedPath('/', lang)}
              className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 mb-3 sm:mb-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo/40 focus-visible:ring-offset-2 rounded-full"
            >
              <QwillioLogo size={26} />
              <span className="text-[15px] font-semibold tracking-tight text-q2-ink">Qwillio</span>
            </Link>
            <p className="text-[clamp(1.3rem,2.4vw,1.8rem)] font-medium tracking-[-0.02em] leading-[1.2] text-q2-ink max-w-[380px]">
              {tr(
                <>
                  L'IA qui ne dort jamais.{' '}
                  <span className="text-q2-body">Pour les entreprises qui n'arrêtent pas.</span>
                </>,
                <>
                  The AI that never sleeps.{' '}
                  <span className="text-q2-body">For businesses that don't either.</span>
                </>,
                <>
                  De AI die nooit slaapt.{' '}
                  <span className="text-q2-body">Voor bedrijven die ook nooit stilvallen.</span>
                </>,
              )}
            </p>
          </div>

          <nav
            aria-label={tr('Liens du pied de page', 'Footer links', 'Links in de voettekst')}
            className="grid grid-cols-2 sm:grid-cols-3 gap-8"
          >
            {columns.map((col) => (
              <div key={col.heading}>
                <p className="q2-eyebrow text-q2-body mb-2 sm:mb-4">{col.heading}</p>
                {/* Au doigt chaque lien fait 44px de haut, les rangées se
                    touchent donc sans interligne; au pointeur on retrouve la
                    liste aérée d'origine. */}
                <ul role="list" className="sm:space-y-2.5">
                  {col.links.map((link) => {
                    const cls =
                      'inline-flex items-center min-h-[44px] sm:min-h-0 text-sm text-q2-graphite hover:text-q2-ink transition-colors duration-150';
                    return (
                      <li key={link.to}>
                        {link.external ? (
                          <a href={link.to} className={cls}>
                            {link.label}
                          </a>
                        ) : (
                          <Link to={localizedPath(link.to, lang)} className={cls}>
                            {link.label}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="flex items-center justify-between flex-wrap gap-3 pt-8">
          <p className="text-xs text-q2-body">
            &copy; {new Date().getFullYear()} Qwillio.{' '}
            {tr('Tous droits réservés.', 'All rights reserved.', 'Alle rechten voorbehouden.')}
          </p>
          <div className="flex items-center gap-4 flex-wrap">
            <button
              type="button"
              onClick={openConsentPreferences}
              className="inline-flex items-center min-h-[44px] sm:min-h-0 text-xs text-q2-body hover:text-q2-ink underline decoration-q2-faint underline-offset-4 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo/40 rounded-sm"
            >
              {pickCopy(COOKIE_PREFS_LABEL, lang)}
            </button>
            <p className="text-xs text-q2-body">
              {tr('Conçu et bâti à Bruxelles', 'Designed and built in Brussels', 'Ontworpen en gebouwd in Brussel')}
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
