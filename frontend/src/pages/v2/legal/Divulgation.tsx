import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import { SerifWord } from '../../../components/v2/Primitives';
import { PillLink } from '../../../components/v2/Button';
import LegalShell, {
  LEGAL_LINK,
  LegalCloser,
  LegalList,
  LegalP,
  LegalSection,
  type LegalSectionRef,
} from '../../../components/v2/LegalShell';
import { COMPANY, pick, type Copy } from '../../../config/company';
import { TRUST_UPDATED } from '../../../config/trust';

/* Politique de divulgation responsable, et le pendant lisible de
   `public/.well-known/security.txt`. Pas de prime promise: il n'y a pas de
   programme de bug bounty, et en annoncer un sans budget serait mentir. */

const C = {
  title: { fr: 'Divulgation responsable', nl: 'Verantwoorde melding', en: 'Responsible disclosure' },
  seoDesc: {
    fr: 'Comment signaler une faille de sécurité chez Qwillio, ce que nous nous engageons à faire, et les règles d’une recherche de bonne foi.',
    nl: 'Hoe u een beveiligingslek bij Qwillio meldt, wat wij beloven te doen, en de regels voor onderzoek te goeder trouw.',
    en: 'How to report a security vulnerability to Qwillio, what we commit to, and the rules for good-faith research.',
  },
  eyebrow: { fr: 'Sécurité', nl: 'Beveiliging', en: 'Security' },
  lead: {
    fr: 'Vous avez trouvé une faille ? Merci de nous l’écrire avant d’en parler ailleurs. Voici comment, et ce que nous faisons de votre signalement.',
    nl: 'Hebt u een lek gevonden? Meld het ons alstublieft voordat u er elders over spreekt. Zo gaat u te werk, en zo gaan wij met uw melding om.',
    en: 'Found a vulnerability? Please tell us before telling anyone else. Here is how, and what we do with your report.',
  },
  sHow: { fr: 'Comment signaler', nl: 'Hoe melden', en: 'How to report' },
  sWe: { fr: 'Nos engagements', nl: 'Onze verbintenissen', en: 'Our commitments' },
  sRules: { fr: 'Règles de bonne foi', nl: 'Regels te goeder trouw', en: 'Good-faith rules' },
  sScope: { fr: 'Périmètre', nl: 'Toepassingsgebied', en: 'Scope' },
  sOut: { fr: 'Hors périmètre', nl: 'Buiten het toepassingsgebied', en: 'Out of scope' },
  how: [
    { fr: 'Écrivez à l’adresse ci-dessous, avec l’objet « Sécurité ».', nl: 'Schrijf naar het adres hieronder, met als onderwerp ‘Beveiliging’.', en: 'Write to the address below, with the subject “Security”.' },
    { fr: 'Décrivez la faille, l’adresse ou la fonction concernée, et les étapes pour la reproduire.', nl: 'Beschrijf het lek, het betrokken adres of de functie, en de stappen om het te reproduceren.', en: 'Describe the vulnerability, the address or feature affected, and the steps to reproduce it.' },
    { fr: 'Dites-nous si vous souhaitez être cité une fois la correction faite.', nl: 'Laat ons weten of u vermeld wilt worden zodra het opgelost is.', en: 'Tell us whether you would like to be credited once it is fixed.' },
  ],
  we: [
    { fr: 'Accuser réception de votre signalement.', nl: 'De ontvangst van uw melding bevestigen.', en: 'Acknowledge your report.' },
    { fr: 'Vous dire si nous confirmons la faille, et vous tenir informé jusqu’à la correction.', nl: 'U laten weten of we het lek bevestigen, en u op de hoogte houden tot het opgelost is.', en: 'Tell you whether we confirm the issue, and keep you informed until it is fixed.' },
    { fr: 'Ne pas engager de poursuites contre une recherche menée de bonne foi selon les règles ci-dessous.', nl: 'Geen gerechtelijke stappen ondernemen tegen onderzoek te goeder trouw volgens de regels hieronder.', en: 'Not pursue legal action against research carried out in good faith under the rules below.' },
    { fr: 'Prévenir nos clients concernés si leurs données ont été exposées, comme le RGPD l’exige.', nl: 'Onze betrokken klanten verwittigen als hun gegevens blootgesteld werden, zoals de AVG vereist.', en: 'Notify affected clients if their data was exposed, as the GDPR requires.' },
  ],
  rules: [
    { fr: 'N’accéder qu’à vos propres comptes de test, jamais aux données d’un autre client ou d’un appelant.', nl: 'Enkel uw eigen testaccounts gebruiken, nooit de gegevens van een andere klant of beller.', en: 'Access only your own test accounts, never another client’s or a caller’s data.' },
    { fr: 'Ne pas dégrader le service : pas de déni de service, pas d’appels automatisés en masse vers nos numéros.', nl: 'De dienst niet verstoren: geen denial of service, geen massale geautomatiseerde oproepen naar onze nummers.', en: 'Do not degrade the service: no denial of service, no mass automated calls to our numbers.' },
    { fr: 'Arrêter dès que la faille est démontrée, et supprimer toute donnée obtenue par erreur.', nl: 'Stoppen zodra het lek aangetoond is, en alle per vergissing verkregen gegevens wissen.', en: 'Stop as soon as the issue is shown, and delete any data obtained by mistake.' },
    { fr: 'Ne rien publier avant que nous ayons corrigé, ou avant 90 jours sans réponse de notre part.', nl: 'Niets publiceren voordat we het opgelost hebben, of voordat 90 dagen zonder antwoord van ons verstreken zijn.', en: 'Publish nothing before we have fixed it, or before 90 days without a reply from us.' },
  ],
  scope: {
    fr: 'qwillio.com, l’espace client, et l’API servie sous qwillio.com/api.',
    nl: 'qwillio.com, de klantenzone, en de API onder qwillio.com/api.',
    en: 'qwillio.com, the client area, and the API served under qwillio.com/api.',
  },
  out: [
    { fr: 'Les services de nos sous-traitants (Stripe, Google, Twilio…) : signalez-les à eux directement.', nl: 'De diensten van onze subverwerkers (Stripe, Google, Twilio…): meld die rechtstreeks aan hen.', en: 'Our sub-processors’ services (Stripe, Google, Twilio…): report those to them directly.' },
    { fr: 'L’ingénierie sociale envers l’équipe ou nos clients, et les tests physiques.', nl: 'Social engineering tegenover het team of onze klanten, en fysieke tests.', en: 'Social engineering of the team or our clients, and physical testing.' },
    { fr: 'Les rapports d’outils automatiques sans démonstration d’un impact réel.', nl: 'Rapporten van automatische tools zonder aangetoonde reële impact.', en: 'Automated scanner output with no demonstrated real impact.' },
  ],
  noBounty: {
    fr: 'Nous n’avons pas de programme de récompense. Avec votre accord, nous vous remercions publiquement sur cette page.',
    nl: 'We hebben geen beloningsprogramma. Met uw akkoord bedanken we u publiek op deze pagina.',
    en: 'We have no bounty programme. With your agreement, we thank you publicly on this page.',
  },
  cta: { fr: 'Signaler une faille', nl: 'Een lek melden', en: 'Report a vulnerability' },
  subject: { fr: 'Sécurité', nl: 'Beveiliging', en: 'Security' },
  machine: { fr: 'Version lisible par machine : ', nl: 'Machineleesbare versie: ', en: 'Machine-readable version: ' },
  security: { fr: 'Notre page sécurité', nl: 'Onze beveiligingspagina', en: 'Our security page' },
} satisfies Record<string, Copy | Copy[]>;

export default function Divulgation() {
  const { lang } = useLang();
  const t = (c: Copy) => pick(c, lang);
  const updated = TRUST_UPDATED.disclosure;
  const mailto = `mailto:${COMPANY.securityEmail}?subject=${encodeURIComponent(t(C.subject))}`;

  useSEO({ title: t(C.title), description: t(C.seoDesc), canonical: 'https://qwillio.com/divulgation-responsable' });

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'how', label: t(C.sHow) },
      { id: 'commitments', label: t(C.sWe) },
      { id: 'rules', label: t(C.sRules) },
      { id: 'scope', label: t(C.sScope) },
      { id: 'out-of-scope', label: t(C.sOut) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  return (
    <LegalShell
      eyebrow={t(C.eyebrow)}
      title={<SerifWord>{t(C.title)}</SerifWord>}
      lead={t(C.lead)}
      updatedISO={updated.iso}
      updatedLabel={t(updated.label)}
      sections={sections}
    >
      <LegalSection id="how" title={t(C.sHow)}>
        <LegalList items={C.how.map(t)} />
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <PillLink to={mailto} variant="primary">{t(C.cta)}</PillLink>
          <a href={mailto} className={LEGAL_LINK}>{COMPANY.securityEmail}</a>
        </div>
      </LegalSection>
      <LegalSection id="commitments" title={t(C.sWe)}>
        <LegalList items={C.we.map(t)} />
        <LegalP className="mt-6">{t(C.noBounty)}</LegalP>
      </LegalSection>
      <LegalSection id="rules" title={t(C.sRules)}>
        <LegalList items={C.rules.map(t)} />
      </LegalSection>
      <LegalSection id="scope" title={t(C.sScope)}>
        <LegalP>{t(C.scope)}</LegalP>
        <LegalP>
          {t(C.machine)}
          <a href="/.well-known/security.txt" className={LEGAL_LINK}>/.well-known/security.txt</a>
        </LegalP>
      </LegalSection>
      <LegalSection id="out-of-scope" title={t(C.sOut)} last>
        <LegalList items={C.out.map(t)} />
      </LegalSection>
      <LegalCloser>
        <Link to="/securite" className={LEGAL_LINK}>{t(C.security)}</Link>
      </LegalCloser>
    </LegalShell>
  );
}
