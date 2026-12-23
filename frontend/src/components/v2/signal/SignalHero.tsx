import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowRight, Play } from '../../icons';
import { useLang } from '../../../stores/langStore';
import type { Lang } from '../../../i18n';
import HeroPhones from '../HeroPhones';
import { PillLink } from '../Button';
import TryVoiceButton from '../TryVoiceButton';
import MeshBackdrop from './MeshBackdrop';
import AsciiCursor from './AsciiCursor';
import NicheTicker from './NicheTicker';
import { SKY_FALLBACK_DARK, skyFallback } from './skyFallback';

/* three.js pèse lourd : il ne se charge que sur cette page, et seulement quand on y arrive */
const Phones3D = lazy(() => import('./Phones3D'));
import { formatEuro, pick } from '../../../lib/locale';
import { PLAN_MINUTES, PLAN_MONTHLY_EUR, TRIAL_DAYS, formatMinutes, type PlanId } from '../../../pages/v2/pricing-plans';

/**
 * Le haut de l'accueil « Signal » (validé le 18/12/2026 en remplacement de
 * l'ancien hero), construit sur une page de référence fournie par le propriétaire :
 *   1. un ciel lavande et indigo qui se déforme lentement (MeshBackdrop) ;
 *   2. une grille de caractères qui suit le curseur au pixel (AsciiCursor) ;
 *   3. une rangée de métiers qui change case par case (NicheTicker) ;
 *   4. au défilement, le ciel tombe dans le noir, la barre de navigation
 *      s'inverse et le produit (deux iPhones en vraie 3D, qui se tournent
 *      vers le curseur) monte au premier plan ;
 *   5. « Démarrer » : trois forfaits sur fond noir.
 */

const EASE = [0.16, 1, 0.3, 1] as const;

/** Les deux iPhones 3D : ils grandissent en montant au défilement ; sans WebGL, la version dessinée reprend. */
function PhoneStage({ lang }: { lang: Lang }) {
  const reduce = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const onFail = useCallback(() => setFailed(true), []);
  const { scrollYProgress } = useScroll({ target: stageRef, offset: ['start end', 'start 0.2'] });
  const scale = useTransform(scrollYProgress, [0, 1], reduce ? [1, 1] : [0.88, 1]);
  const lift = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [70, 0]);

  return (
    <div ref={stageRef} className="relative mx-auto w-full max-w-[1280px] px-2 sm:px-5">
      <motion.div style={{ scale, y: lift }}>
        {failed ? (
          <HeroPhones lang={lang} frameClassName="max-w-[860px]" />
        ) : (
          <Suspense fallback={<div className="h-[clamp(560px,64vw,920px)]" />}>
            <Phones3D lang={lang} onFail={onFail} className="h-[clamp(560px,64vw,920px)] w-full" />
          </Suspense>
        )}
      </motion.div>
    </div>
  );
}

export default function SignalHero() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const skyRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [sky] = useState(skyFallback);
  const dark = sky === SKY_FALLBACK_DARK;
  useEffect(() => { void import('./Phones3D'); }, []);

  const enter = (i: number) =>
    reduce ? {} : { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, ease: EASE, delay: 0.08 + i * 0.07 } };

  const plans: Array<{ id: PlanId; name: string; blurb: string; featured?: boolean }> = [
    { id: 'solo', name: 'Solo', blurb: tr('Pour un indépendant qui ne veut plus rater d’appel pendant qu’il travaille.', 'For a sole trader who never wants to miss a call mid-job again.', 'Voor een zelfstandige die geen oproep meer wil missen tijdens het werk.') },
    { id: 'starter', name: 'Starter', blurb: tr('Pour un commerce ou un cabinet qui décroche toute la journée.', 'For a shop or practice that takes calls all day long.', 'Voor een zaak of praktijk die de hele dag oproepen krijgt.'), featured: true },
    { id: 'pro', name: 'Pro', blurb: tr('Pour une équipe, plusieurs agendas et un volume d’appels soutenu.', 'For a team, several calendars and a steady flow of calls.', 'Voor een team, meerdere agenda’s en een stevig belvolume.') },
  ];

  return (
    <>
      {/* ── LE CIEL : hero + montée du produit, sur un seul fond ── */}
      <div ref={skyRef} className="relative -mt-16 overflow-hidden" style={{ background: dark ? '#0d0b2f' : '#2a2470' }}>
        {/* le ciel en CSS, le même que l'écran d'attente de la route : la page
            arrive sans saut, puis le shader se fond par-dessus */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[100svh]" style={{ background: sky }} />
        {/* le shader s'arrête là où le fondu devient noir opaque (72svh + 48 % du
            reste, soit ~37svh + 48 % du conteneur) : en dessous il calculait,
            à chaque image, des pixels que personne ne voyait */}
        <div className="absolute inset-x-0 top-0 h-[calc(38svh+49%)]">
          <MeshBackdrop />
        </div>
        {/* le ciel tombe dans le noir sous le hero */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 top-[72svh] bg-[linear-gradient(to_bottom,rgb(8_9_10/0)_0%,rgb(8_9_10/0.55)_22%,rgb(8_9_10)_48%)]" />
        {/* la barre passe en version sombre dès qu'elle survole la partie noire */}
        <div aria-hidden="true" data-nav-dark className="pointer-events-none absolute inset-x-0 bottom-0 top-[calc(72svh+22rem)]" />
        <AsciiCursor targetRef={skyRef} />

        <section className="relative flex min-h-[88svh] flex-col items-center px-5 pt-[calc(4rem+6svh)] text-center sm:pt-[calc(4rem+11svh)]">
          <motion.h1 id="hero-heading" {...enter(1)} className="max-w-[15ch] text-[clamp(2.6rem,6vw,4.6rem)] font-medium leading-[1.02] tracking-[-0.035em] text-q2-ink">
            {tr('Chaque appel décroché, à toute heure', 'Every call answered, at any hour', 'Elke oproep opgenomen, op elk uur')}
          </motion.h1>
          <motion.p data-hero-lead {...enter(2)} className="mt-5 max-w-[46ch] text-[clamp(1rem,1.3vw,1.15rem)] leading-relaxed text-q2-graphite">
            {tr(
              'Elle répond, réserve dans votre agenda connecté, vous passe les urgences et vous résume chaque appel. Pour tous les métiers.',
              'She answers, books into your connected calendar, puts urgent calls through and sums up every call. For every trade.',
              'Ze neemt op, boekt in uw gekoppelde agenda, verbindt dringende oproepen door en vat elke oproep samen. Voor elk beroep.',
            )}
          </motion.p>
          <motion.div {...enter(3)} className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <PillLink to="/register" variant="primary" size="lg">
              {tr(`Essayer ${TRIAL_DAYS} jours`, `Try it for ${TRIAL_DAYS} days`, `${TRIAL_DAYS} dagen proberen`)}
              <ArrowRight size={15} aria-hidden="true" />
            </PillLink>
            <TryVoiceButton variant="outline">
              <Play size={13} fill="currentColor" aria-hidden="true" />
              {tr('L’entendre décrocher', 'Hear her answer', 'Luister hoe ze opneemt')}
            </TryVoiceButton>
          </motion.div>

          <motion.div {...enter(4)} className="mt-auto w-full max-w-[1080px] pb-14 pt-16">
            <NicheTicker lang={lang} />
          </motion.div>
        </section>

        <section aria-label={tr('Une journée d’appels', 'A day of calls', 'Een dag vol oproepen')} className="relative pb-28 pt-2">
          <PhoneStage lang={lang} />
        </section>
      </div>

      {/* ── DÉMARRER : sur fond noir, comme la fin de la référence ── */}
      <section data-register="drenched" aria-labelledby="signal-start" className="relative bg-q2-void pb-28 pt-10 text-white">
        <div className="mx-auto max-w-[1080px] px-5">
          <h2 id="signal-start" className="text-center text-[clamp(2rem,3.6vw,2.9rem)] font-medium tracking-[-0.03em]">
            {tr('Démarrer', 'Get started', 'Aan de slag')}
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
                  {p.featured && <span className="text-xs text-white/[0.66]">{tr('Le plus choisi', 'Most chosen', 'Meest gekozen')}</span>}
                </div>
                <p className="mt-2 min-h-[3lh] text-sm leading-relaxed text-white/[0.66]">{p.blurb}</p>
                <p className="mt-6 flex items-baseline gap-1.5">
                  <span className="text-[2rem] font-medium tracking-[-0.02em] tabular-nums">{formatEuro(PLAN_MONTHLY_EUR[p.id], lang)}</span>
                  <span className="text-sm text-white/[0.6]">{tr('par mois', 'a month', 'per maand')}</span>
                </p>
                <p className="mt-1 text-sm text-white/[0.6]">
                  {tr(`${formatMinutes(PLAN_MINUTES[p.id], lang)} min incluses`, `${formatMinutes(PLAN_MINUTES[p.id], lang)} min included`, `${formatMinutes(PLAN_MINUTES[p.id], lang)} min inbegrepen`)}
                </p>
                <PillLink to="/register" variant={p.featured ? 'onDark' : 'chromatic'} className="mt-6 w-full justify-center">
                  {tr('Commencer', 'Start', 'Beginnen')}
                </PillLink>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
