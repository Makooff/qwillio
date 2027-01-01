/**
 * Les faits publiés par les pages de confiance, en UN seul endroit.
 *
 * Sous-traitants, stockage dans le navigateur, durées de conservation: trois
 * pages au moins les répètent (confidentialité, cookies, sous-traitants, DPA,
 * RGPD). Une liste recopiée à la main dans chacune finit par diverger, et la
 * page qui a tort est toujours celle qu'un client lit.
 *
 * Règle d'écriture: rien que le code ne fasse. Chaque ligne nomme le fichier
 * qui la prouve. Une région inconnue s'écrit « à confirmer », jamais devinée.
 */

import { DATABASE_REGION, type Copy } from './company';

/** Date de la dernière revue de chaque document, affichée sur la page et au centre de confiance. */
export const TRUST_UPDATED: Record<string, { iso: string; label: Copy }> = (() => {
  const dec7: { iso: string; label: Copy } = {
    iso: '2026-12-07',
    label: { fr: '7 décembre 2026', nl: '7 december 2026', en: 'December 7, 2026' },
  };
  const jan1: { iso: string; label: Copy } = {
    iso: '2027-01-01',
    label: { fr: '1er janvier 2027', nl: '1 januari 2027', en: 'January 1, 2027' },
  };
  const dec5: { iso: string; label: Copy } = {
    iso: '2026-12-05',
    label: { fr: '5 décembre 2026', nl: '5 december 2026', en: 'December 5, 2026' },
  };
  return {
    privacy: jan1,
    terms: dec7,
    gdpr: jan1,
    sla: dec7,
    cookies: jan1,
    subprocessors: dec7,
    accessibility: dec7,
    disclosure: dec7,
    ai: dec7,
    security: dec5,
    dpa: dec7,
    legalNotice: dec5,
  };
})();

/* ── Conservation ─────────────────────────────────────────────────────────
   Recopié de backend/src/services/data-retention.service.ts. Le front ne peut
   pas importer le backend; trust.test.ts relit le source du service et tombe
   si ces trois nombres ne correspondent plus. */
export const RETENTION = {
  defaultDays: 90,
  minDays: 30,
  maxDays: 1825,
} as const;

/* ── Sous-traitants ───────────────────────────────────────────────────────
   Revue le 07/12/2026 contre le moteur qui décroche (qwillio-voice-core:
   LiveKit, transcription Deepgram, synthèse Cartesia et ElevenLabs, modèles
   OpenAI) et contre les appels réseau du backend. `when` dit si le
   sous-traitant intervient toujours ou seulement sur un choix du client. */

export type TransferBasis = 'eu' | 'scc' | 'unknown';

export interface SubProcessor {
  name: string;
  purpose: Copy;
  data: Copy;
  location: Copy;
  /** 'eu': données traitées dans l'UE; 'scc': transfert hors UE encadré; 'unknown': à confirmer. */
  transfer: TransferBasis;
  /** Toujours actif, ou seulement si le client active la fonction. */
  optional?: Copy;
}

const US: Copy = { fr: 'États-Unis', nl: 'Verenigde Staten', en: 'United States' };

export const SUB_PROCESSORS: SubProcessor[] = [
  {
    name: 'Render',
    purpose: { fr: 'Hébergement de l’API et des traitements', nl: 'Hosting van de API en de verwerking', en: 'API and processing hosting' },
    data: { fr: 'Toutes les données du service, en transit et en traitement', nl: 'Alle gegevens van de dienst, tijdens transport en verwerking', en: 'All service data, in transit and in processing' },
    location: { fr: 'Francfort (Allemagne)', nl: 'Frankfurt (Duitsland)', en: 'Frankfurt (Germany)' },
    transfer: 'eu',
  },
  {
    name: 'Neon',
    purpose: { fr: 'Base de données', nl: 'Database', en: 'Database' },
    data: { fr: 'Compte, configuration, fiches d’appel, rendez-vous, messages', nl: 'Account, configuratie, gespreksfiches, afspraken, berichten', en: 'Account, settings, call records, appointments, messages' },
    location: DATABASE_REGION
      ? { fr: DATABASE_REGION, nl: DATABASE_REGION, en: DATABASE_REGION }
      : { fr: 'Région à confirmer', nl: 'Regio nog te bevestigen', en: 'Region to be confirmed' },
    transfer: DATABASE_REGION ? (DATABASE_REGION.includes('eu-') ? 'eu' : 'scc') : 'unknown',
  },
  {
    name: 'LiveKit',
    purpose: { fr: 'Transport en temps réel de l’audio des appels et de la démo du site', nl: 'Realtime transport van de audio van gesprekken en van de demo op de site', en: 'Realtime transport of call audio and of the website demo' },
    data: { fr: 'Audio de l’appel, numéro appelant', nl: 'Audio van het gesprek, nummer van de beller', en: 'Call audio, caller number' },
    location: { fr: 'Allemagne', nl: 'Duitsland', en: 'Germany' },
    transfer: 'eu',
  },
  {
    name: 'Twilio',
    purpose: { fr: 'Numéros belges, acheminement des appels, SMS de confirmation, enregistrement si activé', nl: 'Belgische nummers, routering van oproepen, bevestigings-sms, opname indien ingeschakeld', en: 'Belgian numbers, call routing, confirmation SMS, recording if enabled' },
    data: { fr: 'Numéros, audio de l’appel, contenu des SMS, enregistrements', nl: 'Nummers, audio van het gesprek, inhoud van sms’en, opnames', en: 'Phone numbers, call audio, SMS content, recordings' },
    location: { fr: 'Irlande (appels), États-Unis (SMS et autres services)', nl: 'Ierland (oproepen), Verenigde Staten (sms en andere diensten)', en: 'Ireland (calls), United States (SMS and other services)' },
    transfer: 'scc',
  },
  {
    name: 'Deepgram',
    purpose: { fr: 'Transcription de la parole pendant l’appel', nl: 'Spraakherkenning tijdens het gesprek', en: 'Speech transcription during the call' },
    data: { fr: 'Audio de l’appelant', nl: 'Audio van de beller', en: 'Caller audio' },
    location: US,
    transfer: 'scc',
  },
  {
    name: 'Cartesia',
    purpose: { fr: 'Synthèse de la voix de l’agent', nl: 'Spraaksynthese van de agent', en: 'Agent voice synthesis' },
    data: { fr: 'Texte des réponses de l’agent', nl: 'Tekst van de antwoorden van de agent', en: 'Text of the agent’s replies' },
    location: US,
    transfer: 'scc',
  },
  {
    name: 'ElevenLabs',
    purpose: { fr: 'Synthèse vocale de secours, voix au choix et voix clonée du client', nl: 'Reserve-spraaksynthese, keuzestemmen en gekloonde stem van de klant', en: 'Fallback voice synthesis, selectable voices and the client’s cloned voice' },
    data: { fr: 'Texte des réponses, échantillon de voix si le client clone la sienne', nl: 'Tekst van de antwoorden, stemfragment als de klant zijn stem kloont', en: 'Reply text, voice sample if the client clones their voice' },
    location: US,
    transfer: 'scc',
  },
  {
    name: 'OpenAI',
    purpose: { fr: 'Modèles de langage: compréhension et réponse pendant l’appel, résumés', nl: 'Taalmodellen: begrip en antwoord tijdens het gesprek, samenvattingen', en: 'Language models: understanding and replying during the call, summaries' },
    data: { fr: 'Transcription, profil de l’entreprise, résumé', nl: 'Transcriptie, bedrijfsprofiel, samenvatting', en: 'Transcript, business profile, summary' },
    location: US,
    transfer: 'scc',
  },
  {
    name: 'Anthropic',
    purpose: { fr: 'Modèles de langage: module Comptabilité IA et analyse de nos propres appels de prospection', nl: 'Taalmodellen: module Boekhouding AI en analyse van onze eigen prospectiegesprekken', en: 'Language models: Accounting AI module and analysis of our own prospecting calls' },
    data: { fr: 'Documents comptables soumis, transcriptions de prospection', nl: 'Ingediende boekhoudstukken, transcripties van prospectie', en: 'Submitted accounting documents, prospecting transcripts' },
    location: US,
    transfer: 'scc',
    optional: { fr: 'Selon la fonction', nl: 'Afhankelijk van de functie', en: 'Depending on the feature' },
  },
  {
    name: 'Vapi',
    purpose: { fr: 'Ancien moteur vocal, gardé en secours: aucun appel n’y passe en temps normal', nl: 'Vorige spraakmotor, als reserve behouden: in normale werking loopt er geen gesprek via', en: 'Former voice engine, kept as a fallback: no call goes through it in normal operation' },
    data: { fr: 'Audio et transcription, seulement en cas de bascule', nl: 'Audio en transcriptie, enkel bij omschakeling', en: 'Audio and transcript, only if we switch back' },
    location: US,
    transfer: 'scc',
    optional: { fr: 'Secours seulement', nl: 'Enkel als reserve', en: 'Fallback only' },
  },
  {
    name: 'Google',
    purpose: { fr: 'Agenda et connexion Google, police du site (Google Fonts)', nl: 'Agenda en aanmelden met Google, lettertype van de site (Google Fonts)', en: 'Calendar and Google sign-in, website font (Google Fonts)' },
    data: { fr: 'Disponibilités et rendez-vous créés, adresse e-mail, adresse IP du visiteur', nl: 'Beschikbaarheid en aangemaakte afspraken, e-mailadres, IP-adres van de bezoeker', en: 'Availability and created appointments, email address, visitor IP address' },
    location: { fr: 'États-Unis et UE', nl: 'Verenigde Staten en EU', en: 'United States and EU' },
    transfer: 'scc',
    optional: { fr: 'Agenda: si connecté', nl: 'Agenda: indien gekoppeld', en: 'Calendar: if connected' },
  },
  {
    name: 'Microsoft',
    purpose: { fr: 'Agenda Outlook', nl: 'Outlook-agenda', en: 'Outlook calendar' },
    data: { fr: 'Disponibilités et rendez-vous créés', nl: 'Beschikbaarheid en aangemaakte afspraken', en: 'Availability and created appointments' },
    location: { fr: 'États-Unis et UE', nl: 'Verenigde Staten en EU', en: 'United States and EU' },
    transfer: 'scc',
    optional: { fr: 'Si connecté', nl: 'Indien gekoppeld', en: 'If connected' },
  },
  {
    name: 'HubSpot',
    purpose: { fr: 'Synchronisation des contacts vers le CRM du client', nl: 'Synchronisatie van contacten naar het CRM van de klant', en: 'Contact sync to the client’s CRM' },
    data: { fr: 'Nom, numéro et motif des appelants', nl: 'Naam, nummer en reden van de bellers', en: 'Callers’ name, number and reason for calling' },
    location: { fr: 'États-Unis et UE', nl: 'Verenigde Staten en EU', en: 'United States and EU' },
    transfer: 'scc',
    optional: { fr: 'Si connecté', nl: 'Indien gekoppeld', en: 'If connected' },
  },
  {
    name: 'Stripe',
    purpose: { fr: 'Paiements et facturation', nl: 'Betalingen en facturatie', en: 'Payments and billing' },
    data: { fr: 'Identité de facturation, TVA; la carte est saisie chez Stripe et jamais chez nous', nl: 'Facturatiegegevens, btw; de kaart wordt bij Stripe ingevoerd, nooit bij ons', en: 'Billing identity, VAT; the card is entered at Stripe, never with us' },
    location: { fr: 'UE (Irlande) et États-Unis', nl: 'EU (Ierland) en Verenigde Staten', en: 'EU (Ireland) and United States' },
    transfer: 'scc',
  },
  {
    name: 'Resend',
    purpose: { fr: 'E-mails transactionnels et alertes au gérant', nl: 'Transactionele e-mails en meldingen aan de zaakvoerder', en: 'Transactional emails and alerts to the business owner' },
    data: { fr: 'Adresse e-mail, contenu du message (dont le résumé d’un appel)', nl: 'E-mailadres, inhoud van het bericht (waaronder de samenvatting van een gesprek)', en: 'Email address, message content (including a call summary)' },
    location: US,
    transfer: 'scc',
  },
  {
    name: 'Vercel',
    purpose: { fr: 'Hébergement du site web', nl: 'Hosting van de website', en: 'Website hosting' },
    data: { fr: 'Adresse IP et journaux de requêtes des visiteurs', nl: 'IP-adres en verzoeklogs van bezoekers', en: 'Visitor IP address and request logs' },
    location: { fr: 'Réseau mondial', nl: 'Wereldwijd netwerk', en: 'Global network' },
    transfer: 'scc',
  },
  {
    name: 'Sentry',
    purpose: { fr: 'Rapports d’erreur technique; rejeu de session seulement avec votre accord', nl: 'Technische foutrapporten; sessieherhaling enkel met uw toestemming', en: 'Technical error reports; session replay only with your consent' },
    data: { fr: 'Données techniques du navigateur, rejeu masqué', nl: 'Technische browsergegevens, gemaskeerde herhaling', en: 'Technical browser data, masked replay' },
    location: US,
    transfer: 'scc',
  },
  {
    name: 'Discord',
    purpose: { fr: 'Alertes internes de l’équipe (incidents, paiements, inscriptions)', nl: 'Interne meldingen voor het team (incidenten, betalingen, inschrijvingen)', en: 'Internal team alerts (incidents, payments, sign-ups)' },
    data: { fr: 'Nom de l’entreprise cliente, événements de compte', nl: 'Naam van de klantonderneming, accountgebeurtenissen', en: 'Client business name, account events' },
    location: US,
    transfer: 'scc',
  },
];

export const TRANSFER_LABEL: Record<TransferBasis, Copy> = {
  eu: { fr: 'Données traitées dans l’UE', nl: 'Gegevens verwerkt in de EU', en: 'Data processed in the EU' },
  scc: {
    fr: 'Clauses contractuelles types ou Data Privacy Framework UE-États-Unis',
    nl: 'Modelcontractbepalingen of EU-VS Data Privacy Framework',
    en: 'Standard contractual clauses or EU-US Data Privacy Framework',
  },
  unknown: { fr: 'À confirmer', nl: 'Nog te bevestigen', en: 'To be confirmed' },
};

/* ── Stockage dans le navigateur ──────────────────────────────────────────
   Relevé dans le code le 07/12/2026 (grep localStorage / sessionStorage /
   document.cookie). Le site et l'API ne posent AUCUN cookie HTTP: tout passe
   par le stockage local, qui relève des mêmes règles (article 10/2 de la loi
   belge du 13 juin 2005, directive ePrivacy). */

export type StorageCategory = 'essential' | 'consent' | 'thirdParty';

export interface StorageItem {
  key: string;
  where: 'localStorage' | 'sessionStorage' | 'network';
  purpose: Copy;
  duration: Copy;
  category: StorageCategory;
  party: 'first' | 'third';
  source: string;
}

const UNTIL_CLEARED: Copy = { fr: 'Jusqu’à effacement par vous', nl: 'Tot u het wist', en: 'Until you clear it' };
const TAB_SESSION: Copy = { fr: 'Fermeture de l’onglet', nl: 'Tot het tabblad sluit', en: 'Until the tab closes' };

export const STORAGE_ITEMS: StorageItem[] = [
  {
    key: 'token',
    where: 'localStorage',
    purpose: { fr: 'Vous garder connecté à votre espace client', nl: 'U aangemeld houden in uw klantenzone', en: 'Keep you signed in to your client area' },
    duration: { fr: 'Jusqu’à la déconnexion', nl: 'Tot u afmeldt', en: 'Until you sign out' },
    category: 'essential',
    party: 'first',
    source: 'stores/authStore.ts',
  },
  {
    key: 'qwillio-lang',
    where: 'localStorage',
    purpose: { fr: 'Retenir la langue choisie', nl: 'De gekozen taal onthouden', en: 'Remember the language you chose' },
    duration: UNTIL_CLEARED,
    category: 'essential',
    party: 'first',
    source: 'stores/langStore.ts',
  },
  {
    key: 'qwillio.theme',
    where: 'localStorage',
    purpose: { fr: 'Retenir le thème clair ou sombre choisi', nl: 'Het gekozen lichte of donkere thema onthouden', en: 'Remember the light or dark theme you chose' },
    duration: UNTIL_CLEARED,
    category: 'essential',
    party: 'first',
    source: 'stores/themeStore.ts',
  },
  {
    key: 'qwillio-consent',
    where: 'localStorage',
    purpose: { fr: 'Retenir votre réponse au bandeau de consentement', nl: 'Uw antwoord op de toestemmingsbanner onthouden', en: 'Remember your answer to the consent banner' },
    duration: { fr: '13 mois, puis la question est reposée', nl: '13 maanden, daarna wordt de vraag opnieuw gesteld', en: '13 months, then you are asked again' },
    category: 'essential',
    party: 'first',
    source: 'lib/consent.ts',
  },
  {
    key: 'qwillio.signupPlan, qwillio.billingPeriod',
    where: 'sessionStorage',
    purpose: { fr: 'Garder le forfait et la période choisis pendant l’inscription', nl: 'Het gekozen abonnement en de periode bewaren tijdens de inschrijving', en: 'Keep the plan and billing period chosen during sign-up' },
    duration: TAB_SESSION,
    category: 'essential',
    party: 'first',
    source: 'lib/signupSelection.ts, lib/billingPeriod.ts',
  },
  {
    key: 'gcalReturnTo, gcalRedirectUri',
    where: 'sessionStorage',
    purpose: { fr: 'Revenir à la bonne page après la connexion de Google Agenda', nl: 'Naar de juiste pagina terugkeren na het koppelen van Google Agenda', en: 'Return to the right page after connecting Google Calendar' },
    duration: TAB_SESSION,
    category: 'essential',
    party: 'first',
    source: 'pages/client/ClientIntegrations.tsx',
  },
  {
    key: 'chunkReloadAt, qw.splashShown',
    where: 'sessionStorage',
    purpose: { fr: 'Éviter une boucle de rechargement après une mise à jour, et l’écran d’accueil de l’app installée', nl: 'Een herlaadlus na een update vermijden, en het startscherm van de geïnstalleerde app', en: 'Avoid a reload loop after an update, and the installed app’s splash screen' },
    duration: TAB_SESSION,
    category: 'essential',
    party: 'first',
    source: 'components/ErrorBoundary.tsx, App.tsx',
  },
  {
    key: 'qw.chatIntroSeen',
    where: 'localStorage',
    purpose: { fr: 'Ne montrer qu’une fois la présentation de l’assistant du portail', nl: 'De introductie van de portaalassistent maar één keer tonen', en: 'Show the portal assistant’s introduction only once' },
    duration: UNTIL_CLEARED,
    category: 'essential',
    party: 'first',
    source: 'components/client/AssistantChat.tsx',
  },
  {
    key: 'qwillio-ref',
    where: 'localStorage',
    purpose: { fr: 'Attribuer votre inscription au partenaire dont vous avez suivi le lien (?ref=)', nl: 'Uw inschrijving toekennen aan de partner wiens link (?ref=) u volgde', en: 'Credit your sign-up to the partner whose link (?ref=) you followed' },
    duration: { fr: '90 jours', nl: '90 dagen', en: '90 days' },
    category: 'consent',
    party: 'first',
    source: 'lib/referral.ts',
  },
  {
    key: 'sentryReplaySession',
    where: 'sessionStorage',
    purpose: { fr: 'Rejeu de session Sentry: en cas d’erreur, un enregistrement de la page, textes, saisies et médias masqués', nl: 'Sentry-sessieherhaling: bij een fout een opname van de pagina, met teksten, invoer en media gemaskeerd', en: 'Sentry session replay: when an error occurs, a recording of the page with text, inputs and media masked' },
    duration: { fr: 'Fermeture de l’onglet (côté navigateur)', nl: 'Tot het tabblad sluit (in de browser)', en: 'Until the tab closes (in the browser)' },
    category: 'consent',
    party: 'third',
    source: 'lib/sentry.ts',
  },
  {
    key: 'Google Fonts',
    where: 'network',
    purpose: { fr: 'Charger la police Outfit. Aucun cookie, mais votre adresse IP est transmise à Google', nl: 'Het lettertype Outfit laden. Geen cookie, maar uw IP-adres wordt aan Google doorgegeven', en: 'Load the Outfit font. No cookie, but your IP address is sent to Google' },
    duration: { fr: 'Aucun stockage', nl: 'Geen opslag', en: 'Nothing stored' },
    category: 'thirdParty',
    party: 'third',
    source: 'index.html',
  },
  {
    key: 'Stripe Checkout',
    where: 'network',
    purpose: { fr: 'Page de paiement hébergée par Stripe: Stripe y pose ses propres cookies, sur son domaine, pour la sécurité du paiement', nl: 'Betaalpagina bij Stripe: Stripe plaatst er eigen cookies, op zijn domein, voor de veiligheid van de betaling', en: 'Payment page hosted by Stripe: Stripe sets its own cookies there, on its domain, for payment security' },
    duration: { fr: 'Selon la politique de Stripe', nl: 'Volgens het beleid van Stripe', en: 'Per Stripe’s policy' },
    category: 'thirdParty',
    party: 'third',
    source: 'backend: stripe.service.ts',
  },
];

export const CATEGORY_LABEL: Record<StorageCategory, Copy> = {
  essential: { fr: 'Essentiel', nl: 'Noodzakelijk', en: 'Essential' },
  consent: { fr: 'Votre accord', nl: 'Uw toestemming', en: 'Your consent' },
  thirdParty: { fr: 'Tiers, sans cookie chez nous', nl: 'Derde, zonder cookie bij ons', en: 'Third party, no cookie on our site' },
};
