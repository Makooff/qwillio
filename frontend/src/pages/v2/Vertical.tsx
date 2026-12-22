import { useParams, Navigate } from 'react-router-dom';
import { ArrowRight, Check, Phone, CalendarDays, MessageSquare, Sparkles } from '../../components/icons';
import { useLang } from '../../stores/langStore';
import { useSEO } from '../../hooks/useSEO';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, H2, Lead } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import RevealV2 from '../../components/v2/RevealV2';
import FaqAccordion, { type FaqEntry } from '../../components/v2/FaqAccordion';
import { PLAN_MONTHLY_EUR } from './pricing-plans';
import { SECTORS_NL, OBJECTIONS_NL, INCLUDED_NL } from './vertical-nl';
import { formatEuro, pick } from '../../lib/locale';
import { localizedPath } from '../../lib/locale-routing';

/* Page secteur V2. Le dictionnaire SECTORS, les prix, la prop `secteur` et la
   redirection secteur inconnu vers la home sont ceux de la V1, inchanges.
   Les objections reprennent mot pour mot des entrees de pages/Faq.tsx. */

type Sector = {
  slug: string;
  metierFr: string;
  metierEn: string;
  headlineFr: string;
  headlineEn: string;
  painFr: string;
  painEn: string;
  scenarioFr: string;
  scenarioEn: string;
  wins: { titleFr: string; titleEn: string; bodyFr: string; bodyEn: string }[];
  plan: 'solo' | 'starter' | 'pro';
};

const SECTORS: Record<string, Sector> = {
  fiduciaire: {
    slug: 'fiduciaire',
    metierFr: 'cabinet comptable',
    metierEn: 'accounting firm',
    headlineFr: "La réceptionniste IA des cabinets comptables, en français ou en néerlandais",
    headlineEn: 'The AI receptionist for accounting firms, in French, Dutch or English',
    painFr:
      "En période de déclarations, la ligne ne désemplit pas et l'équipe est sur les dossiers. Chaque appel manqué est un client qui rappelle trois fois, s'agace, puis demande à son voisin le nom d'un autre cabinet. Combien en ratez-vous par semaine à ce moment de l'année ?",
    painEn:
      'During filing season the line never stops and the team is heads-down on files. Every missed call is a client who rings three times, gets annoyed, then asks a neighbour for another firm. How many do you miss a week at that time of year?',
    scenarioFr:
      "Un client appelle un mardi de mars pour une échéance TVA. Qwillio décroche dans la langue de votre ligne, identifie le dossier, propose un créneau avec le bon collaborateur, et transfère immédiatement si c'est urgent.",
    scenarioEn:
      'A client calls on a Tuesday in March about a VAT deadline. Qwillio answers in the language of your line, identifies the file, offers a slot with the right accountant, and transfers straight away when it is urgent.',
    wins: [
      {
        titleFr: 'La langue de votre clientèle',
        titleEn: 'The language of your clients',
        bodyFr:
          "Français, néerlandais ou anglais : vous choisissez la langue de votre ligne, sans menu « tapez 1 » pour l'appelant.",
        bodyEn: 'French, Dutch or English: you choose the language of your line, with no "press 1" menu for the caller.',
      },
      {
        titleFr: 'Les pics de saison absorbés',
        titleEn: 'Season peaks absorbed',
        bodyFr:
          "Les échéances TVA et bilans font tripler le volume d'appels. Qwillio ne demande pas de renfort intérimaire.",
        bodyEn: 'VAT and year-end deadlines triple call volume. Qwillio does not need a temp.',
      },
      {
        titleFr: 'Conforme RGPD',
        titleEn: 'GDPR compliant',
        bodyFr: "Données hébergées en Europe, à Francfort. L'enregistrement, lorsqu'il est activé, est annoncé au décrochage, rien n'est vendu ni utilisé pour entraîner un modèle externe sans votre accord, et tout s'efface sur demande.",
        bodyEn: 'You handle your clients\' data: it is stored in Europe, in Frankfurt. When enabled, recording is announced at pickup, nothing is sold or used to train an external model without your consent, and everything is erased on request.',
      },
      {
        titleFr: 'Un revenu récurrent en plus',
        titleEn: 'Recurring revenue on top',
        bodyFr:
          "Vos clients PME ratent des appels toute la journée. En leur recommandant Qwillio, vous touchez une commission récurrente sur chacun.",
        bodyEn: 'Your SMB clients miss calls all day. Recommend Qwillio and you earn a recurring commission on each one.',
      },
    ],
    plan: 'starter',
  },
  plombier: {
    slug: 'plombier',
    metierFr: 'plombier',
    metierEn: 'plumber',
    headlineFr: 'La réceptionniste IA qui prend les urgences plomberie 24/7',
    headlineEn: 'The AI receptionist that takes plumbing emergencies 24/7',
    painFr:
      "Vous êtes bras dans les canalisations, votre téléphone sonne, personne ne décroche. En 60 secondes, votre client compose le concurrent. 5 appels ratés par semaine peuvent représenter plusieurs milliers d'euros de chiffre qui part chaque année.",
    painEn:
      'You are hands-deep in a pipe, your phone rings, no one picks up. In 60 seconds your customer calls the next plumber on the list. 5 missed calls a week can add up to thousands of euros in lost revenue a year.',
    scenarioFr:
      "Chaudière qui lâche un dimanche soir. Qwillio décroche, prend l'adresse, propose un créneau d'urgence, vous envoie le rendez-vous par SMS si le canal est activé et pose la ligne dans votre agenda.",
    scenarioEn:
      'Boiler dies on a Sunday night. Qwillio picks up, takes the address, offers an emergency slot, texts you the appointment if the text channel is enabled and drops it into your calendar.',
    wins: [
      {
        titleFr: 'Urgences 24/7',
        titleEn: '24/7 emergencies',
        bodyFr:
          "Route les vraies urgences vers votre portable, prend les autres RDV sans vous déranger.",
        bodyEn: 'Routes real emergencies to your phone, books the rest without disturbing you.',
      },
      {
        titleFr: 'Devis rapide',
        titleEn: 'Fast quote intake',
        bodyFr: "Qualifie type d'intervention, adresse, urgence, et peut recevoir des précisions par SMS (canal SMS activé et mobile renseigné).",
        bodyEn: 'Qualifies intervention type, address, urgency, and can receive details by text (texting enabled and mobile provided).',
      },
      {
        titleFr: 'Agenda intégré',
        titleEn: 'Calendar integrated',
        bodyFr: 'Pose le RDV direct dans votre agenda Google ou Outlook connecté. Zéro double booking.',
        bodyEn: 'Books straight into your connected Google or Outlook calendar. Zero double bookings.',
      },
    ],
    plan: 'solo',
  },
  dentiste: {
    slug: 'dentiste',
    metierFr: 'dentiste',
    metierEn: 'dentist',
    headlineFr: 'La réceptionniste IA qui reprogramme vos no-shows en direct',
    headlineEn: 'The AI receptionist that rebooks no-shows on the spot',
    painFr:
      'À 12 h 30, votre secrétaire est déjà en ligne avec un patient. Les appels suivants sonnent dans le vide, et un patient qui annule sans être reprogrammé laisse un fauteuil vide.',
    painEn:
      "At 12:30 your receptionist is already on the line with a patient. The next calls ring out, and a patient who cancels without being rebooked leaves a chair empty.",
    scenarioFr:
      "Un patient annule mardi à 15 h. Qwillio note l'annulation, propose deux créneaux alternatifs, reprogramme, envoie la confirmation par SMS si le canal est activé et libère le créneau pour le prochain appelant.",
    scenarioEn:
      'A patient cancels Tuesday 3pm. Qwillio logs the cancellation, offers two alternative slots, rebooks, texts the confirmation if the text channel is enabled and releases the slot to the next caller.',
    wins: [
      {
        titleFr: 'Anti no-show',
        titleEn: 'Anti no-show',
        bodyFr: "Rappelle la veille du rendez-vous et propose un autre créneau quand le patient annule.",
        bodyEn: 'Sends a reminder the day before and offers another slot when the patient cancels.',
      },
      {
        titleFr: 'Français ou néerlandais',
        titleEn: 'French or Dutch',
        bodyFr: "Votre ligne parle la langue de votre clientèle : français, néerlandais ou anglais.",
        bodyEn: 'Your line speaks the language of your clients: French, Dutch or English.',
      },
      {
        titleFr: 'Fiches patients',
        titleEn: 'Patient records',
        bodyFr: "Transmet la fiche complète à votre logiciel de gestion via webhook (Zapier, Make, n8n). La fiche patient reste aussi disponible dans votre portail.",
        bodyEn: 'Sends the full record to your practice software over a webhook (Zapier, Make, n8n). The patient record also stays available in your portal.',
      },
    ],
    plan: 'starter',
  },
  notaire: {
    slug: 'notaire',
    metierFr: 'notaire',
    metierEn: 'notary',
    headlineFr: 'La réceptionniste IA qui qualifie vos dossiers avant votre secrétaire',
    headlineEn: 'The AI receptionist that qualifies files before your assistant',
    painFr:
      "Un prospect vente-achat appelle pendant que vous êtes en signature. Personne ne prend le temps de qualifier son dossier, et il appelle l'étude d'à côté.",
    painEn:
      "A sale-purchase prospect calls while you are at a signing. Nobody takes the time to qualify the file, and they call the office next door.",
    scenarioFr:
      "Un prospect appelle pour vendre une maison. Qwillio qualifie : compromis signé ou non, prix, acheteur, urgence. Pose le RDV. Envoie un email récap au notaire avant qu'il n'ouvre le dossier.",
    scenarioEn:
      'A prospect calls to sell a house. Qwillio qualifies: signed compromise or not, price, buyer, urgency. Books the meeting. Emails a recap to the notary before the file is opened.',
    wins: [
      {
        titleFr: 'Pré-qualification',
        titleEn: 'Pre-qualification',
        bodyFr: "Type dossier, montant, urgence, contexte livrés en email avant le RDV.",
        bodyEn: 'File type, amount, urgency, context delivered by email before the meeting.',
      },
      {
        titleFr: 'Tri des appels',
        titleEn: 'Call sorting',
        bodyFr: "Envoie démarcheurs, spam, prospects et dossiers urgents vers la bonne personne.",
        bodyEn: 'Routes sales, spam, prospects and urgent files to the right people.',
      },
      {
        titleFr: 'Conforme RGPD',
        titleEn: 'GDPR compliant',
        bodyFr: "Données hébergées en Europe, à Francfort. Enregistrement, lorsqu'il est activé, annoncé au décrochage, aucune donnée vendue ni utilisée pour entraîner un modèle externe sans votre accord, effacement sur demande.",
        bodyEn: 'Data stored in Europe, in Frankfurt. When enabled, recording is announced at pickup, no data sold or used to train an external model without your consent, erasure on request.',
      },
    ],
    plan: 'pro',
  },
  garagiste: {
    slug: 'garagiste',
    metierFr: 'garagiste',
    metierEn: 'auto garage',
    headlineFr: 'La réceptionniste IA qui prend les RDV atelier pendant que vous réparez',
    headlineEn: 'The AI receptionist that books workshop slots while you are under a car',
    painFr:
      "Vous êtes sous un capot, le téléphone sonne, personne ne décroche. Le client appelle le garage d'à côté. 4 appels ratés par semaine peuvent coûter des milliers d'euros de révisions et pneus perdus chaque année.",
    painEn:
      'You are under a hood, the phone rings, no one answers. The customer calls the garage next door. 4 missed calls a week can cost thousands in lost services and tyres a year.',
    scenarioFr:
      "Un client veut un devis freins. Qwillio prend la marque, le modèle, le kilométrage, propose un créneau atelier, envoie la confirmation par SMS si le canal est activé et pose le RDV dans votre planning.",
    scenarioEn:
      'A customer wants a brake quote. Qwillio takes the make, model, mileage, offers a workshop slot, texts the confirmation if the text channel is enabled and books it into your schedule.',
    wins: [
      {
        titleFr: 'RDV atelier',
        titleEn: 'Workshop booking',
        bodyFr: 'Prend marque, modèle, prestation et pose le créneau dans votre planning.',
        bodyEn: 'Takes make, model, service and books the slot into your schedule.',
      },
      {
        titleFr: 'Devis rapide',
        titleEn: 'Fast quote intake',
        bodyFr: 'Qualifie la demande (révision, pneus, carrosserie) et vous transmet le récap.',
        bodyEn: 'Qualifies the request (service, tyres, bodywork) and sends you the recap.',
      },
      {
        titleFr: 'Zéro appel perdu',
        titleEn: 'No missed call',
        bodyFr: 'Décroche pendant que vous êtes à l\'atelier, 24/7, sans embaucher.',
        bodyEn: 'Answers while you are in the workshop, 24/7, without hiring.',
      },
    ],
    plan: 'solo',
  },
  kine: {
    slug: 'kine',
    metierFr: 'kinésithérapeute',
    metierEn: 'physiotherapist',
    headlineFr: 'La réceptionniste IA qui remplit votre agenda pendant vos séances',
    headlineEn: 'The AI receptionist that fills your calendar during your sessions',
    painFr:
      "En séance, vous ne pouvez pas décrocher. Chaque patient qui tombe sur la messagerie et raccroche, c'est un créneau qui reste vide et une séance qui ne sera pas facturée.",
    painEn:
      'During a session you cannot pick up. Every patient who hits voicemail and hangs up is a slot that stays empty and a session that will not be billed.',
    scenarioFr:
      "Un patient appelle pour une séance de rééducation. Qwillio propose deux créneaux, réserve, envoie un rappel la veille (SMS si le canal est activé, sinon par email) et libère automatiquement le créneau si le patient annule.",
    scenarioEn:
      'A patient calls for a rehab session. Qwillio offers two slots, books, sends a reminder the day before (SMS if the text channel is enabled, otherwise by email) and frees the slot automatically on cancellation.',
    wins: [
      {
        titleFr: 'Agenda plein',
        titleEn: 'Full calendar',
        bodyFr: 'Prend les RDV pendant vos séances, sync direct dans votre agenda.',
        bodyEn: 'Books during your sessions, synced straight into your calendar.',
      },
      {
        titleFr: 'Anti no-show',
        titleEn: 'Anti no-show',
        bodyFr: 'Rappel SMS la veille (SMS activés et mobile renseigné), reprogrammation en 60 s si le patient annule.',
        bodyEn: 'SMS reminder the day before (texting enabled and mobile provided), rebooks in 60 seconds on cancellation.',
      },
      {
        titleFr: 'Dans la langue de vos patients',
        titleEn: 'In your patients’ language',
        bodyFr: 'Répond en français, en néerlandais ou en anglais, selon la langue choisie pour votre ligne.',
        bodyEn: 'Answers in French, Dutch or English, in the language set for your line.',
      },
    ],
    plan: 'solo',
  },
  avocat: {
    slug: 'avocat',
    metierFr: 'avocat',
    metierEn: 'lawyer',
    headlineFr: 'La réceptionniste IA qui qualifie vos dossiers avant le premier rendez-vous',
    headlineEn: 'The AI receptionist that qualifies matters before the first meeting',
    painFr:
      "Un prospect qui tombe sur la messagerie appelle le cabinet suivant. Et sans qualification, vous passez du temps sur des dossiers hors de votre domaine. Chaque bon dossier manqué se chiffre en milliers d'euros.",
    painEn:
      'A prospect who hits voicemail calls the next firm. And without qualification you waste time on matters outside your field. Each good matter missed is worth thousands.',
    scenarioFr:
      "Un prospect appelle pour un litige commercial. Qwillio qualifie le domaine, l'urgence, la partie adverse, filtre les conflits d'intérêts évidents et envoie un email récap avant que vous ne rappeliez.",
    scenarioEn:
      'A prospect calls about a commercial dispute. Qwillio qualifies the field, urgency, opposing party, screens obvious conflicts and emails a recap before you call back.',
    wins: [
      {
        titleFr: 'Pré-qualification',
        titleEn: 'Pre-qualification',
        bodyFr: 'Domaine, urgence, partie adverse, contexte livrés en email avant le RDV.',
        bodyEn: 'Field, urgency, opposing party, context delivered by email before the meeting.',
      },
      {
        titleFr: 'Confidentiel',
        titleEn: 'Confidential',
        bodyFr: 'RGPD, enregistrement annoncé à chaque appel lorsqu’il est activé, effacement sur demande.',
        bodyEn: 'GDPR, recording announced on every call when enabled, erasure on request.',
      },
      {
        titleFr: 'Filtrage',
        titleEn: 'Filtering',
        bodyFr: 'Écarte spam et démarchage, route les vrais prospects vers vous.',
        bodyEn: 'Screens spam and cold sales, routes real prospects to you.',
      },
    ],
    plan: 'pro',
  },
  restaurant: {
    slug: 'restaurant',
    metierFr: 'restaurant',
    metierEn: 'restaurant',
    headlineFr: 'La réceptionniste IA qui prend les réservations en plein coup de feu',
    headlineEn: 'The AI receptionist that takes bookings during the dinner rush',
    painFr:
      "À 20 h, personne n'a le temps de décrocher. Chaque appel manqué, c'est une table vide ou un client parti chez le concurrent. Un service raté par soir, ça pèse lourd sur le mois.",
    painEn:
      'At 8pm no one has time to pick up. Every missed call is an empty table or a customer gone to a competitor. One missed seating a night weighs heavy over the month.',
    scenarioFr:
      "Un client appelle pour réserver une table de 4 samedi soir. Qwillio vérifie la disponibilité, prend le nom, propose une alternative si complet, confirme par SMS si le canal est activé et note les allergies éventuelles.",
    scenarioEn:
      'A guest calls to book a table for 4 on Saturday night. Qwillio checks availability, takes the name, offers an alternative if full, confirms by text if the text channel is enabled and notes any allergies.',
    wins: [
      {
        titleFr: 'Réservations 24/7',
        titleEn: '24/7 bookings',
        bodyFr: 'Prend les tables même en plein service, sans mobiliser un serveur.',
        bodyEn: 'Takes tables even mid-service, without tying up a waiter.',
      },
      {
        titleFr: 'Gestion complet',
        titleEn: 'Full handling',
        bodyFr: 'Taille de groupe, horaire, allergies, alternative si complet.',
        bodyEn: 'Party size, time, allergies, alternative if full.',
      },
      {
        titleFr: 'Confirmation SMS',
        titleEn: 'SMS confirmation',
        bodyFr: 'Le client reçoit sa confirmation par SMS (SMS activés et mobile renseigné), vous réduisez les no-shows.',
        bodyEn: 'The guest gets their confirmation by text (texting enabled and mobile provided), you cut no-shows.',
      },
    ],
    plan: 'starter',
  },
  immobilier: {
    slug: 'immobilier',
    metierFr: 'agence immobilière',
    metierEn: 'real estate agency',
    headlineFr: 'La réceptionniste IA qui qualifie acheteurs et vendeurs avant vous',
    headlineEn: 'The AI receptionist that qualifies buyers and sellers before you do',
    painFr:
      "En visite, vous ne décrochez pas. Un acheteur chaud qui tombe sur la messagerie appelle l'agence suivante. Chaque mandat ou compromis perdu, c'est des milliers d'euros de commission.",
    painEn:
      'On a viewing you cannot answer. A hot buyer who hits voicemail calls the next agency. Each lost mandate or sale is thousands in commission.',
    scenarioFr:
      "Un prospect appelle pour un bien. Qwillio qualifie : budget, financement, type de bien, délai, prend ses coordonnées, pose une visite et vous envoie le lead qualifié par email.",
    scenarioEn:
      'A prospect calls about a listing. Qwillio qualifies: budget, financing, property type, timeline, takes their details, books a viewing and emails you the qualified lead.',
    wins: [
      {
        titleFr: 'Leads qualifiés',
        titleEn: 'Qualified leads',
        bodyFr: 'Budget, financement, délai, type de bien capturés à chaque appel.',
        bodyEn: 'Budget, financing, timeline, property type captured on every call.',
      },
      {
        titleFr: 'Prise de visite',
        titleEn: 'Viewing booking',
        bodyFr: 'Pose la visite dans votre agenda et confirme au prospect par SMS si le canal est activé.',
        bodyEn: 'Books the viewing into your calendar and confirms by text if the text channel is enabled.',
      },
      {
        titleFr: 'Vendeurs & acheteurs',
        titleEn: 'Sellers & buyers',
        bodyFr: 'Route les mandats potentiels vers vous, filtre les curieux.',
        bodyEn: 'Routes potential mandates to you, filters out tyre-kickers.',
      },
    ],
    plan: 'starter',
  },
  coiffeur: {
    slug: 'coiffeur',
    metierFr: 'coiffeur',
    metierEn: 'hair salon',
    headlineFr: 'La réceptionniste IA qui remplit les fauteuils pendant que vous coiffez',
    headlineEn: 'The AI receptionist that fills the chairs while you are styling',
    painFr:
      "Les mains dans les cheveux, vous ne pouvez pas décrocher. Chaque client qui tombe sur la messagerie réserve ailleurs. Un fauteuil vide par jour, c'est des centaines d'euros perdus par mois.",
    painEn:
      'Hands in someone\'s hair, you cannot pick up. Every client who hits voicemail books elsewhere. One empty chair a day is hundreds lost a month.',
    scenarioFr:
      "Une cliente appelle pour une coupe couleur samedi. Qwillio propose un créneau selon la prestation et sa durée, réserve, envoie un rappel la veille et libère le créneau si elle annule.",
    scenarioEn:
      'A client calls for a cut and colour on Saturday. Qwillio offers a slot matching the service length, books, sends a reminder the day before and frees the slot on cancellation.',
    wins: [
      {
        titleFr: 'Réservation par prestation',
        titleEn: 'Service-aware booking',
        bodyFr: 'Ajuste la durée du créneau selon coupe, couleur ou brushing.',
        bodyEn: 'Adjusts the slot length for cut, colour or blow-dry.',
      },
      {
        titleFr: 'Anti no-show',
        titleEn: 'Anti no-show',
        bodyFr: 'Rappel SMS la veille (SMS activés et mobile renseigné), reprogrammation immédiate en cas d\'annulation.',
        bodyEn: 'SMS reminder the day before (texting enabled and mobile provided), instant rebooking on cancellation.',
      },
      {
        titleFr: 'Zéro fauteuil vide',
        titleEn: 'No empty chair',
        bodyFr: 'Décroche pendant que vous coiffez, 24/7, week-end inclus.',
        bodyEn: 'Answers while you style, 24/7, weekends included.',
      },
    ],
    plan: 'solo',
  },
};

/* Recopiés de `PLAN_MONTHLY_EUR` (`pricing-plans.ts`), la source unique des
   prix: garder une copie locale par page est le défaut qui a fait dériver la
   page Partenaires (149 € / 470 € annoncés au lieu des vrais tarifs). */
const PLAN_PRICES: Record<Sector['plan'], { eur: number; usd?: number; labelFr: string; labelEn: string }> = {
  solo: { eur: PLAN_MONTHLY_EUR.solo, labelFr: 'Solo', labelEn: 'Solo' },
  starter: { eur: PLAN_MONTHLY_EUR.starter, labelFr: 'Starter', labelEn: 'Starter' },
  pro: { eur: PLAN_MONTHLY_EUR.pro, labelFr: 'Pro', labelEn: 'Pro' },
};

/* Reprises telles quelles de la FAQ produit, aucune promesse nouvelle. */
const OBJECTIONS_FR: FaqEntry[] = [
  {
    q: 'Mes clients vont-ils se rendre compte que c\'est une IA\u00A0?',
    a: "Certains le remarqueront, d'autres non : la qualité vocale a beaucoup progressé, et la voix hésite, s'excuse et reformule comme un humain, avec une diction naturelle. Le mieux est de juger vous-même en écoutant la démo. Et posez-vous la vraie question : ce que votre client préfère, ce n'est pas humain contre IA, c'est quelqu'un qui décroche plutôt qu'un répondeur.",
  },
  {
    q: 'Combien de temps pour installer Qwillio\u00A0?',
    a: "Quelques réglages: vos horaires, vos réponses, votre agenda. Vous gardez votre numéro et le transférez vers Qwillio quand un appel test vous convient. La mise en service dépend de la disponibilité du numéro, du renvoi chez votre opérateur et du test de ligne.",
  },
  {
    q: 'Puis-je résilier facilement\u00A0?',
    a: "Oui. En mensuel, aucun engagement : résiliez en un clic depuis votre tableau de bord. En annuel, vous vous engagez sur 12 mois en échange de la remise de 20 %.",
  },
];

const OBJECTIONS_EN: FaqEntry[] = [
  {
    q: 'Will my customers notice it is an AI?',
    a: 'Some will notice, some will not: voice quality has come a long way, and the voice hesitates, apologises and rephrases like a human, with natural diction. The best way to judge is to listen to the demo yourself. And ask the real question: what your customer is comparing is not human versus AI, it is someone picking up versus voicemail.',
  },
  {
    q: 'How long does it take to set up?',
    a: "A few settings: your hours, your answers, your calendar. You keep your number and forward it to Qwillio once a test call suits you. Going live depends on number availability, forwarding at your carrier and a line test.",
  },
  {
    q: 'Can I cancel easily?',
    a: 'Yes. On monthly billing, no commitment: cancel in one click from your dashboard. On annual, you commit for 12 months in exchange for the 20% discount.',
  },
];

const INCLUDED_FR = [
  'Dix voix au choix, à écouter avant de décider',
  'Français, néerlandais ou anglais, au choix pour votre ligne',
  'Prise de RDV : agenda Google ou Outlook connecté',
  'SMS de confirmation au client (SMS activés et mobile renseigné)',
  'Email récap au patron après chaque appel',
  'Transcript complet + sentiment',
  'Routage urgences / commercial / spam',
  'Conforme RGPD, effacement sur demande',
];

const INCLUDED_EN = [
  'Ten voices to choose from, heard before you decide',
  'French, Dutch or English, chosen for your line',
  'Calendar booking: Google or Outlook calendar connected',
  'SMS confirmation to the customer (texting enabled and mobile provided)',
  'Email recap to the owner after each call',
  'Full transcript + sentiment',
  'Routing: emergencies / sales / spam',
  'GDPR compliant, erasure on request',
];

/* « cabinet comptable » et « agence immobilière »: un « s » en bout de chaîne
   écrivait « cabinet comptables », et « real estate agencys » dans le titre. */
const pluralFr = (m: string) => m.split(' ').map((w) => `${w}s`).join(' ');
const pluralEn = (m: string) => (m.endsWith('y') ? `${m.slice(0, -1)}ies` : `${m}s`);

export default function Vertical({ secteur: secteurProp }: { secteur?: string } = {}) {
  const params = useParams<{ secteur: string }>();
  const secteur = secteurProp ?? params.secteur;
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);

  const sector = secteur ? SECTORS[secteur] : undefined;
  const nlSector = sector ? SECTORS_NL[sector.slug] : undefined;

  useSEO({
    title: sector
      ? tr(`Réceptionniste IA pour ${pluralFr(sector.metierFr)} · Qwillio`, `AI receptionist for ${pluralEn(sector.metierEn)} · Qwillio`, `AI-receptionist voor ${nlSector?.metier ?? sector.metierFr} · Qwillio`)
      : 'Qwillio',
    description: sector
      ? tr(sector.painFr, sector.painEn, nlSector?.pain ?? sector.painFr)
      : '',
    canonical: sector ? `https://qwillio.com/${sector.slug}` : undefined,
  });

  if (!sector) return <Navigate to="/" replace />;

  const plan = PLAN_PRICES[sector.plan];
  const priceLine = tr(`${plan.eur}\u00A0€ HT / mois · plan ${plan.labelFr}`, `${plan.usd ?? plan.eur} ${plan.usd ? 'USD' : 'EUR'} / month · ${plan.labelEn} plan`, `${formatEuro(plan.eur, 'nl')} excl. btw / maand · formule ${plan.labelFr}`);
  const included = tr(INCLUDED_FR, INCLUDED_EN, INCLUDED_NL);
  const objections = tr(OBJECTIONS_FR, OBJECTIONS_EN, OBJECTIONS_NL);

  return (
    <PublicShell>
      {/* Hero asymetrique: titre whisper a gauche, plan a droite */}
      <Section
        aria-label={tr(`Pour les ${pluralFr(sector.metierFr)}`, `For ${pluralEn(sector.metierEn)}`, `Voor ${nlSector?.metierPlural ?? sector.metierFr}`)}
        className="!pt-16 md:!pt-24"
      >
        <Container className="grid lg:grid-cols-[1.4fr_1fr] gap-12 lg:gap-20 items-center">
          <RevealV2>
            <Eyebrow tone="indigo" className="mb-6">
              {tr(`Pour les ${pluralFr(sector.metierFr)}`, `For ${pluralEn(sector.metierEn)}`, `Voor ${nlSector?.metierPlural ?? sector.metierFr}`)}
            </Eyebrow>
            <Display className="mb-7 !text-[clamp(2.4rem,5.2vw,4.4rem)]">
              {tr(sector.headlineFr, sector.headlineEn, nlSector?.headline ?? sector.headlineFr)}
            </Display>
            <Lead className="max-w-[560px] mb-10 q2-body-text">
              {tr(sector.painFr, sector.painEn, nlSector?.pain ?? sector.painFr)}
            </Lead>
            <div className="flex flex-wrap items-center gap-3">
              <PillLink to="/register" variant="primary" size="lg">
                {tr('Créer un compte', 'Create an account', 'Account aanmaken')}
                <ArrowRight size={15} aria-hidden="true" />
              </PillLink>
              <PillLink to={localizedPath('/contact', lang)} variant="outline" size="lg">
                {tr('Voir une démo', 'Book a demo', 'Een demo bekijken')}
              </PillLink>
            </div>
          </RevealV2>

          <RevealV2 index={2}>
            <div className="rounded-2xl border border-q2-plate bg-q2-band p-8 md:p-10">
              <Eyebrow tone="neutral">{tr('Tarif', 'Pricing', 'Tarief')}</Eyebrow>
              <p className="q2-price text-q2-ink mt-5">{plan.eur}&nbsp;€</p>
              <p className="mt-3 text-sm leading-relaxed text-q2-body q2-body-text">{priceLine}</p>
              <p className="mt-6 pt-6 border-t border-q2-plate text-sm text-q2-graphite">
                {tr('7 jours d\u2019essai gratuit', '7-day free trial', '7 dagen gratis proberen')}
              </p>
            </div>
          </RevealV2>
        </Container>
      </Section>

      {/* Cas d'usage */}
      <Section variant="band" hairline>
        <Container className="grid lg:grid-cols-[1fr_1.5fr] gap-10 lg:gap-16 items-start">
          <RevealV2>
            <Eyebrow tone="neutral" className="mb-4">
              {tr('Cas d\u2019usage', 'Use case', 'Praktijkvoorbeeld')}
            </Eyebrow>
            <H2>
              {tr(
                <>
                  Un cas concret
                </>
              ,
                <>
                  A concrete scenario
                </>
              ,
<>
                  Een concreet voorbeeld
                </>,
)}
            </H2>
          </RevealV2>
          <RevealV2 index={1}>
            <p className="text-[20px] leading-[1.55] text-q2-graphite q2-body-text max-w-[620px]">
              {tr(sector.scenarioFr, sector.scenarioEn, nlSector?.scenario ?? sector.scenarioFr)}
            </p>
          </RevealV2>
        </Container>
      </Section>

      {/* Benefices en blocs alternes, jamais une grille de cards identiques */}
      <Section>
        <Container>
          <RevealV2 className="mb-12">
            <Eyebrow tone="indigo" className="mb-4">
              {tr('Bénéfices', 'Benefits', 'Voordelen')}
            </Eyebrow>
            <H2>{tr('Ce que vous gagnez', 'What you get', 'Wat het u oplevert')}</H2>
          </RevealV2>

          <div className="border-t border-q2-plate">
            {sector.wins.map((w, i) => {
              const Icon = i === 0 ? Phone : i === 1 ? MessageSquare : CalendarDays;
              const flip = i % 2 === 1;
              return (
                <RevealV2 key={w.titleFr} index={i} className="border-b border-q2-plate">
                  <div className="grid md:grid-cols-2 gap-6 md:gap-16 py-10 md:py-14 items-center">
                    <div className={flip ? 'md:order-2' : ''}>
                      <h3 className="q2-h3 text-q2-ink mb-3">{tr(w.titleFr, w.titleEn, nlSector?.wins[i]?.title ?? w.titleFr)}</h3>
                      <p className="text-[15px] leading-relaxed text-q2-body max-w-[440px] q2-body-text">
                        {tr(w.bodyFr, w.bodyEn, nlSector?.wins[i]?.body ?? w.bodyFr)}
                      </p>
                    </div>
                    <div
                      className={`flex items-center gap-5 ${flip ? 'md:order-1 md:justify-start' : 'md:justify-end'}`}
                    >
                      <span className="q2-price text-q2-faint select-none tabular-nums" aria-hidden="true">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <span className="w-14 h-14 shrink-0 rounded-full bg-q2-band flex items-center justify-center">
                        <Icon className="h-5 w-5 text-q2-indigo" aria-hidden="true" />
                      </span>
                    </div>
                  </div>
                </RevealV2>
              );
            })}
          </div>
        </Container>
      </Section>

      {/* Ce qui est inclus */}
      <Section variant="band" hairline>
        <Container className="grid lg:grid-cols-[1fr_1.6fr] gap-10 lg:gap-16 items-start">
          <RevealV2>
            <Eyebrow tone="neutral" className="mb-4">
              {tr('Périmètre', 'Scope', 'Inbegrepen')}
            </Eyebrow>
            <H2 className="!text-[clamp(1.8rem,3.2vw,2.6rem)]">
              {tr('Ce qui est inclus', 'What is included', 'Wat erbij zit')}
            </H2>
          </RevealV2>
          <RevealV2 index={1}>
            <ul className="grid sm:grid-cols-2 gap-x-10 border-t border-q2-plate" role="list">
              {included.map((line) => (
                <li
                  key={line}
                  className="flex items-start gap-3 py-4 border-b border-q2-plate text-[15px] text-q2-graphite q2-body-text"
                >
                  <Check className="mt-1 h-4 w-4 shrink-0 text-q2-indigo" aria-hidden="true" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </RevealV2>
        </Container>
      </Section>

      {/* Objections, replies par defaut */}
      <Section>
        <Container className="grid lg:grid-cols-[1fr_1.7fr] gap-10 lg:gap-16 items-start">
          <RevealV2>
            <Eyebrow tone="neutral" className="mb-4">
              {tr('Objections', 'Objections', 'Bedenkingen')}
            </Eyebrow>
            <H2 className="!text-[clamp(1.8rem,3.2vw,2.6rem)] lg:sticky lg:top-24">
              {tr('Questions fréquentes', 'Frequently asked questions', 'Veelgestelde vragen')}
            </H2>
          </RevealV2>
          <RevealV2 index={1}>
            <FaqAccordion items={objections} />
          </RevealV2>
        </Container>
      </Section>

      <Section
        variant="drenched-indigo"
        aria-label={tr('Essayer Qwillio', 'Try Qwillio', 'Qwillio proberen')}
      >
        <Container className="grid lg:grid-cols-[1.4fr_1fr] gap-10 items-end">
          <RevealV2>
            <p className="q2-eyebrow text-q2-lift mb-7 inline-flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('7 jours d\u2019essai gratuit', '7-day free trial', '7 dagen gratis proberen')}
            </p>
            <h2 className="q2-h2 text-white max-w-[680px]">
              {tr(`Testez Qwillio sur votre activité de ${sector.metierFr}.`, `Try Qwillio on your ${sector.metierEn} practice.`, `Probeer Qwillio uit in uw zaak.`)}
            </h2>
          </RevealV2>
          <RevealV2 index={1} className="flex flex-col items-start gap-5 lg:items-end pb-1">
            <p className="text-q2-fog text-[15px] leading-relaxed max-w-[320px] lg:text-right q2-body-text">
              {tr('Carte requise, rien n’est débité avant la fin de l’essai. Sans engagement en mensuel, annulez en un clic.', 'Card required, nothing charged before the trial ends. No commitment on monthly, cancel in one click.', 'Kaart vereist, er wordt niets aangerekend voor het einde van de proefperiode. Zonder verbintenis bij maandelijkse betaling, opzeggen met één klik.')}
            </p>
            <div className="flex flex-wrap gap-3 lg:justify-end">
              <PillLink to="/register" variant="chromatic" size="lg">
                {tr('Créer un compte', 'Create an account', 'Account aanmaken')}
                <ArrowRight size={16} aria-hidden="true" />
              </PillLink>
              <PillLink to={localizedPath('/pricing', lang)} variant="onDark" size="lg">
                {tr('Voir tous les tarifs', 'See all pricing', 'Alle tarieven bekijken')}
              </PillLink>
            </div>
          </RevealV2>
        </Container>
      </Section>
    </PublicShell>
  );
}
