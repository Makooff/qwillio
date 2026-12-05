import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from '../../../components/icons';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import { SerifWord } from '../../../components/v2/Primitives';
import LegalShell, {
  LEGAL_LINK,
  LegalCloser,
  LegalList,
  LegalP,
  LegalSection,
  LegalTable,
  type LegalSectionRef,
} from '../../../components/v2/LegalShell';
import { COMPANY, DATABASE_REGION } from '../../../config/company';
import { REFERRAL_WINDOW_DAYS } from '../../../lib/referral';
import { openConsentPreferences } from '../../../lib/consent';

/* Politique de confidentialité V2 « Papier & Signal ».
   Seule politique de confidentialité du site: la copie V1 a été supprimée le
   16/08/2026, après qu'une correction de la durée de conservation eut atterri
   dans cette copie morte au lieu de la page réellement servie. */

export default function Privacy() {
  const { lang } = useLang();
  const isFr = lang === 'fr';

  useSEO({
    /* Indexable depuis le 05/12/2026: un prospect qui cherche « Qwillio RGPD »
       doit trouver la politique, pas un résultat vide. robots.txt et les
       en-têtes de vercel.json ne la bloquent plus non plus. */
    title: isFr ? 'Politique de confidentialité' : 'Privacy Policy',
    description: isFr
      ? 'Comment Qwillio collecte, utilise et protège vos données. Conforme au RGPD et au CCPA, sans détour.'
      : 'How Qwillio collects, uses and protects your data. GDPR and CCPA compliant, without the runaround.',
    canonical: 'https://qwillio.com/privacy',
  });

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'introduction', label: 'Introduction' },
      { id: 'data-collected', label: isFr ? '1. Données collectées' : '1. Data we collect' },
      {
        id: 'data-use',
        label: isFr ? '2. Utilisation des données' : '2. How we use data',
      },
      { id: 'sub-processors', label: isFr ? '3. Sous-traitants' : '3. Sub-processors' },
      {
        id: 'google-user-data',
        label: isFr ? '4. Données Google' : '4. Google user data',
      },
      {
        id: 'data-retention',
        label: isFr ? '5. Conservation' : '5. Data retention',
      },
      {
        id: 'international',
        label: isFr ? '6. Transferts internationaux' : '6. International transfers',
      },
      {
        id: 'outbound-calling',
        label: isFr ? '7. Démarchage téléphonique' : '7. Outbound calling',
      },
      { id: 'rights', label: isFr ? '8. Vos droits' : '8. Your rights' },
      { id: 'cookies', label: isFr ? '9. Cookies et stockage local' : '9. Cookies and local storage' },
      { id: 'changes', label: isFr ? '10. Modifications' : '10. Changes' },
      { id: 'contact', label: '11. Contact' },
    ],
    [isFr],
  );

  /* Cette table est la liste des destinataires, pas une vitrine: un
     sous-traitant qui traite des données et qui n'y figure pas rend la
     politique fausse. Revue le 05/12/2026 contre le moteur qui décroche
     réellement (qwillio-voice-core: LiveKit, STT Deepgram, synthèse Cartesia
     avec ElevenLabs en secours, modèles OpenAI). Vapi reste listé comme
     moteur de secours: il ne traite un appel que si l'on rebascule. La région de la base reste à confirmer
     (`DATABASE_REGION`), et elle est écrite comme telle. */
  const dbRegion = DATABASE_REGION ?? (isFr ? 'région à confirmer' : 'region to be confirmed');
  const subProcessors = [
    { name: 'Render', purpose: isFr ? 'Hébergement de l’API et des traitements' : 'API and processing hosting', region: isFr ? 'Francfort (Allemagne)' : 'Frankfurt (Germany)' },
    { name: 'Neon', purpose: isFr ? 'Base de données' : 'Database', region: dbRegion },
    { name: 'LiveKit', purpose: isFr ? 'Transport temps réel de l’audio des appels' : 'Realtime transport of call audio', region: isFr ? 'Allemagne' : 'Germany' },
    {
      name: 'Vapi',
      purpose: isFr
        ? 'Orchestration vocale de secours, uniquement si nous rebasculons sur l’ancien moteur (aucun appel ne passe par Vapi en temps normal)'
        : 'Fallback voice orchestration, only if we switch back to the former engine (no call goes through Vapi in normal operation)',
      region: isFr ? 'États-Unis' : 'USA',
    },
    { name: 'Twilio', purpose: isFr ? 'Numéros de téléphone, acheminement des appels et SMS' : 'Phone numbers, call routing and SMS', region: isFr ? 'Irlande (appels), États-Unis (SMS)' : 'Ireland (calls), USA (SMS)' },
    { name: 'Deepgram', purpose: isFr ? 'Transcription de la parole (audio des appels)' : 'Speech transcription (call audio)', region: isFr ? 'États-Unis' : 'USA' },
    { name: 'Cartesia', purpose: isFr ? 'Synthèse de la voix de l’agent' : 'Agent voice synthesis', region: isFr ? 'États-Unis' : 'USA' },
    { name: 'ElevenLabs', purpose: isFr ? 'Synthèse vocale de secours et voix au choix' : 'Fallback voice synthesis and selectable voices', region: isFr ? 'États-Unis' : 'USA' },
    { name: 'OpenAI', purpose: isFr ? 'Modèles de langage (compréhension et réponse pendant l’appel, résumés)' : 'Language models (understanding and replying during the call, summaries)', region: isFr ? 'États-Unis' : 'USA' },
    {
      name: 'Anthropic',
      purpose: isFr ? 'Modèles de langage (module Comptabilité IA)' : 'Language models (Accounting AI module)',
      region: isFr ? 'États-Unis' : 'USA',
    },
    {
      name: 'Google',
      purpose: isFr ? 'Agenda, si vous le connectez' : 'Calendar, if you connect it',
      region: isFr ? 'États-Unis / UE' : 'USA / EU',
    },
    {
      name: 'Microsoft',
      purpose: isFr ? 'Agenda Outlook, si vous le connectez' : 'Outlook calendar, if you connect it',
      region: isFr ? 'États-Unis / UE' : 'USA / EU',
    },
    { name: 'Stripe', purpose: isFr ? 'Paiements' : 'Payments', region: isFr ? 'États-Unis / UE' : 'USA / EU' },
    { name: 'Resend', purpose: isFr ? 'E-mails transactionnels' : 'Transactional emails', region: isFr ? 'États-Unis' : 'USA' },
    { name: 'Vercel', purpose: isFr ? 'Hébergement du site web' : 'Website hosting', region: isFr ? 'Réseau mondial' : 'Global network' },
    {
      name: 'Sentry',
      purpose: isFr ? "Rapports d'erreur technique (rejeu de session seulement avec votre accord)" : 'Technical error reporting (session replay only with your consent)',
      region: isFr ? 'États-Unis' : 'USA',
    },
  ];

  const rights = isFr
    ? [
        { name: 'Accès', desc: 'Obtenir une copie de vos données personnelles.' },
        { name: 'Rectification', desc: 'Corriger des données inexactes.' },
        { name: 'Effacement', desc: 'Demander la suppression de vos données.' },
        { name: 'Portabilité', desc: 'Recevoir vos données dans un format structuré.' },
        { name: 'Opposition', desc: 'Vous opposer à certains traitements.' },
        {
          name: 'Refus de vente (CCPA)',
          desc: "Nous ne vendons pas vos données. Si cela devait changer, vous pourrez vous désinscrire.",
        },
      ]
    : [
        { name: 'Access', desc: 'Obtain a copy of your personal data.' },
        { name: 'Rectification', desc: 'Correct inaccurate data.' },
        { name: 'Erasure', desc: 'Request deletion of your data.' },
        { name: 'Portability', desc: 'Receive your data in a structured format.' },
        { name: 'Objection', desc: 'Object to certain processing activities.' },
        {
          name: 'Opt-out of sale (CCPA)',
          desc: 'We do not sell your data. If this changes, you can opt out.',
        },
      ];

  const asideExtra = (
    <>
      <p className="q2-eyebrow text-q2-body mb-3">{isFr ? 'Voir aussi' : 'See also'}</p>
      <Link
        to="/gdpr"
        className="flex items-center gap-1.5 text-sm text-q2-body hover:text-q2-ink transition-colors duration-150"
      >
        {isFr ? 'Vos droits RGPD' : 'Your GDPR rights'}
        <ArrowUpRight size={13} aria-hidden="true" />
      </Link>
      <Link
        to="/terms"
        className="flex items-center gap-1.5 text-sm text-q2-body hover:text-q2-ink transition-colors duration-150 mt-2"
      >
        {isFr ? "Conditions d'utilisation" : 'Terms of service'}
        <ArrowUpRight size={13} aria-hidden="true" />
      </Link>
    </>
  );

  return (
    <LegalShell
      eyebrow={isFr ? 'Politique' : 'Policy'}
      title={
        isFr ? (
          <>
            Politique de <SerifWord>confidentialité</SerifWord>
          </>
        ) : (
          <>
            Privacy <SerifWord>policy</SerifWord>
          </>
        )
      }
      lead={
        isFr
          ? "Comment nous collectons, utilisons et protégeons vos données. Sans détour."
          : 'How we collect, use, and protect your data. Plainly stated.'
      }
      updatedISO="2026-12-05"
      updatedLabel={isFr ? '5 décembre 2026' : 'December 5, 2026'}
      meta={isFr ? 'Conforme RGPD et CCPA' : 'GDPR and CCPA compliant'}
      sections={sections}
      asideExtra={asideExtra}
    >
      <LegalSection id="introduction" title="Introduction">
        <LegalP>
          {isFr
            ? `${COMPANY.legalName} (« Qwillio », « nous ») s'engage à protéger votre vie privée. Cette politique explique comment nous collectons, utilisons et protégeons vos données personnelles conformément au RGPD (UE) et au CCPA (Californie).`
            : `${COMPANY.legalName} ("Qwillio", "we", "us") is committed to protecting your privacy. This policy explains how we collect, use, and safeguard your personal data in compliance with the GDPR (EU) and CCPA (California).`}
        </LegalP>
        <LegalP>
          {isFr ? 'Contact : ' : 'Contact: '}
          <a href="mailto:hello@qwillio.com" className={LEGAL_LINK}>
            hello@qwillio.com
          </a>
        </LegalP>
      </LegalSection>

      <LegalSection id="data-collected" title={isFr ? 'Données collectées' : 'Data we collect'}>
        <LegalList
          items={
            isFr
              ? [
                  'Identité : nom, adresse e-mail, numéro de téléphone.',
                  'Paiement : informations de carte (traitées par Stripe, jamais stockées chez nous).',
                  "Enregistrements d'appels et transcriptions.",
                  "Données techniques : empreinte d'appareil, adresse IP, type de navigateur.",
                  "Données d'utilisation : journaux d'interaction, préférences.",
                ]
              : [
                  'Identity: name, email address, phone number.',
                  'Payment: card information (processed by Stripe, never stored by us).',
                  'Call recordings and transcripts.',
                  'Technical data: device fingerprint, IP address, browser type.',
                  'Usage data: interaction logs, preferences.',
                ]
          }
        />
      </LegalSection>

      <LegalSection
        id="data-use"
        title={isFr ? 'Comment nous utilisons vos données' : 'How we use your data'}
      >
        <LegalList
          items={
            isFr
              ? [
                  "Fournir et améliorer nos services d'agent vocal IA.",
                  'Traiter les paiements et gérer les abonnements.',
                  'Communiquer avec vous (e-mails transactionnels et support).',
                  'Détecter et prévenir la fraude.',
                  'Respecter nos obligations légales.',
                ]
              : [
                  'Provide and improve our AI voice agent services.',
                  'Process payments and manage subscriptions.',
                  'Communicate with you (transactional emails and support).',
                  'Detect and prevent fraud.',
                  'Comply with legal obligations.',
                ]
          }
        />
      </LegalSection>

      <LegalSection id="sub-processors" title={isFr ? 'Sous-traitants' : 'Sub-processors'}>
        <LegalP className="mb-6">
          {isFr
            ? 'Nous partageons des données avec les sous-traitants suivants, chacun lié par des clauses contractuelles de protection des données.'
            : 'We share data with the following sub-processors, each bound by data protection agreements.'}
        </LegalP>
        <LegalTable
          caption={isFr ? 'Sous-traitants de Qwillio' : 'Qwillio sub-processors'}
          head={[
            isFr ? 'Sous-traitant' : 'Sub-processor',
            isFr ? 'Fonction' : 'Purpose',
            isFr ? 'Localisation' : 'Location',
          ]}
          rows={subProcessors.map((sp) => [sp.name, sp.purpose, sp.region])}
        />
      </LegalSection>

      {/* Exigée par Google pour la validation OAuth, et pas seulement pour la
          forme: la politique doit dire QUELLES données Google sont lues, POUR
          QUOI, avec QUI elles sont partagées, et rappeler l'usage limité
          (« Limited Use »). Sans cette section, la demande est refusée sans
          même être instruite. */}
      <LegalSection
        id="google-user-data"
        title={isFr ? 'Données Google (Google Calendar)' : 'Google user data (Google Calendar)'}
      >
        <LegalP className="mb-6">
          {isFr
            ? "Si vous connectez votre Google Calendar, Qwillio y accède pour deux gestes, et deux seulement : lire vos disponibilités afin que la réceptionniste ne propose jamais un créneau déjà pris, et créer l'événement correspondant au rendez-vous qu'un appelant vient de prendre."
            : 'If you connect your Google Calendar, Qwillio accesses it for two actions, and two only: reading your availability so the receptionist never offers a slot that is already taken, and creating the event for an appointment a caller has just booked.'}
        </LegalP>

        <LegalTable
          caption={isFr ? 'Autorisations demandées' : 'Requested scopes'}
          head={[
            isFr ? 'Autorisation' : 'Scope',
            isFr ? 'Ce qu’elle permet' : 'What it allows',
            isFr ? 'Pourquoi elle est nécessaire' : 'Why it is needed',
          ]}
          rows={[
            [
              'calendar.readonly',
              isFr ? 'Lire les événements de votre agenda' : 'Read the events in your calendar',
              isFr
                ? 'Connaître les créneaux occupés avant de proposer une heure à un appelant.'
                : 'Know which slots are busy before offering a time to a caller.',
            ],
            [
              'calendar.events',
              isFr ? 'Créer et modifier des événements' : 'Create and update events',
              isFr
                ? 'Inscrire le nouveau rendez-vous pris pendant l’appel. Les demandes de consultation, modification ou annulation d’un rendez-vous existant passent à votre équipe pour vérification d’identité.'
                : 'Write a new appointment booked during the call. Requests to look up, change or cancel an existing booking go to your team for identity verification.',
            ],
          ]}
        />

        <LegalList
          items={[
            isFr
              ? 'Ce que nous conservons : un jeton de rafraîchissement chiffré et l’identifiant des événements que nous avons créés. Le contenu de vos autres événements n’est ni copié ni stocké.'
              : 'What we keep: an encrypted refresh token and the ids of the events we created. The contents of your other events are never copied or stored.',
            isFr
              ? 'Ce que nous ne faisons jamais : vendre, louer ou transmettre des données Google à un tiers, les utiliser à des fins publicitaires, ou les employer pour entraîner un modèle d’intelligence artificielle.'
              : 'What we never do: sell, rent or pass Google data to a third party, use it for advertising, or use it to train any artificial intelligence model.',
            isFr
              ? 'Qui y accède : personne. Aucun employé ne lit vos données d’agenda, sauf accord écrit de votre part pour résoudre un incident que vous avez signalé, ou obligation légale.'
              : 'Who reads it: nobody. No employee reads your calendar data, except with your written consent to resolve an incident you reported, or where the law requires it.',
            isFr
              ? 'Comment couper : le bouton « Déconnecter » révoque le jeton et efface immédiatement ce que nous en gardons. Vous pouvez aussi retirer l’accès depuis votre compte Google.'
              : 'How to stop: the “Disconnect” button revokes the token and immediately erases what we hold. You can also remove access from your Google account.',
          ]}
        />

        <LegalP className="mt-6">
          {isFr
            ? 'L’usage que Qwillio fait des données reçues des API Google respecte la Google API Services User Data Policy, y compris ses exigences d’usage limité (Limited Use).'
            : 'Qwillio’s use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.'}
        </LegalP>
      </LegalSection>

      <LegalSection id="data-retention" title={isFr ? 'Conservation des données' : 'Data retention'}>
        {/* La durée des enregistrements n'est plus une valeur fixe: chaque
            client la règle entre 30 jours et 5 ans dans ses Paramètres, et la
            purge quotidienne l'applique réellement, y compris chez notre
            fournisseur de téléphonie.
            Annoncer « 90 jours » tout court serait faux dans les deux sens. */}
        <LegalList
          items={
            isFr
              ? [
                  "Enregistrements d'appels et transcriptions : 90 jours par défaut, réglable par chaque client entre 30 jours et 5 ans dans ses Paramètres. Une purge automatique quotidienne applique la durée choisie, y compris chez notre fournisseur de téléphonie.",
                  "Données de compte : durée de l'abonnement + 30 jours après résiliation.",
                  'Signaux de fraude : conservés indéfiniment sous forme hachée.',
                  'Journaux de facturation : 7 ans (obligation légale).',
                  "Preuves de consentement à être appelé : 3 ans, y compris après révocation, parce que la loi nous impose de pouvoir les produire.",
                ]
              : [
                  'Call recordings and transcripts: 90 days by default, adjustable by each client between 30 days and 5 years in their Settings. A daily automatic purge enforces the chosen duration, including at our telephony provider.',
                  'Account data: subscription duration + 30 days after cancellation.',
                  'Fraud signals: retained indefinitely in hashed form.',
                  'Billing logs: 7 years (legal requirement).',
                  'Proof of consent to be called: 3 years, including after revocation, because the law requires us to be able to produce it.',
                ]
          }
        />
      </LegalSection>

      <LegalSection
        id="international"
        title={isFr ? 'Transferts internationaux' : 'International transfers'}
      >
        <LegalP>
          {isFr
            ? "L'API et l'audio des appels sont traités en Allemagne, et la ligne téléphonique passe par l'Irlande. Certains sous-traitants listés plus haut (transcription, synthèse vocale, modèles de langage, e-mails) sont établis aux États-Unis : les données qui leur sont transmises le sont sur la base des Clauses Contractuelles Types de la Commission européenne ou du Data Privacy Framework UE-États-Unis, selon le fournisseur. Les échanges avec ces services sont chiffrés en transit (TLS)."
            : 'The API and call audio are processed in Germany, and the phone line runs through Ireland. Some sub-processors listed above (transcription, voice synthesis, language models, email) are based in the United States: data sent to them is transferred under the European Commission’s Standard Contractual Clauses or the EU-US Data Privacy Framework, depending on the provider. Traffic with these services is encrypted in transit (TLS).'}
        </LegalP>
      </LegalSection>

      <LegalSection
        id="outbound-calling"
        title={isFr ? 'Démarchage téléphonique' : 'Outbound calling disclosure'}
      >
        {/* Cette section décrivait le régime AMÉRICAIN (TCPA, listes DNC
            fédérales et d'État) sur un marché franco-belge, et elle ignorait
            la bascule française du 11/08/2026. Le texte ci-dessous décrit ce
            que le moteur sortant applique réellement, pays par pays:
            `backend/src/utils/outbound-legal.ts`. */}
        <LegalP className="mb-6">
          {isFr
            ? "Qwillio peut effectuer des appels sortants pour le compte de ses clients. La règle appliquée dépend du pays du numéro appelé, et elle est vérifiée avant chaque appel, pas après."
            : 'Qwillio may place outbound calls on behalf of its clients. The rule applied depends on the country of the number dialled, and it is checked before each call, not after.'}
        </LegalP>
        <LegalList
          items={
            isFr
              ? [
                  "France : depuis la loi n° 2025-594, applicable au 11 août 2026, le démarchage téléphonique suppose un consentement préalable. Nous n'appelons un numéro français que si un consentement est enregistré à son nom, avec sa date, son origine et le libellé exact accepté. Les appels ont lieu du lundi au vendredi, de 10 h à 13 h et de 14 h à 20 h, hors jours fériés, et un même numéro n'est pas sollicité plus de quatre fois par mois.",
                  "Belgique : le régime reste celui de l'opposition. Nous n'appelons pas les numéros inscrits sur la liste « Ne m'appelez plus ! », et nous respectons des plages horaires volontairement plus étroites que ce que la loi impose.",
                  "États-Unis : appels vers des lignes professionnelles, conformément au TCPA et aux listes DNC fédérales et d'État.",
                  "Partout : l'agent annonce qu'il est une intelligence artificielle dès sa première phrase, et un refus exprimé pendant l'appel (« ne me rappelez plus ») est enregistré définitivement, révoque tout consentement antérieur, et vaut pour tous nos clients. Le STOP par SMS produit le même effet.",
                ]
              : [
                  'France: under law no. 2025-594, applicable from 11 August 2026, telephone canvassing requires prior consent. We call a French number only if a consent is on file for it, with its date, its origin and the exact wording accepted. Calls take place Monday to Friday, 10am to 1pm and 2pm to 8pm, excluding public holidays, and a given number is not solicited more than four times per month.',
                  'Belgium: the opt-out regime still applies. We do not call numbers listed on the "Ne m\'appelez plus !" register, and we keep to time windows deliberately narrower than the law requires.',
                  'United States: calls to business lines, in compliance with the TCPA and federal and state Do Not Call lists.',
                  'Everywhere: the agent states that it is an artificial intelligence in its very first sentence, and a refusal expressed during a call ("do not call me again") is recorded permanently, revokes any earlier consent, and applies across all our clients. An SMS STOP has the same effect.',
                ]
          }
        />
      </LegalSection>

      <LegalSection id="rights" title={isFr ? 'Vos droits' : 'Your rights'}>
        <LegalP className="mb-6">
          {isFr
            ? 'Selon votre juridiction, vous disposez des droits suivants.'
            : 'Depending on your jurisdiction, you have the following rights.'}
        </LegalP>
        <dl className="border-t border-q2-plate">
          {rights.map((right) => (
            <div
              key={right.name}
              className="grid sm:grid-cols-[180px_1fr] gap-x-4 gap-y-1 py-3 border-b border-q2-plate"
            >
              <dt className="font-medium text-q2-ink">{right.name}</dt>
              <dd className="text-q2-body">{right.desc}</dd>
            </div>
          ))}
        </dl>
        <LegalP className="mt-6">
          {isFr ? 'Pour exercer vos droits, contactez-nous à ' : 'To exercise your rights, contact us at '}
          <a href="mailto:hello@qwillio.com" className={LEGAL_LINK}>
            hello@qwillio.com
          </a>
          . {isFr ? 'Voir aussi notre page ' : 'See also our '}
          <Link to="/gdpr" className={LEGAL_LINK}>
            {isFr ? 'Droits RGPD' : 'GDPR Rights'}
          </Link>
          .
        </LegalP>
      </LegalSection>

      <LegalSection id="cookies" title={isFr ? 'Cookies et stockage local' : 'Cookies and local storage'}>
        {/* Écrit contre ce que le code fait réellement: lib/consent.ts,
            lib/referral.ts, lib/sentry.ts, stores/langStore.ts,
            stores/themeStore.ts, stores/authStore.ts. Le site ne pose aucun
            cookie publicitaire ni de mesure d'audience. */}
        <LegalP className="mb-6">
          {isFr
            ? "Le site n'utilise ni publicité ni mesure d'audience. Il garde quelques informations dans le stockage local de votre navigateur ; deux d'entre elles seulement demandent votre accord."
            : 'The site uses no advertising and no audience measurement. It keeps a few items in your browser’s local storage; only two of them require your consent.'}
        </LegalP>
        <LegalTable
          caption={isFr ? 'Traceurs et stockage local' : 'Trackers and local storage'}
          head={[isFr ? 'Élément' : 'Item', isFr ? 'Usage' : 'Purpose', isFr ? 'Durée' : 'Duration', isFr ? 'Base' : 'Basis']}
          rows={[
            [
              'Session',
              isFr ? 'Vous garder connecté à votre espace client' : 'Keep you signed in to your client area',
              isFr ? 'Jusqu’à la déconnexion' : 'Until you sign out',
              isFr ? 'Essentiel' : 'Essential',
            ],
            [
              isFr ? 'Langue et thème' : 'Language and theme',
              isFr ? 'Retenir la langue et le thème choisis' : 'Remember the language and theme you chose',
              isFr ? 'Jusqu’à effacement' : 'Until cleared',
              isFr ? 'Essentiel' : 'Essential',
            ],
            [
              isFr ? 'Choix de consentement' : 'Consent choice',
              isFr ? 'Retenir votre réponse à ce bandeau' : 'Remember your answer to the banner',
              isFr ? '13 mois' : '13 months',
              isFr ? 'Essentiel' : 'Essential',
            ],
            [
              isFr ? 'Code de parrainage' : 'Referral code',
              isFr
                ? 'Attribuer votre inscription au partenaire dont vous avez suivi le lien (?ref=)'
                : 'Credit your sign-up to the partner whose link (?ref=) you followed',
              isFr ? `${REFERRAL_WINDOW_DAYS} jours` : `${REFERRAL_WINDOW_DAYS} days`,
              isFr ? 'Votre accord' : 'Your consent',
            ],
            [
              isFr ? 'Rejeu de session (Sentry)' : 'Session replay (Sentry)',
              isFr
                ? 'En cas d’erreur, un enregistrement de la page, textes, saisies et médias masqués, pour corriger le défaut'
                : 'When an error occurs, a recording of the page with text, inputs and media masked, to fix the bug',
              isFr ? 'Conservé par Sentry selon sa durée de rétention' : 'Kept by Sentry per its retention period',
              isFr ? 'Votre accord' : 'Your consent',
            ],
          ]}
        />
        <LegalP className="mt-6">
          {isFr
            ? "Sans accord, le code de parrainage n'est gardé que le temps de votre visite et le rejeu ne démarre pas. Le rapport d'erreur technique, sans enregistrement de la page, reste actif : il relève de notre intérêt légitime à faire fonctionner le site. "
            : 'Without consent, the referral code is kept only for your visit and replay does not start. Technical error reports, without any page recording, stay on: they fall under our legitimate interest in keeping the site working. '}
          <button type="button" onClick={openConsentPreferences} className={LEGAL_LINK}>
            {isFr ? 'Modifier mes préférences' : 'Change my preferences'}
          </button>
          .
        </LegalP>
      </LegalSection>

      <LegalSection id="changes" title={isFr ? 'Modifications' : 'Changes to this policy'}>
        <LegalP>
          {isFr
            ? "Nous pouvons mettre à jour cette politique périodiquement. En cas de changement significatif, nous vous en informerons par e-mail au moins 30 jours avant l'entrée en vigueur."
            : 'We may update this policy periodically. For material changes, we will notify you by email at least 30 days before the changes take effect.'}
        </LegalP>
      </LegalSection>

      <LegalSection id="contact" title='Contact' last>
        <address className="not-italic">
          <p className="font-medium text-q2-ink">{COMPANY.legalName}</p>
          <p className="text-q2-body">
            {isFr ? 'E-mail : ' : 'Email: '}
            <a href="mailto:hello@qwillio.com" className={LEGAL_LINK}>
              hello@qwillio.com
            </a>
          </p>
        </address>
      </LegalSection>

      <LegalCloser>
        {isFr ? 'Des questions ? Écrivez-nous à ' : 'Questions? Write to '}
        <a href="mailto:hello@qwillio.com" className={LEGAL_LINK}>
          hello@qwillio.com
        </a>
        .
      </LegalCloser>
    </LegalShell>
  );
}
