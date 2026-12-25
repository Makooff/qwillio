import { useId, useState } from 'react';
import { ArrowRight, Link2, Share2, Wallet, UserPlus, type LucideIcon } from '../../components/icons';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import { formatEuro, pick } from '../../lib/locale';
import { PLAN_MONTHLY_EUR, type PlanId } from './pricing-plans';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, H2, Lead } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import RevealV2 from '../../components/v2/RevealV2';
import FaqAccordion, { type FaqEntry } from '../../components/v2/FaqAccordion';

/* Affiliate V2 « Papier & Signal », voir DA/v2-direction.md.
   Copie FR/EN/NL, useSEO, paliers et FAQ portés de la V1 (pages/Affiliate.tsx).
   L'état d'ouverture de la FAQ est désormais tenu par FaqAccordion. */

interface Step {
  num: string;
  icon: LucideIcon;
  bg: string;
  span: string;
  title: string;
  desc: string;
}

/* Le taux par défaut du backend (Affiliate.commissionPct). */
const RATE = 0.3;
const PLANS: { id: PlanId; name: string }[] = [
  { id: 'solo', name: 'Solo' },
  { id: 'starter', name: 'Starter' },
  { id: 'pro', name: 'Pro' },
  { id: 'enterprise', name: 'Enterprise' },
];
const commission = (id: PlanId, clients = 1) => Math.round(PLAN_MONTHLY_EUR[id] * RATE * clients * 100) / 100;

/* Le calcul de la page, posé sur les prix publics: rien n'y est promis d'autre
   que 30 % du forfait mensuel, multiplié par le nombre de clients. */
function CommissionCalculator() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const [plan, setPlan] = useState<PlanId>('starter');
  const [clients, setClients] = useState(5);
  const id = useId();
  return (
    <div className="q2-brand rounded-2xl p-6 sm:p-9">
      <p className="text-[15px] font-medium">{tr('Votre commission par mois', 'Your commission per month', 'Uw commissie per maand')}</p>
      <p className="mt-2 text-[clamp(2.75rem,6vw,4.25rem)] font-medium leading-none tracking-[-0.04em] tabular-nums" aria-live="polite">
        {formatEuro(commission(plan, clients), lang, 2)}
      </p>

      <fieldset className="mt-9">
        <legend className="mb-3 text-sm">{tr('Forfait de vos clients', 'Your customers’ plan', 'Abonnement van uw klanten')}</legend>
        <div className="flex flex-wrap gap-2">
          {PLANS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={plan === p.id}
              onClick={() => setPlan(p.id)}
              className={`min-h-[44px] rounded-full border px-4 text-sm font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#7349fe] ${plan === p.id ? 'border-white bg-white text-q2-void' : 'border-white/45 text-white hover:border-white'}`}
            >
              {p.name}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="mt-8">
        <label htmlFor={id} className="flex items-baseline justify-between text-sm">
          {tr('Clients recommandés', 'Referred customers', 'Doorverwezen klanten')}
          <span className="text-xl font-medium tabular-nums">{clients}</span>
        </label>
        <input
          id={id}
          type="range"
          min={1}
          max={30}
          value={clients}
          onChange={(e) => setClients(Number(e.target.value))}
          className="q2-range mt-3 w-full"
          style={{ backgroundSize: `${((clients - 1) / 29) * 100}% 6px, 100% 6px` }}
        />
      </div>

      <p className="mt-6 text-sm leading-relaxed">
        {tr(
          'Calcul sur le forfait mensuel public, tant que ces clients restent actifs.',
          'Based on the public monthly price, for as long as those customers stay active.',
          'Berekend op de openbare maandprijs, zolang die klanten actief blijven.',
        )}
      </p>
    </div>
  );
}

export default function Affiliate() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);

  useSEO({
    title: tr('Programme d\'affiliation · Qwillio', 'Affiliate program · Qwillio', 'Affiliateprogramma · Qwillio'),
    description: tr(
      'Gagnez 30% de commission récurrente. Aucun plafond.',
      'Earn 30% recurring commission. No cap.',
      'Verdien 30% terugkerende commissie. Zonder plafond.',
    ),
    canonical: 'https://qwillio.com/affiliate',
  });

  const steps: Step[] = [
    {
      num: '01',
      bg: 'bg-[color:var(--q2-tint-indigo)]',
      span: 'md:col-span-5',
      icon: UserPlus,
      title: tr('Inscrivez-vous', 'Sign up', 'Schrijf u in'),
      desc: tr(
        'Compte affilié créé en 30 secondes. Obtenez votre lien unique.',
        'Affiliate account created in 30 seconds. Get your unique link.',
        'Uw affiliateaccount staat klaar in 30 seconden. U krijgt meteen uw unieke link.',
      ),
    },
    {
      num: '02',
      bg: 'bg-[color:var(--q2-tint-violet)]',
      span: 'md:col-span-7',
      icon: Share2,
      title: tr('Partagez', 'Share', 'Deel uw link'),
      desc: tr(
        'Lien dans vos emails, sur LinkedIn, votre site. Tracking automatique.',
        'Link in your emails, LinkedIn, your site. Automatic tracking.',
        'In uw e-mails, op LinkedIn, op uw website. De tracking verloopt automatisch.',
      ),
    },
    {
      num: '03',
      bg: 'bg-q2-canvas border border-q2-card-line',
      span: 'md:col-span-12',
      icon: Wallet,
      title: tr('Gagnez', 'Earn', 'Verdien'),
      /* Le backend n'automatise aucun versement (Prisma: les commissions sont
         ENREGISTRÉES, « no payout is automated »): dire « encaissez chaque
         mois » promettait un paiement mensuel qui n'existe pas. Ce qui est
         vrai : les commissions se cumulent à chaque facture payée, et le
         versement se fait par virement, sur demande. */
      desc: tr(
        '30 % de chaque facture payée par vos filleuls, à vie, cumulé automatiquement. Versement par virement, sur demande.',
        '30% of every invoice your referrals pay, for life, accrued automatically. Payout by bank transfer, on request.',
        '30% van elke factuur die uw doorverwezen klanten betalen, levenslang, automatisch opgeteld. Uitbetaling per overschrijving, op aanvraag.',
      ),
    },
  ];

  const faqs: FaqEntry[] = tr(
    [
        { q: 'Quel est le taux de commission ?', a: '30% du MRR de chaque client recommandé, cumulé chaque mois tant que le client reste actif. Pas de plafond, pas de dégressivité.' },
        { q: 'Comment suis-je payé ?', a: 'Vos commissions s\'accumulent automatiquement dès qu\'un filleul paie une facture, et sont visibles en temps réel dans votre espace affilié. Le versement se fait par virement, sur demande.' },
        { q: 'Y a-t-il un cookie de tracking ?', a: 'Oui, 90 jours. Si un prospect clique sur votre lien puis souscrit dans les 90 jours, la commission vous revient.' },
        { q: 'Puis-je faire de l\'affiliation et être client ?', a: 'Bien sûr. Beaucoup de nos meilleurs affiliés sont des clients qui recommandent l\'outil qu\'ils utilisent eux-mêmes.' },
      ],
    [
        { q: 'What is the commission rate?', a: '30% of recurring revenue from each referred customer, accrued every month for as long as they stay active. No cap, no decay.' },
        { q: 'How am I paid?', a: 'Commissions accrue automatically as soon as a referral pays an invoice, and show live in your affiliate dashboard. Payout is by bank transfer, on request.' },
        { q: 'Is there a tracking cookie?', a: 'Yes, 90 days. If a prospect clicks your link and subscribes within 90 days, the commission goes to you.' },
        { q: 'Can I be both an affiliate and a customer?', a: 'Of course. Many of our best affiliates are customers who recommend the tool they use themselves.' },
      ],
    [
        { q: 'Hoeveel commissie krijg ik?', a: '30% van de maandelijkse omzet van elke doorverwezen klant, elke maand opgeteld zolang de klant actief blijft. Geen plafond, geen dalend percentage.' },
        { q: 'Hoe word ik betaald?', a: 'Uw commissies worden automatisch opgeteld zodra een doorverwezen klant een factuur betaalt, en u volgt ze live in uw affiliateruimte. De uitbetaling gebeurt per overschrijving, op aanvraag.' },
        { q: 'Is er een trackingcookie?', a: 'Ja, 90 dagen. Klikt iemand op uw link en neemt die persoon binnen 90 dagen een abonnement, dan is de commissie voor u.' },
        { q: 'Kan ik affiliate en klant tegelijk zijn?', a: 'Natuurlijk. Veel van onze beste affiliates zijn klanten die de tool aanraden die ze zelf gebruiken.' },
      ],
  );

  /* Un taux unique. Le backend ne connaît aucun palier : chaque affilié a un
     `commissionPct` (0,30 par défaut, « the code and the rate are not »
     modifiables via l'API) et aucune logique Gold/Platinum n'existe côté
     serveur. Afficher 35 % / 40 % promettait un taux qui n'aurait jamais été
     versé — le même défaut que la page Partenaires corrigé le 02/10. */
  const flatRate = tr(
    'Dès le premier client actif. Pas de palier, pas de minimum de volume.',
    'From the very first active customer. No tier, no volume minimum.',
    'Vanaf de eerste actieve klant. Geen niveaus, geen minimumvolume.',
  );

  return (
    <PublicShell>
      {/* HERO: titre whisper à gauche, promesse à droite */}
      <Section aria-label={tr('Programme d\'affiliation', 'Affiliate program', 'Affiliateprogramma')} className="!pt-16 md:!pt-24">
        <Container className="grid lg:grid-cols-[1.1fr_1fr] gap-10 lg:gap-16 items-center">
          <RevealV2>
            <Eyebrow tone="violet" className="mb-6">
              {tr('Programme d\'affiliation', 'Affiliate program', 'Affiliateprogramma')}
            </Eyebrow>
            <Display>
              {tr(
                <>
                  30&nbsp;% de commission.
                  <br />
                  À vie.
                </>,
                <>
                  30% commission.
                  <br />
                  For life.
                </>,
                <>
                  30% commissie.
                  <br />
                  Levenslang.
                </>,
              )}
            </Display>
            <Lead className="max-w-[460px] mt-7 q2-body-text">
              {tr(
                'Pas de plafond. Pas de dégressivité. Pas de minimum mensuel. Recommandez Qwillio, vos commissions s\'accumulent chaque mois.',
                'No cap. No decay. No monthly minimum. Recommend Qwillio, your commissions accrue every month.',
                'Geen plafond. Geen dalend percentage. Geen maandelijks minimum. Beveel Qwillio aan en uw commissies lopen elke maand op.',
              )}
            </Lead>
            <PillLink to="/affiliate/dashboard" variant="primary" size="lg" className="mt-8">
              {tr('Devenir affilié', 'Become an affiliate', 'Affiliate worden')}
              <ArrowRight size={16} aria-hidden="true" />
            </PillLink>
          </RevealV2>
          <RevealV2 index={1}>
            <CommissionCalculator />
          </RevealV2>
        </Container>
      </Section>

      {/* FONCTIONNEMENT: trois cartes, chacune montre son geste */}
      <Section variant="band" hairline aria-labelledby="how-heading" className="relative">
        <Container>
          <RevealV2 className="mb-14">
            <Eyebrow tone="neutral" className="mb-4">
              {tr('Fonctionnement', 'How it works', 'Hoe het werkt')}
            </Eyebrow>
            <H2 id="how-heading" className="max-w-[700px]">
              {tr(
                <>
                  Trois étapes. <span className="text-q2-body">Vos gains comptabilisés en direct.</span>
                </>,
                <>
                  Three steps. <span className="text-q2-body">Your earnings tallied live.</span>
                </>,
                <>
                  Drie stappen. <span className="text-q2-body">Uw inkomsten, live bijgehouden.</span>
                </>,
              )}
            </H2>
          </RevealV2>

          <ol className="grid gap-5 md:grid-cols-12" role="list">
            {steps.map((s, i) => (
              <RevealV2 key={s.num} index={i} as="li" className={`rounded-2xl p-6 sm:p-9 ${s.bg} ${s.span} ${i === 2 ? 'grid items-center gap-8 lg:grid-cols-2 lg:gap-14' : 'flex flex-col justify-between gap-9'}`}>
                <div>
                  <span className="q2-brand mb-6 inline-flex h-12 w-12 items-center justify-center rounded-full" aria-hidden="true">
                    <s.icon size={22} />
                  </span>
                  <h3 className="q2-h3 text-q2-ink">{s.title}</h3>
                  <p className="mt-3 max-w-[480px] text-base leading-relaxed text-q2-body q2-body-text">{s.desc}</p>
                </div>
                {i === 0 && (
                  <p className="flex min-w-0 items-center gap-3 rounded-full bg-q2-canvas px-5 py-3.5 text-sm text-q2-ink" aria-hidden="true">
                    <Link2 size={18} className="shrink-0 text-q2-indigo" />
                    <span className="truncate">{tr('Votre lien unique', 'Your unique link', 'Uw unieke link')}</span>
                  </p>
                )}
                {i === 1 && (
                  <p className="flex flex-wrap gap-2.5" aria-hidden="true">
                    {['E-mail', 'LinkedIn', tr('Votre site', 'Your website', 'Uw website')].map((c) => (
                      <span key={c} className="rounded-full bg-q2-canvas px-5 py-3.5 text-sm text-q2-ink">{c}</span>
                    ))}
                  </p>
                )}
                {i === 2 && (
                  <dl>
                    {PLANS.map((p) => (
                      <div key={p.id} className="flex items-baseline justify-between gap-4 border-b border-q2-plate py-3.5 last:border-0">
                        <dt className="text-[15px] text-q2-body">
                          <span className="font-medium text-q2-ink">{p.name}</span>, {formatEuro(PLAN_MONTHLY_EUR[p.id], lang)}{tr('/mois', '/month', '/maand')}
                        </dt>
                        <dd className="text-lg font-medium tabular-nums text-[color:var(--q2-indigo-ink)]">+{formatEuro(commission(p.id), lang, 2)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </RevealV2>
            ))}
          </ol>
        </Container>
      </Section>

      {/* TAUX UNIQUE: une seule ligne, une seule carte */}
      <Section aria-labelledby="tiers-heading" className="!pb-0 md:!pb-0 lg:!pb-0">
        <Container>
          <RevealV2 className="grid items-center gap-8 rounded-2xl bg-[color:var(--q2-tint-violet)] p-6 sm:p-9 md:grid-cols-[1.4fr_auto] lg:p-14">
            <div>
              <H2 id="tiers-heading" className="max-w-[640px]">
                {tr('Un taux unique. Sans palier.', 'One flat rate. No tiers.', 'Eén vast percentage. Geen niveaus.')}
              </H2>
              <p className="mt-4 max-w-[480px] text-base leading-relaxed text-q2-body q2-body-text">{flatRate}</p>
            </div>
            <p className="text-[clamp(5rem,13vw,9.5rem)] font-medium leading-none tracking-[-0.05em] tabular-nums text-[color:var(--q2-violet-ink)]">
              {tr('30 %', '30%', '30%')}
            </p>
          </RevealV2>
        </Container>
      </Section>

      {/* FAQ: accordéon hairline, un item ouvert à la fois */}
      <Section aria-labelledby="faq-heading">
        <Container className="grid lg:grid-cols-[1fr_1.5fr] gap-10 lg:gap-20 items-start">
          <RevealV2>
            <Eyebrow tone="neutral" className="mb-4">
              FAQ
            </Eyebrow>
            <H2 id="faq-heading" className="max-w-[320px]">
              {tr('Questions fréquentes.', 'Frequently asked.', 'Veelgestelde vragen.')}
            </H2>
          </RevealV2>
          <RevealV2 index={1}>
            <FaqAccordion items={faqs} />
          </RevealV2>
        </Container>
      </Section>

      {/* CTA FINAL: drenched, une seule action chromatique */}
      <Section
        variant="brand"
        aria-label={tr('Devenir affilié', 'Become an affiliate', 'Affiliate worden')}
      >
        <Container className="grid lg:grid-cols-[1.5fr_1fr] gap-10 items-end">
          <RevealV2>
            <Display as="h2" onDark>
              {tr(
                <>
                  Prêt à recommander
                  <br />
                  Qwillio&nbsp;?
                </>,
                <>
                  Ready to refer
                  <br />
                  Qwillio?
                </>,
                <>
                  Klaar om Qwillio
                  <br />
                  aan te bevelen?
                </>,
              )}
            </Display>
          </RevealV2>
          <RevealV2 index={1} className="flex flex-col items-start gap-5 lg:items-end pb-2">
            <p className="text-q2-fog text-[15px] leading-relaxed max-w-[320px] lg:text-right q2-body-text">
              {tr(
                'Compte créé en 30 secondes. Lien unique immédiat.',
                'Account in 30 seconds. Unique link instantly.',
                'Uw account staat klaar in 30 seconden. U krijgt meteen uw unieke link.',
              )}
            </p>
            <PillLink to="/affiliate/dashboard" variant="onDark" size="lg">
              {tr('Devenir affilié', 'Become an affiliate', 'Affiliate worden')}
              <ArrowRight size={16} aria-hidden="true" />
            </PillLink>
          </RevealV2>
        </Container>
      </Section>
    </PublicShell>
  );
}
