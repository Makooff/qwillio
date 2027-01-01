import { useState } from 'react';
import type { ReactNode } from 'react';
import { Check, ChevronDown, ArrowRight, X } from '../../components/icons';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, H2, Lead } from '../../components/v2/Primitives';
import { PillLink, PillButton } from '../../components/v2/Button';
import MeetingLink from '../../components/v2/booking/MeetingLink';
import RevealV2 from '../../components/v2/RevealV2';
import CardV2 from '../../components/v2/CardV2';
import FaqAccordion from '../../components/v2/FaqAccordion';

/* Pricing V2 « Papier & Signal », voir DA/v2-direction.md.
   Copie FR/EN, tarifs et calcul ROI portés de la V1 (pages/Pricing.tsx). */

/* Le coût d'un mi-temps chargé en Belgique, en euros par mois: brut, charges,
   chèques repas, remplacement des absences, turnover, pour 20 h par semaine.
   C'est LE chiffre de comparaison du site, et il ne doit exister qu'ici: la page
   en affichait deux différents à cinq écrans d'intervalle. */
export const HUMAN_PART_TIME_MONTHLY = 2300;

/* Les tarifs mensuels affichés, exportés parce que la page Partenaires calcule
   ses commissions dessus. Elle en gardait sa propre copie, et cette copie avait
   dérivé (149 € et 470 €): elle promettait donc une commission qui n'aurait
   jamais été versée. */
/* Les prix vivent dans `pricing-plans`: ce sont des données, et les garder ici
   rendait impossible de les vérifier sans monter la page, donc GSAP et un DOM.
   Ré-exportés parce que la page Partenaires les lit depuis ce module. */
export { PLAN_MONTHLY_EUR, PLAN_MINUTES, PLAN_OVERAGE_EUR, effectivePerMinute } from './pricing-plans';
import { PLAN_MONTHLY_EUR, PLAN_MINUTES, PLAN_OVERAGE_EUR, SETUP_SERVICE_PRICE_EUR, effectivePerMinute, formatMinutes } from './pricing-plans';

const minFr = (n: number) => formatMinutes(n, 'fr');
const minEn = (n: number) => formatMinutes(n, 'en');
import { annualTotalEur, annualMonthlyEquivalentEur } from '../../lib/pricing';
import { formatEuro, formatNumber, pick } from '../../lib/locale';

interface Tier {
  id: string;
  name: string;
  badge?: string;
  /* Étiquette de positionnement, portée de la bannière Solo de la V1 */
  flag?: string;
  note?: string;
  monthly: number;
  minutes: number;
  overage: number;
  description: string;
  features: string[];
  cta: string;
  popular: boolean;
}

interface CompareGroup {
  label: string;
  rows: string[][];
}

export default function Pricing() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const [billing, setBilling] = useState<'monthly' | 'annual'>('monthly');

  /* Le mensuel ÉQUIVALENT en annuel se dérive du total réellement prélevé, il
     ne se recalcule pas: « arrondir le mensuel remisé puis multiplier par
     douze » et « remiser le total puis arrondir » ne tombent pas au même
     endroit, et Solo était annoncé 948 € pour un prélèvement de 950 €. */
  const priceFor = (monthlyPrice: number): number =>
    billing === 'annual' ? annualMonthlyEquivalentEur(monthlyPrice) : monthlyPrice;
  const perLabel = tr('mois', 'month', 'maand');

  /**
   * Le prix RÉELLEMENT payé par minute incluse.
   *
   * La page n'affichait que le prix d'abonnement, or c'est le seul chiffre
   * qu'on ne peut pas comparer: une offre à 29 € qui contient 50 minutes coûte
   * 0,58 € la minute, presque le double d'un abonnement à 99 € qui en contient
   * 250. Un prospect qui aligne deux grilles prend la moins chère à l'affichage
   * et se trompe, et c'est nous qui perdons la comparaison sans qu'elle ait eu
   * lieu.
   *
   * Calculé, jamais écrit en dur, et dérivé de `priceFor`: il suit donc le
   * sélecteur mensuel/annuel, alors qu'une valeur recopiée annoncerait le tarif
   * mensuel sur la vue annuelle.
   */
  const perMinute = (t: { monthly: number; minutes: number }): string =>
    `${effectivePerMinute(priceFor(t.monthly), t.minutes).toFixed(2).replace('.', ',')} €`;

  useSEO({
    title: tr('Tarifs de la réceptionniste IA, dès 99 € par mois · Qwillio', 'AI receptionist pricing, from €99 a month · Qwillio', 'Tarieven AI-receptionist, vanaf € 99 per maand · Qwillio'),
    description: tr('Tarifs par minute, simples et transparents. Facturation à la minute, minutes incluses par plan. 7 jours d\'essai gratuit, sans engagement en mensuel. Économisez 20 % en annuel (engagement 12 mois).', 'Simple transparent per-minute pricing. Billed by the minute, minutes included per plan. 7-day free trial, no commitment on monthly. Save 20% on annual billing (12-month commitment).', 'Eenvoudige en transparante tarieven per minuut. Facturatie per minuut, met inbegrepen minuten per formule. 7 dagen gratis proberen, zonder verbintenis bij maandelijkse betaling. Bespaar 20 % met jaarlijkse betaling (verbintenis van 12 maanden).'),
    canonical: 'https://qwillio.com/pricing',
  });

  const tiers: Tier[] = [
    {
      id: 'solo',
      name: 'Solo',
      flag: tr('Nouveau : Belgique & France', 'New: Belgium & France', 'Nieuw: België en Frankrijk'),
      note: tr('PME, artisans, professions libérales (conforme RGPD).', 'Small businesses, tradespeople, liberal professions (GDPR compliant).', "Kmo's, vakmensen en vrije beroepen (AVG-conform)."),
      monthly: PLAN_MONTHLY_EUR.solo,
      minutes: PLAN_MINUTES.solo,
      overage: PLAN_OVERAGE_EUR.solo,
      description: tr('Pour un indépendant', 'For a solo operator', 'Voor een zelfstandige'),
      /* Solo est bilingue comme les autres: la langue est un réglage du
         client (`agentLanguage`), pas une capacité vendue par palier, et le
         portail l'annonce déjà ainsi. La transcription et le sentiment
         rejoignent la liste pour la même raison. */
      features: tr(
        [`${minFr(PLAN_MINUTES.solo)} minutes incluses par mois`, 'IA 24/7 en français, néerlandais ou anglais (une langue par ligne)', 'Prise de RDV + agenda', 'Page de réservation en ligne', 'Rappel auto la veille du RDV', 'Transfert des urgences', 'Transcription + sentiment', 'Bouclier anti-spam inclus', 'Conforme RGPD, données en Europe', 'Support email'],
        [`${minEn(PLAN_MINUTES.solo)} minutes included per month`, '24/7 AI in French, Dutch or English (one language per line)', 'Booking + calendar sync', 'Online booking page', 'Automatic day-before reminder', 'Urgency transfer', 'Transcript + sentiment', 'Spam shield included', 'GDPR compliant, data in Europe', 'Email support'],
        [`${formatNumber(PLAN_MINUTES.solo, 'nl')} minuten inbegrepen per maand`, 'AI 24/7 in het Nederlands, Frans of Engels (één taal per lijn)', 'Afspraken + agenda', 'Online boekingspagina', 'Automatische herinnering de dag voor de afspraak', 'Dringende oproepen doorverbinden', 'Transcriptie + sentiment', 'Spamfilter inbegrepen', 'AVG-conform, gegevens in Europa', 'Support per e-mail'],
      ),
      cta: tr('Commencer', 'Start', 'Starten'),
      popular: false,
    },
    {
      id: 'starter',
      name: 'Starter',
      monthly: PLAN_MONTHLY_EUR.starter,
      minutes: PLAN_MINUTES.starter,
      overage: PLAN_OVERAGE_EUR.starter,
      description: tr('Pour commencer', 'To get started', 'Om te starten'),
      features: tr(
[`${minFr(PLAN_MINUTES.starter)} minutes incluses par mois`, 'IA 24/7 en français, néerlandais ou anglais (une langue par ligne)', 'Prise de RDV + agenda', 'Rappel auto la veille du RDV', 'Transfert des urgences', 'Transcription + sentiment', 'Bouclier anti-spam inclus', 'Page de réservation en ligne', 'Capture de leads', 'Chat écrit sur votre site et par SMS', 'Support email'],
[`${minEn(PLAN_MINUTES.starter)} minutes included per month`, '24/7 AI in French, Dutch or English (one language per line)', 'Booking + calendar sync', 'Automatic day-before reminder', 'Urgency transfer', 'Transcript + sentiment', 'Spam shield included', 'Online booking page', 'Lead capture', 'Written chat on your website and by SMS', 'Email support'],
[`${formatNumber(PLAN_MINUTES.starter, 'nl')} minuten inbegrepen per maand`, 'AI 24/7 in het Nederlands, Frans of Engels (één taal per lijn)', 'Afspraken + agenda', 'Automatische herinnering de dag voor de afspraak', 'Dringende oproepen doorverbinden', 'Transcriptie + sentiment', 'Spamfilter inbegrepen', 'Online boekingspagina', 'Leads vastleggen', 'Schriftelijke chat op uw website en per sms', 'Support per e-mail'],
),
      cta: tr('Commencer', 'Start', 'Starten'),
      popular: false,
    },
    {
      id: 'pro',
      name: 'Pro',
      /* Pas de badge « populaire » : nous n'avons pas de mesure publique qui
         le justifie. Le positionnement est porté par les fonctions réelles
         (CRM natif, analytiques avancées), pas par une étiquette de tri. */
      monthly: PLAN_MONTHLY_EUR.pro,
      minutes: PLAN_MINUTES.pro,
      overage: PLAN_OVERAGE_EUR.pro,
      description: tr('Pour grandir', 'To grow', 'Om te groeien'),
      features: tr(
[`${minFr(PLAN_MINUTES.pro)} minutes incluses par mois`, 'Tout Starter inclus', 'Chat boosté : photos, dictée et propositions', 'Rappel de retour, créneau libéré, relance après appel', 'Bilan du mois', 'Analytiques avancées', 'Score de lead + rapport hebdomadaire par email', 'Sync HubSpot + webhook vers vos outils (Zapier, Make, n8n)', 'Support prioritaire'],
[`${minEn(PLAN_MINUTES.pro)} minutes included per month`, 'Everything in Starter', 'Boosted chat: photos, dictation and suggestions', 'Return reminders, freed slots, follow-up after a call', 'Monthly report', 'Advanced analytics', 'Lead score + weekly email report', 'HubSpot sync + outbound webhook (Zapier, Make, n8n)', 'Priority support'],
[`${formatNumber(PLAN_MINUTES.pro, 'nl')} minuten inbegrepen per maand`, 'Alles van Starter', 'Geboost chat: foto’s, dicteren en voorstellen', 'Terugkomherinnering, vrijgekomen plaats, opvolging na een oproep', 'Maandrapport', 'Uitgebreide analyses', 'Leadscore + wekelijks rapport per e-mail', 'HubSpot-sync + webhook naar uw tools (Zapier, Make, n8n)', 'Prioritaire support'],
),
      cta: tr('Choisir Pro', 'Choose Pro', 'Kies Pro'),
      popular: true,
    },
    {
      id: 'enterprise',
      name: 'Enterprise',
      monthly: PLAN_MONTHLY_EUR.enterprise,
      minutes: PLAN_MINUTES.enterprise,
      overage: PLAN_OVERAGE_EUR.enterprise,
      description: tr('Pour plusieurs lignes et un gros volume', 'For several lines and high volume', 'Voor meerdere lijnen en groot volume'),
      features: tr(
[`${minFr(PLAN_MINUTES.enterprise)} minutes incluses par mois`, 'Tout Pro inclus', 'Sur devis : plusieurs lignes, réglages par ligne (accueil, instructions, transfert)', 'Responsable dédié', 'SLA 99,5 % contractuel', 'API & webhooks'],
[`${minEn(PLAN_MINUTES.enterprise)} minutes included per month`, 'Everything in Pro', 'On quote: several lines, per-line settings (greeting, instructions, transfer)', 'Dedicated manager', '99.5% contractual SLA', 'API & webhooks'],
[`${formatNumber(PLAN_MINUTES.enterprise, 'nl')} minuten inbegrepen per maand`, 'Alles van Pro', 'Op offerte: meerdere lijnen, instellingen per lijn (onthaal, instructies, doorverbinden)', 'Vaste contactpersoon', 'Contractuele SLA van 99,5 %', 'API en webhooks'],
),
      cta: tr('Contacter', 'Contact us', 'Contact opnemen'),
      popular: false,
    },
  ];

  const pro = tiers.find((t) => t.popular) as Tier;
  const secondary = tiers.filter((t) => !t.popular);

  const faqs = tr(
[
        { q: 'Y a-t-il un engagement ?', a: 'En mensuel, non. Annulez en un clic depuis votre dashboard, à tout moment. En annuel, vous vous engagez sur 12 mois en échange d\'une remise de 20 %. Les 7 jours d’essai restent offerts dans les deux cas.' },
        { q: 'Comment fonctionne la remise de 20 % en annuel ?', a: 'Choisissez la facturation annuelle sur la page tarifs. Vous économisez 20 % sur le prix mensuel, prélevé en une fois à l\'inscription. Le calcul est simple : le montant annuel affiché correspond à 12 × (prix mensuel × 0,80).' },
        { q: 'Comment fonctionne la facturation à la minute ?', a: 'Chaque plan inclut un volume de minutes par mois. Au-delà, les minutes supplémentaires sont facturées au tarif de dépassement de votre plan (par exemple 0,25 €/min en Starter). Seuls les appels réels comptent : le spam bloqué n\'est jamais facturé. Vous recevez une alerte à 80, 95 et 100 % de votre quota.' },
        { q: 'Puis-je changer de plan ?', a: 'Oui, à tout moment. Les changements sont au prorata sur votre prochaine facture.' },
        { q: 'Combien de temps prend la mise en route ?', a: 'Après confirmation du compte et de l’abonnement, configurez vos informations et vos connexions. La mise en service dépend de la disponibilité du numéro, du renvoi opérateur et du test de ligne.' },
        { q: 'Quels moyens de paiement acceptez-vous ?', a: 'Carte bancaire (Visa, Mastercard, Amex), SEPA, virement pour les comptes Enterprise et annuels.' },
      ],
[
        { q: 'Is there a commitment?', a: 'On monthly billing, none: cancel anytime from your dashboard. On annual, you commit for 12 months in exchange for a 20% discount. The 7-day trial applies either way.' },
        { q: 'How does the 20% annual discount work?', a: 'Pick annual billing on the pricing page. You save 20% on the monthly price, charged upfront at signup. The math is simple: the annual amount shown equals 12 × (monthly price × 0.80).' },
        { q: 'How does per-minute billing work?', a: 'Each plan includes a monthly minute allowance. Beyond that, extra minutes are billed at your plan\'s overage rate (for example €0.25/min on Starter). Only real calls count: blocked spam is never billed. You get an alert at 80%, 95% and 100% of your quota.' },
        { q: 'Can I change my plan?', a: 'Yes, anytime. Changes are prorated on your next invoice.' },
        { q: 'How long does setup take?', a: 'After account and subscription confirmation, configure your information and connections. Activation depends on number availability, carrier forwarding and line testing.' },
        { q: 'What payment methods do you accept?', a: 'Credit card (Visa, Mastercard, Amex), SEPA, wire transfer for Enterprise and annual accounts.' },
      ],
[
        { q: 'Is er een verbintenis?', a: 'Bij maandelijkse betaling niet. U zegt op met één klik vanuit uw dashboard, wanneer u wilt. Bij jaarlijkse betaling verbindt u zich voor 12 maanden, in ruil voor 20 % korting. De 7 proefdagen blijven in beide gevallen gratis.' },
        { q: 'Hoe werkt de korting van 20 % bij jaarlijkse betaling?', a: 'Kies jaarlijkse facturatie op de tarievenpagina. U bespaart 20 % op de maandprijs, in één keer afgeschreven bij de inschrijving. De berekening is eenvoudig: het getoonde jaarbedrag is 12 × (maandprijs × 0,80).' },
        { q: 'Hoe werkt de facturatie per minuut?', a: `Elke formule bevat een aantal minuten per maand. Daarboven worden extra minuten aangerekend aan het meerverbruikstarief van uw formule (bijvoorbeeld ${formatEuro(PLAN_OVERAGE_EUR.starter, 'nl', 2)}/min bij Starter). Alleen echte oproepen tellen: geblokkeerde spam wordt nooit gefactureerd. U krijgt een melding bij 80, 95 en 100 % van uw quotum.` },
        { q: 'Kan ik van formule veranderen?', a: 'Ja, op elk moment. Wijzigingen worden pro rata verrekend op uw volgende factuur.' },
        { q: 'Hoelang duurt het opstarten?', a: 'Na bevestiging van uw account en abonnement stelt u uw gegevens en koppelingen in. De ingebruikname hangt af van de beschikbaarheid van het nummer, het doorschakelen bij uw operator en de test van de lijn.' },
        { q: 'Welke betaalmiddelen aanvaardt u?', a: 'Bankkaart (Visa, Mastercard, Amex), SEPA, en overschrijving voor Enterprise- en jaaraccounts.' },
      ],
);

  /* Base de comparaison V1: un mi-temps humain chargé en Belgique face au tier
     Starter, le sélecteur annuel étant honoré par priceFor().
     UN SEUL chiffre pour toute la page: l'entête annonçait 1 200 € pendant que
     ce bloc en annonçait 2 300, et un prospect qui fait défiler voit les deux. */
  const humanMonthly = HUMAN_PART_TIME_MONTHLY;
  const qwillioMonthlyEur = priceFor(PLAN_MONTHLY_EUR.starter);
  const monthlySavings = humanMonthly - qwillioMonthlyEur;
  const yearlySavings = monthlySavings * 12;
  const fmt = (n: number) => n.toLocaleString('fr-FR');

  const humanRow = tr(`Un mi-temps humain en Belgique : environ ${fmt(humanMonthly)} € tout compris (brut, charges, chèques repas, backup absences, turnover), pour 20 h par semaine, dans une seule langue.`, `A part-time human in Belgium: roughly ${fmt(humanMonthly)} EUR loaded per month (gross, social charges, meal vouchers, absence backup, turnover), for 20 hours a week, in a single language.`, `Een halftijdse medewerker in België: ongeveer ${formatEuro(humanMonthly, 'nl')} per maand alles inbegrepen (bruto, lasten, maaltijdcheques, vervanging bij afwezigheid, verloop), voor 20 uur per week, in één taal.`);

  const qwillioRow = tr(`Qwillio Starter : ${fmt(qwillioMonthlyEur)} € par mois, ${minFr(PLAN_MINUTES.starter)} minutes incluses, facturation à la minute au-delà, en français, néerlandais ou anglais selon la langue de votre ligne, 24 heures sur 24, 365 jours par an, sans turnover.`, `Qwillio Starter: ${fmt(qwillioMonthlyEur)} EUR a month, ${minEn(PLAN_MINUTES.starter)} included minutes, billed by the minute beyond that, in French, Dutch or English depending on your line's language, 24 hours a day, 365 days a year, no turnover.`, `Qwillio Starter: ${formatEuro(qwillioMonthlyEur, 'nl')} per maand, ${formatNumber(PLAN_MINUTES.starter, 'nl')} minuten inbegrepen, daarboven per minuut gefactureerd, in het Nederlands, Frans of Engels volgens de taal van uw lijn, 24 uur op 24, 365 dagen per jaar, zonder verloop.`);

  /* Mêmes lignes que la V1, regroupées pour permettre le repli par groupe.
     La ligne prix reste dérivée de priceFor() pour suivre le sélecteur. */
  const compareGroups: CompareGroup[] = tr(
[
        {
          label: 'Volumes et tarifs',
          rows: [
            ['Minutes incluses', ...tiers.map((t) => minFr(t.minutes))],
            [`Prix / ${perLabel}`, ...tiers.map((t) => `${priceFor(t.monthly).toLocaleString('fr-FR')} €`)],
            /* Le chiffre qui rend la grille comparable. Placé JUSTE sous le
               prix: séparés, le lecteur compare l'abonnement et s'arrête là. */
            ['Prix effectif / minute', ...tiers.map(perMinute)],
            /* Derive de `t.overage`, qui vient de `PLAN_OVERAGE_EUR`. Les quatre
               montants etaient ecrits a la main ici: le prochain ajustement
               tarifaire aurait change le module et laisse la page annoncer les
               anciens. C'est le defaut que ce fichier reproche deja a la page
               Partenaires, qui gardait sa propre copie des prix. */
            ['Dépassement / minute', ...tiers.map((t) => `${t.overage.toFixed(2).replace('.', ',')} €`)],
          ],
        },
        {
          label: 'Capacités',
          rows: [
            /* Deux lignes disaient l'inverse du produit, et le client le
               découvrait à sa PREMIÈRE connexion, puisque le portail annonce
               le socle réel: Solo est bilingue, et la transcription avec
               l'analyse de sentiment est incluse partout (elle alimente aussi
               le scoring de lead, la couper en Solo dégraderait le socle).
               Elles sont corrigées ici plutôt que bridées là-bas: une
               restriction artificielle coûte plus qu'elle ne rapporte.
               Les trois lignes qui restent réservées, elles, sont désormais
               APPLIQUÉES par le serveur (`plan.middleware.ts`). */
            ['IA 24/7 en français, néerlandais ou anglais', '✓', '✓', '✓', '✓'],
            ['Prise de RDV + agenda', '✓', '✓', '✓', '✓'],
            /* Le rappel de la veille et la relance d'absence existaient
               depuis des mois, réservées à Pro par un tableau écrit en dur
               dans le service d'envoi — donc vendues nulle part, ici pas
               plus qu'au portail. Ouvertes à tous le 29/09/2026: elles
               s'annoncent maintenant là où on les achète. */
            ['Rappel automatique la veille', '✓', '✓', '✓', '✓'],
            ['Relance après un RDV manqué', '✓', '✓', '✓', '✓'],
            ['Demande d’avis Google après la visite', '✓', '✓', '✓', '✓'],
            ['Transfert des urgences', '✓', '✓', '✓', '✓'],
            ['Bouclier anti-spam', '✓', '✓', '✓', '✓'],
            ['Transcription + sentiment', '✓', '✓', '✓', '✓'],
            ['Score de lead + rapport hebdomadaire', '✓', '✓', '✓', '✓'],
            ['Page de réservation en ligne', '✓', '✓', '✓', '✓'],
            ['Chat écrit (site + SMS)', '·', '✓', '✓', '✓'],
            ['Chat boosté (photos, dictée, propositions)', '·', '·', '✓', '✓'],
            ['Rappel de retour, créneau libéré, relance', '·', '·', '✓', '✓'],
            ['Bilan du mois', '·', '·', '✓', '✓'],
            ['Analytiques avancées', '·', '·', '✓', '✓'],
            ['Sync HubSpot + webhook (Zapier/Make/n8n)', '·', '·', '✓', '✓'],
            ['Réglages par ligne (accueil, instructions, transfert)', '·', '·', '·', '✓'],
            ['API & webhooks', '·', '·', '·', '✓'],
          ],
        },
        {
          label: 'Engagements et support',
          rows: [
            /* Un engagement de disponibilité chiffré n'existe qu'en
               Enterprise, et il est contractuel. Voir la page SLA, qui dit la
               même chose: promettre un pourcentage sur les autres paliers
               reviendrait à devoir des crédits de service qu'une instance
               unique sans astreinte ne peut pas honorer. */
            ['SLA contractuel 99,5 %', '·', '·', '·', '✓'],
            ['Responsable dédié', '·', '·', '·', '✓'],
            ['Support', 'Email', 'Email', 'Prioritaire', 'Dédié'],
          ],
        },
      ],
[
        {
          label: 'Volume and pricing',
          rows: [
            ['Minutes included', ...tiers.map((t) => minEn(t.minutes))],
            [`Price / ${perLabel}`, ...tiers.map((t) => `€${priceFor(t.monthly).toLocaleString('en-US')}`)],
            ['Effective price / minute', ...tiers.map((t) => `€${effectivePerMinute(priceFor(t.monthly), t.minutes).toFixed(2)}`)],
            ['Overage per minute', ...tiers.map((tier) => `€${tier.overage.toFixed(2)}`)],
          ],
        },
        {
          label: 'Capabilities',
          rows: [
            ['24/7 AI in French, Dutch or English', '✓', '✓', '✓', '✓'],
            ['Booking + calendar', '✓', '✓', '✓', '✓'],
            ['Automatic day-before reminder', '✓', '✓', '✓', '✓'],
            ['No-show follow-up', '✓', '✓', '✓', '✓'],
            ['Google review request after the visit', '✓', '✓', '✓', '✓'],
            ['Urgency transfer', '✓', '✓', '✓', '✓'],
            ['Spam shield', '✓', '✓', '✓', '✓'],
            ['Transcript + sentiment', '✓', '✓', '✓', '✓'],
            ['Lead score + weekly report', '✓', '✓', '✓', '✓'],
            ['Online booking page', '✓', '✓', '✓', '✓'],
            ['Written chat (website + SMS)', '·', '✓', '✓', '✓'],
            ['Boosted chat (photos, dictation, suggestions)', '·', '·', '✓', '✓'],
            ['Return reminders, freed slots, follow-up', '·', '·', '✓', '✓'],
            ['Monthly report', '·', '·', '✓', '✓'],
            ['Advanced analytics', '·', '·', '✓', '✓'],
            ['HubSpot sync + webhook (Zapier/Make/n8n)', '·', '·', '✓', '✓'],
            ['Per-line settings (greeting, instructions, transfer)', '·', '·', '·', '✓'],
            ['API & webhooks', '·', '·', '·', '✓'],
          ],
        },
        {
          label: 'Commitments and support',
          rows: [
            ['Contractual 99.5% uptime SLA', '·', '·', '·', '✓'],
            ['Dedicated manager', '·', '·', '·', '✓'],
            ['Support', 'Email', 'Email', 'Priority', 'Dedicated'],
          ],
        },
      ],
[
        {
          label: 'Volumes en tarieven',
          rows: [
            ['Inbegrepen minuten', ...tiers.map((t) => formatNumber(t.minutes, 'nl'))],
            [`Prijs / ${perLabel}`, ...tiers.map((t) => formatEuro(priceFor(t.monthly), 'nl'))],
            ['Effectieve prijs / minuut', ...tiers.map((t) => formatEuro(effectivePerMinute(priceFor(t.monthly), t.minutes), 'nl', 2))],
            ['Meerverbruik / minuut', ...tiers.map((t) => formatEuro(t.overage, 'nl', 2))],
          ],
        },
        {
          label: 'Mogelijkheden',
          rows: [
            ['AI 24/7 in het Nederlands, Frans of Engels', '✓', '✓', '✓', '✓'],
            ['Afspraken + agenda', '✓', '✓', '✓', '✓'],
            ['Automatische herinnering de dag voordien', '✓', '✓', '✓', '✓'],
            ['Opvolging na een gemiste afspraak', '✓', '✓', '✓', '✓'],
            ['Vraag om een Google-review na het bezoek', '✓', '✓', '✓', '✓'],
            ['Dringende oproepen doorverbinden', '✓', '✓', '✓', '✓'],
            ['Spamfilter', '✓', '✓', '✓', '✓'],
            ['Transcriptie + sentiment', '✓', '✓', '✓', '✓'],
            ['Leadscore + wekelijks rapport', '✓', '✓', '✓', '✓'],
            ['Online boekingspagina', '✓', '✓', '✓', '✓'],
            ['Schriftelijke chat (website + sms)', '·', '✓', '✓', '✓'],
            ['Geboost chat (foto’s, dicteren, voorstellen)', '·', '·', '✓', '✓'],
            ['Terugkomherinnering, vrijgekomen plaats, opvolging', '·', '·', '✓', '✓'],
            ['Maandrapport', '·', '·', '✓', '✓'],
            ['Uitgebreide analyses', '·', '·', '✓', '✓'],
            ['HubSpot-sync + webhook (Zapier/Make/n8n)', '·', '·', '✓', '✓'],
            ['Instellingen per lijn (onthaal, instructies, doorverbinden)', '·', '·', '·', '✓'],
            ['API en webhooks', '·', '·', '·', '✓'],
          ],
        },
        {
          label: 'Verbintenissen en support',
          rows: [
            ['Contractuele SLA van 99,5 %', '·', '·', '·', '✓'],
            ['Vaste contactpersoon', '·', '·', '·', '✓'],
            ['Support', 'E-mail', 'E-mail', 'Prioritair', 'Toegewijd'],
          ],
        },
      ],
);

  const yes = (
    <span className="inline-flex items-center gap-1.5 text-q2-ink font-medium">
      <Check size={14} className="text-q2-indigo" aria-hidden="true" />
      {tr('Oui', 'Yes', 'Ja')}
    </span>
  );
  const no = (
    <span className="inline-flex items-center gap-1.5 text-q2-body">
      <X size={14} aria-hidden="true" />
      {tr('Non', 'No', 'Nee')}
    </span>
  );

  const vsRows: { label: string; qwillio: ReactNode; rosie: ReactNode; smith: ReactNode; yelda: ReactNode }[] = [
    {
      label: tr('Frais de setup', 'Setup fees', 'Opstartkosten'),
      qwillio: tr('Aucun', 'None', 'Geen'),
      rosie: tr('Aucun', 'None', 'Geen'),
      smith: tr('Aucun', 'None', 'Geen'),
      yelda: tr('Devis selon projet', 'Quote for project scope', 'Offerte volgens project'),
    },
    {
      label: tr('Temps de mise en route', 'Time to first call', 'Tijd tot de eerste oproep'),
      qwillio: tr('Après configuration et test de ligne', 'After configuration and line testing', 'Na configuratie en test van de lijn'),
            rosie: tr('À confirmer selon offre', 'Confirm for the selected service', 'Te bevestigen volgens aanbod'),
            smith: tr('À confirmer selon offre', 'Confirm for the selected service', 'Te bevestigen volgens aanbod'),
            yelda: tr('Selon périmètre du projet', 'According to project scope', 'Volgens de omvang van het project'),
    },
    {
      label: tr('Conformité RGPD', 'GDPR compliant', 'AVG-conform'),
      qwillio: yes,
      rosie: no,
      smith: no,
      yelda: yes,
    },
    {
      label: tr('7 jours d’essai', '7-day free trial', '7 dagen proberen'),
      qwillio: yes,
      rosie: no,
      smith: tr('Cas par cas', 'Case by case', 'Geval per geval'),
      yelda: no,
    },
  ];

  const trialLine = tr('7 jours d\'essai, sans frais d\'installation', '7-day trial, no setup fee', '7 dagen proberen, zonder installatiekosten');

  const overageLine = (t: Tier) =>
    tr(`Dépassement\u00a0: ${t.overage.toFixed(2).replace('.', ',')}\u00a0€/min au-delà des ${minFr(t.minutes)} minutes incluses`, `Overage: €${t.overage.toFixed(2)}/min beyond ${minEn(t.minutes)} included minutes`, `Meerverbruik: ${formatEuro(t.overage, 'nl', 2)}/min boven de ${formatNumber(t.minutes, 'nl')} inbegrepen minuten`);

  /* Sur la carte AUSSI, et pas seulement dans le tableau comparatif: la
     majorité des visiteurs choisit devant les cartes et ne déroule jamais le
     tableau. Le chiffre qui rend la grille comparable doit être là où la
     décision se prend. */
  const perMinuteLine = (t: Tier) =>
    tr(`Soit ${perMinute(t)}\u00a0la minute incluse`, `That is €${effectivePerMinute(priceFor(t.monthly), t.minutes).toFixed(2)} per included minute`, `Dat is ${formatEuro(effectivePerMinute(priceFor(t.monthly), t.minutes), 'nl', 2)} per inbegrepen minuut`);

  /* Le montant que Stripe prélève réellement, pas douze fois l'équivalent
     mensuel affiché au-dessus. C'est la ligne qui engage. */
  const annualLine = (monthlyPrice: number) =>
    tr(`Facturé ${annualTotalEur(monthlyPrice).toLocaleString('fr-FR')} €/an`, `Billed ${annualTotalEur(monthlyPrice).toLocaleString('fr-FR')} €/yr`, `${formatEuro(annualTotalEur(monthlyPrice), 'nl')} per jaar gefactureerd`);

  return (
    <PublicShell>
      {/* HERO */}
      <Section aria-labelledby="pricing-heading" className="!pt-16 md:!pt-24 !pb-12 md:!pb-16">
        <Container className="grid lg:grid-cols-[1.5fr_1fr] gap-12 lg:gap-20 items-end">
          <RevealV2>
            <div>
              <Eyebrow tone="indigo" className="mb-6">
                {tr('Tarifs', 'Pricing', 'Tarieven')}
              </Eyebrow>
              <Display className="mb-0">
                <span id="pricing-heading">
                  {tr(
                    <>
                      Un prix. Tout compris.
                    </>
                  ,
                    <>
                      One price. Everything included.
                    </>
                  ,
<>
                      Eén prijs. Alles inbegrepen.
                    </>,
)}
                </span>
              </Display>
            </div>
          </RevealV2>

          <RevealV2 index={2}>
            <Lead className="max-w-[400px] q2-body-text">
              {tr(`Choisissez votre forfait selon votre volume d’appels et les fonctions dont vous avez besoin. À partir de ${PLAN_MONTHLY_EUR.solo} € par mois, avec ${PLAN_MINUTES.solo} minutes incluses.`, `Choose a plan based on your call volume and the features you need. From €${PLAN_MONTHLY_EUR.solo} per month, with ${PLAN_MINUTES.solo} minutes included.`, `Kies uw formule volgens uw aantal oproepen en de functies die u nodig hebt. Vanaf ${formatEuro(PLAN_MONTHLY_EUR.solo, 'nl')} per maand, met ${formatNumber(PLAN_MINUTES.solo, 'nl')} minuten inbegrepen.`)}
            </Lead>
            <p className="text-q2-body text-[13px] leading-relaxed max-w-[400px] mt-4 q2-body-text">
              {tr('7 jours d’essai sur tous les plans. Carte requise, rien n’est débité avant la fin de la période d’essai. Annulez en un clic.', '7-day trial on every plan. Card required, nothing charged until it ends. Cancel anytime.', '7 dagen proberen op elke formule. Kaart vereist, er wordt niets afgeschreven voor het einde. Opzeggen met één klik.')}
            </p>
          </RevealV2>
        </Container>
      </Section>

      {/* TARIFS: Pro en carte mauve, les trois autres en cartes grises */}
      <Section aria-label={tr('Plans tarifaires', 'Pricing plans', 'Formules')} className="relative !pt-0">
        <Container>
          {/* Le sélecteur est fréquent: il ne s'anime pas (DA motion) */}
          <div
            role="group"
            aria-label={tr('Fréquence de facturation', 'Billing frequency', 'Facturatiefrequentie')}
            className="inline-flex items-center gap-1 p-1 rounded-full border border-q2-plate bg-q2-band mb-12"
          >
            <PillButton
              variant="ghost"
              onClick={() => setBilling('monthly')}
              aria-pressed={billing === 'monthly'}
              className={`!min-h-0 !px-5 !py-2 !text-[13px] !transition-none ${
                billing === 'monthly' ? '!bg-q2-ink !text-q2-canvas' : '!text-q2-body hover:!bg-q2-plate'
              }`}
            >
              {tr('Mensuel', 'Monthly', 'Maandelijks')}
            </PillButton>
            <PillButton
              variant="ghost"
              onClick={() => setBilling('annual')}
              aria-pressed={billing === 'annual'}
              className={`!min-h-0 !px-5 !py-2 !text-[13px] !transition-none ${
                billing === 'annual' ? '!bg-q2-ink !text-q2-canvas' : '!text-q2-body hover:!bg-q2-plate'
              }`}
            >
              {tr('Annuel', 'Annual', 'Jaarlijks')}
              <span
                className={`text-[11px] font-medium px-1.5 py-0.5 rounded-full ${
                  billing === 'annual' ? 'bg-q2-canvas/15 text-q2-canvas' : 'bg-q2-plate text-q2-graphite'
                }`}
              >
                −20&nbsp;%
              </span>
            </PillButton>
          </div>

          <div className="grid lg:grid-cols-[1.05fr_1fr] gap-6 lg:gap-10 items-start">
            {/* Colonne discrète: Solo, Starter, Enterprise en cartes grises */}
            <ol className="space-y-5" role="list">
              {secondary.map((tier, i) => (
                <RevealV2 key={tier.id} index={i} as="li">
                  <CardV2>
                    <article>
                      {tier.flag && (
                        <span className="q2-eyebrow text-[color:var(--q2-indigo-ink)] inline-flex items-center rounded-full border border-q2-plate px-3 py-1.5 mb-5">
                          {tier.flag}
                        </span>
                      )}

                      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                        <div>
                          <h2 className="q2-h3 text-q2-ink">{tier.name}</h2>
                          <p className="text-sm text-q2-body mt-1 q2-body-text">{tier.description}</p>
                        </div>
                        <div className="text-left sm:text-right">
                          <p className="text-[clamp(1.7rem,2.4vw,2.2rem)] font-medium tracking-[-0.04em] tabular-nums text-q2-ink leading-none">
                            {lang === 'nl' ? formatEuro(priceFor(tier.monthly), 'nl') : <>{priceFor(tier.monthly).toLocaleString('fr-FR')}&nbsp;€</>}
                            <span className="text-sm text-q2-body font-normal tracking-normal">/{perLabel}</span>
                          </p>
                          {billing === 'annual' && (
                            <p className="text-[11px] text-q2-body mt-1.5">{annualLine(tier.monthly)}</p>
                          )}
                        </div>
                      </div>

                      {tier.note && (
                        <p className="text-sm text-q2-body mt-4 max-w-[440px] leading-relaxed q2-body-text">{tier.note}</p>
                      )}

                      <ul role="list" className="mt-6 grid sm:grid-cols-2 gap-x-8 gap-y-2.5">
                        {tier.features.map((f) => (
                          <li key={f} className="flex items-start gap-2.5 text-sm text-q2-graphite leading-relaxed">
                            <Check size={14} className="shrink-0 mt-1 text-q2-indigo" aria-hidden="true" />
                            {f}
                          </li>
                        ))}
                      </ul>

                      <div className="mt-7 flex flex-wrap items-center justify-between gap-4">
                        <p className="text-xs text-q2-graphite max-w-[420px] leading-relaxed">{perMinuteLine(tier)}</p>
                        <p className="text-xs text-q2-body max-w-[420px] leading-relaxed">{overageLine(tier)}</p>
                        {/* La période choisie voyage avec le clic: sans elle,
                            l'inscription repartait en mensuel et la remise
                            annoncée n'existait nulle part. */}
                        <PillLink to={`/register?billing=${billing}`} variant="outline" className="w-full">
                          {tier.cta}
                          <ArrowRight size={15} aria-hidden="true" />
                        </PillLink>
                      </div>
                    </article>
                  </CardV2>
                </RevealV2>
              ))}
            </ol>

            {/* Pro. Le bouton est SOUS LE PRIX, pas sous la liste: la carte collante
                est plus haute que beaucoup d'écrans, et son bas restait hors de vue
                tant qu'elle collait. Elle ne colle que si elle tient en entier. */}
            <RevealV2 index={1} className="lg:[@media(min-height:900px)]:sticky lg:top-24">
              <CardV2 variant="brand" large hover>
                {pro.badge && (
                  <span className="q2-eyebrow text-white inline-flex items-center rounded-full border border-white/40 px-3 py-1.5 mb-7">
                    {pro.badge}
                  </span>
                )}

                <h2 className="q2-h2 text-white">{pro.name}</h2>
                <p className="text-[15px] text-white mt-2 q2-body-text">{pro.description}</p>

                <p className="q2-price text-white mt-8 leading-none">
                  {lang === 'nl' ? formatEuro(priceFor(pro.monthly), 'nl') : <>{priceFor(pro.monthly).toLocaleString('fr-FR')}&nbsp;€</>}
                  <span className="text-sm text-white font-normal tracking-normal">/{perLabel}</span>
                </p>
                {billing === 'annual' && (
                  <p className="text-[11px] text-white mt-2">{annualLine(pro.monthly)}</p>
                )}
                <PillLink to={`/register?billing=${billing}`} variant="onDark" size="lg" className="mt-6 w-full">
                  {pro.cta}
                  <ArrowRight size={16} aria-hidden="true" />
                </PillLink>
                <ul role="list" className="mt-6 border-t border-white/20">
                  {pro.features.map((f) => (
                    <li
                      key={f}
                      className="flex items-start gap-3 text-[15px] text-white leading-relaxed border-b border-white/20 py-2.5"
                    >
                      <Check size={16} className="shrink-0 mt-0.5 text-white" aria-hidden="true" />
                      {f}
                    </li>
                  ))}
                </ul>

                <p className="text-xs text-white mt-6 leading-relaxed">{perMinuteLine(pro)}</p>
                <p className="text-xs text-white mt-1 leading-relaxed">{overageLine(pro)}</p>
              </CardV2>
            </RevealV2>
          </div>

          <p className="text-xs text-q2-body mt-8">· {trialLine}</p>
          {/* Installation par nos soins: absente tant qu'aucun prix n'est fixé. */}
          {SETUP_SERVICE_PRICE_EUR > 0 && (
            <p className="text-xs text-q2-body mt-2">
              ·{' '}
              {tr(
                `Option : installation par nos soins, paiement unique de ${SETUP_SERVICE_PRICE_EUR} €. Notre équipe configure votre réceptionniste avec vous (horaires, services, transfert).`,
                `Option: done-for-you setup, one-time payment of €${SETUP_SERVICE_PRICE_EUR}. Our team sets up your receptionist with you (hours, services, transfer).`,
                `Optie: installatie door ons team, eenmalige betaling van € ${SETUP_SERVICE_PRICE_EUR}. Ons team stelt uw receptionist samen met u in (openingsuren, diensten, doorschakeling).`,
              )}
            </p>
          )}
        </Container>
      </Section>

      {/* ROI: bande taupe hairline, comparaison narrative */}
      <Section variant="band" hairline aria-labelledby="roi-heading">
        <Container>
          <div className="max-w-[820px]">
            <RevealV2>
              <Eyebrow tone="violet" className="mb-4">
                {tr('Retour sur investissement', 'Return on investment', 'Return on investment')}
              </Eyebrow>
              <H2 id="roi-heading">
                {tr(
                  <>
                    Comparez avec un mi-temps
                  </>
                ,
                  <>
                    Compare with a part-time hire
                  </>
                ,
<>
                    Vergelijk met een halftijdse kracht
                  </>,
)}
              </H2>
            </RevealV2>

            <RevealV2 index={1}>
              <p className="mt-8 text-[17px] leading-[1.75] text-q2-body q2-body-text">{humanRow}</p>
              <p className="mt-4 text-[17px] leading-[1.75] text-q2-body q2-body-text">{qwillioRow}</p>
            </RevealV2>

            <RevealV2 index={2}>
              <p className="mt-6 text-[17px] leading-[1.75] text-q2-ink q2-body-text">
                {tr(
                  <>
                    Le calcul se règle en une phrase&nbsp;: vous économisez{' '}
                    <span className="font-medium tabular-nums">{fmt(monthlySavings)}&nbsp;€</span> par mois, soit{' '}
                    <span className="font-medium tabular-nums">{fmt(yearlySavings)}&nbsp;€</span> sur la première année,
                    en couvrant toutes les heures de la semaine.
                  </>
                ,
                  <>
                    The math lands in one line: you save{' '}
                    <span className="font-medium tabular-nums">{fmt(monthlySavings)}&nbsp;EUR</span> a month, or{' '}
                    <span className="font-medium tabular-nums">{fmt(yearlySavings)}&nbsp;EUR</span> over the first year,
                    while covering every hour of the week.
                  </>
                ,
<>
                    De rekening is snel gemaakt: u bespaart{' '}
                    <span className="font-medium tabular-nums">{formatEuro(monthlySavings, 'nl')}</span> per maand, of{' '}
                    <span className="font-medium tabular-nums">{formatEuro(yearlySavings, 'nl')}</span> in het eerste jaar,
                    en u bent elk uur van de week bereikbaar.
                  </>,
)}
              </p>
              <p className="mt-4 text-[13px] text-q2-body leading-relaxed">
                {tr(`Basé sur un mi-temps CP200 chargé (brut + ONSS 27 % + chèques repas + transport + backup + turnover) et le tier Qwillio Starter (${minFr(PLAN_MINUTES.starter)} minutes incluses), mensuel ou annuel selon le sélecteur ci-dessus. Prix de lancement.`, `Based on a CP200 loaded part-time (gross + 27% ONSS + meal vouchers + transport + backup + turnover) and the Qwillio Starter tier (${minEn(PLAN_MINUTES.starter)} included minutes), monthly or annual depending on the toggle above. Launch pricing.`, `Gebaseerd op een halftijdse bediende in PC 200 met alle kosten (bruto + RSZ 27 % + maaltijdcheques + vervoer + vervanging + verloop) en de formule Qwillio Starter (${formatNumber(PLAN_MINUTES.starter, 'nl')} minuten inbegrepen), maandelijks of jaarlijks volgens de keuze hierboven. Lanceringsprijs.`)}
              </p>
            </RevealV2>
          </div>
        </Container>
      </Section>

      {/* COMPARATIF: groupes repliables, table sémantique */}
      <Section aria-labelledby="compare-heading" hairline className="relative">
        <Container>
          <RevealV2 className="mb-10">
            <H2 id="compare-heading" className="max-w-[640px]">
              {tr(
                <>
                  Tout ce qui change. <span className="text-q2-body">Et tout ce qui reste pareil.</span>
                </>
              ,
                <>
                  What changes. <span className="text-q2-body">And what stays the same.</span>
                </>
              ,
<>
                  Alles wat verandert. <span className="text-q2-body">En alles wat hetzelfde blijft.</span>
                </>,
)}
            </H2>
          </RevealV2>

          <div className="border-t border-q2-plate">
            {compareGroups.map((group, gi) => (
              <RevealV2 key={group.label} index={gi}>
                <details className="group border-b border-q2-plate" open={gi === 0}>
                  <summary className="flex items-center justify-between gap-4 py-5 cursor-pointer list-none text-[15px] font-medium text-q2-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo/40 rounded-full">
                    {group.label}
                    <ChevronDown
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-q2-body transition-transform duration-200 group-open:rotate-180"
                    />
                  </summary>

                  <div className="overflow-x-auto pb-6" tabIndex={0} role="region" aria-label={group.label}>
                    <table className="w-full min-w-[640px] text-sm border-collapse">
                      <caption className="sr-only">{group.label}</caption>
                      <thead>
                        <tr className="border-b border-q2-plate">
                          <th scope="col" className="text-left py-3 pr-4 font-normal text-q2-body text-xs">
                            {tr('Fonction', 'Feature', 'Functie')}
                          </th>
                          {tiers.map((t) => (
                            <th
                              key={t.id}
                              scope="col"
                              className={`text-center py-3 px-3 text-sm font-medium ${
                                t.popular ? 'text-q2-ink' : 'text-q2-graphite'
                              }`}
                            >
                              {t.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {group.rows.map((row) => (
                          <tr key={row[0]} className="border-b border-q2-plate last:border-0">
                            <th scope="row" className="text-left py-3 pr-4 font-normal text-q2-graphite">
                              {row[0]}
                            </th>
                            {tiers.map((t, ti) => (
                              <td
                                key={t.id}
                                className={`py-3 px-3 text-center tabular-nums ${
                                  t.popular ? 'bg-q2-band text-q2-ink font-medium' : 'text-q2-body'
                                }`}
                              >
                                {row[ti + 1]}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </RevealV2>
            ))}
          </div>
          <p className="mt-6 text-[12.5px] leading-relaxed text-q2-body q2-body-text max-w-[640px]">
            {tr('Multi-numéros : voix du profil principal partagée. Rapport hebdomadaire : ordonnanceur actif, email configuré et adresse de contact renseignée ; envoi si des points exploitables sont détectés. HubSpot : contacts avec email, compte connecté. Webhook : URL HTTPS et scénario récepteur configuré. Confirmations et rappels par SMS : canal SMS activé et numéro de mobile valide requis ; sinon le rappel part par email. Transfert : vers vos propres numéros, selon vos règles, si le destinataire est disponible.', 'Multiple numbers: shared main profile voice. Weekly report: scheduler active, email configured and contact address provided; sent when actionable findings are detected. HubSpot: contacts with email, connected account. Webhook: HTTPS URL and configured receiving workflow. SMS confirmations and reminders: text channel enabled and a valid mobile number required; otherwise the reminder goes by email. Transfer: to your own numbers, per your rules, when the recipient is available.', 'Meerdere nummers: de stem van het hoofdprofiel wordt gedeeld. Wekelijks rapport: planner actief, e-mail ingesteld en contactadres ingevuld; verstuurd als er bruikbare punten gevonden worden. HubSpot: contacten met e-mailadres, gekoppeld account. Webhook: HTTPS-URL en ingesteld ontvangstscenario. Bevestigingen en herinneringen per sms: sms-kanaal ingeschakeld en geldig gsm-nummer vereist; anders vertrekt de herinnering per e-mail. Doorverbinden: naar uw eigen nummers, volgens uw regels, als de ontvanger beschikbaar is.')}
          </p>
        </Container>
      </Section>

      {/* FACE AU MARCHÉ: version courte, le détail vit sur les pages /vs/* */}
      <Section variant="band" hairline aria-labelledby="vs-heading">
        <Container>
          <RevealV2 className="mb-10 max-w-[720px]">
            <Eyebrow tone="violet" className="mb-4">
              {tr('Face à la concurrence', 'Head to head', 'Tegenover de concurrentie')}
            </Eyebrow>
            <H2 id="vs-heading">
              {tr(
                <>
                  Qwillio vs le marché. <span className="text-q2-body">Rien à cacher.</span>
                </>
              ,
                <>
                  Qwillio vs the market. <span className="text-q2-body">Nothing to hide.</span>
                </>
              ,
<>
                  Qwillio vs de markt. <span className="text-q2-body">Niets te verbergen.</span>
                </>,
)}
            </H2>
            <p className="mt-4 text-[15px] text-q2-body leading-relaxed max-w-[560px] q2-body-text">
              {tr('Comparaison honnête sur les acteurs les plus cités en 2026. Chiffres publics, volumes équivalents.', 'Honest comparison against the most-cited providers in 2026. Public numbers, equivalent volumes.', 'Een eerlijke vergelijking met de meest genoemde aanbieders in 2026. Publieke cijfers, vergelijkbare volumes.')}
            </p>
          </RevealV2>

          <RevealV2 index={1}>
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tableau (défile horizontalement)">
              <table className="w-full min-w-[680px] text-[13.5px] border-collapse">
                <thead>
                  <tr className="border-b border-q2-plate">
                    {[
                      tr('Critère', 'Feature', 'Criterium'),
                      'Qwillio',
                      'Rosie',
                      'Smith.ai',
                      'Yelda',
                    ].map((label, i) => (
                      <th
                        key={label}
                        scope="col"
                        className={`text-left px-4 py-3 font-medium whitespace-nowrap ${
                          i === 1 ? 'text-q2-ink' : 'text-q2-graphite'
                        }`}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {vsRows.map((row) => (
                    <tr key={row.label} className="border-b border-q2-plate last:border-0">
                      <th scope="row" className="px-4 py-3 text-left font-normal text-q2-graphite align-top">
                        {row.label}
                      </th>
                      <td className="px-4 py-3 align-top bg-q2-canvas text-q2-ink font-medium">{row.qwillio}</td>
                      <td className="px-4 py-3 align-top text-q2-body">{row.rosie}</td>
                      <td className="px-4 py-3 align-top text-q2-body">{row.smith}</td>
                      <td className="px-4 py-3 align-top text-q2-body">{row.yelda}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </RevealV2>

          <RevealV2 index={2}>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <PillLink to="/vs/smith-ai" variant="outline">
                {tr('Détail vs Smith.ai', 'Full vs Smith.ai', 'Detail vs Smith.ai')}
                <ArrowRight size={14} aria-hidden="true" />
              </PillLink>
              <PillLink to="/vs/yelda" variant="outline">
                {tr('Détail vs Yelda', 'Full vs Yelda', 'Detail vs Yelda')}
                <ArrowRight size={14} aria-hidden="true" />
              </PillLink>
              <span className="text-xs text-q2-body max-w-[320px] leading-relaxed">
                {tr('Sources publiques 2026. Comparatif détaillé par acteur sur nos pages dédiées.', 'Public 2026 sources. Full detail per provider on our dedicated pages.', "Publieke bronnen 2026. Gedetailleerde vergelijking per aanbieder op onze aparte pagina's.")}
              </span>
            </div>
          </RevealV2>
        </Container>
      </Section>

      {/* FAQ */}
      <Section aria-labelledby="faq-heading" hairline>
        <Container className="grid lg:grid-cols-[1fr_1.6fr] gap-10 lg:gap-16 items-start">
          <RevealV2>
            <H2 id="faq-heading">{tr('Questions fréquentes.', 'Frequently asked.', 'Veelgestelde vragen.')}</H2>
          </RevealV2>
          <RevealV2 index={1}>
            <FaqAccordion items={faqs} />
          </RevealV2>
        </Container>
      </Section>

      {/* CTA FINAL: drenched, une seule pilule chromatique */}
      <Section variant="brand" aria-label={tr('Démarrer', 'Get started', 'Starten')}>
        <Container className="grid lg:grid-cols-[1.5fr_1fr] gap-10 items-end">
          <RevealV2>
            <Display as="h2" onDark>
              {tr(
                <>
                  Prêt à économiser du temps&nbsp;?
                </>
              ,
                <>
                  Ready to save time?
                </>
              ,
<>
                  Klaar om tijd te besparen?
                </>,
)}
            </Display>
          </RevealV2>
          <RevealV2 index={1} className="flex flex-col items-start gap-5 lg:items-end pb-2">
            <p className="text-q2-fog text-[15px] leading-relaxed max-w-[320px] lg:text-right q2-body-text">
              {tr('Sans engagement en mensuel. 7 jours d’essai gratuit.', 'No commitment on monthly. 7-day free trial.', 'Zonder verbintenis bij maandelijkse betaling. 7 dagen gratis proberen.')}
            </p>
            <PillLink to="/register" variant="chromatic" size="lg">
              {tr('Créer un compte', 'Create account', 'Account aanmaken')}
              <ArrowRight size={16} aria-hidden="true" />
            </PillLink>
            <MeetingLink onBrand />
          </RevealV2>
        </Container>
      </Section>
    </PublicShell>
  );
}
