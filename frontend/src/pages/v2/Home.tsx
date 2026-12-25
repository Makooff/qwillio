import { useRef } from 'react';

import { ArrowRight, CalendarCheck, Users, MessageCircle, PhoneForwarded } from '../../components/icons';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import PublicShell from '../../components/v2/PublicShell';
import SignalHero from '../../components/v2/signal/SignalHero';
import SignalPlans from '../../components/v2/signal/SignalPlans';
import { Container, Section, Eyebrow, Display, H2 } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import RevealV2 from '../../components/v2/RevealV2';

import CircularReceptionists from '../../components/v2/CircularReceptionists';
import { LaunchSteps } from '../../components/v2/MarketingSections';
import { AgendaSection, ChannelsSection, FeatureIndex } from '../../components/v2/HomeSections';
import TextReveal from '../../components/v2/motion/TextReveal';
import PinnedScene from '../../components/v2/motion/PinnedScene';
import { formatEuro, pick } from '../../lib/locale';
import { PLAN_MONTHLY_EUR } from './pricing-plans';

export default function Home() {
  const { lang } = useLang();
  /* Repère du cadre qui passe d'une étape à l'autre dans « Pendant l'appel ». */
  const duringRef = useRef<HTMLDivElement>(null);
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  useSEO({
    title: tr('Qwillio, réceptionniste IA pour les PME belges et françaises', 'Qwillio, AI receptionist for Belgian and French businesses', "Qwillio, AI-receptionist voor Belgische kmo's"),
    description: tr('Qwillio répond aux appels, réserve dans votre agenda Google ou Outlook connecté et vous passe les urgences. En français, néerlandais ou anglais. À partir de 99 € par mois, 7 jours d’essai.', 'Qwillio answers calls, books into your connected Google or Outlook calendar and hands urgent calls to you. In French, Dutch or English. From €99 a month, 7-day trial.', `Qwillio neemt uw oproepen aan, plant afspraken in uw gekoppelde Google- of Outlook-agenda en verbindt dringende oproepen met u door. In het Nederlands, Frans of Engels. Vanaf ${formatEuro(PLAN_MONTHLY_EUR.solo, 'nl')} per maand, 7 dagen gratis proberen.`),
    canonical: 'https://qwillio.com/',
  });

  /* Ce qu'elle accomplit pendant un appel: chaque ligne est un outil réel du
     runtime (checkAvailability, bookAppointment, SMS, warm transfer). */
  /* Ce qu'elle fait d'un appel: quatre verbes, et le rendez-vous n'en est
     qu'un (stratégie du 23/11). Chaque ligne décrit un comportement du
     produit, sans promesse qu'il ne tient pas: l'agenda dépend de la
     connexion, le SMS des canaux activés. */
  const during = [
    {
      icon: MessageCircle,
      title: tr('Elle répond', 'She answers', 'Ze antwoordt'),
      desc: tr('Horaires, prix, accès, délais: elle répond depuis ce que vous lui avez appris. Ce qu’elle ne sait pas, elle ne l’invente pas, elle vous le remonte.', 'Hours, prices, directions, lead times: she answers from what you taught her. What she does not know, she does not make up, she flags it to you.', 'Openingsuren, prijzen, bereikbaarheid, wachttijden: ze antwoordt op basis van wat u haar hebt geleerd. Wat ze niet weet, verzint ze niet. Ze geeft het aan u door.'),
    },
    {
      icon: CalendarCheck,
      title: tr('Elle agit', 'She acts', 'Ze handelt'),
      desc: tr('Avec votre agenda Google ou Outlook connecté, elle vérifie le créneau et réserve avant de raccrocher. Pour déplacer ou annuler un rendez-vous existant, elle procède après vérification de l’identité de l’appelant.', 'With your Google or Outlook calendar connected, she checks the slot and books before hanging up. To reschedule or cancel an existing booking, she proceeds after verification of the caller’s identity.', 'Met uw gekoppelde Google- of Outlook-agenda kijkt ze het tijdslot na en boekt ze nog voor ze inhaakt. Een bestaande afspraak verplaatsen of annuleren doet ze pas nadat ze heeft nagegaan wie er belt.'),
    },
    {
      icon: PhoneForwarded,
      title: tr('Elle passe la main', 'She hands over', 'Ze geeft door'),
      desc: tr('Une urgence vous est passée avec un résumé de la situation. Sinon, elle prend le message avec son destinataire et le moment où rappeler.', 'An urgent call is put through to you with a summary. Otherwise she takes the message, who it is for and when to call back.', 'Een dringende oproep verbindt ze met u door, samen met een korte samenvatting. Anders noteert ze het bericht, voor wie het is en wanneer u best terugbelt.'),
    },
    {
      icon: Users,
      title: tr('Elle vous rend compte', 'She reports back', 'Ze brengt verslag uit'),
      desc: tr('Chaque appel arrive résumé, le contact est enregistré, et vos habitués sont reconnus à l’appel suivant: elle ne redemande pas ce qu’elle sait.', 'Every call arrives summarised, the contact is saved, and your regulars are recognised next time: she never asks twice for what she knows.', 'Elke oproep komt samengevat binnen, het contact wordt bewaard en vaste klanten herkent ze bij de volgende oproep: wat ze al weet, vraagt ze niet opnieuw.'),
    },
  ];

  return (
    <PublicShell>
      {/* ── HERO « Signal » : ciel animé, sillage de caractères au curseur, iPhones 3D, forfaits ── */}
      <SignalHero />

      {/* ── PENDANT L'APPEL, scène au scroll: titre épinglé, actes qui s'allument ── */}
      {/* Une seule forme par section, éparpillées sur toute la page plutôt
          qu'entassées à deux endroits (retour utilisateur). Toutes sous la
          fenêtre du hero, jamais dedans. */}
      <Section variant="band" hairline aria-labelledby="during-heading" className="relative">
        {/* Le cadre voyage dans CE repère: il est posé en absolu sur le
            conteneur et mesure les étapes qui s'y trouvent. */}
        <Container className="relative z-10">
          {/* Un div porteur plutôt qu'une ref sur Container: la primitive est
              partagée par toute la V2, lui ajouter forwardRef pour un seul
              appelant la complique pour tous les autres. */}
          <div ref={duringRef} className="relative">
          <PinnedScene className="[&_[data-scene-act]]:!opacity-100"
            aside={
              <RevealV2 className="max-w-[420px]">
                <Eyebrow tone="indigo" className="mb-4">
                  {tr('Ce qu’elle fait d’un appel', 'What she does with a call', 'Wat ze met een oproep doet')}
                </Eyebrow>
                <H2 id="during-heading">
                  <TextReveal>
                    {tr(
                      <>
                        Chaque appel a une suite
                      </>
                    ,
                      <>
                        Every call goes somewhere
                      </>
                    ,
                      <>
                        Elke oproep krijgt een vervolg
                      </>,
)}
                  </TextReveal>
                </H2>
                <p className="text-q2-body text-base leading-relaxed mt-4 q2-body-text">
                  {tr('Répondre, agir, passer la main, rendre compte. Pendant que votre client parle, elle fait le travail.', 'Answer, act, hand over, report back. While your customer talks, she does the work.', 'Antwoorden, handelen, doorgeven, verslag uitbrengen. Terwijl uw klant praat, doet zij het werk.')}
                </p>
              </RevealV2>
            }
          >
            {during.map((item, i) => (
              <div
                key={item.title}
                data-step-frame
                /* `min-h` en vh sur grand écran: sans ça les quatre étapes
                   tiennent ensemble dans une fenêtre de 900 px et franchissent
                   la ligne de lecture d'un bloc — le compteur passait de 01 à
                   04 sans s'arrêter. Chaque étape a maintenant sa propre
                   distance de défilement. */
                className="relative grid md:grid-cols-[56px_1fr] gap-4 md:gap-8 py-6 sm:py-8 md:py-9 items-start lg:min-h-[32vh] lg:content-center"
              >
                {/* L'étape courante ne se contente pas d'être moins pâle: sa
                    pastille se remplit et son numéro passe à l'indigo. Une
                    différence d'opacité seule se lit mal quand quatre étapes
                    tiennent à l'écran en même temps. */}
                <div className="flex md:flex-col items-center md:items-start gap-3">
                  <span className="w-11 h-11 rounded-full bg-q2-canvas border border-q2-plate flex items-center justify-center transition-colors duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[active=true]:bg-q2-indigo group-data-[active=true]:border-q2-indigo">
                    <item.icon
                      size={17}
                      className="text-q2-indigo transition-colors duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[active=true]:text-white"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="q2-eyebrow text-q2-body tabular-nums transition-colors duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[active=true]:text-[color:var(--q2-indigo-ink)]">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                </div>
                <div>
                  <h3 className="q2-h3 text-q2-ink mb-2">{item.title}</h3>
                  <p className="text-q2-body text-[15px] leading-relaxed max-w-[560px] q2-body-text">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </PinnedScene>
          </div>
        </Container>
      </Section>

      <AgendaSection lang={lang} />

      <ChannelsSection lang={lang} />

      {/* ── VOS RÉCEPTIONNISTES, galerie de presets ── */}
      <Section aria-labelledby="team-heading" className="relative">
        <Container className="relative z-10">
          <RevealV2 className="mb-8 sm:mb-12 max-w-[640px]">
            <Eyebrow tone="indigo" className="mb-3 sm:mb-4">
              {tr('Vos réceptionnistes', 'Your receptionists', 'Uw receptionisten')}
            </Eyebrow>
            <H2 id="team-heading">
              <TextReveal>
                {tr(
                  <>
                    Choisissez qui décroche
                  </>
                ,
                  <>
                    Choose who answers
                  </>
                ,
                  <>
                    Kies wie opneemt
                  </>,
)}
              </TextReveal>
            </H2>
            <p className="text-q2-body text-base leading-relaxed mt-4 q2-body-text">
              {tr('Un ton chaleureux, posé ou plus direct : écoutez les voix et choisissez celle qui correspond à votre accueil.', 'Warm, composed or more direct: hear the voices and choose the one that fits your welcome.', 'Warm, rustig of eerder direct: beluister de stemmen en kies de stem die bij uw onthaal past.')}
            </p>
          </RevealV2>
          <RevealV2 index={1}>
            {/* Carrousel circulaire: l'arc tourne, l'actif descend au centre-bas.
                ReceptionistGallery reste en place comme repli réutilisable. */}
            <CircularReceptionists lang={lang} />
          </RevealV2>
        </Container>
      </Section>

      <FeatureIndex lang={lang} />

      <LaunchSteps lang={lang} />

      {/* Les prix après les fonctions: on sait alors ce qu'ils achètent. */}
      <SignalPlans />

      {/* ── NOTE HONNÊTE + CTA FINAL, drenched violet ── */}
      <Section
        variant="brand"
        aria-label={tr('Commencer avec Qwillio', 'Get started with Qwillio', 'Starten met Qwillio')}
        className="relative overflow-hidden"
      >
        {/* Plus de lueur d'assise ni de filet lumineux mauve entre sections
            (demande utilisateur: « enlève les lignes mauves entre sections »).
            La lueur d'assise voulait finir la page sur une lumière; vue en
            plein écran, c'était une tache mauve sous le dernier bouton. */}
        <Container className="relative z-10">
          <Container className="relative z-10 !px-0 grid lg:grid-cols-[1.5fr_1fr] gap-8 sm:gap-10 items-end">
            <RevealV2 index={1}>
              <Eyebrow tone="violet" onDark className="mb-4 sm:mb-6">
                {tr('Sans détour', 'Straight up', 'Zonder omwegen')}
              </Eyebrow>
              <Display as="h2" onDark>
                <TextReveal>
                  {tr(
                    <>
                      Votre prochaine cliente appelle ce soir
                    </>
                  ,
                    <>
                      Your next customer calls tonight
                    </>
                  ,
                    <>
                      Uw volgende klant belt vanavond
                    </>,
)}
                </TextReveal>
              </Display>
              <p className="mt-6 sm:mt-8 max-w-[560px] text-q2-mist text-lg leading-relaxed q2-body-text">
                {tr('Testez la voix, vérifiez les réponses avec vos consignes et choisissez les appels à lui confier. Vous gardez votre numéro et la main sur les transferts.', 'Test the voice, check the answers against your instructions and choose which calls to delegate. Keep your number and stay in control of transfers.', 'Test de stem, controleer de antwoorden met uw instructies en kies welke oproepen u haar toevertrouwt. U houdt uw nummer en beslist zelf over het doorverbinden.')}
              </p>
            </RevealV2>
            <RevealV2 index={2} className="flex flex-col items-start gap-5 lg:items-end pb-2">
              <p className="text-q2-fog text-[15px] leading-relaxed max-w-[300px] lg:text-right q2-body-text">
                {tr('7 jours d’essai. En mensuel, sans engagement, résiliez en un clic.', '7-day trial. No commitment on monthly, cancel in one click.', '7 dagen gratis proberen. Maandelijks zonder verbintenis, opzeggen met één klik.')}
              </p>
              <PillLink to="/register" variant="onDark" size="lg">
                {tr('Mettre Qwillio en ligne', 'Put Qwillio on the line', 'Qwillio in gebruik nemen')}
                <ArrowRight size={16} aria-hidden="true" />
              </PillLink>
            </RevealV2>
          </Container>
        </Container>
      </Section>
    </PublicShell>
  );
}
