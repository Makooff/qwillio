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
import { pick } from '../../../lib/locale';
import { TRIAL_DAYS } from '../../../pages/v2/pricing-plans';

/**
 * Le haut de l'accueil « Signal » (validé le 18/12/2026 en remplacement de
 * l'ancien hero), construit sur une page de référence fournie par le propriétaire :
 *   1. un ciel lavande et indigo qui se déforme lentement (MeshBackdrop) ;
 *   2. une grille de caractères qui suit le curseur au pixel (AsciiCursor) ;
 *   3. une rangée de métiers qui change case par case (NicheTicker) ;
 *   4. au défilement, le ciel tombe dans le noir, la barre de navigation
 *      s'inverse et le produit (deux iPhones en vraie 3D, qui se tournent
 *      vers le curseur) monte au premier plan.
 * « Démarrer » (les forfaits) vit dans SignalPlans : l'accueil le place après
 * les fonctions, un prix ne se juge qu'une fois qu'on sait ce qu'il achète.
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
              'Elle répond, réserve dans votre agenda connecté, vous passe les urgences et relance vos clients.',
              'She answers, books into your connected calendar, puts urgent calls through and follows up with your customers.',
              'Ze neemt op, boekt in uw gekoppelde agenda, verbindt dringende oproepen door en volgt uw klanten op.',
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
    </>
  );
}
