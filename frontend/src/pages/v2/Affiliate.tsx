import { ArrowRight, Share2, Wallet, UserPlus, type LucideIcon } from '../../components/icons';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import { pick } from '../../lib/locale';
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
  tone: 'indigo' | 'violet';
  title: string;
  desc: string;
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
      tone: 'indigo',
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
      tone: 'violet',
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
      tone: 'indigo',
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
  const tiers = [
    {
      name: tr('Tous les affiliés', 'Every affiliate', 'Alle affiliates'),
      desc: tr(
        'Dès le premier client actif. Pas de palier, pas de minimum de volume.',
        'From the very first active customer. No tier, no volume minimum.',
        'Vanaf de eerste actieve klant. Geen niveaus, geen minimumvolume.',
      ),
      rate: '30%',
      popular: true,
    },
  ];

  return (
    <PublicShell>
      {/* HERO: titre whisper à gauche, promesse à droite */}
      <Section aria-label={tr('Programme d\'affiliation', 'Affiliate program', 'Affiliateprogramma')} className="!pt-16 md:!pt-24">
        <Container className="grid lg:grid-cols-[1.4fr_1fr] gap-10 lg:gap-16 items-end">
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
          </RevealV2>
          <RevealV2 index={1}>
            <Lead className="max-w-[460px] pb-3 q2-body-text">
              {tr(
                'Pas de plafond. Pas de dégressivité. Pas de minimum mensuel. Recommandez Qwillio, vos commissions s\'accumulent chaque mois.',
                'No cap. No decay. No monthly minimum. Recommend Qwillio, your commissions accrue every month.',
                'Geen plafond. Geen dalend percentage. Geen maandelijks minimum. Beveel Qwillio aan en uw commissies lopen elke maand op.',
              )}
            </Lead>
          </RevealV2>
        </Container>
      </Section>

      {/* FONCTIONNEMENT: rangées hairline numérotées */}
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

          <ol className="border-t border-q2-plate" role="list">
            {steps.map((s, i) => (
              <RevealV2 key={s.num} index={i} as="li" className="border-b border-q2-plate">
                <div className="grid md:grid-cols-[110px_1fr_1.4fr] gap-4 md:gap-10 py-10 md:py-12 items-start">
                  <p className="q2-price text-q2-faint select-none tabular-nums" aria-hidden="true">
                    {s.num}
                  </p>
                  <div className="flex items-center gap-3 md:pt-1">
                    <s.icon
                      size={18}
                      aria-hidden="true"
                      className={`shrink-0 ${s.tone === 'indigo' ? 'text-q2-indigo' : 'text-q2-violet'}`}
                    />
                    <h3 className="q2-h3 text-q2-ink">{s.title}</h3>
                  </div>
                  <p className="text-q2-body text-[15px] leading-relaxed max-w-[440px] q2-body-text md:pt-1.5">
                    {s.desc}
                  </p>
                </div>
              </RevealV2>
            ))}
          </ol>
        </Container>
      </Section>

      {/* PALIERS: drenched indigo, rangées hairline, taux en tabular-nums */}
      <Section variant="drenched-indigo" aria-labelledby="tiers-heading">
        <Container>
          <RevealV2 className="mb-14">
            <Eyebrow tone="indigo" onDark className="mb-4">
              {tr('Paliers', 'Tiers', 'Niveaus')}
            </Eyebrow>
            <H2 id="tiers-heading" onDark className="max-w-[640px]">
              {tr(
                <>
                  Un taux unique. Sans palier.
                </>,
                <>
                  One flat rate. No tiers.
                </>,
                <>
                  Eén vast percentage. Geen niveaus.
                </>,
              )}
            </H2>
          </RevealV2>

          <ul className="border-t border-q2-graphite-d" role="list">
            {tiers.map((t, i) => (
              <RevealV2 key={t.name} index={i} as="li" className="border-b border-q2-graphite-d">
                <div className="grid md:grid-cols-[1fr_1fr_auto] gap-3 md:gap-10 py-8 md:py-10 items-baseline">
                  <p className="text-white text-lg font-medium tracking-tight">{t.name}</p>
                  <p className="text-q2-fog text-[15px] q2-body-text">{t.desc}</p>
                  {/* Le seul élément chromatique de la section drenched: le palier central */}
                  <p className={`q2-price md:text-right ${t.popular ? 'text-q2-lift' : 'text-white'}`}>{t.rate}</p>
                </div>
              </RevealV2>
            ))}
          </ul>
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
        variant="drenched-violet"
        aria-label={tr('Devenir affilié', 'Become an affiliate', 'Affiliate worden')}
        className="border-t border-q2-graphite-d"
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
            <PillLink to="/affiliate/dashboard" variant="chromatic" size="lg">
              {tr('Devenir affilié', 'Become an affiliate', 'Affiliate worden')}
              <ArrowRight size={16} aria-hidden="true" />
            </PillLink>
          </RevealV2>
        </Container>
      </Section>
    </PublicShell>
  );
}
