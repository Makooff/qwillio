import { ArrowRight } from '../../icons';
import { useLang } from '../../../stores/langStore';
import { PillLink } from '../Button';
import { formatEuro, pick } from '../../../lib/locale';
import { PLAN_MINUTES, PLAN_MONTHLY_EUR, TRIAL_DAYS, formatMinutes, type PlanId } from '../../../pages/v2/pricing-plans';

/** Les forfaits de l'accueil, sur fond noir. `adds` dit ce que chaque palier ajoute au précédent. */
export default function SignalPlans() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const plans: Array<{ id: PlanId; name: string; blurb: string; adds: string; featured?: boolean }> = [
    {
      id: 'solo', name: 'Solo',
      blurb: tr('Pour un indépendant qui ne veut plus rater d’appel pendant qu’il travaille.', 'For a sole trader who never wants to miss a call mid-job again.', 'Voor een zelfstandige die geen oproep meer wil missen tijdens het werk.'),
      adds: tr('Appels, rendez-vous, page de réservation, rappels et avis Google.', 'Calls, appointments, booking page, reminders and Google reviews.', 'Oproepen, afspraken, boekingspagina, herinneringen en Google-reviews.'),
    },
    {
      id: 'starter', name: 'Starter', featured: true,
      blurb: tr('Pour un commerce ou un cabinet qui décroche toute la journée.', 'For a shop or practice that takes calls all day long.', 'Voor een zaak of praktijk die de hele dag oproepen krijgt.'),
      adds: tr('Tout Solo, plus le chat sur votre site et par SMS.', 'Everything in Solo, plus chat on your website and by text.', 'Alles van Solo, plus chat op uw website en per sms.'),
    },
    {
      id: 'pro', name: 'Pro',
      blurb: tr('Pour une équipe qui veut remplir son agenda, pas seulement décrocher.', 'For a team that wants a full calendar, not just answered calls.', 'Voor een team dat een volle agenda wil, niet alleen opgenomen oproepen.'),
      adds: tr('Tout Starter, plus les places libérées, les rappels de retour, les relances et HubSpot.', 'Everything in Starter, plus freed slots, return reminders, follow-ups and HubSpot.', 'Alles van Starter, plus vrijgekomen plaatsen, terugkomherinneringen, opvolging en HubSpot.'),
    },
  ];

  return (
    <section data-register="drenched" aria-labelledby="signal-start" className="relative bg-q2-void py-20 md:py-28 text-white">
      <div className="mx-auto max-w-[1080px] px-5">
        <h2 id="signal-start" className="text-center text-[clamp(2rem,3.6vw,2.9rem)] font-medium tracking-[-0.03em]">
          {tr('Choisissez votre forfait', 'Choose your plan', 'Kies uw formule')}
        </h2>
        <p className="mt-3 text-center text-white/[0.66]">
          {tr(`${TRIAL_DAYS} jours d’essai, sans engagement.`, `${TRIAL_DAYS}-day trial, no commitment.`, `${TRIAL_DAYS} dagen proberen, zonder verbintenis.`)}
        </p>
        <ul className="mt-12 grid gap-4 md:grid-cols-[1fr_1.08fr_1fr]">
          {plans.map((p) => (
            <li key={p.id}
              className={`flex flex-col rounded-2xl border p-6 ${p.featured ? 'border-white/[0.22] bg-white/[0.06] md:-my-3 md:py-9' : 'border-white/[0.1] bg-white/[0.025]'}`}>
              <div className="flex items-baseline justify-between">
                <h3 className="text-lg font-semibold">{p.name}</h3>
                {p.featured && <span className="text-xs text-white/[0.66]">{tr('Conseillé', 'Recommended', 'Aanbevolen')}</span>}
              </div>
              <p className="mt-2 min-h-[3lh] text-sm leading-relaxed text-white/[0.66]">{p.blurb}</p>
              <p className="mt-6 flex items-baseline gap-1.5">
                <span className="text-[2rem] font-medium tracking-[-0.02em] tabular-nums">{formatEuro(PLAN_MONTHLY_EUR[p.id], lang)}</span>
                <span className="text-sm text-white/[0.6]">{tr('par mois', 'a month', 'per maand')}</span>
              </p>
              <p className="mt-1 text-sm text-white/[0.6]">
                {tr(`${formatMinutes(PLAN_MINUTES[p.id], lang)} min incluses`, `${formatMinutes(PLAN_MINUTES[p.id], lang)} min included`, `${formatMinutes(PLAN_MINUTES[p.id], lang)} min inbegrepen`)}
              </p>
              <p className="mb-6 mt-5 border-t border-white/[0.1] pt-5 text-sm leading-relaxed text-white/[0.8]">{p.adds}</p>
              <PillLink to="/register" variant={p.featured ? 'onDark' : 'chromatic'} className="mt-auto w-full justify-center">
                {tr('Commencer', 'Start', 'Beginnen')}
              </PillLink>
            </li>
          ))}
        </ul>
        <p className="mt-10 text-center">
          <PillLink to="/pricing" variant="chromatic">
            {tr('Voir tous les tarifs', 'See all pricing', 'Alle tarieven bekijken')}
            <ArrowRight size={15} aria-hidden="true" />
          </PillLink>
        </p>
      </div>
    </section>
  );
}
