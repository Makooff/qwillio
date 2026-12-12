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
import { formatEuro, pick } from '../../../lib/locale';
import { PLAN_MONTHLY_EUR } from '../pricing-plans';
import { TRUST_UPDATED } from '../../../config/trust';

/* SLA V2 « Papier & Signal ».
   Seul SLA du site (la copie V1 a été supprimée le 16/08/2026).
   Le tableau des engagements reste une table sémantique: e2e/marketing.spec.ts
   vérifie les columnheaders Starter, Pro, Enterprise.

   Ce tableau promettait 99,0 % dès Starter, des crédits de service dès Pro,
   un support téléphonique 24/7 et des post-mortems publics sous 24 h. Une
   instance unique sans astreinte ni monitoring externe n'en tient aucun, et
   un crédit de service dû est de l'argent réel. Seul Enterprise porte un
   engagement chiffré, parce qu'il est contractuel et négocié.

   La rétention des transcriptions se règle par CLIENT entre 30 jours et 5 ans
   (`Client.retentionDays`), jamais par palier. */

type Tri = [fr: string, en: string, nl: string];

interface Row {
  label: Tri;
  starter: Tri;
  pro: Tri;
  enterprise: Tri;
}

const RETENTION: Tri = ['Réglable, 30 j à 5 ans', 'Adjustable, 30 days to 5 years', 'Instelbaar, 30 dagen tot 5 jaar'];
const TLS: Tri = ['En transit (HTTPS, TLS)', 'In transit (HTTPS, TLS)', 'Tijdens transport (HTTPS, TLS)'];
const BEST: Tri = ['Au mieux', 'Best effort', 'Naar best vermogen'];
const EMAIL: Tri = ['E-mail', 'Email', 'E-mail'];
const NONE: Tri = ['–', '–', '–'];

const ROWS: Row[] = [
  { label: ['Disponibilité', 'Availability', 'Beschikbaarheid'], starter: BEST, pro: BEST, enterprise: ['99,5 % contractuels', '99.5 % contractual', '99,5 % contractueel'] },
  {
    label: ['Temps de réponse support (indicatif)', 'Support response time (indicative)', 'Reactietijd support (indicatief)'],
    starter: ['48 h ouvrées', '48 business hours', '48 werkuren'],
    pro: ['24 h ouvrées', '24 business hours', '24 werkuren'],
    enterprise: ['Négocié au contrat', 'Agreed by contract', 'Contractueel overeengekomen'],
  },
  {
    label: ['Canal support', 'Support channels', 'Supportkanaal'],
    starter: EMAIL,
    pro: ['E-mail prioritaire', 'Priority email', 'Prioritaire e-mail'],
    enterprise: ['E-mail + responsable dédié', 'Email + dedicated manager', 'E-mail + vaste contactpersoon'],
  },
  {
    label: ['Information en cas d’incident majeur', 'Notification on major incident', 'Melding bij een groot incident'],
    starter: EMAIL,
    pro: EMAIL,
    enterprise: ['E-mail + post-mortem écrit', 'Email + written post-mortem', 'E-mail + schriftelijke post-mortem'],
  },
  { label: ['Crédits de service', 'Service credits', 'Servicecredits'], starter: NONE, pro: NONE, enterprise: ['Prévus au contrat', 'Set out in the contract', 'Bepaald in het contract'] },
  { label: ['Rétention des transcriptions', 'Transcript retention', 'Bewaring van transcripties'], starter: RETENTION, pro: RETENTION, enterprise: RETENTION },
  { label: ['Chiffrement des données', 'Data encryption', 'Versleuteling van gegevens'], starter: TLS, pro: TLS, enterprise: TLS },
];

export default function Sla() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const t3 = (x: Tri) => tr(x[0], x[1], x[2]);
  const updated = TRUST_UPDATED.sla;
  const solo = formatEuro(PLAN_MONTHLY_EUR.solo, lang);

  useSEO({
    title: tr('Engagement de niveau de service (SLA)', 'Service Level Agreement (SLA)', 'Service level agreement (SLA)'),
    description: tr(
      "Ce à quoi Qwillio s'engage contractuellement, et ce qu'il vise sans le garantir, plan par plan.",
      'What Qwillio commits to contractually, and what it aims for without guaranteeing it, plan by plan.',
      'Waartoe Qwillio zich contractueel verbindt, en wat het nastreeft zonder het te garanderen, per abonnement.',
    ),
    canonical: 'https://qwillio.com/sla',
  });

  const titles = {
    tiers: tr('Engagements par plan', 'Commitments per plan', 'Verbintenissen per abonnement'),
    uptime: tr('Calcul de la disponibilité', 'How uptime is measured', 'Berekening van de beschikbaarheid'),
    credits: tr('Crédits de service', 'Service credits', 'Servicecredits'),
    support: tr('Temps de réponse support', 'Support response times', 'Reactietijden support'),
    incidents: tr('Gestion des incidents', 'Incident management', 'Incidentbeheer'),
  };

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'tiers', label: titles.tiers },
      { id: 'uptime', label: titles.uptime },
      { id: 'credits', label: titles.credits },
      { id: 'support', label: titles.support },
      { id: 'incidents', label: titles.incidents },
      { id: 'contact', label: 'Contact' },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  return (
    <LegalShell
      eyebrow={tr('Engagement', 'Commitment', 'Verbintenis')}
      title={tr(
        <>
          Engagement de niveau de <SerifWord>service</SerifWord>
        </>,
        <>
          Service Level <SerifWord>Agreement</SerifWord>
        </>,
        <>
          Service level <SerifWord>agreement</SerifWord>
        </>,
      )}
      lead={tr(
        "Ce document décrit le niveau de service que Qwillio vise, et ce à quoi Qwillio s'engage contractuellement. Les deux ne se confondent pas : seul le plan Enterprise porte un engagement chiffré, assorti de crédits de service définis au contrat. Sur les autres plans, le service est fourni au mieux, sans garantie de disponibilité. Nous préférons le dire ici plutôt que de promettre un pourcentage que nous ne pourrions pas tenir.",
        'This document describes the service level Qwillio aims for, and what Qwillio contractually commits to. They are not the same: only the Enterprise plan carries a numeric commitment, with service credits defined in the contract. On other plans the service is provided on a best-effort basis, with no availability guarantee. We would rather say so here than promise a percentage we could not honour.',
        'Dit document beschrijft het serviceniveau dat Qwillio nastreeft, en waartoe Qwillio zich contractueel verbindt. Die twee vallen niet samen: alleen het Enterprise-abonnement bevat een becijferde verbintenis, met servicecredits die in het contract staan. Op de andere abonnementen wordt de dienst naar best vermogen geleverd, zonder beschikbaarheidsgarantie. We zeggen dat liever hier dan een percentage te beloven dat we niet kunnen waarmaken.',
      )}
      updatedISO={updated.iso}
      updatedLabel={pick(lang, updated.label.fr, updated.label.en, updated.label.nl)}
      sections={sections}
    >
      <LegalSection id="tiers" title={titles.tiers}>
        <LegalTable
          caption={titles.tiers}
          head={[tr('Engagement', 'Commitment', 'Verbintenis'), 'Starter', 'Pro', 'Enterprise']}
          rows={ROWS.map((r) => [t3(r.label), t3(r.starter), t3(r.pro), t3(r.enterprise)])}
        />
        <p className="mt-4 text-[13px] text-q2-body">
          {tr(
            `Solo (${solo}/mois) suit les mêmes conditions que Starter. Un engagement de disponibilité chiffré se négocie avec le plan Enterprise, et figure alors au contrat.`,
            `Solo (${solo}/month) follows the same conditions as Starter. A numeric availability commitment is negotiated with the Enterprise plan and then set out in the contract.`,
            `Solo (${solo}/maand) volgt dezelfde voorwaarden als Starter. Een becijferde beschikbaarheidsverbintenis wordt onderhandeld met het Enterprise-abonnement en staat dan in het contract.`,
          )}
        </p>
      </LegalSection>

      <LegalSection id="uptime" title={titles.uptime}>
        <LegalP>
          {tr(
            "Pour un client Enterprise, la disponibilité mensuelle est mesurée sur les points d'accès publics de la plateforme (réception des appels, API client, tableau de bord), selon les modalités fixées au contrat. Sont exclus du calcul : les fenêtres de maintenance planifiée annoncées au moins 72 h à l'avance, les incidents provenant d'un fournisseur tiers en dehors du contrôle raisonnable de Qwillio (LiveKit, OpenAI, Anthropic, Twilio, Deepgram, ElevenLabs, Google, Stripe, Neon, Render), et les incidents causés par une utilisation non conforme aux conditions générales. Sur les autres plans, aucune disponibilité n'est garantie et aucun calcul n'est opposable.",
            "For an Enterprise customer, monthly uptime is measured on the platform's public endpoints (incoming calls, client API, dashboard), on the terms set out in the contract. Excluded from the calculation: scheduled maintenance windows announced at least 72 hours in advance, incidents caused by a third-party provider outside Qwillio's reasonable control (LiveKit, OpenAI, Anthropic, Twilio, Deepgram, ElevenLabs, Google, Stripe, Neon, Render), and incidents caused by usage that violates the terms of service. On other plans no availability is guaranteed and no calculation is enforceable.",
            'Voor een Enterprise-klant wordt de maandelijkse beschikbaarheid gemeten op de publieke toegangspunten van het platform (ontvangst van oproepen, klant-API, dashboard), volgens de modaliteiten in het contract. Niet meegerekend: geplande onderhoudsvensters die minstens 72 uur vooraf zijn aangekondigd, incidenten bij een externe leverancier buiten de redelijke controle van Qwillio (LiveKit, OpenAI, Anthropic, Twilio, Deepgram, ElevenLabs, Google, Stripe, Neon, Render), en incidenten veroorzaakt door gebruik dat niet strookt met de algemene voorwaarden. Op de andere abonnementen wordt geen beschikbaarheid gegarandeerd en is geen berekening tegenstelbaar.',
          )}
        </LegalP>
      </LegalSection>

      <LegalSection id="credits" title={titles.credits}>
        <LegalP className="mb-6">
          {tr(
            "Les crédits de service existent uniquement dans le cadre d'un contrat Enterprise, où leur barème et leur plafond sont négociés puis écrits noir sur blanc. Aucun crédit automatique n'est prévu sur les plans Solo, Starter et Pro, puisque aucun engagement chiffré n'y est pris. Un incident reste bien sûr traité, et une compensation commerciale reste possible au cas par cas.",
            'Service credits exist only under an Enterprise contract, where their schedule and cap are negotiated and written down. No automatic credit applies to the Solo, Starter and Pro plans, since no numeric commitment is made there. An incident is of course still handled, and a commercial gesture remains possible case by case.',
            'Servicecredits bestaan alleen in het kader van een Enterprise-contract, waarin hun schaal en plafond worden onderhandeld en zwart op wit vastgelegd. Op de abonnementen Solo, Starter en Pro is geen automatische credit voorzien, omdat daar geen becijferde verbintenis geldt. Een incident wordt uiteraard wel behandeld, en een commerciële tegemoetkoming blijft per geval mogelijk.',
          )}
        </LegalP>
      </LegalSection>

      <LegalSection id="support" title={titles.support}>
        <LegalP>
          {tr(
            "Le temps de réponse est le délai entre la réception d'un ticket écrit valide et la première réponse humaine (pas un accusé de réception automatique). Les heures ouvrées vont de 9 h à 18 h, heure de Bruxelles, du lundi au vendredi, jours fériés belges exclus. Les délais du tableau sont des objectifs indicatifs, pas des engagements contractuels, sauf mention contraire dans un contrat Enterprise.",
            'Response time is the interval between receipt of a valid written ticket and the first human response (not an automated acknowledgement). Business hours are 9 AM to 6 PM Brussels time, Monday to Friday, Belgian public holidays excluded. The times in the table are indicative targets, not contractual commitments, unless an Enterprise contract states otherwise.',
            'De reactietijd is de tijd tussen de ontvangst van een geldig schriftelijk ticket en het eerste menselijke antwoord (geen automatische ontvangstbevestiging). De werkuren lopen van 9 tot 18 uur Brusselse tijd, van maandag tot vrijdag, Belgische feestdagen niet inbegrepen. De termijnen in de tabel zijn indicatieve doelen, geen contractuele verbintenissen, tenzij een Enterprise-contract anders bepaalt.',
          )}
        </LegalP>
      </LegalSection>

      <LegalSection id="incidents" title={titles.incidents}>
        <LegalP>
          {tr(
            "Chaque incident est classé en trois niveaux : critique (interruption totale du service voix), majeur (fonction essentielle indisponible), mineur (fonction non critique dégradée). Les incidents critiques et majeurs sont communiqués par e-mail aux clients concernés, dès que la cause est comprise. Un rapport écrit est fourni aux clients Enterprise, dans le délai prévu à leur contrat.",
            'Each incident is classified in three levels: critical (total voice service outage), major (essential function unavailable), minor (non-critical function degraded). Critical and major incidents are communicated by email to affected customers as soon as the cause is understood. A written report is provided to Enterprise customers, within the delay set out in their contract.',
            'Elk incident wordt in drie niveaus ingedeeld: kritiek (volledige onderbreking van de spraakdienst), groot (essentiële functie onbeschikbaar), klein (niet-kritieke functie verminderd). Kritieke en grote incidenten worden per e-mail aan de betrokken klanten gemeld zodra de oorzaak begrepen is. Enterprise-klanten krijgen een schriftelijk verslag binnen de termijn van hun contract.',
          )}
        </LegalP>
      </LegalSection>

      <LegalSection id="contact" title="Contact" last>
        <LegalP>
          {tr(
            "Pour signaler un incident ou discuter d'un engagement de service Enterprise : ",
            'To report an incident or discuss an Enterprise service commitment: ',
            'Om een incident te melden of een Enterprise-serviceverbintenis te bespreken: ',
          )}
          <a href="mailto:support@qwillio.com" className={LEGAL_LINK}>
            support@qwillio.com
          </a>
          .
        </LegalP>
      </LegalSection>
    </LegalShell>
  );
}
