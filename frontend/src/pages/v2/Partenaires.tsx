import { ArrowRight, Check } from '../../components/icons';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import { formatEuro, pick } from '../../lib/locale';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, H2, Lead } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import RevealV2 from '../../components/v2/RevealV2';
import { PLAN_MONTHLY_EUR } from './Pricing';

/* Partenaires fiduciaires V2 « Papier & Signal », voir DA/v2-direction.md.
   Copie FR/EN/NL, useSEO, calculs de commission et CTA mailto portés de la V1
   (pages/Partenaires.tsx). Aucun montant n'est recalculé autrement. */

export default function Partenaires() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);

  /* Le taux de commission partenaire vient de `Agency.commissionPct`.
   Cette page annoncait 15 % et calculait `price * 0.15`, alors que la base
   porte `commissionPct Float @default(0.20)` et que `agency.service.ts`
   calcule `totalMrr * agency.commissionPct`. Un partenaire qui signe sur cette
   page toucherait 20 %: la page se trompait a son desavantage, mais elle se
   trompait. Le chiffre est ecrit une fois ici. */
const COMMISSION_PCT = 20;
const COMMISSION_RATIO = COMMISSION_PCT / 100;

  useSEO({
    title: tr(
      'Programme partenaire fiduciaire · Qwillio',
      'Accountancy partner program · Qwillio',
      'Partnerprogramma voor boekhoudkantoren · Qwillio',
    ),
    /* Template literal, pas une chaîne à $: sans backticks, la description
       meta affichait littéralement « ${COMMISSION_PCT} » aux moteurs. */
    description: tr(
      `Fiduciaires belges et françaises : touchez ${COMMISSION_PCT} % de commission récurrente sur chaque client Qwillio recommandé, tant qu'il reste abonné. Contrat 1 page, sans exclusivité, sans engagement de volume.`,
      `Belgian and French accountancy firms: earn a recurring ${COMMISSION_PCT}% commission on every Qwillio customer you refer, for as long as they stay subscribed. One-page contract, no exclusivity, no volume commitment.`,
      `Belgische en Franse boekhoudkantoren: ontvang ${COMMISSION_PCT}% terugkerende commissie op elke Qwillio-klant die u aanbrengt, zolang die geabonneerd blijft. Contract van 1 pagina, geen exclusiviteit, geen volumeverplichting.`,
    ),
    canonical: 'https://qwillio.com/partenaires-fiduciaires',
  });

  const benefits = tr(
    [
        `${COMMISSION_PCT} % de commission récurrente sur le prix mensuel HT.`,
        'Versée mensuellement, tant que le client reste abonné.',
        'Sans plafond, sans exclusivité, sans engagement de volume.',
        'Contrat 1 page, résiliable au mois par les deux parties.',
        'Nous prenons en charge onboarding, support et facturation client.',
        'Tableau de bord partenaire mis à jour en temps réel.',
      ],
    [
        `Recurring ${COMMISSION_PCT}% commission on the monthly ex-VAT price.`,
        'Paid monthly, for as long as the customer stays subscribed.',
        'No cap, no exclusivity, no volume commitment.',
        'One-page contract, cancellable monthly by either party.',
        'We handle onboarding, support and customer billing.',
        'Real-time partner dashboard.',
      ],
    [
        `${COMMISSION_PCT}% terugkerende commissie op de maandprijs excl. btw.`,
        'Maandelijks uitbetaald, zolang de klant geabonneerd blijft.',
        'Geen plafond, geen exclusiviteit, geen volumeverplichting.',
        'Contract van 1 pagina, maandelijks opzegbaar door beide partijen.',
        'Wij zorgen voor de opstart, de ondersteuning en de facturatie van de klant.',
        'Partnerdashboard dat in realtime wordt bijgewerkt.',
      ],
  );

  const stepRows = tr(
    [
        ['1', 'Vous signez le contrat 1 page. 5 minutes.'],
        ['2', 'Vous recevez un code partenaire + brochure client PDF + email prêt à envoyer.'],
        ['3', 'Vos clients souscrivent avec votre code à l\'inscription.'],
        ['4', 'Le tracking est automatique. Commission versée le mois suivant.'],
      ],
    [
        ['1', 'You sign the one-page contract. 5 minutes.'],
        ['2', 'You get a partner code, a client PDF brochure and a ready-to-send email.'],
        ['3', 'Your clients sign up with your code at registration.'],
        ['4', 'Tracking is automatic. Commission paid the following month.'],
      ],
    [
        ['1', 'U tekent het contract van 1 pagina. 5 minuten.'],
        ['2', 'U krijgt een partnercode, een klantenbrochure in pdf en een e-mail die klaar is om te versturen.'],
        ['3', 'Uw klanten geven uw code in bij hun inschrijving.'],
        ['4', 'De tracking verloopt automatisch. De commissie wordt de maand erna uitbetaald.'],
      ],
  );

  /* Les tarifs viennent de la page Tarifs, ils ne sont plus recopiés ici: la
     copie avait dérivé (149 € et 470 €) et promettait aux partenaires une
     commission qui n'aurait jamais été versée. */
  const solo = PLAN_MONTHLY_EUR.solo;
  const starter = PLAN_MONTHLY_EUR.starter;
  const commission = (price: number) => Math.round(price * COMMISSION_RATIO);

  const eur = (amount: number) => formatEuro(amount, lang);

  const scenarios = tr(
    [
        {
          title: '10 clients Solo',
          detail: `${10 * commission(solo)} € / mois soit ${10 * commission(solo) * 12} € / an`,
          math: `10 × ${commission(solo)} € (${COMMISSION_PCT} % de ${solo} €)`,
        },
        {
          title: '10 clients Starter',
          detail: `${10 * commission(starter)} € / mois soit ${10 * commission(starter) * 12} € / an`,
          math: `10 × ${commission(starter)} € (${COMMISSION_PCT} % de ${starter} €)`,
        },
        {
          title: 'Mix 5 Solo + 5 Starter',
          detail: `${5 * commission(solo) + 5 * commission(starter)} € / mois soit ${(5 * commission(solo) + 5 * commission(starter)) * 12} € / an`,
          math: `5 × ${commission(solo)} € + 5 × ${commission(starter)} €`,
        },
      ],
    [
        {
          title: '10 Solo clients',
          detail: `${10 * commission(solo)} EUR / month, ${10 * commission(solo) * 12} EUR / year`,
          math: `10 × ${commission(solo)} EUR (${COMMISSION_PCT}% of ${solo} EUR)`,
        },
        {
          title: '10 Starter clients',
          detail: `${10 * commission(starter)} EUR / month, ${10 * commission(starter) * 12} EUR / year`,
          math: `10 × ${commission(starter)} EUR (${COMMISSION_PCT}% of ${starter} EUR)`,
        },
        {
          title: 'Mix 5 Solo + 5 Starter',
          detail: `${5 * commission(solo) + 5 * commission(starter)} EUR / month, ${(5 * commission(solo) + 5 * commission(starter)) * 12} EUR / year`,
          math: `5 × ${commission(solo)} EUR + 5 × ${commission(starter)} EUR`,
        },
      ],
    [
        {
          title: '10 Solo-klanten',
          detail: `${eur(10 * commission(solo))} per maand, of ${eur(10 * commission(solo) * 12)} per jaar`,
          math: `10 × ${eur(commission(solo))} (${COMMISSION_PCT}% van ${eur(solo)})`,
        },
        {
          title: '10 Starter-klanten',
          detail: `${eur(10 * commission(starter))} per maand, of ${eur(10 * commission(starter) * 12)} per jaar`,
          math: `10 × ${eur(commission(starter))} (${COMMISSION_PCT}% van ${eur(starter)})`,
        },
        {
          title: 'Mix van 5 Solo + 5 Starter',
          detail: `${eur(5 * commission(solo) + 5 * commission(starter))} per maand, of ${eur((5 * commission(solo) + 5 * commission(starter)) * 12)} per jaar`,
          math: `5 × ${eur(commission(solo))} + 5 × ${eur(commission(starter))}`,
        },
      ],
  );

  return (
    <PublicShell>
      {/* HERO: titre whisper à gauche, promesse à droite */}
      <Section
        aria-label={tr('Programme partenaire fiduciaire', 'Accountancy partner program', 'Partnerprogramma voor boekhoudkantoren')}
        className="!pt-16 md:!pt-24"
      >
        <Container className="grid lg:grid-cols-[1.4fr_1fr] gap-10 lg:gap-16 items-end">
          <RevealV2>
            <Eyebrow tone="indigo" className="mb-6">
              {tr('Programme partenaire fiduciaire', 'Accountancy partner program', 'Partnerprogramma voor boekhoudkantoren')}
            </Eyebrow>
            <Display>
              {tr(
                <>
                  {COMMISSION_PCT}&nbsp;% récurrent.
                  <br />
                  À vie du client.
                </>,
                <>
                  {COMMISSION_PCT}% recurring.
                  <br />
                  For the customer's lifetime.
                </>,
                <>
                  {COMMISSION_PCT}% terugkerend.
                  <br />
                  Zolang de klant blijft.
                </>,
              )}
            </Display>
          </RevealV2>
          <RevealV2 index={1}>
            <Lead className="max-w-[440px] pb-3 q2-body-text">
              {tr(
                `Chaque client fiduciaire que vous recommandez à Qwillio vous rapporte ${COMMISSION_PCT} % du prix mensuel HT, versés tous les mois tant qu'il reste abonné. Aucun engagement de volume, aucune exclusivité.`,
                `Every accountancy customer you refer to Qwillio earns you ${COMMISSION_PCT}% of the monthly ex-VAT price, paid every month for as long as they stay subscribed. No volume commitment, no exclusivity.`,
                `Elke klant die u als boekhoudkantoor bij Qwillio aanbrengt, levert u ${COMMISSION_PCT}% van de maandprijs excl. btw op, elke maand uitbetaald zolang die geabonneerd blijft. Geen volumeverplichting, geen exclusiviteit.`,
              )}
            </Lead>
          </RevealV2>
        </Container>
      </Section>

      {/* BÉNÉFICES: blocs alternés, le texte bascule de colonne d'une rangée à l'autre */}
      <Section variant="band" hairline aria-labelledby="benefits-heading">
        <Container>
          <RevealV2 className="mb-12">
            <Eyebrow tone="neutral" className="mb-4">
              {tr('Ce que vous touchez', 'What you get', 'Wat u ontvangt')}
            </Eyebrow>
            <H2 id="benefits-heading" className="max-w-[640px]">
              {tr(
                'Ce que vous touchez pour chaque client recommandé.',
                'What you earn for each customer you refer.',
                'Wat u ontvangt voor elke aangebrachte klant.',
              )}
            </H2>
          </RevealV2>

          <ul role="list" className="border-t border-q2-plate">
            {benefits.map((b, i) => {
              const flipped = i % 2 === 1;
              return (
                <RevealV2 key={b} index={i} as="li" className="border-b border-q2-plate">
                  <div className="grid md:grid-cols-2 gap-4 md:gap-10 py-7 items-baseline">
                    <div
                      className={`flex items-start gap-3 ${flipped ? 'md:col-start-2' : 'md:col-start-1'}`}
                    >
                      <Check size={16} className="shrink-0 mt-1 text-q2-indigo" aria-hidden="true" />
                      <span className="text-[17px] leading-relaxed text-q2-ink font-medium tracking-tight">{b}</span>
                    </div>
                  </div>
                </RevealV2>
              );
            })}
          </ul>
        </Container>
      </Section>

      {/* SCÉNARIOS: drenched indigo, rangées hairline, montants en tabular-nums */}
      <Section variant="drenched-indigo" aria-labelledby="scenarios-heading">
        <Container>
          <RevealV2 className="mb-12">
            <Eyebrow tone="indigo" onDark className="mb-4">
              {tr('Ordres de grandeur', 'Ballpark', 'Grootteorde')}
            </Eyebrow>
            <H2 id="scenarios-heading" onDark className="max-w-[640px]">
              {tr('Combien vous pourriez toucher.', 'How much you could earn.', 'Hoeveel u kunt verdienen.')}
            </H2>
          </RevealV2>

          <ul className="border-t border-q2-graphite-d" role="list">
            {scenarios.map((s, i) => (
              <RevealV2 key={s.title} index={i} as="li" className="border-b border-q2-graphite-d">
                <div className="grid md:grid-cols-[1fr_1.6fr] gap-3 md:gap-10 py-8 md:py-10 items-baseline">
                  <div>
                    <p className="text-white text-lg font-medium tracking-tight">{s.title}</p>
                    <p className="mt-1.5 text-[13px] text-q2-fog tabular-nums q2-body-text">{s.math}</p>
                  </div>
                  <p className="text-[clamp(1.2rem,2vw,1.7rem)] font-medium tracking-[-0.02em] leading-[1.2] text-q2-mist tabular-nums">
                    {s.detail}
                  </p>
                </div>
              </RevealV2>
            ))}
          </ul>

          <RevealV2 index={3}>
            <p className="mt-8 text-[13px] text-q2-fog max-w-[720px] leading-relaxed q2-body-text">
              {tr(
                'Les montants supposent que les clients restent abonnés 12 mois. La commission est versée tous les mois tant que le client reste actif.',
                'Amounts assume customers stay subscribed for 12 months. Commission is paid every month for as long as the customer remains active.',
                'De bedragen gaan ervan uit dat de klanten 12 maanden geabonneerd blijven. De commissie wordt elke maand uitbetaald zolang de klant actief blijft.',
              )}
            </p>
          </RevealV2>
        </Container>
      </Section>

      {/* PROCESSUS: rangées hairline numérotées */}
      <Section aria-labelledby="steps-heading">
        <Container>
          <RevealV2 className="mb-12">
            <Eyebrow tone="neutral" className="mb-4">
              {tr('Processus', 'Process', 'Verloop')}
            </Eyebrow>
            <H2 id="steps-heading" className="max-w-[640px]">
              {tr('Comment ça marche.', 'How it works.', 'Hoe het werkt.')}
            </H2>
          </RevealV2>

          <ol role="list" className="border-t border-q2-plate max-w-[900px]">
            {stepRows.map(([num, text], i) => (
              <RevealV2 key={num} index={i} as="li" className="border-b border-q2-plate">
                <div className="grid grid-cols-[64px_1fr] gap-4 md:gap-8 py-7 items-baseline">
                  <p className="q2-price text-q2-faint select-none tabular-nums" aria-hidden="true">
                    {num}
                  </p>
                  <p className="text-[17px] leading-relaxed text-q2-ink font-medium tracking-tight">{text}</p>
                </div>
              </RevealV2>
            ))}
          </ol>
        </Container>
      </Section>

      {/* CTA FINAL: drenched violet, mailto partenaire conservé */}
      <Section
        variant="drenched-violet"
        aria-label={tr('Devenir partenaire', 'Become a partner', 'Partner worden')}
        className="border-t border-q2-graphite-d"
      >
        <Container className="grid lg:grid-cols-[1.4fr_1fr] gap-10 lg:gap-16 items-end">
          <RevealV2>
            <Display as="h2" onDark className="!text-[clamp(2.2rem,4.5vw,3.6rem)] max-w-[640px]">
              {tr(
                <>
                  Prêt à toucher une commission récurrente&nbsp;?
                </>,
                <>
                  Ready to earn a recurring commission?
                </>,
                <>
                  Klaar voor een terugkerende commissie?
                </>,
              )}
            </Display>
            <p className="mt-7 text-q2-fog text-[15px] leading-relaxed max-w-[540px] q2-body-text">
              {tr(
                'Envoyez-nous un email avec la mention "OK partenaire" et nous vous envoyons dans les 24 heures le contrat, la brochure PDF, votre code partenaire et l\'accès au tableau de bord.',
                'Send us an email with "OK partner" and within 24 hours we send you the contract, the PDF brochure, your partner code and the dashboard access.',
                'Stuur ons een e-mail met de vermelding "OK partner" en u krijgt binnen 24 uur het contract, de pdf-brochure, uw partnercode en toegang tot het dashboard.',
              )}
            </p>
          </RevealV2>

          <RevealV2 index={1} className="flex flex-wrap items-center gap-3 lg:justify-end pb-2">
            <PillLink to={`mailto:partenaires@qwillio.com?subject=${tr('OK%20partenaire', 'OK%20partner', 'OK%20partner')}`} variant="chromatic" size="lg">
              {tr('Envoyer un email', 'Send an email', 'Een e-mail sturen')}
              <ArrowRight size={16} aria-hidden="true" />
            </PillLink>
            <PillLink to="/contact" variant="onDark" size="lg">
              {tr('Prendre 15 min de démo', 'Book 15 min demo', 'Demo van 15 min boeken')}
            </PillLink>
          </RevealV2>
        </Container>
      </Section>
    </PublicShell>
  );
}
