import type { ReactNode } from 'react';
import NavV2 from './NavV2';
import FooterV2 from './FooterV2';
import CookieConsent from './CookieConsent';
import { useDocumentLang } from '../../hooks/useDocumentLang';

/* Shell unique des pages marketing V2, remplace le chrome copié-collé 18× de la V1.
   Contrat: nav fixe 64px, le shell pose le padding-top, les pages n'ont plus à y penser.
   Le bandeau de consentement vit ici: c'est sur ces pages qu'arrive un lien ?ref=. */

export default function PublicShell({ children }: { children: ReactNode }) {
  useDocumentLang();
  return (
    <div className="bg-q2-canvas text-q2-ink min-h-screen font-outfit">
      <NavV2 />
      <main id="main" tabIndex={-1} className="pt-16 focus:outline-none">
        {children}
      </main>
      <FooterV2 />
      <CookieConsent />
    </div>
  );
}
