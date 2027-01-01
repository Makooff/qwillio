import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from '../../../components/icons';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import LegalShell, {
  LEGAL_LINK,
  LegalCloser,
  LegalP,
  LegalSection,
  LegalTable,
  type LegalSectionRef,
} from '../../../components/v2/LegalShell';
import { pick } from '../../../lib/locale';
import { COMPANY } from '../../../config/company';
import { RETENTION, TRUST_UPDATED } from '../../../config/trust';

/* Droits RGPD V2 « Papier & Signal ».
   Seule page RGPD du site (la copie V1 a été supprimée le 16/08/2026).

   Corrigé le 07/12/2026: le tableau annonçait 90 jours FIXES pour les
   enregistrements et les transcriptions, alors que chaque client règle sa
   durée (RETENTION, lu dans data-retention.service.ts); « abonnement + 30
   jours » pour le compte, alors qu'aucun job ne le fait (le compte vit jusqu'à
   sa suppression depuis les Paramètres); et 7 ans pour les factures, quand le
   droit comptable belge en demande 10. Le délai de réponse suit l'article 12.3
   du RGPD: un mois, prolongeable de deux. */

type Tri = [fr: string, en: string, nl: string];

const RIGHTS: { article: string; title: Tri; desc: Tri }[] = [
  {
    article: 'Art. 15',
    title: ["Droit d'accès", 'Right of access', 'Recht op inzage'],
    desc: [
      "Vous pouvez demander une copie des données personnelles que nous détenons à votre sujet, y compris les enregistrements d'appels, les transcriptions et les données de compte.",
      'You can request a copy of the personal data we hold about you, including call recordings, transcripts and account data.',
      'U kunt een kopie vragen van de persoonsgegevens die we over u bewaren, inclusief gespreksopnames, transcripties en accountgegevens.',
    ],
  },
  {
    article: 'Art. 16',
    title: ['Droit de rectification', 'Right to rectification', 'Recht op rectificatie'],
    desc: [
      'Si vos données sont inexactes ou incomplètes, vous pouvez demander leur correction.',
      'If your data is inaccurate or incomplete, you can request correction.',
      'Zijn uw gegevens onjuist of onvolledig, dan kunt u vragen ze te verbeteren.',
    ],
  },
  {
    article: 'Art. 17',
    title: ["Droit à l'effacement", 'Right to erasure', 'Recht op gegevenswissing'],
    desc: [
      'Vous pouvez demander la suppression de vos données personnelles. Nous les supprimons, sauf obligation légale de conservation.',
      'You can request deletion of your personal data. We delete it unless we are legally required to keep it.',
      'U kunt vragen uw persoonsgegevens te wissen. We wissen ze, tenzij de wet ons verplicht ze te bewaren.',
    ],
  },
  {
    article: 'Art. 18',
    title: ['Droit à la limitation du traitement', 'Right to restriction', 'Recht op beperking van de verwerking'],
    desc: [
      'Vous pouvez demander que nous limitions le traitement de vos données dans certaines circonstances.',
      'You can request that we restrict the processing of your data in certain circumstances.',
      'U kunt vragen dat we de verwerking van uw gegevens in bepaalde omstandigheden beperken.',
    ],
  },
  {
    article: 'Art. 20',
    title: ['Droit à la portabilité', 'Right to portability', 'Recht op overdraagbaarheid'],
    desc: [
      'Vous pouvez recevoir vos données dans un format structuré, couramment utilisé et lisible par machine (JSON, CSV).',
      'You can receive your data in a structured, commonly used, machine-readable format (JSON, CSV).',
      'U kunt uw gegevens ontvangen in een gestructureerd, gangbaar en machineleesbaar formaat (JSON, CSV).',
    ],
  },
  {
    article: 'Art. 21',
    title: ["Droit d'opposition", 'Right to object', 'Recht van bezwaar'],
    desc: [
      'Vous pouvez vous opposer au traitement de vos données fondé sur notre intérêt légitime.',
      'You can object to processing of your data based on our legitimate interest.',
      'U kunt bezwaar maken tegen de verwerking van uw gegevens op basis van ons gerechtvaardigd belang.',
    ],
  },
  {
    article: 'Art. 22',
    title: ['Décision automatisée', 'Automated decision-making', 'Geautomatiseerde besluitvorming'],
    desc: [
      "Vous avez le droit de ne pas faire l'objet d'une décision fondée exclusivement sur un traitement automatisé qui produit des effets juridiques à votre égard.",
      'You have the right not to be subject to a decision based solely on automated processing that produces legal effects concerning you.',
      'U hebt het recht niet te worden onderworpen aan een besluit dat uitsluitend op geautomatiseerde verwerking berust en rechtsgevolgen voor u heeft.',
    ],
  },
];

const minD = RETENTION.minDays;
const maxY = Math.round(RETENTION.maxDays / 365);
const defD = RETENTION.defaultDays;
const callRetention: Tri = [
  `${defD} jours par défaut, réglable par le client de ${minD} jours à ${maxY} ans`,
  `${defD} days by default, adjustable by the client from ${minD} days to ${maxY} years`,
  `Standaard ${defD} dagen, door de klant instelbaar van ${minD} dagen tot ${maxY} jaar`,
];

const CATEGORIES: { category: Tri; examples: Tri; retention: Tri }[] = [
  {
    category: ['Données de compte', 'Account data', 'Accountgegevens'],
    examples: ['Nom, e-mail, téléphone', 'Name, email, phone', 'Naam, e-mail, telefoon'],
    retention: [
      'Jusqu’à la suppression du compte',
      'Until the account is deleted',
      'Tot het account wordt verwijderd',
    ],
  },
  {
    category: ["Enregistrements d'appels", 'Call recordings', 'Gespreksopnames'],
    examples: ['Audio des appels, si l’enregistrement est activé', 'Call audio, when recording is on', 'Audio van gesprekken, als opname aan staat'],
    retention: callRetention,
  },
  {
    category: ['Transcriptions', 'Transcripts', 'Transcripties'],
    examples: ['Texte des conversations', 'Conversation text', 'Tekst van de gesprekken'],
    retention: callRetention,
  },
  {
    category: ['Données de facturation', 'Billing data', 'Facturatiegegevens'],
    examples: [
      'Factures et identifiants Stripe (aucun numéro de carte chez nous)',
      'Invoices and Stripe identifiers (no card numbers stored by us)',
      'Facturen en Stripe-ID’s (geen kaartnummers bij ons)',
    ],
    retention: ['10 ans (droit comptable belge)', '10 years (Belgian accounting law)', '10 jaar (Belgisch boekhoudrecht)'],
  },
  {
    category: ['Entreprises que nous contactons', 'Businesses we contact', 'Ondernemingen die we contacteren'],
    examples: [
      'Coordonnées professionnelles publiques, ouvertures de la page personnelle envoyée',
      'Public business contact details, openings of the personal page we sent',
      'Openbare zakelijke contactgegevens, openingen van de toegestuurde persoonlijke pagina',
    ],
    retention: [
      'Ouvertures : 12 mois. Le reste jusqu’à votre opposition',
      'Openings: 12 months. The rest until you object',
      'Openingen: 12 maanden. De rest tot u bezwaar maakt',
    ],
  },
  {
    category: ['Prévention des abus d’essai', 'Trial abuse prevention', 'Preventie van misbruik van de proefperiode'],
    examples: [
      'Empreintes hachées (adresse IP, appareil, carte)',
      'Hashed fingerprints (IP address, device, card)',
      'Gehashte vingerafdrukken (IP-adres, toestel, kaart)',
    ],
    retention: [
      'Sous forme hachée, pour empêcher les essais répétés',
      'In hashed form, to prevent repeated trials',
      'In gehashte vorm, om herhaalde proefperiodes te voorkomen',
    ],
  },
];

const BASES: { activity: Tri; basis: Tri }[] = [
  { activity: ['Fourniture du service', 'Service delivery', 'Levering van de dienst'], basis: ['Exécution du contrat (art. 6.1.b)', 'Contract performance (art. 6(1)(b))', 'Uitvoering van de overeenkomst (art. 6.1.b)'] },
  { activity: ['Facturation et paiements', 'Billing and payments', 'Facturatie en betalingen'], basis: ['Exécution du contrat (art. 6.1.b)', 'Contract performance (art. 6(1)(b))', 'Uitvoering van de overeenkomst (art. 6.1.b)'] },
  { activity: ['Prévention des abus', 'Abuse prevention', 'Preventie van misbruik'], basis: ['Intérêt légitime (art. 6.1.f)', 'Legitimate interest (art. 6(1)(f))', 'Gerechtvaardigd belang (art. 6.1.f)'] },
  { activity: ['Prospection d’entreprises', 'Contacting businesses', 'Prospectie bij ondernemingen'], basis: ['Intérêt légitime (art. 6.1.f), avec droit d’opposition à tout moment', 'Legitimate interest (art. 6(1)(f)), with the right to object at any time', 'Gerechtvaardigd belang (art. 6.1.f), met recht van bezwaar op elk moment'] },
  { activity: ['E-mails transactionnels', 'Transactional emails', 'Transactionele e-mails'], basis: ['Exécution du contrat (art. 6.1.b)', 'Contract performance (art. 6(1)(b))', 'Uitvoering van de overeenkomst (art. 6.1.b)'] },
  { activity: ['Conservation légale (factures)', 'Legal retention (invoices)', 'Wettelijke bewaring (facturen)'], basis: ['Obligation légale (art. 6.1.c)', 'Legal obligation (art. 6(1)(c))', 'Wettelijke verplichting (art. 6.1.c)'] },
  { activity: ['Amélioration du service', 'Service improvement', 'Verbetering van de dienst'], basis: ['Intérêt légitime (art. 6.1.f)', 'Legitimate interest (art. 6(1)(f))', 'Gerechtvaardigd belang (art. 6.1.f)'] },
];

export default function Gdpr() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const t3 = (x: Tri) => tr(x[0], x[1], x[2]);
  const updated = TRUST_UPDATED.gdpr;
  const email = COMPANY.privacyEmail;

  useSEO({
    title: tr('Vos droits RGPD', 'GDPR rights', 'Uw AVG-rechten'),
    description: tr(
      'Vos droits RGPD chez Qwillio : accès, rectification, effacement, portabilité, et comment les exercer.',
      'Your GDPR data rights with Qwillio: access, rectification, erasure, portability and how to use them.',
      'Uw AVG-rechten bij Qwillio: inzage, rectificatie, wissing, overdraagbaarheid, en hoe u ze uitoefent.',
    ),
    canonical: 'https://qwillio.com/gdpr',
  });

  const titles = {
    overview: tr('Aperçu', 'Overview', 'Overzicht'),
    rights: tr('Vos 7 droits', 'Your 7 rights', 'Uw 7 rechten'),
    how: tr('Comment exercer vos droits', 'How to exercise your rights', 'Hoe u uw rechten uitoefent'),
    delay: tr('Délai de réponse', 'Response time', 'Antwoordtermijn'),
    data: tr('Catégories de données et conservation', 'Data categories and retention', 'Gegevenscategorieën en bewaring'),
    cookies: tr('Cookies', 'Cookies', 'Cookies'),
    basis: tr('Base légale par activité', 'Legal basis per activity', 'Rechtsgrond per activiteit'),
    complaint: tr('Réclamation', 'Complaints', 'Klacht'),
    related: tr('Documents liés', 'Related documents', 'Verwante documenten'),
  };

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'overview', label: titles.overview },
      { id: 'your-rights', label: titles.rights },
      { id: 'how-to-exercise', label: titles.how },
      { id: 'response-time', label: titles.delay },
      { id: 'data-categories', label: titles.data },
      { id: 'cookies', label: titles.cookies },
      { id: 'legal-basis', label: titles.basis },
      { id: 'complaint', label: titles.complaint },
      { id: 'related', label: titles.related },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  const asideExtra = (
    <>
      <p className="q2-eyebrow text-q2-body mb-3">{tr('Action rapide', 'Quick action', 'Snelle actie')}</p>
      <a
        href={`mailto:${email}?subject=RGPD`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-q2-ink hover:text-q2-body transition-colors duration-150"
      >
        {tr('Envoyer une demande', 'Send a request', 'Een verzoek sturen')}
        <ArrowUpRight size={13} aria-hidden="true" />
      </a>
    </>
  );

  return (
    <LegalShell
      eyebrow={tr('Règlement RGPD', 'GDPR regulation', 'AVG-verordening')}
      title={tr(
        <>
          Vos droits RGPD, en clair.
        </>,
        <>
          Your GDPR rights, plainly.
        </>,
        <>
          Uw AVG-rechten, helder uitgelegd.
        </>,
      )}
      lead={tr(
        'Le Règlement général sur la protection des données vous donne des droits sur vos données personnelles. Les voici, expliqués simplement.',
        'The General Data Protection Regulation gives you rights over your personal data. Here they are, in plain language.',
        'De Algemene Verordening Gegevensbescherming geeft u rechten over uw persoonsgegevens. Hier zijn ze, eenvoudig uitgelegd.',
      )}
      updatedISO={updated.iso}
      updatedLabel={pick(lang, updated.label.fr, updated.label.en, updated.label.nl)}
      meta={tr('Règlement (UE) 2016/679', 'Regulation (EU) 2016/679', 'Verordening (EU) 2016/679')}
      sections={sections}
      asideExtra={asideExtra}
    >
      <LegalSection id="overview" title={titles.overview}>
        <LegalP>
          {tr(
            "Pour vos données de compte, Qwillio est responsable du traitement. Pour les données des personnes qui appellent un client de Qwillio, c'est ce client qui est responsable du traitement, et Qwillio son sous-traitant : une demande d'un appelant est transmise au client concerné, et Qwillio l'aide à y répondre.",
            "For your account data, Qwillio is the controller. For the data of people who call a Qwillio client, that client is the controller and Qwillio its processor: a caller's request is passed on to the client concerned, and Qwillio helps them answer it.",
            'Voor uw accountgegevens is Qwillio verwerkingsverantwoordelijke. Voor de gegevens van wie een klant van Qwillio belt, is die klant verwerkingsverantwoordelijke en Qwillio zijn verwerker: een verzoek van een beller wordt aan de betrokken klant bezorgd, en Qwillio helpt hem te antwoorden.',
          )}
        </LegalP>
        <LegalP>
          {tr(
            'Cette page résume vos droits, la façon de les exercer, et la base légale de chaque traitement. Exercer un droit est gratuit.',
            'This page summarises your rights, how to exercise them, and the legal basis for each processing activity. Exercising a right is free.',
            'Deze pagina vat uw rechten samen, hoe u ze uitoefent, en de rechtsgrond van elke verwerking. Een recht uitoefenen is gratis.',
          )}
        </LegalP>
      </LegalSection>

      <LegalSection id="your-rights" title={titles.rights}>
        <ol className="border-t border-q2-plate" role="list">
          {RIGHTS.map((right, i) => (
            <li
              key={right.article}
              className="grid grid-cols-[40px_1fr] gap-x-5 gap-y-1 py-6 border-b border-q2-plate"
            >
              <span
                className="text-2xl font-medium tracking-tight text-q2-body tabular-nums leading-none pt-1"
                aria-hidden="true"
              >
                {String(i + 1).padStart(2, '0')}
              </span>
              <div>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-2">
                  <h3 className="text-[17px] font-medium tracking-tight text-q2-ink">{t3(right.title)}</h3>
                  <span className="q2-eyebrow text-q2-body">{right.article}</span>
                </div>
                <p className="text-q2-body">{t3(right.desc)}</p>
              </div>
            </li>
          ))}
        </ol>
      </LegalSection>

      <LegalSection id="how-to-exercise" title={titles.how}>
        <LegalP className="mb-5">
          {tr('Envoyez un e-mail à ', 'Send an email to ', 'Stuur een e-mail naar ')}
          <a href={`mailto:${email}`} className={LEGAL_LINK}>
            {email}
          </a>
          {tr(" avec l'objet suivant :", ' with the following subject:', ' met het volgende onderwerp:')}
        </LegalP>
        <div className="rounded-2xl border border-q2-card-line bg-q2-band p-6 mb-5">
          <p className="q2-eyebrow text-[color:var(--q2-indigo-ink)] mb-2">{tr('Modèle', 'Template', 'Sjabloon')}</p>
          <code className="font-mono text-sm text-q2-ink block">
            {tr('RGPD : [votre droit]', 'GDPR request: [right]', 'AVG: [uw recht]')}
          </code>
        </div>
        <p className="text-[15px] text-q2-body">
          {tr(
            "Exemple : « RGPD : droit d'accès » ou « RGPD : droit à l'effacement ». Nous pouvons vous demander de confirmer votre identité avant de répondre.",
            'Example: “GDPR request: right of access” or “GDPR request: right to erasure”. We may ask you to confirm your identity before answering.',
            'Voorbeeld: „AVG: recht op inzage” of „AVG: recht op gegevenswissing”. We kunnen u vragen uw identiteit te bevestigen voor we antwoorden.',
          )}
        </p>
      </LegalSection>

      <LegalSection id="response-time" title={titles.delay}>
        <LegalP>
          {tr(
            "Nous répondons dans un délai d'un mois à compter de la réception de la demande. Si la demande est complexe ou si nous en recevons beaucoup, ce délai peut être prolongé de deux mois ; nous vous en informons alors dans le premier mois, en expliquant pourquoi.",
            'We respond within one month of receiving the request. If the request is complex or we receive many, this period may be extended by two months; we then tell you within the first month, explaining why.',
            'We antwoorden binnen een maand na ontvangst van het verzoek. Is het verzoek complex of ontvangen we er veel, dan kan die termijn met twee maanden worden verlengd; we laten u dat dan binnen de eerste maand weten, met de reden.',
          )}
        </LegalP>
      </LegalSection>

      <LegalSection id="data-categories" title={titles.data}>
        <LegalTable
          caption={titles.data}
          head={[tr('Catégorie', 'Category', 'Categorie'), tr('Exemples', 'Examples', 'Voorbeelden'), tr('Conservation', 'Retention', 'Bewaring')]}
          rows={CATEGORIES.map((c) => [t3(c.category), t3(c.examples), t3(c.retention)])}
        />
      </LegalSection>

      <LegalSection id="cookies" title={titles.cookies}>
        <LegalP>
          {tr(
            "Qwillio n'utilise aucun cookie publicitaire ni de mesure d'audience. Deux éléments demandent votre accord, recueilli par le bandeau du site : le code de parrainage d'un lien partenaire et le rejeu de session de Sentry en cas d'erreur. Le détail est dans la ",
            'Qwillio uses no advertising or audience-measurement cookies. Two items require your consent, collected by the site banner: the referral code from a partner link, and Sentry session replay when an error occurs. Details are in the ',
            'Qwillio gebruikt geen advertentie- of analysecookies. Twee elementen vragen uw toestemming, via de banner van de site: de partnercode van een partnerlink, en de sessieopname van Sentry bij een fout. De details staan in het ',
          )}
          <Link to="/cookies" className={LEGAL_LINK}>
            {tr('politique cookies', 'cookie policy', 'cookiebeleid')}
          </Link>
          .
        </LegalP>
      </LegalSection>

      <LegalSection id="legal-basis" title={titles.basis}>
        <LegalTable
          caption={titles.basis}
          head={[tr('Activité', 'Activity', 'Activiteit'), tr('Base légale', 'Legal basis', 'Rechtsgrond')]}
          rows={BASES.map((b) => [t3(b.activity), t3(b.basis)])}
        />
      </LegalSection>

      <LegalSection id="complaint" title={titles.complaint}>
        <LegalP>
          {tr(
            "Si notre réponse ne vous satisfait pas, vous pouvez introduire une réclamation auprès de l'Autorité de protection des données (Belgique), ",
            'If our answer does not satisfy you, you can lodge a complaint with the Belgian Data Protection Authority, ',
            'Bent u niet tevreden met ons antwoord, dan kunt u klacht indienen bij de Gegevensbeschermingsautoriteit (België), ',
          )}
          <a href="https://www.autoriteprotectiondonnees.be" className={LEGAL_LINK} rel="noopener noreferrer" target="_blank">
            autoriteprotectiondonnees.be
          </a>
          {tr(
            ", ou de l'autorité de votre pays de résidence.",
            ', or with the authority of your country of residence.',
            ', of bij de autoriteit van uw land van verblijf.',
          )}
        </LegalP>
      </LegalSection>

      <LegalSection id="related" title={titles.related} last>
        <LegalP>
          <Link to="/privacy" className={LEGAL_LINK}>
            {tr('Politique de confidentialité', 'Privacy policy', 'Privacybeleid')}
          </Link>
          {' · '}
          <Link to="/dpa" className={LEGAL_LINK}>
            {tr('Contrat de sous-traitance', 'Data processing agreement', 'Verwerkersovereenkomst')}
          </Link>
          {' · '}
          <Link to="/sous-traitants" className={LEGAL_LINK}>
            {tr('Sous-traitants', 'Sub-processors', 'Subverwerkers')}
          </Link>
          {' · '}
          <Link to="/terms" className={LEGAL_LINK}>
            {tr('Conditions générales', 'Terms of service', 'Algemene voorwaarden')}
          </Link>
        </LegalP>
      </LegalSection>

      <LegalCloser>
        {tr('Une demande à formuler ? Écrivez-nous à ', 'Need to submit a request? Write to ', 'Een verzoek? Schrijf ons op ')}
        <a href={`mailto:${email}`} className={LEGAL_LINK}>
          {email}
        </a>
        .
      </LegalCloser>
    </LegalShell>
  );
}
