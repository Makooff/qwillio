import { useMemo } from 'react';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import { SerifWord } from '../../../components/v2/Primitives';
import LegalShell, {
  LEGAL_LINK,
  LegalP,
  LegalSection,
  LegalTable,
  type LegalSectionRef,
} from '../../../components/v2/LegalShell';
import { COMPANY, orPending, pick, type Copy } from '../../../config/company';

/* Mentions légales (Code de droit économique, livre XII, art. XII.6).
   Toutes les valeurs d'identité viennent de `config/company.ts`; une valeur
   absente s'affiche « en cours de publication », jamais inventée. */

const C = {
  title: { fr: 'Mentions légales', nl: 'Wettelijke vermeldingen', en: 'Legal notice' },
  seoDesc: {
    fr: 'L’éditeur du site qwillio.com, son numéro d’entreprise, son adresse et son hébergeur.',
    nl: 'De uitgever van qwillio.com, het ondernemingsnummer, het adres en de hostingpartner.',
    en: 'The publisher of qwillio.com, its company number, address and hosting provider.',
  },
  eyebrow: { fr: 'Éditeur', nl: 'Uitgever', en: 'Publisher' },
  sPublisher: { fr: 'Éditeur du site', nl: 'Uitgever van de site', en: 'Site publisher' },
  sHosting: { fr: 'Hébergement', nl: 'Hosting', en: 'Hosting' },
  sIp: { fr: 'Propriété intellectuelle', nl: 'Intellectuele eigendom', en: 'Intellectual property' },
  name: { fr: 'Dénomination', nl: 'Benaming', en: 'Name' },
  form: { fr: 'Forme juridique', nl: 'Rechtsvorm', en: 'Legal form' },
  bce: { fr: 'Numéro d’entreprise (BCE)', nl: 'Ondernemingsnummer (KBO)', en: 'Company number (CBE)' },
  vat: { fr: 'TVA', nl: 'Btw', en: 'VAT' },
  address: { fr: 'Siège', nl: 'Zetel', en: 'Registered office' },
  director: { fr: 'Responsable de la publication', nl: 'Verantwoordelijke uitgever', en: 'Publication director' },
  email: { fr: 'Contact', nl: 'Contact', en: 'Contact' },
  hosting: {
    fr: 'Le site est hébergé par Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis. L’API est hébergée par Render Services, Inc., sur ses serveurs de Francfort (Allemagne).',
    nl: 'De site wordt gehost door Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, Verenigde Staten. De API wordt gehost door Render Services, Inc., op haar servers in Frankfurt (Duitsland).',
    en: 'The site is hosted by Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA. The API is hosted by Render Services, Inc., on its servers in Frankfurt (Germany).',
  },
  ip: {
    fr: 'Les textes, visuels et le logo Qwillio sont protégés. Toute reproduction sans accord écrit est interdite.',
    nl: 'De teksten, beelden en het Qwillio-logo zijn beschermd. Elke reproductie zonder schriftelijke toestemming is verboden.',
    en: 'Qwillio’s text, visuals and logo are protected. Any reproduction without written permission is prohibited.',
  },
  colField: { fr: 'Rubrique', nl: 'Rubriek', en: 'Field' },
  colValue: { fr: 'Valeur', nl: 'Waarde', en: 'Value' },
} satisfies Record<string, Copy>;

export default function MentionsLegales() {
  const { lang } = useLang();
  const t = (c: Copy) => pick(c, lang);

  useSEO({ title: t(C.title), description: t(C.seoDesc), canonical: 'https://qwillio.com/mentions-legales' });

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'publisher', label: t(C.sPublisher) },
      { id: 'hosting', label: t(C.sHosting) },
      { id: 'ip', label: t(C.sIp) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  return (
    <LegalShell
      eyebrow={t(C.eyebrow)}
      title={<SerifWord>{t(C.title)}</SerifWord>}
      updatedISO="2026-12-05"
      updatedLabel={pick({ fr: '5 décembre 2026', nl: '5 december 2026', en: 'December 5, 2026' }, lang)}
      sections={sections}
    >
      <LegalSection id="publisher" title={t(C.sPublisher)}>
        <LegalTable
          caption={t(C.sPublisher)}
          head={[t(C.colField), t(C.colValue)]}
          rows={[
            [t(C.name), COMPANY.legalName],
            [t(C.form), orPending(COMPANY.legalForm, lang)],
            [t(C.bce), orPending(COMPANY.companyNumber, lang)],
            [t(C.vat), orPending(COMPANY.vatNumber, lang)],
            [t(C.address), orPending(COMPANY.registeredAddress, lang)],
            [t(C.director), orPending(COMPANY.publicationDirector, lang)],
            [t(C.email), <a key="mail" href={`mailto:${COMPANY.contactEmail}`} className={LEGAL_LINK}>{COMPANY.contactEmail}</a>],
          ]}
        />
      </LegalSection>
      <LegalSection id="hosting" title={t(C.sHosting)}>
        <LegalP>{t(C.hosting)}</LegalP>
      </LegalSection>
      <LegalSection id="ip" title={t(C.sIp)} last>
        <LegalP>{t(C.ip)}</LegalP>
      </LegalSection>
    </LegalShell>
  );
}
