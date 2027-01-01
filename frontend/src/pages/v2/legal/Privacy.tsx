import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from '../../../components/icons';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import LegalShell, {
  LEGAL_LINK,
  LegalCloser,
  LegalList,
  LegalP,
  LegalSection,
  LegalTable,
  type LegalSectionRef,
} from '../../../components/v2/LegalShell';
import { COMPANY, DATABASE_REGION, pick as pickCopy } from '../../../config/company';
import { RETENTION, SUB_PROCESSORS, TRUST_UPDATED } from '../../../config/trust';
import { REFERRAL_WINDOW_DAYS } from '../../../lib/referral';
import { openConsentPreferences } from '../../../lib/consent';
import { pick } from '../../../lib/locale';

/* Politique de confidentialité V2 « Papier & Signal ».
   Seule politique de confidentialité du site: la copie V1 a été supprimée le
   16/08/2026, après qu'une correction de la durée de conservation eut atterri
   dans cette copie morte au lieu de la page réellement servie.

   Réécrite le 07/12/2026 en trois langues. Les sous-traitants viennent de
   `config/trust.ts` (SUB_PROCESSORS), la même table que la page
   /sous-traitants: deux listes écrites à la main divergeraient. La région de
   la base reste DATABASE_REGION, écrite « à confirmer » tant qu'elle est nulle.
   Corrigé au passage: « compte conservé 30 jours après résiliation » (aucun job
   ne le fait), « factures 7 ans » (10 en droit belge), et le cadrage CCPA, qui
   ne concerne pas un service vendu en Belgique. */

type Tri = [fr: string, en: string, nl: string];

export default function Privacy() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const t3 = (x: Tri) => tr(x[0], x[1], x[2]);
  const updated = TRUST_UPDATED.privacy;
  const email = COMPANY.privacyEmail;
  const maxY = Math.round(RETENTION.maxDays / 365);

  useSEO({
    /* Indexable depuis le 05/12/2026: un prospect qui cherche « Qwillio RGPD »
       doit trouver la politique, pas un résultat vide. */
    title: tr('Politique de confidentialité', 'Privacy policy', 'Privacybeleid'),
    description: tr(
      'Comment Qwillio collecte, utilise et protège vos données, conformément au RGPD. Sans détour.',
      'How Qwillio collects, uses and protects your data, in line with the GDPR. Plainly stated.',
      'Hoe Qwillio uw gegevens verzamelt, gebruikt en beschermt, in overeenstemming met de AVG. Zonder omwegen.',
    ),
    canonical: 'https://qwillio.com/privacy',
  });

  const titles = {
    collected: tr('1. Données collectées', '1. Data we collect', '1. Verzamelde gegevens'),
    use: tr('2. Utilisation des données', '2. How we use data', '2. Gebruik van de gegevens'),
    sub: tr('3. Sous-traitants', '3. Sub-processors', '3. Subverwerkers'),
    google: tr('4. Données Google (Google Agenda)', '4. Google user data (Google Calendar)', '4. Google-gegevens (Google Agenda)'),
    retention: tr('5. Conservation', '5. Data retention', '5. Bewaring'),
    intl: tr('6. Transferts internationaux', '6. International transfers', '6. Internationale doorgifte'),
    outbound: tr('7. Démarchage téléphonique', '7. Outbound calling', '7. Telefonische verkoop'),
    rights: tr('8. Vos droits', '8. Your rights', '8. Uw rechten'),
    cookies: tr('9. Cookies et stockage local', '9. Cookies and local storage', '9. Cookies en lokale opslag'),
    changes: tr('10. Modifications', '10. Changes', '10. Wijzigingen'),
    contact: '11. Contact',
  };

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'introduction', label: tr('Introduction', 'Introduction', 'Inleiding') },
      { id: 'data-collected', label: titles.collected },
      { id: 'data-use', label: titles.use },
      { id: 'sub-processors', label: titles.sub },
      { id: 'google-user-data', label: titles.google },
      { id: 'data-retention', label: titles.retention },
      { id: 'international', label: titles.intl },
      { id: 'outbound-calling', label: titles.outbound },
      { id: 'rights', label: titles.rights },
      { id: 'cookies', label: titles.cookies },
      { id: 'changes', label: titles.changes },
      { id: 'contact', label: titles.contact },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  const collected: Tri[] = [
    ['Identité : nom, adresse e-mail, numéro de téléphone.', 'Identity: name, email address, phone number.', 'Identiteit: naam, e-mailadres, telefoonnummer.'],
    ['Paiement : informations de carte, traitées par Stripe et jamais stockées chez nous.', 'Payment: card information, processed by Stripe and never stored by us.', 'Betaling: kaartgegevens, verwerkt door Stripe en nooit bij ons bewaard.'],
    ["Enregistrements d'appels, si l'enregistrement est activé, et transcriptions.", 'Call recordings, when recording is on, and transcripts.', 'Gespreksopnames, als opname aan staat, en transcripties.'],
    ["Données techniques : adresse IP, type de navigateur, empreinte d'appareil hachée (prévention des abus d'essai).", 'Technical data: IP address, browser type, hashed device fingerprint (trial abuse prevention).', 'Technische gegevens: IP-adres, browsertype, gehashte vingerafdruk van het toestel (preventie van misbruik van de proefperiode).'],
    ["Données d'utilisation : journaux d'interaction, préférences.", 'Usage data: interaction logs, preferences.', 'Gebruiksgegevens: interactielogs, voorkeuren.'],
    [
      'Entreprises que nous contactons : nom, adresse, téléphone, e-mail, horaires et avis, lus sur leur site et leur fiche Google. Si nous leur envoyons une page personnelle, nous gardons la date de ses ouvertures, et nous en sommes prévenus.',
      'Businesses we contact: name, address, phone, email, opening hours and reviews, read on their website and Google listing. If we send them a personal page, we keep the dates it was opened, and we are notified.',
      'Ondernemingen die we contacteren: naam, adres, telefoon, e-mail, openingsuren en beoordelingen, gelezen op hun website en Google-profiel. Sturen we hun een persoonlijke pagina, dan bewaren we wanneer die werd geopend, en krijgen we daarvan een melding.',
    ],
    [
      'Rendez-vous avec nous : nom, entreprise, téléphone, e-mail, adresse si nous venons sur place, et ce que vous écrivez.',
      'Meetings with us: name, company, phone, email, address if we come to you, and what you write.',
      'Afspraken met ons: naam, bedrijf, telefoon, e-mail, adres als we langskomen, en wat u schrijft.',
    ],
    [
      'Fréquentation du site : un compteur de pages vues par jour, sans adresse IP, sans identifiant et sans rien garder dans votre navigateur.',
      'Site traffic: a daily count of page views, with no IP address, no identifier and nothing kept in your browser.',
      'Bezoek aan de site: een dagelijkse telling van bekeken pagina’s, zonder IP-adres, zonder identificatie en zonder iets in uw browser te bewaren.',
    ],
  ];

  const uses: Tri[] = [
    ["Fournir et améliorer la réceptionniste vocale.", 'Provide and improve the voice receptionist.', 'De spraakreceptionist leveren en verbeteren.'],
    ['Traiter les paiements et gérer les abonnements.', 'Process payments and manage subscriptions.', 'Betalingen verwerken en abonnementen beheren.'],
    ['Communiquer avec vous (e-mails transactionnels et support).', 'Communicate with you (transactional emails and support).', 'Met u communiceren (transactionele e-mails en support).'],
    ['Détecter et prévenir la fraude.', 'Detect and prevent fraud.', 'Fraude opsporen en voorkomen.'],
    ['Respecter nos obligations légales.', 'Comply with legal obligations.', 'Onze wettelijke verplichtingen nakomen.'],
    ["Nous n'utilisons pas les données de vos appels pour entraîner des modèles d'IA, et nous ne vendons aucune donnée.", 'We do not use your call data to train AI models, and we sell no data.', 'We gebruiken uw gespreksgegevens niet om AI-modellen te trainen, en we verkopen geen gegevens.'],
  ];

  const retention: Tri[] = [
    [
      `Enregistrements d'appels et transcriptions : ${RETENTION.defaultDays} jours par défaut, réglable par chaque client de ${RETENTION.minDays} jours à ${maxY} ans dans ses Paramètres. Une purge automatique quotidienne applique la durée choisie, y compris chez notre fournisseur de téléphonie.`,
      `Call recordings and transcripts: ${RETENTION.defaultDays} days by default, adjustable by each client from ${RETENTION.minDays} days to ${maxY} years in their Settings. A daily automatic purge enforces the chosen duration, including at our telephony provider.`,
      `Gespreksopnames en transcripties: standaard ${RETENTION.defaultDays} dagen, door elke klant instelbaar van ${RETENTION.minDays} dagen tot ${maxY} jaar in de Instellingen. Een dagelijkse automatische opschoning past de gekozen duur toe, ook bij onze telefonieleverancier.`,
    ],
    [
      "Données de compte : jusqu'à la suppression du compte, depuis les Paramètres ou sur demande.",
      'Account data: until the account is deleted, from Settings or on request.',
      'Accountgegevens: tot het account wordt verwijderd, via de Instellingen of op verzoek.',
    ],
    [
      "Signaux de prévention des abus : conservés sous forme hachée, pour empêcher les essais répétés.",
      'Abuse prevention signals: kept in hashed form, to prevent repeated trials.',
      'Signalen voor misbruikpreventie: in gehashte vorm bewaard, om herhaalde proefperiodes te voorkomen.',
    ],
    [
      'Ouvertures d’une page personnelle : 12 mois. Le lien « Ne plus être contacté » de la page arrête tout contact tout de suite.',
      'Openings of a personal page: 12 months. The “Stop contacting me” link on the page stops all contact at once.',
      'Openingen van een persoonlijke pagina: 12 maanden. De link „Niet meer gecontacteerd worden” op de pagina stopt elk contact meteen.',
    ],
    ['Factures : 10 ans (droit comptable belge).', 'Invoices: 10 years (Belgian accounting law).', 'Facturen: 10 jaar (Belgisch boekhoudrecht).'],
    [
      "Oppositions d'appelants (« ne me rappelez plus ») : le numéro et l'opposition sont gardés, tout le reste est effacé, afin de pouvoir respecter ce refus.",
      'Caller opt-outs (“do not call me again”): the number and the opt-out are kept, everything else is erased, so the refusal can be honoured.',
      'Bezwaren van bellers („bel me niet meer”): het nummer en het bezwaar worden bewaard, al de rest wordt gewist, zodat de weigering kan worden gerespecteerd.',
    ],
    [
      'Preuves de consentement à être appelé : 3 ans, y compris après révocation, parce que la loi nous impose de pouvoir les produire.',
      'Proof of consent to be called: 3 years, including after revocation, because the law requires us to be able to produce it.',
      'Bewijs van toestemming om gebeld te worden: 3 jaar, ook na intrekking, omdat de wet ons verplicht het te kunnen voorleggen.',
    ],
  ];

  const outbound: Tri[] = [
    [
      "France : depuis la loi n° 2025-594, applicable au 11 août 2026, le démarchage téléphonique suppose un consentement préalable. Nous n'appelons un numéro français que si un consentement est enregistré à son nom, avec sa date, son origine et le libellé exact accepté. Les appels ont lieu du lundi au vendredi, de 10 h à 13 h et de 14 h à 20 h, hors jours fériés, et un même numéro n'est pas sollicité plus de quatre fois par mois.",
      'France: under law no. 2025-594, applicable from 11 August 2026, telephone canvassing requires prior consent. We call a French number only if a consent is on file for it, with its date, its origin and the exact wording accepted. Calls take place Monday to Friday, 10am to 1pm and 2pm to 8pm, excluding public holidays, and a given number is not solicited more than four times per month.',
      'Frankrijk: sinds wet nr. 2025-594, van toepassing vanaf 11 augustus 2026, vereist telefonische verkoop voorafgaande toestemming. We bellen een Frans nummer alleen als er een toestemming voor geregistreerd is, met datum, herkomst en de exacte aanvaarde tekst. Oproepen gebeuren van maandag tot vrijdag, van 10 tot 13 uur en van 14 tot 20 uur, behalve op feestdagen, en eenzelfde nummer wordt niet meer dan vier keer per maand benaderd.',
    ],
    [
      "Belgique : le régime reste celui de l'opposition. Nous n'appelons pas les numéros inscrits sur la liste « Ne m'appelez plus ! », et nous respectons des plages horaires volontairement plus étroites que ce que la loi impose.",
      'Belgium: the opt-out regime still applies. We do not call numbers listed on the “Bel-me-niet-meer” register, and we keep to time windows deliberately narrower than the law requires.',
      'België: de opt-outregeling blijft van toepassing. We bellen geen nummers die op de lijst „Bel me niet meer” staan, en we houden ons aan tijdvensters die bewust nauwer zijn dan de wet vereist.',
    ],
    [
      "Partout : l'agent annonce qu'il est une intelligence artificielle dès sa première phrase, et un refus exprimé pendant l'appel (« ne me rappelez plus ») est enregistré définitivement, révoque tout consentement antérieur, et vaut pour tous nos clients. Le STOP par SMS produit le même effet.",
      'Everywhere: the agent states that it is an artificial intelligence in its very first sentence, and a refusal expressed during a call (“do not call me again”) is recorded permanently, revokes any earlier consent, and applies across all our clients. An SMS STOP has the same effect.',
      'Overal: de agent meldt vanaf de eerste zin dat hij een artificiële intelligentie is, en een weigering tijdens de oproep („bel me niet meer”) wordt definitief geregistreerd, trekt elke eerdere toestemming in en geldt voor al onze klanten. Een STOP per sms heeft hetzelfde effect.',
    ],
  ];

  const rights: { name: Tri; desc: Tri }[] = [
    { name: ['Accès', 'Access', 'Inzage'], desc: ['Obtenir une copie de vos données personnelles.', 'Obtain a copy of your personal data.', 'Een kopie van uw persoonsgegevens krijgen.'] },
    { name: ['Rectification', 'Rectification', 'Rectificatie'], desc: ['Corriger des données inexactes.', 'Correct inaccurate data.', 'Onjuiste gegevens laten verbeteren.'] },
    { name: ['Effacement', 'Erasure', 'Wissing'], desc: ['Demander la suppression de vos données.', 'Request deletion of your data.', 'Vragen uw gegevens te wissen.'] },
    { name: ['Portabilité', 'Portability', 'Overdraagbaarheid'], desc: ['Recevoir vos données dans un format structuré.', 'Receive your data in a structured format.', 'Uw gegevens in een gestructureerd formaat ontvangen.'] },
    { name: ['Opposition', 'Objection', 'Bezwaar'], desc: ['Vous opposer à certains traitements.', 'Object to certain processing activities.', 'Bezwaar maken tegen bepaalde verwerkingen.'] },
    {
      name: ['Réclamation', 'Complaint', 'Klacht'],
      desc: [
        "Saisir l'Autorité de protection des données (Belgique) ou celle de votre pays.",
        'Lodge a complaint with the Belgian Data Protection Authority or the one in your country.',
        'Klacht indienen bij de Gegevensbeschermingsautoriteit (België) of die van uw land.',
      ],
    },
  ];

  const cookieRows: Tri[][] = [
    [
      ['Session', 'Session', 'Sessie'],
      ['Vous garder connecté à votre espace client', 'Keep you signed in to your client area', 'U aangemeld houden in uw klantenzone'],
      ['Jusqu’à la déconnexion', 'Until you sign out', 'Tot u zich afmeldt'],
      ['Essentiel', 'Essential', 'Noodzakelijk'],
    ],
    [
      ['Langue et thème', 'Language and theme', 'Taal en thema'],
      ['Retenir la langue et le thème choisis', 'Remember the language and theme you chose', 'De gekozen taal en het thema onthouden'],
      ['Jusqu’à effacement', 'Until cleared', 'Tot u ze wist'],
      ['Essentiel', 'Essential', 'Noodzakelijk'],
    ],
    [
      ['Choix de consentement', 'Consent choice', 'Toestemmingskeuze'],
      ['Retenir votre réponse au bandeau', 'Remember your answer to the banner', 'Uw antwoord op de banner onthouden'],
      ['13 mois', '13 months', '13 maanden'],
      ['Essentiel', 'Essential', 'Noodzakelijk'],
    ],
    [
      ['Code de parrainage', 'Referral code', 'Partnercode'],
      [
        'Attribuer votre inscription au partenaire dont vous avez suivi le lien (?ref=)',
        'Credit your sign-up to the partner whose link (?ref=) you followed',
        'Uw inschrijving toekennen aan de partner wiens link (?ref=) u volgde',
      ],
      [`${REFERRAL_WINDOW_DAYS} jours`, `${REFERRAL_WINDOW_DAYS} days`, `${REFERRAL_WINDOW_DAYS} dagen`],
      ['Votre accord', 'Your consent', 'Uw toestemming'],
    ],
    [
      ['Rejeu de session (Sentry)', 'Session replay (Sentry)', 'Sessieopname (Sentry)'],
      [
        'En cas d’erreur, un enregistrement de la page, textes, saisies et médias masqués, pour corriger le défaut',
        'When an error occurs, a recording of the page with text, inputs and media masked, to fix the bug',
        'Bij een fout, een opname van de pagina met tekst, invoer en media gemaskeerd, om het defect te verhelpen',
      ],
      ['Conservé par Sentry selon sa durée de rétention', 'Kept by Sentry per its retention period', 'Door Sentry bewaard volgens zijn bewaartermijn'],
      ['Votre accord', 'Your consent', 'Uw toestemming'],
    ],
  ];

  const seeAlso: { to: string; label: Tri }[] = [
    { to: '/gdpr', label: ['Vos droits RGPD', 'Your GDPR rights', 'Uw AVG-rechten'] },
    { to: '/cookies', label: ['Politique cookies', 'Cookie policy', 'Cookiebeleid'] },
    { to: '/sous-traitants', label: ['Sous-traitants', 'Sub-processors', 'Subverwerkers'] },
    { to: '/terms', label: ['Conditions générales', 'Terms of service', 'Algemene voorwaarden'] },
  ];

  const asideExtra = (
    <>
      <p className="q2-eyebrow text-q2-body mb-3">{tr('Voir aussi', 'See also', 'Zie ook')}</p>
      {seeAlso.map((l, i) => (
        <Link
          key={l.to}
          to={l.to}
          className={`flex items-center gap-1.5 text-sm text-q2-body hover:text-q2-ink transition-colors duration-150${i ? ' mt-2' : ''}`}
        >
          {t3(l.label)}
          <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      ))}
    </>
  );

  const dbRegion = DATABASE_REGION ?? tr('région à confirmer', 'region to be confirmed', 'regio nog te bevestigen');

  return (
    <LegalShell
      eyebrow={tr('Politique', 'Policy', 'Beleid')}
      title={tr(
        <>
          Politique de confidentialité
        </>,
        <>
          Privacy policy
        </>,
        <>
          Privacybeleid
        </>,
      )}
      lead={tr(
        'Comment nous collectons, utilisons et protégeons vos données. Sans détour.',
        'How we collect, use, and protect your data. Plainly stated.',
        'Hoe we uw gegevens verzamelen, gebruiken en beschermen. Zonder omwegen.',
      )}
      updatedISO={updated.iso}
      updatedLabel={pick(lang, updated.label.fr, updated.label.en, updated.label.nl)}
      meta={tr('Règlement (UE) 2016/679 (RGPD)', 'Regulation (EU) 2016/679 (GDPR)', 'Verordening (EU) 2016/679 (AVG)')}
      sections={sections}
      asideExtra={asideExtra}
    >
      <LegalSection id="introduction" title={tr('Introduction', 'Introduction', 'Inleiding')}>
        <LegalP>
          {tr(
            `${COMPANY.legalName} (« Qwillio », « nous ») protège votre vie privée. Cette politique explique comment nous collectons, utilisons et protégeons vos données personnelles, conformément au RGPD. Pour vos données de compte, nous sommes responsable du traitement ; pour les données des personnes qui appellent nos clients, nous agissons comme sous-traitant de ces clients, selon le contrat de sous-traitance.`,
            `${COMPANY.legalName} (“Qwillio”, “we”) protects your privacy. This policy explains how we collect, use and protect your personal data, in line with the GDPR. For your account data we are the controller; for the data of people who call our clients, we act as those clients’ processor, under the data processing agreement.`,
            `${COMPANY.legalName} („Qwillio”, „wij”) beschermt uw privacy. Dit beleid legt uit hoe we uw persoonsgegevens verzamelen, gebruiken en beschermen, in overeenstemming met de AVG. Voor uw accountgegevens zijn we verwerkingsverantwoordelijke; voor de gegevens van wie onze klanten belt, treden we op als verwerker van die klanten, volgens de verwerkersovereenkomst.`,
          )}
        </LegalP>
        <LegalP>
          {tr('Contact : ', 'Contact: ', 'Contact: ')}
          <a href={`mailto:${email}`} className={LEGAL_LINK}>
            {email}
          </a>
        </LegalP>
      </LegalSection>

      <LegalSection id="data-collected" title={titles.collected}>
        <LegalList items={collected.map(t3)} />
      </LegalSection>

      <LegalSection id="data-use" title={titles.use}>
        <LegalList items={uses.map(t3)} />
      </LegalSection>

      <LegalSection id="sub-processors" title={titles.sub}>
        <LegalP className="mb-6">
          {tr(
            'Nous partageons des données avec les sous-traitants suivants, chacun lié par un accord de protection des données. La base de données est hébergée chez Neon, ',
            'We share data with the following sub-processors, each bound by a data protection agreement. The database is hosted by Neon, ',
            'We delen gegevens met de volgende subverwerkers, elk gebonden door een gegevensbeschermingsovereenkomst. De database wordt gehost door Neon, ',
          )}
          {dbRegion}. {tr('Le détail (données, lieu, base du transfert) est sur la page ', 'Details (data, location, transfer basis) are on the ', 'De details (gegevens, locatie, grondslag van de doorgifte) staan op de pagina ')}
          <Link to="/sous-traitants" className={LEGAL_LINK}>
            {tr('Sous-traitants', 'Sub-processors page', 'Subverwerkers')}
          </Link>
          .
        </LegalP>
        <LegalTable
          caption={tr('Sous-traitants de Qwillio', 'Qwillio sub-processors', 'Subverwerkers van Qwillio')}
          head={[tr('Sous-traitant', 'Sub-processor', 'Subverwerker'), tr('Fonction', 'Purpose', 'Functie'), tr('Localisation', 'Location', 'Locatie')]}
          rows={SUB_PROCESSORS.map((sp) => [sp.name, pickCopy(sp.purpose, lang), pickCopy(sp.location, lang)])}
        />
      </LegalSection>

      {/* Exigée par Google pour la validation OAuth: la politique doit dire
          QUELLES données Google sont lues, POUR QUOI, avec QUI elles sont
          partagées, et rappeler l'usage limité (« Limited Use »). */}
      <LegalSection id="google-user-data" title={titles.google}>
        <LegalP className="mb-6">
          {tr(
            "Si vous connectez votre Google Agenda, Qwillio y accède pour deux gestes, et deux seulement : lire vos disponibilités afin que la réceptionniste ne propose jamais un créneau déjà pris, et créer l'événement correspondant au rendez-vous qu'un appelant vient de prendre.",
            'If you connect your Google Calendar, Qwillio accesses it for two actions, and two only: reading your availability so the receptionist never offers a slot that is already taken, and creating the event for an appointment a caller has just booked.',
            'Als u uw Google Agenda koppelt, gebruikt Qwillio die voor twee handelingen, en alleen die twee: uw beschikbaarheid lezen zodat de receptionist nooit een bezet tijdslot voorstelt, en de afspraak aanmaken die een beller net heeft gemaakt.',
          )}
        </LegalP>
        <LegalTable
          caption={tr('Autorisations demandées', 'Requested scopes', 'Gevraagde machtigingen')}
          head={[tr('Autorisation', 'Scope', 'Machtiging'), tr('Ce qu’elle permet', 'What it allows', 'Wat ze toelaat'), tr('Pourquoi elle est nécessaire', 'Why it is needed', 'Waarom ze nodig is')]}
          rows={[
            [
              'calendar.readonly',
              tr('Lire les événements de votre agenda', 'Read the events in your calendar', 'De afspraken in uw agenda lezen'),
              tr(
                'Connaître les créneaux occupés avant de proposer une heure à un appelant.',
                'Know which slots are busy before offering a time to a caller.',
                'Weten welke tijdsloten bezet zijn voor een uur aan een beller wordt voorgesteld.',
              ),
            ],
            [
              'calendar.events',
              tr('Créer et modifier des événements', 'Create and update events', 'Afspraken aanmaken en wijzigen'),
              tr(
                'Inscrire le rendez-vous pris pendant l’appel, et le retirer si l’appelant l’annule.',
                'Write the appointment booked during the call, and remove it if the caller cancels.',
                'De tijdens de oproep gemaakte afspraak inschrijven, en ze verwijderen als de beller annuleert.',
              ),
            ],
          ]}
        />
        <LegalList
          items={[
            tr(
              'Ce que nous conservons : un jeton de rafraîchissement chiffré et l’identifiant des événements que nous avons créés. Le contenu de vos autres événements n’est ni copié ni stocké.',
              'What we keep: an encrypted refresh token and the ids of the events we created. The contents of your other events are never copied or stored.',
              'Wat we bewaren: een versleuteld vernieuwingstoken en de ID’s van de afspraken die we hebben aangemaakt. De inhoud van uw andere afspraken wordt niet gekopieerd of opgeslagen.',
            ),
            tr(
              'Ce que nous ne faisons jamais : vendre, louer ou transmettre des données Google à un tiers, les utiliser à des fins publicitaires, ou les employer pour entraîner un modèle d’intelligence artificielle.',
              'What we never do: sell, rent or pass Google data to a third party, use it for advertising, or use it to train any artificial intelligence model.',
              'Wat we nooit doen: Google-gegevens verkopen, verhuren of aan derden doorgeven, ze voor reclame gebruiken, of er een AI-model mee trainen.',
            ),
            tr(
              'Qui y accède : personne. Aucun employé ne lit vos données d’agenda, sauf accord écrit de votre part pour résoudre un incident que vous avez signalé, ou obligation légale.',
              'Who reads it: nobody. No employee reads your calendar data, except with your written consent to resolve an incident you reported, or where the law requires it.',
              'Wie ze leest: niemand. Geen medewerker leest uw agendagegevens, behalve met uw schriftelijke toestemming om een gemeld incident op te lossen, of als de wet het vereist.',
            ),
            tr(
              'Comment couper : le bouton « Déconnecter » révoque le jeton et efface immédiatement ce que nous en gardons. Vous pouvez aussi retirer l’accès depuis votre compte Google.',
              'How to stop: the “Disconnect” button revokes the token and immediately erases what we hold. You can also remove access from your Google account.',
              'Hoe u stopt: de knop „Ontkoppelen” trekt het token in en wist meteen wat we ervan bewaren. U kunt de toegang ook intrekken via uw Google-account.',
            ),
          ]}
        />
        <LegalP className="mt-6">
          {tr(
            'L’usage que Qwillio fait des données reçues des API Google respecte la Google API Services User Data Policy, y compris ses exigences d’usage limité (Limited Use).',
            'Qwillio’s use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.',
            'Het gebruik dat Qwillio maakt van gegevens uit de Google-API’s volgt de Google API Services User Data Policy, inclusief de vereisten voor beperkt gebruik (Limited Use).',
          )}
        </LegalP>
      </LegalSection>

      <LegalSection id="data-retention" title={titles.retention}>
        <LegalList items={retention.map(t3)} />
      </LegalSection>

      <LegalSection id="international" title={titles.intl}>
        <LegalP>
          {tr(
            "L'API et l'audio des appels sont traités en Allemagne, et la ligne téléphonique passe par l'Irlande. Certains sous-traitants (transcription, synthèse vocale, modèles de langage, e-mails) sont établis aux États-Unis : les données qui leur sont transmises le sont sur la base des clauses contractuelles types de la Commission européenne ou du Data Privacy Framework UE-États-Unis, selon le fournisseur. Les échanges avec ces services sont chiffrés en transit (TLS).",
            'The API and call audio are processed in Germany, and the phone line runs through Ireland. Some sub-processors (transcription, voice synthesis, language models, email) are based in the United States: data sent to them is transferred under the European Commission’s Standard Contractual Clauses or the EU-US Data Privacy Framework, depending on the provider. Traffic with these services is encrypted in transit (TLS).',
            'De API en de audio van de oproepen worden in Duitsland verwerkt, en de telefoonlijn loopt via Ierland. Sommige subverwerkers (transcriptie, spraaksynthese, taalmodellen, e-mail) zijn in de Verenigde Staten gevestigd: gegevens worden hun doorgegeven op basis van de standaardcontractbepalingen van de Europese Commissie of het EU-VS Data Privacy Framework, naargelang de leverancier. Het verkeer met die diensten is versleuteld tijdens transport (TLS).',
          )}
        </LegalP>
      </LegalSection>

      {/* Décrit ce que le moteur sortant applique réellement, pays par pays:
          `backend/src/utils/outbound-legal.ts`. */}
      <LegalSection id="outbound-calling" title={titles.outbound}>
        <LegalP className="mb-6">
          {tr(
            'Qwillio peut effectuer des appels sortants pour le compte de ses clients. La règle appliquée dépend du pays du numéro appelé, et elle est vérifiée avant chaque appel, pas après.',
            'Qwillio may place outbound calls on behalf of its clients. The rule applied depends on the country of the number dialled, and it is checked before each call, not after.',
            'Qwillio kan uitgaande oproepen doen voor rekening van zijn klanten. De toegepaste regel hangt af van het land van het gebelde nummer, en wordt vóór elke oproep gecontroleerd, niet erna.',
          )}
        </LegalP>
        <LegalList items={outbound.map(t3)} />
      </LegalSection>

      <LegalSection id="rights" title={titles.rights}>
        <dl className="border-t border-q2-plate">
          {rights.map((right) => (
            <div key={right.name[0]} className="grid sm:grid-cols-[180px_1fr] gap-x-4 gap-y-1 py-3 border-b border-q2-plate">
              <dt className="font-medium text-q2-ink">{t3(right.name)}</dt>
              <dd className="text-q2-body">{t3(right.desc)}</dd>
            </div>
          ))}
        </dl>
        <LegalP className="mt-6">
          {tr('Pour exercer vos droits, écrivez à ', 'To exercise your rights, write to ', 'Om uw rechten uit te oefenen, schrijf naar ')}
          <a href={`mailto:${email}`} className={LEGAL_LINK}>
            {email}
          </a>
          . {tr('Voir aussi la page ', 'See also the ', 'Zie ook de pagina ')}
          <Link to="/gdpr" className={LEGAL_LINK}>
            {tr('Droits RGPD', 'GDPR rights page', 'AVG-rechten')}
          </Link>
          .
        </LegalP>
      </LegalSection>

      <LegalSection id="cookies" title={titles.cookies}>
        <LegalP className="mb-6">
          {tr(
            "Le site n'utilise ni publicité ni mesure d'audience. Il garde quelques informations dans le stockage local de votre navigateur ; deux d'entre elles seulement demandent votre accord. La liste complète est dans la ",
            'The site uses no advertising and no audience measurement. It keeps a few items in your browser’s local storage; only two of them require your consent. The full list is in the ',
            'De site gebruikt geen reclame en geen bezoekersmeting. Hij bewaart enkele gegevens in de lokale opslag van uw browser; slechts twee daarvan vragen uw toestemming. De volledige lijst staat in het ',
          )}
          <Link to="/cookies" className={LEGAL_LINK}>
            {tr('politique cookies', 'cookie policy', 'cookiebeleid')}
          </Link>
          .
        </LegalP>
        <LegalTable
          caption={tr('Traceurs et stockage local', 'Trackers and local storage', 'Trackers en lokale opslag')}
          head={[tr('Élément', 'Item', 'Element'), tr('Usage', 'Purpose', 'Doel'), tr('Durée', 'Duration', 'Duur'), tr('Base', 'Basis', 'Grondslag')]}
          rows={cookieRows.map((r) => r.map(t3))}
        />
        <LegalP className="mt-6">
          {tr(
            "Sans accord, le code de parrainage n'est gardé que le temps de votre visite et le rejeu ne démarre pas. Le rapport d'erreur technique, sans enregistrement de la page, reste actif : il relève de notre intérêt légitime à faire fonctionner le site. ",
            'Without consent, the referral code is kept only for your visit and replay does not start. Technical error reports, without any page recording, stay on: they fall under our legitimate interest in keeping the site working. ',
            'Zonder toestemming wordt de partnercode alleen tijdens uw bezoek bewaard en start de opname niet. Technische foutrapporten, zonder opname van de pagina, blijven actief: ze vallen onder ons gerechtvaardigd belang om de site te laten werken. ',
          )}
          <button type="button" onClick={openConsentPreferences} className={LEGAL_LINK}>
            {tr('Modifier mes préférences', 'Change my preferences', 'Mijn voorkeuren wijzigen')}
          </button>
          .
        </LegalP>
      </LegalSection>

      <LegalSection id="changes" title={titles.changes}>
        <LegalP>
          {tr(
            "Nous pouvons mettre à jour cette politique. En cas de changement significatif, nous vous en informons par e-mail au moins 30 jours avant l'entrée en vigueur.",
            'We may update this policy. For material changes, we notify you by email at least 30 days before they take effect.',
            'We kunnen dit beleid bijwerken. Bij een belangrijke wijziging verwittigen we u per e-mail minstens 30 dagen voor ze ingaat.',
          )}
        </LegalP>
      </LegalSection>

      <LegalSection id="contact" title={titles.contact} last>
        <address className="not-italic">
          <p className="font-medium text-q2-ink">{COMPANY.legalName}</p>
          <p className="text-q2-body">
            {tr('E-mail : ', 'Email: ', 'E-mail: ')}
            <a href={`mailto:${email}`} className={LEGAL_LINK}>
              {email}
            </a>
          </p>
        </address>
      </LegalSection>

      <LegalCloser>
        {tr('Des questions ? Écrivez-nous à ', 'Questions? Write to ', 'Vragen? Schrijf ons op ')}
        <a href={`mailto:${email}`} className={LEGAL_LINK}>
          {email}
        </a>
        .
      </LegalCloser>
    </LegalShell>
  );
}
