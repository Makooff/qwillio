import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import { SerifWord } from '../../../components/v2/Primitives';
import LegalShell, {
  LEGAL_LINK,
  LegalCloser,
  LegalList,
  LegalNote,
  LegalP,
  LegalSection,
  LegalTable,
  type LegalSectionRef,
} from '../../../components/v2/LegalShell';
import {
  COMPANY,
  COURT_DISTRICT,
  PRICES_EXCLUDE_VAT,
  orPending,
  pick,
  type Copy,
} from '../../../config/company';
import { TRUST_UPDATED } from '../../../config/trust';
import {
  PLAN_MINUTES,
  PLAN_MONTHLY_EUR,
  PLAN_OVERAGE_EUR,
  PLAN_TRIAL_MINUTES,
  TRIAL_DAYS,
  type PlanId,
} from '../pricing-plans';
import { ANNUAL_DISCOUNT } from '../../../lib/pricing';
import { formatEuro, formatNumber } from '../../../lib/locale';

/* Conditions générales, réécrites le 07/12/2026 pour le marché belge B2B.

   Ce qu'elles disaient et qui était faux, corrigé ici contre le code:
   - prix « en USD » et modules à « +$197/mo »: la grille est en euros
     (`pricing-plans.ts`) et ces modules ne se vendent pas;
   - droit du Delaware: Qwillio vend en Belgique, droit belge seul;
   - « données conservées 30 jours après résiliation »: aucun job ne le fait.
     Ce qui existe: la purge quotidienne des enregistrements
     (data-retention.service.ts) et la suppression du compte depuis les
     Paramètres (`DELETE /my-dashboard/account`);
   - « 3 tentatives de relance »: les relances sont celles de Stripe, réglées
     hors du dépôt, et l'abonnement passe en `past_due` (stripe.service.ts).
   Comportement réel repris: essai de TRIAL_DAYS jours avec carte exigée
   (`payment_method_collection: 'always'`), résiliation en fin de période
   (`cancel_at_period_end`), dépassement facturé au cycle suivant. */

const PLANS: { id: PlanId; name: string }[] = [
  { id: 'solo', name: 'Solo' },
  { id: 'starter', name: 'Starter' },
  { id: 'pro', name: 'Pro' },
  { id: 'enterprise', name: 'Enterprise' },
];

const pct = Math.round(ANNUAL_DISCOUNT * 100);

const C = {
  title: { fr: 'Conditions générales', nl: 'Algemene voorwaarden', en: 'Terms of service' },
  seoDesc: {
    fr: 'Les conditions générales de Qwillio pour les entreprises: essai, prix, facturation, résiliation, responsabilité et droit belge.',
    nl: 'De algemene voorwaarden van Qwillio voor ondernemingen: proefperiode, prijzen, facturatie, opzegging, aansprakelijkheid en Belgisch recht.',
    en: 'Qwillio’s terms of service for businesses: trial, prices, billing, cancellation, liability and Belgian law.',
  },
  eyebrow: { fr: 'Document contractuel', nl: 'Contractueel document', en: 'Contract document' },
  noteLabel: { fr: 'À lire avant de commencer', nl: 'Lees dit voor u begint', en: 'Read before you start' },
  note: {
    fr: `L’essai gratuit dure ${TRIAL_DAYS} jours. Une carte est demandée à l’inscription, rien n’est prélevé pendant l’essai. Sans résiliation avant la fin de l’essai, l’abonnement choisi démarre et se renouvelle ensuite à chaque période, mensuelle ou annuelle. Vous résiliez à tout moment depuis votre espace client, avec effet à la fin de la période en cours.`,
    nl: `De gratis proefperiode duurt ${TRIAL_DAYS} dagen. Bij de inschrijving wordt een kaart gevraagd, tijdens de proefperiode wordt niets aangerekend. Zonder opzegging voor het einde van de proefperiode start het gekozen abonnement en wordt het daarna telkens verlengd, per maand of per jaar. U zegt op elk moment op via uw klantenzone, met ingang op het einde van de lopende periode.`,
    en: `The free trial lasts ${TRIAL_DAYS} days. A card is required at sign-up and nothing is charged during the trial. Unless you cancel before the trial ends, the chosen plan starts and then renews each period, monthly or yearly. You can cancel at any time from your client area, effective at the end of the current period.`,
  },
  s1: { fr: '1. Parties et champ', nl: '1. Partijen en toepassingsgebied', en: '1. Parties and scope' },
  s2: { fr: '2. Le service', nl: '2. De dienst', en: '2. The service' },
  s3: { fr: '3. Essai gratuit', nl: '3. Gratis proefperiode', en: '3. Free trial' },
  s4: { fr: '4. Prix', nl: '4. Prijzen', en: '4. Prices' },
  s5: { fr: '5. Facturation et paiement', nl: '5. Facturatie en betaling', en: '5. Billing and payment' },
  s6: { fr: '6. Durée et résiliation', nl: '6. Duur en opzegging', en: '6. Term and cancellation' },
  s7: { fr: '7. Intelligence artificielle', nl: '7. Artificiële intelligentie', en: '7. Artificial intelligence' },
  s8: { fr: '8. Vos obligations', nl: '8. Uw verplichtingen', en: '8. Your obligations' },
  s9: { fr: '9. Données personnelles', nl: '9. Persoonsgegevens', en: '9. Personal data' },
  s10: { fr: '10. Responsabilité', nl: '10. Aansprakelijkheid', en: '10. Liability' },
  s11: { fr: '11. Modifications', nl: '11. Wijzigingen', en: '11. Changes' },
  s12: { fr: '12. Droit applicable et litiges', nl: '12. Toepasselijk recht en geschillen', en: '12. Governing law and disputes' },
  s13: { fr: '13. Contact', nl: '13. Contact', en: '13. Contact' },
  parties: {
    fr: 'Ces conditions lient le client et l’éditeur du service, identifié ci-dessous. Le service est réservé aux entreprises au sens du Code de droit économique (indépendants, sociétés, professions libérales, associations) qui l’utilisent pour leur activité professionnelle. En créant un compte, vous déclarez agir à ce titre et accepter ces conditions. Les conditions générales du client ne s’appliquent pas, sauf accord écrit.',
    nl: 'Deze voorwaarden binden de klant en de uitgever van de dienst, hieronder vermeld. De dienst is voorbehouden aan ondernemingen in de zin van het Wetboek van economisch recht (zelfstandigen, vennootschappen, vrije beroepen, verenigingen) die hem voor hun beroepsactiviteit gebruiken. Door een account aan te maken verklaart u in die hoedanigheid te handelen en deze voorwaarden te aanvaarden. De algemene voorwaarden van de klant zijn niet van toepassing, behalve bij schriftelijk akkoord.',
    en: 'These terms bind the client and the service publisher identified below. The service is reserved for businesses within the meaning of the Belgian Code of Economic Law (self-employed people, companies, liberal professions, associations) using it for their professional activity. By creating an account, you declare that you act in that capacity and accept these terms. The client’s own general terms do not apply unless agreed in writing.',
  },
  publisher: { fr: 'Éditeur', nl: 'Uitgever', en: 'Publisher' },
  bce: { fr: 'Numéro d’entreprise', nl: 'Ondernemingsnummer', en: 'Company number' },
  address: { fr: 'Siège', nl: 'Zetel', en: 'Registered office' },
  service: {
    fr: 'Qwillio fournit une réceptionniste vocale à intelligence artificielle : elle répond aux appels reçus sur la ligne du client, renseigne les appelants à partir des informations que le client a saisies, prend et annule des rendez-vous dans son agenda, prend des messages et les lui transmet. Qwillio s’engage à mettre en œuvre les moyens raisonnables pour fournir ce service ; il s’agit d’une obligation de moyens. Le niveau de disponibilité visé est décrit dans le SLA.',
    nl: 'Qwillio levert een AI-spraakreceptionist: ze beantwoordt oproepen op de lijn van de klant, informeert bellers op basis van wat de klant heeft ingevuld, maakt en annuleert afspraken in zijn agenda, noteert berichten en bezorgt ze hem. Qwillio verbindt zich ertoe redelijke middelen in te zetten om deze dienst te leveren; het gaat om een middelenverbintenis. Het beoogde beschikbaarheidsniveau staat in de SLA.',
    en: 'Qwillio provides an AI voice receptionist: it answers calls on the client’s line, informs callers from what the client has entered, books and cancels appointments in their calendar, takes messages and passes them on. Qwillio undertakes to use reasonable means to provide this service; it is an obligation of means, not of result. The targeted availability is described in the SLA.',
  },
  trial: [
    { fr: `Durée : ${TRIAL_DAYS} jours, avec des minutes d’appel offertes selon le forfait choisi (voir le tableau des prix).`, nl: `Duur: ${TRIAL_DAYS} dagen, met gratis belminuten volgens het gekozen abonnement (zie de prijstabel).`, en: `Length: ${TRIAL_DAYS} days, with free call minutes depending on the chosen plan (see the price table).` },
    { fr: 'Une carte de paiement est demandée à l’inscription. Rien n’est prélevé pendant l’essai.', nl: 'Bij de inschrijving wordt een betaalkaart gevraagd. Tijdens de proefperiode wordt niets aangerekend.', en: 'A payment card is required at sign-up. Nothing is charged during the trial.' },
    { fr: 'Sans résiliation avant la fin de l’essai, le forfait choisi démarre et le premier prélèvement a lieu à cette date.', nl: 'Zonder opzegging voor het einde van de proefperiode start het gekozen abonnement en gebeurt de eerste betaling op die datum.', en: 'Unless cancelled before the trial ends, the chosen plan starts and the first charge is made on that date.' },
    { fr: 'Un seul essai par entreprise. Un essai obtenu par des comptes multiples ou une fausse identité peut être clôturé.', nl: 'Eén proefperiode per onderneming. Een proefperiode verkregen via meerdere accounts of een valse identiteit kan worden beëindigd.', en: 'One trial per business. A trial obtained through multiple accounts or a false identity may be closed.' },
  ],
  pricesIntro: {
    fr: `Prix mensuels en euros. La facturation annuelle bénéficie d’une remise de ${pct} %.`,
    nl: `Maandprijzen in euro. Jaarlijkse facturatie geniet een korting van ${pct} %.`,
    en: `Monthly prices in euros. Annual billing gets a ${pct} % discount.`,
  },
  vatExcl: { fr: 'Les prix s’entendent hors TVA.', nl: 'De prijzen zijn exclusief btw.', en: 'Prices exclude VAT.' },
  vatIncl: { fr: 'Les prix s’entendent TVA comprise.', nl: 'De prijzen zijn inclusief btw.', en: 'Prices include VAT.' },
  vatPending: { fr: 'La TVA applicable figure sur chaque facture.', nl: 'De toepasselijke btw staat op elke factuur.', en: 'Applicable VAT is shown on each invoice.' },
  colPlan: { fr: 'Forfait', nl: 'Abonnement', en: 'Plan' },
  colPrice: { fr: 'Prix mensuel', nl: 'Maandprijs', en: 'Monthly price' },
  colMin: { fr: 'Minutes incluses', nl: 'Inbegrepen minuten', en: 'Included minutes' },
  colOver: { fr: 'Minute supplémentaire', nl: 'Extra minuut', en: 'Extra minute' },
  colTrial: { fr: 'Minutes d’essai', nl: 'Proefminuten', en: 'Trial minutes' },
  billing: [
    { fr: 'Le paiement est traité par Stripe. L’abonnement est prélevé au début de chaque période.', nl: 'De betaling verloopt via Stripe. Het abonnement wordt aan het begin van elke periode aangerekend.', en: 'Payment is processed by Stripe. The subscription is charged at the start of each period.' },
    { fr: 'Les minutes au-delà du forfait sont facturées au tarif du tableau, sur la facture suivante. Les minutes non utilisées ne sont pas reportées.', nl: 'Minuten boven het abonnement worden aan het tarief van de tabel aangerekend, op de volgende factuur. Ongebruikte minuten worden niet overgedragen.', en: 'Minutes beyond the plan are billed at the table rate on the next invoice. Unused minutes do not roll over.' },
    { fr: 'En cas d’échec de paiement, Stripe représente automatiquement le prélèvement et vous êtes prévenu par e-mail. Si le paiement reste impayé, Qwillio peut suspendre le service jusqu’à régularisation, après vous en avoir averti.', nl: 'Mislukt een betaling, dan probeert Stripe automatisch opnieuw en wordt u per e-mail verwittigd. Blijft de betaling uit, dan kan Qwillio de dienst opschorten tot regularisatie, na u te hebben gewaarschuwd.', en: 'If a payment fails, Stripe retries it automatically and you are notified by email. If it remains unpaid, Qwillio may suspend the service until it is settled, after warning you.' },
    { fr: 'Les factures sont disponibles dans l’espace client, rubrique Facturation.', nl: 'De facturen staan in de klantenzone, onder Facturatie.', en: 'Invoices are available in the client area, under Billing.' },
  ],
  term: [
    { fr: 'L’abonnement est conclu pour un mois ou un an, selon la période choisie, et se renouvelle tacitement pour la même durée.', nl: 'Het abonnement wordt gesloten voor een maand of een jaar, volgens de gekozen periode, en wordt stilzwijgend verlengd voor dezelfde duur.', en: 'The subscription runs for a month or a year, depending on the period chosen, and renews automatically for the same length.' },
    { fr: 'Vous résiliez à tout moment depuis l’espace client. La résiliation prend effet à la fin de la période déjà payée ; le service reste actif jusque-là, et la période entamée n’est pas remboursée.', nl: 'U zegt op elk moment op via de klantenzone. De opzegging gaat in op het einde van de reeds betaalde periode; de dienst blijft tot dan actief, en de begonnen periode wordt niet terugbetaald.', en: 'You can cancel at any time from the client area. Cancellation takes effect at the end of the period already paid; the service stays active until then, and the current period is not refunded.' },
    { fr: 'La suppression du compte, depuis les Paramètres, arrête l’abonnement immédiatement et efface le compte.', nl: 'Het verwijderen van het account, via de Instellingen, stopt het abonnement onmiddellijk en wist het account.', en: 'Deleting the account, from Settings, stops the subscription immediately and erases the account.' },
    { fr: 'Qwillio peut mettre fin au contrat avec un préavis de 30 jours, ou sans préavis en cas de manquement grave du client (usage illicite, impayé persistant).', nl: 'Qwillio kan de overeenkomst beëindigen met een opzegtermijn van 30 dagen, of zonder opzegtermijn bij een ernstige tekortkoming van de klant (onwettig gebruik, aanhoudende wanbetaling).', en: 'Qwillio may end the contract with 30 days’ notice, or without notice in the event of a serious breach by the client (unlawful use, persistent non-payment).' },
    { fr: 'À la fin du contrat, les données sont supprimées ou vous sont restituées sur demande, sauf celles que la loi impose de conserver (factures).', nl: 'Bij het einde van de overeenkomst worden de gegevens gewist of op verzoek aan u terugbezorgd, behalve wat de wet verplicht te bewaren (facturen).', en: 'When the contract ends, data is deleted or returned to you on request, except what the law requires us to keep (invoices).' },
  ],
  ai: {
    fr: 'Les appels sont traités par une intelligence artificielle. Elle annonce aux appelants qu’elle est une IA dès sa première phrase, et cette annonce ne peut pas être désactivée. Ses réponses peuvent contenir des erreurs : vous restez responsable des informations que vous lui donnez et de la supervision de ce qu’elle fait en votre nom.',
    nl: 'Oproepen worden verwerkt door artificiële intelligentie. Ze meldt bellers vanaf haar eerste zin dat ze een AI is, en die melding kan niet worden uitgeschakeld. Haar antwoorden kunnen fouten bevatten: u blijft verantwoordelijk voor de informatie die u haar geeft en voor het toezicht op wat ze in uw naam doet.',
    en: 'Calls are handled by artificial intelligence. It tells callers it is an AI in its first sentence, and this cannot be turned off. Its answers may contain errors: you remain responsible for the information you give it and for supervising what it does on your behalf.',
  },
  aiLink: { fr: 'Transparence sur l’IA', nl: 'Transparantie over AI', en: 'AI transparency' },
  obligations: [
    { fr: 'Utiliser le service de façon licite, notamment au regard de la protection des données et des règles sur le démarchage téléphonique.', nl: 'De dienst wettig gebruiken, met name wat gegevensbescherming en de regels voor telefonische verkoop betreft.', en: 'Use the service lawfully, particularly regarding data protection and telemarketing rules.' },
    { fr: 'Fournir des informations exactes sur votre entreprise, vos horaires et vos services, et les tenir à jour.', nl: 'Juiste informatie geven over uw onderneming, openingsuren en diensten, en die actueel houden.', en: 'Provide accurate information about your business, hours and services, and keep it up to date.' },
    { fr: 'Garder vos identifiants confidentiels.', nl: 'Uw aanmeldgegevens vertrouwelijk houden.', en: 'Keep your sign-in details confidential.' },
    { fr: 'Ne pas contourner les limites ou les mesures de sécurité du service, ni le revendre sans accord écrit.', nl: 'De limieten of beveiligingsmaatregelen van de dienst niet omzeilen, en hem niet doorverkopen zonder schriftelijk akkoord.', en: 'Not bypass the service’s limits or security measures, nor resell it without written agreement.' },
  ],
  data: {
    fr: 'Pour les données de vos appelants, vous êtes responsable du traitement et Qwillio votre sous-traitant, selon le contrat de sous-traitance (article 28 du RGPD), qui fait partie de ces conditions. Pour vos propres données de compte, Qwillio est responsable du traitement, selon la politique de confidentialité.',
    nl: 'Voor de gegevens van uw bellers bent u verwerkingsverantwoordelijke en Qwillio uw verwerker, volgens de verwerkersovereenkomst (artikel 28 AVG), die deel uitmaakt van deze voorwaarden. Voor uw eigen accountgegevens is Qwillio verwerkingsverantwoordelijke, volgens het privacybeleid.',
    en: 'For your callers’ data, you are the controller and Qwillio your processor, under the data processing agreement (GDPR article 28), which forms part of these terms. For your own account data, Qwillio is the controller, under the privacy policy.',
  },
  liability: {
    fr: 'La responsabilité totale de Qwillio, toutes causes confondues, est limitée aux montants que vous avez payés pendant les trois mois qui précèdent le fait générateur. Qwillio ne répond pas des dommages indirects, comme un manque à gagner, une perte de clientèle ou un appel manqué. Ces limites ne s’appliquent pas en cas de dol, de faute intentionnelle, ni d’atteinte à la vie ou à l’intégrité physique, et ne peuvent pas priver le contrat de son objet. Aucune partie ne répond d’un manquement dû à un cas de force majeure, y compris une panne d’un opérateur télécom ou d’un fournisseur que Qwillio ne contrôle pas.',
    nl: 'De totale aansprakelijkheid van Qwillio, ongeacht de oorzaak, is beperkt tot de bedragen die u betaald hebt in de drie maanden voor het schadeverwekkende feit. Qwillio is niet aansprakelijk voor indirecte schade, zoals winstderving, verlies van klanten of een gemiste oproep. Deze beperkingen gelden niet bij bedrog, opzettelijke fout, of schade aan leven of lichamelijke integriteit, en kunnen de overeenkomst niet van haar voorwerp ontdoen. Geen partij is aansprakelijk voor een tekortkoming door overmacht, inclusief een storing bij een telecomoperator of leverancier die Qwillio niet controleert.',
    en: 'Qwillio’s total liability, for all causes combined, is limited to the amounts you paid in the three months before the event giving rise to it. Qwillio is not liable for indirect damage, such as lost profit, lost customers or a missed call. These limits do not apply to fraud, intentional misconduct, or harm to life or physical integrity, and cannot deprive the contract of its purpose. Neither party is liable for a failure caused by force majeure, including an outage at a telecom operator or provider Qwillio does not control.',
  },
  changes: {
    fr: 'Qwillio peut modifier ces conditions ou ses prix en vous prévenant par e-mail au moins 30 jours à l’avance. Si vous n’acceptez pas la modification, vous pouvez résilier sans frais avant son entrée en vigueur.',
    nl: 'Qwillio kan deze voorwaarden of zijn prijzen wijzigen door u minstens 30 dagen vooraf per e-mail te verwittigen. Aanvaardt u de wijziging niet, dan kunt u kosteloos opzeggen voor ze ingaat.',
    en: 'Qwillio may change these terms or its prices by notifying you by email at least 30 days in advance. If you do not accept the change, you may cancel at no cost before it takes effect.',
  },
  lawCourts: (district: string | null): Copy =>
    district
      ? {
          fr: `Ces conditions sont régies par le droit belge. Après une tentative de règlement amiable, tout litige relève des tribunaux de l’arrondissement judiciaire de ${district}.`,
          nl: `Op deze voorwaarden is het Belgisch recht van toepassing. Na een poging tot minnelijke regeling valt elk geschil onder de rechtbanken van het gerechtelijk arrondissement ${district}.`,
          en: `These terms are governed by Belgian law. After an attempt at amicable settlement, any dispute falls under the courts of the judicial district of ${district}.`,
        }
      : {
          fr: 'Ces conditions sont régies par le droit belge. Après une tentative de règlement amiable, tout litige relève des tribunaux de l’arrondissement judiciaire du siège de Qwillio.',
          nl: 'Op deze voorwaarden is het Belgisch recht van toepassing. Na een poging tot minnelijke regeling valt elk geschil onder de rechtbanken van het gerechtelijk arrondissement van de zetel van Qwillio.',
          en: 'These terms are governed by Belgian law. After an attempt at amicable settlement, any dispute falls under the courts of the judicial district of Qwillio’s registered office.',
        },
  language: {
    fr: 'Ces conditions existent en français, en néerlandais et en anglais. En cas de différence, la version française prévaut.',
    nl: 'Deze voorwaarden bestaan in het Frans, Nederlands en Engels. Bij verschil heeft de Franse versie voorrang.',
    en: 'These terms exist in French, Dutch and English. In case of difference, the French version prevails.',
  },
  email: { fr: 'E-mail', nl: 'E-mail', en: 'Email' },
  closer: { fr: 'Une question sur ces conditions ? ', nl: 'Een vraag over deze voorwaarden? ', en: 'A question about these terms? ' },
  dpaLink: { fr: 'Contrat de sous-traitance', nl: 'Verwerkersovereenkomst', en: 'Data processing agreement' },
  privacyLink: { fr: 'Politique de confidentialité', nl: 'Privacybeleid', en: 'Privacy policy' },
};

export default function Terms() {
  const { lang } = useLang();
  const t = (c: Copy) => pick(c, lang);
  const updated = TRUST_UPDATED.terms;

  useSEO({ title: t(C.title), description: t(C.seoDesc), canonical: 'https://qwillio.com/terms' });

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'parties', label: t(C.s1) },
      { id: 'service', label: t(C.s2) },
      { id: 'free-trial', label: t(C.s3) },
      { id: 'pricing', label: t(C.s4) },
      { id: 'billing', label: t(C.s5) },
      { id: 'cancellation', label: t(C.s6) },
      { id: 'ai-disclosure', label: t(C.s7) },
      { id: 'acceptable-use', label: t(C.s8) },
      { id: 'data', label: t(C.s9) },
      { id: 'liability', label: t(C.s10) },
      { id: 'changes', label: t(C.s11) },
      { id: 'governing-law', label: t(C.s12) },
      { id: 'contact', label: t(C.s13) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  const vat = PRICES_EXCLUDE_VAT === null ? C.vatPending : PRICES_EXCLUDE_VAT ? C.vatExcl : C.vatIncl;

  return (
    <LegalShell
      eyebrow={t(C.eyebrow)}
      title={<SerifWord>{t(C.title)}</SerifWord>}
      updatedISO={updated.iso}
      updatedLabel={t(updated.label)}
      sections={sections}
    >
      <LegalNote label={t(C.noteLabel)} ariaLabel={t(C.noteLabel)}>
        <p>{t(C.note)}</p>
      </LegalNote>

      <LegalSection id="parties" title={t(C.s1)}>
        <LegalP>{t(C.parties)}</LegalP>
        <LegalList
          items={[
            `${t(C.publisher)} : ${COMPANY.legalName}`,
            `${t(C.bce)} : ${orPending(COMPANY.companyNumber, lang)}`,
            `${t(C.address)} : ${orPending(COMPANY.registeredAddress, lang)}`,
          ]}
        />
      </LegalSection>

      <LegalSection id="service" title={t(C.s2)}>
        <LegalP>
          {t(C.service)} <Link to="/sla" className={LEGAL_LINK}>SLA</Link>
        </LegalP>
      </LegalSection>

      <LegalSection id="free-trial" title={t(C.s3)}>
        <LegalList items={C.trial.map(t)} />
      </LegalSection>

      <LegalSection id="pricing" title={t(C.s4)}>
        <LegalP className="mb-6">{t(C.pricesIntro)} {t(vat)}</LegalP>
        <LegalTable
          caption={t(C.s4)}
          head={[t(C.colPlan), t(C.colPrice), t(C.colMin), t(C.colOver), t(C.colTrial)]}
          rows={PLANS.map((p) => [
            p.name,
            <span key="p" className="tabular-nums">{formatEuro(PLAN_MONTHLY_EUR[p.id], lang)}</span>,
            <span key="m" className="tabular-nums">{formatNumber(PLAN_MINUTES[p.id], lang)}</span>,
            <span key="o" className="tabular-nums">{formatEuro(PLAN_OVERAGE_EUR[p.id], lang, 2)}</span>,
            <span key="t" className="tabular-nums">{formatNumber(PLAN_TRIAL_MINUTES[p.id], lang)}</span>,
          ])}
        />
      </LegalSection>

      <LegalSection id="billing" title={t(C.s5)}>
        <LegalList items={C.billing.map(t)} />
      </LegalSection>

      <LegalSection id="cancellation" title={t(C.s6)}>
        <LegalList items={C.term.map(t)} />
      </LegalSection>

      <LegalSection id="ai-disclosure" title={t(C.s7)}>
        <LegalP>
          {t(C.ai)} <Link to="/transparence-ia" className={LEGAL_LINK}>{t(C.aiLink)}</Link>
        </LegalP>
      </LegalSection>

      <LegalSection id="acceptable-use" title={t(C.s8)}>
        <LegalList items={C.obligations.map(t)} />
      </LegalSection>

      <LegalSection id="data" title={t(C.s9)}>
        <LegalP>{t(C.data)}</LegalP>
        <LegalP>
          <Link to="/dpa" className={LEGAL_LINK}>{t(C.dpaLink)}</Link>
          {' · '}
          <Link to="/privacy" className={LEGAL_LINK}>{t(C.privacyLink)}</Link>
        </LegalP>
      </LegalSection>

      <LegalSection id="liability" title={t(C.s10)}>
        <LegalP>{t(C.liability)}</LegalP>
      </LegalSection>

      <LegalSection id="changes" title={t(C.s11)}>
        <LegalP>{t(C.changes)}</LegalP>
      </LegalSection>

      <LegalSection id="governing-law" title={t(C.s12)}>
        <LegalP>{t(C.lawCourts(COURT_DISTRICT))}</LegalP>
        <LegalP>{t(C.language)}</LegalP>
      </LegalSection>

      <LegalSection id="contact" title={t(C.s13)} last>
        <address className="not-italic">
          <p className="font-medium text-q2-ink">{COMPANY.legalName}</p>
          <p className="text-q2-body">
            {t(C.email)} :{' '}
            <a href={`mailto:${COMPANY.contactEmail}`} className={LEGAL_LINK}>{COMPANY.contactEmail}</a>
          </p>
        </address>
      </LegalSection>

      <LegalCloser>
        {t(C.closer)}
        <a href={`mailto:${COMPANY.contactEmail}`} className={LEGAL_LINK}>{COMPANY.contactEmail}</a>
      </LegalCloser>
    </LegalShell>
  );
}
