import { useEffect, useRef } from 'react';
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion';
import { ArrowRight, Play } from '../../components/icons';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import type { Lang } from '../../i18n';
import PublicShell from '../../components/v2/PublicShell';
import HeroPhones from '../../components/v2/HeroPhones';
import { PillLink } from '../../components/v2/Button';
import TryVoiceButton from '../../components/v2/TryVoiceButton';
import MeshBackdrop from '../../components/v2/signal/MeshBackdrop';
import AsciiCursor from '../../components/v2/signal/AsciiCursor';
import NicheTicker from '../../components/v2/signal/NicheTicker';
import { formatEuro, pick } from '../../lib/locale';
import { PLAN_MINUTES, PLAN_MONTHLY_EUR, TRIAL_DAYS, formatMinutes, type PlanId } from './pricing-plans';

/**
 * Accueil « Signal », version d'essai (non référencée, non liée au menu).
 * Construite sur le modèle d'une page de référence fournie par le propriétaire :
 *   1. un ciel lavande et indigo qui se déforme lentement (MeshBackdrop) ;
 *   2. une grille de caractères qui suit le curseur au pixel (AsciiCursor) ;
 *   3. une rangée de métiers qui change case par case (NicheTicker) ;
 *   4. au défilement, le ciel tombe dans le noir, la barre de navigation
 *      s'inverse et le produit (les deux iPhones, agrandis, qui suivent le
 *      curseur) monte au premier plan ;
 *   5. « Démarrer » : trois forfaits sur fond noir.
 * Rien de l'accueil actuel n'est touché : cette page se compare à côté.
 */

const EASE = [0.16, 1, 0.3, 1] as const;

/** Les deux téléphones penchent vers le curseur, avec un ressort, jamais d'un coup. */
function TiltingPhones({ lang }: { lang: Lang }) {
  const reduce = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rotY = useSpring(useTransform(mx, [-1, 1], [-9, 9]), { stiffness: 90, damping: 18, mass: 0.6 });
  const rotX = useSpring(useTransform(my, [-1, 1], [7, -7]), { stiffness: 90, damping: 18, mass: 0.6 });
  const shiftX = useSpring(useTransform(mx, [-1, 1], [-14, 14]), { stiffness: 70, damping: 20 });

  /* la montée au défilement : le produit grandit en arrivant, comme la fenêtre de la référence */
  const { scrollYProgress } = useScroll({ target: stageRef, offset: ['start end', 'start 0.25'] });
  const scale = useTransform(scrollYProgress, [0, 1], reduce ? [1, 1] : [0.86, 1]);
  const lift = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [60, 0]);

  useEffect(() => {
    if (reduce) return;
    if (typeof matchMedia !== 'undefined' && !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const onMove = (e: PointerEvent) => {
      mx.set((e.clientX / window.innerWidth) * 2 - 1);
      my.set((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [reduce, mx, my]);

  return (
    <div ref={stageRef} className="relative mx-auto w-full max-w-[1100px] px-5" style={{ perspective: 1800 }}>
      <motion.div style={{ scale, y: lift, rotateX: rotX, rotateY: rotY, x: shiftX, transformStyle: 'preserve-3d' }}>
        <HeroPhones lang={lang} frameClassName="max-w-[860px]" />
      </motion.div>
      {/* l'ombre portée suit le geste à l'opposé, c'est elle qui fait croire au relief */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[18%] -bottom-6 h-16 rounded-[50%] bg-black/50 blur-2xl"
        style={{ x: useTransform(shiftX, (v) => -v * 1.4) }}
      />
    </div>
  );
}

export default function HomeSignal() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  useSEO({ title: tr('Qwillio, aperçu Signal', 'Qwillio, Signal preview', 'Qwillio, Signal-voorbeeld'), noindex: true });
  const skyRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  const enter = (i: number) =>
    reduce ? {} : { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, ease: EASE, delay: 0.08 + i * 0.07 } };

  const plans: Array<{ id: PlanId; name: string; blurb: string; featured?: boolean }> = [
    { id: 'solo', name: 'Solo', blurb: tr('Pour un indépendant qui ne veut plus rater d’appel pendant qu’il travaille.', 'For a sole trader who never wants to miss a call mid-job again.', 'Voor een zelfstandige die geen oproep meer wil missen tijdens het werk.') },
    { id: 'starter', name: 'Starter', blurb: tr('Pour un commerce ou un cabinet qui décroche toute la journée.', 'For a shop or practice that takes calls all day long.', 'Voor een zaak of praktijk die de hele dag oproepen krijgt.'), featured: true },
    { id: 'pro', name: 'Pro', blurb: tr('Pour une équipe, plusieurs agendas et un volume d’appels soutenu.', 'For a team, several calendars and a steady flow of calls.', 'Voor een team, meerdere agenda’s en een stevig belvolume.') },
  ];

  return (
    <PublicShell>
      {/* ── LE CIEL : hero + montée du produit, sur un seul fond ── */}
      <div ref={skyRef} className="relative -mt-16 overflow-hidden bg-[linear-gradient(160deg,#cbc6ff_0%,#f2f2ff_35%,#948df9_70%,#2e33d1_100%)]">
        <div className="absolute inset-0">
          <MeshBackdrop />
        </div>
        {/* le ciel tombe dans le noir sous le hero */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 top-[72svh] bg-[linear-gradient(to_bottom,rgb(8_9_10/0)_0%,rgb(8_9_10/0.55)_22%,rgb(8_9_10)_48%)]" />
        {/* la barre passe en version sombre dès qu'elle survole la partie noire */}
        <div aria-hidden="true" data-nav-dark className="pointer-events-none absolute inset-x-0 bottom-0 top-[calc(72svh+22rem)]" />
        <AsciiCursor targetRef={skyRef} />

        <section className="relative flex min-h-[88svh] flex-col items-center px-5 pt-[calc(4rem+6svh)] text-center sm:pt-[calc(4rem+11svh)]">
          <motion.img {...enter(0)} src="/app-icon.svg" alt="" width={64} height={64} className="h-16 w-16 rounded-[18px] shadow-[0_10px_30px_-12px_rgba(46,51,209,0.55)]" />
          <motion.h1 {...enter(1)} className="mt-7 max-w-[15ch] text-[clamp(2.6rem,6vw,4.6rem)] font-medium leading-[1.02] tracking-[-0.035em] text-q2-ink">
            {tr('Chaque appel décroché, à toute heure', 'Every call answered, at any hour', 'Elke oproep opgenomen, op elk uur')}
          </motion.h1>
          <motion.p {...enter(2)} className="mt-5 max-w-[46ch] text-[clamp(1rem,1.3vw,1.15rem)] leading-relaxed text-q2-graphite">
            {tr(
              'Elle répond, réserve dans votre agenda, vous passe les urgences et vous résume chaque appel. Pour tous les métiers.',
              'She answers, books into your calendar, puts urgent calls through and sums up every call. For every trade.',
              'Ze neemt op, boekt in uw agenda, verbindt dringende oproepen door en vat elke oproep samen. Voor elk beroep.',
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
          <TiltingPhones lang={lang} />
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
    </PublicShell>
  );
}
