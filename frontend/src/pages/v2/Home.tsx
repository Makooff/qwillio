import { useMemo, useRef } from 'react';


import { Link, useNavigate } from 'react-router-dom';


import {
  ArrowRight, CalendarCheck, MessageSquare,
  Camera, Mic2, Users, Clock, Headphones, MessageCircle, PhoneForwarded,
} from '../../components/icons';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import PublicShell from '../../components/v2/PublicShell';
import SignalHero from '../../components/v2/signal/SignalHero';
import { Container, Section, Eyebrow, Display, H2, SerifWord } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import RevealV2 from '../../components/v2/RevealV2';

import CircularReceptionists from '../../components/v2/CircularReceptionists';
import { BenefitsGrid, LaunchSteps, EcosystemMosaic } from '../../components/v2/MarketingSections';
import TextReveal from '../../components/v2/motion/TextReveal';
import PinnedScene from '../../components/v2/motion/PinnedScene';
import { SqueezeCarousel, type SqueezeSlide } from '../../components/ui/carousel-squeeze';
import { formatEuro, pick } from '../../lib/locale';
import { localizedPath } from '../../lib/locale-routing';
import { PLAN_MONTHLY_EUR } from './pricing-plans';








/* Photos de contexte, pas les bureaux, l'équipe ou les partenaires Qwillio. */
const EXPLORE_PHOTOS = [
  { src: '/marketing/explore-about.webp', fr: 'Espace de travail, photographie d’illustration', en: 'Workspace, illustrative photograph', nl: 'Werkplek, illustratieve foto' },
  { src: '/marketing/explore-blog.webp', fr: 'Carnet et stylo, photographie d’illustration', en: 'Notebook and pen, illustrative photograph', nl: 'Notitieboek en pen, illustratieve foto' },
  { src: '/marketing/explore-contact.webp', fr: 'Rédaction sur ordinateur, photographie d’illustration', en: 'Writing on a laptop, illustrative photograph', nl: 'Schrijven op een laptop, illustratieve foto' },
  { src: '/marketing/explore-affiliate.webp', fr: 'Collaboration professionnelle, photographie d’illustration', en: 'Professional collaboration, illustrative photograph', nl: 'Professionele samenwerking, illustratieve foto' },
];

/* Home phase 2, récit neuf sourcé du réceptionniste next-gen (PR #67).
   Zéro copie V1. Chaque affirmation est couverte par le code
   (DA/v2-direction.md, piliers + interdits de vente). */

export default function Home() {
  const { lang } = useLang();
  /* Repère du cadre qui passe d'une étape à l'autre dans « Pendant l'appel ». */
  const duringRef = useRef<HTMLDivElement>(null);
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  /* Le carrousel du bas mène à quatre pages du site. `href` reste posé pour que
     le lien s'ouvre dans un onglet, se copie et se lise comme un lien; la
     navigation, elle, passe par le routeur, sinon un clic rechargerait toute
     l'application pour changer de page. */
  const navigate = useNavigate();
  const exploreSlides = useMemo<SqueezeSlide[]>(() => {
    const rows = tr(
[
          { to: '/about', name: 'À propos', title: 'À propos.', desc: 'Qui construit Qwillio, et depuis où.', action: 'Faire connaissance' },
          { to: '/blog', name: 'Blog', title: 'Blog.', desc: 'Ce qu’on apprend en faisant décrocher une IA.', action: 'Lire le blog' },
          { to: '/contact', name: 'Contact', title: 'Contact.', desc: 'Une question, une démo, un devis.', action: 'Nous écrire' },
          { to: '/affiliate', name: 'Affiliation', title: 'Affiliation.', desc: 'Recommandez Qwillio, touchez une commission récurrente.', action: 'Devenir affilié' },
        ],
[
          { to: '/about', name: 'About', title: 'About.', desc: 'Who builds Qwillio, and from where.', action: 'Get acquainted' },
          { to: '/blog', name: 'Blog', title: 'Blog.', desc: 'What we learn making an AI pick up the phone.', action: 'Read the blog' },
          { to: '/contact', name: 'Contact', title: 'Contact.', desc: 'A question, a demo, a quote.', action: 'Write to us' },
          { to: '/affiliate', name: 'Affiliate', title: 'Affiliate.', desc: 'Recommend Qwillio, earn a recurring commission.', action: 'Become an affiliate' },
        ],
[
          { to: '/about', name: 'Over ons', title: 'Over ons.', desc: 'Wie Qwillio bouwt, en van waaruit.', action: 'Maak kennis' },
          { to: '/blog', name: 'Blog', title: 'Blog.', desc: 'Wat we leren door een AI de telefoon te laten opnemen.', action: 'Lees de blog' },
          { to: '/contact', name: 'Contact', title: 'Contact.', desc: 'Een vraag, een demo, een offerte.', action: 'Stuur ons een bericht' },
          { to: '/affiliate', name: 'Doorverwijzen', title: 'Doorverwijzen.', desc: 'Beveel Qwillio aan en ontvang een terugkerende commissie.', action: 'Word partner' },
        ],
);

    return rows.map((row, i) => ({
      id: row.to,
      title: row.title,
      description: row.desc,
      image: EXPLORE_PHOTOS[i].src,
      imageAlt: tr(EXPLORE_PHOTOS[i].fr, EXPLORE_PHOTOS[i].en, EXPLORE_PHOTOS[i].nl),
      overlay: (
        <span className="text-sm font-medium tracking-tight text-white">{row.name}</span>
      ),
      action: row.action,
      href: localizedPath(row.to, lang),
      onAction: (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        navigate(localizedPath(row.to, lang));
      },
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, navigate]);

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

  /* Bento « Au naturel », repris de la présentation d'origine (Landing V1,
     section « Pas un menu vocal ») que l'utilisateur voulait retrouver: colonne
     de gauche collante, quatre blocs décalés à droite dont deux hauts. Le
     contenu, lui, est celui du réceptionniste nouvelle génération: barge-in,
     backchannels, relance sur silence, adaptation au ton. Chaque ligne est un
     comportement du runtime, pas une promesse (conversational-repair.ts,
     intent-router.ts, caller-mood.ts). */
  const naturally = [
    {
      icon: Mic2,
      title: tr('Reprenez la parole, elle vous écoute', 'Cut in, she makes room for you', 'Neem het woord, ze luistert'),
      body: tr('Vous pouvez l’interrompre pour préciser votre demande, sans reprendre toute la conversation.', 'You can interrupt to clarify your request without starting the conversation again.', 'U kunt haar onderbreken om uw vraag te verduidelijken, zonder het hele gesprek te herbeginnen.'),
      /* Gris du site, adapté au thème, sans noir bleuté hors palette. */
      pad: 'p-6 md:p-7',
      bg: 'rgb(var(--q2-plate))',
      fg: 'rgb(var(--q2-ink))',
      bodyFg: 'rgb(var(--q2-graphite))',
      accent: 'var(--q2-indigo)',
      /* Hauteur PROPRE à chaque bloc, et retrait propre à chaque bloc.
         Les quatre partageaient `minHeight: 240` et `h-full`: sur un téléphone,
         où la grille retombe sur une colonne, cela donnait quatre rectangles
         rigoureusement identiques empilés — la grille de cartes identiques que
         la charte interdit, et le retour utilisateur. La hauteur suit désormais
         la longueur du texte, et le retrait latéral décale les bords pour que
         la pile ne soit pas une colonne au cordeau. */
      minH: 208,
      edge: 'mr-5 sm:mr-0',
      /* Le seul bloc à porter un filet, et il lui faut: en thème sombre son
         noir (#111111) et le fond de la page (#0A0A0A) ne sont séparés que par
         un point de luminance, donc sans arête il n'existe plus. Les trois
         autres se détachent tout seuls. */
      ring: 'ring-1 ring-white/[0.07]',
    },
    {
      icon: MessageSquare,
      title: tr('Elle suit le fil de l’échange', 'She follows the conversation', 'Ze volgt de draad van het gesprek'),
      body: tr('Le motif de l’appel, vos précisions et le créneau discuté restent dans le contexte de la conversation.', 'The reason for the call, your clarifications and the time discussed stay in the conversation context.', 'De reden van de oproep, uw verduidelijkingen en het besproken tijdslot blijven deel van het gesprek.'),
      pad: 'p-6 md:p-8',
      bg: '#F5F3F1',
      fg: '#1D1D1F',
      accent: '#7A5FFF',
      minH: 286,
      edge: 'ml-4 sm:ml-0',
      ring: '',
    },
    {
      icon: Clock,
      title: tr('Un blanc ne la fait pas raccrocher', 'Silence does not make her hang up', 'Een stilte doet haar niet inhaken'),
      body: tr('Après quelques secondes sans réponse, elle relance « vous êtes toujours là ? ».', 'After a few seconds of nothing, she asks “are you still there?”.', 'Na enkele seconden zonder antwoord vraagt ze: “Bent u er nog?”'),
      pad: 'p-6 md:p-8',
      bg: '#F5F3F1',
      fg: '#1D1D1F',
      accent: '#CD6BFB',
      minH: 240,
      edge: 'mr-8 sm:mr-0',
      ring: '',
    },
    {
      icon: Headphones,
      title: tr('Un appelant agacé change son ton', 'An annoyed caller changes her tone', 'Een geïrriteerde beller verandert haar toon'),
      body: tr('Phrases courtes, zéro discours commercial, un humain proposé plus tôt.', 'Short sentences, no sales talk, a human offered sooner.', 'Korte zinnen, geen verkooppraat, en sneller een mens aan de lijn.'),
      /* En bas à droite: marge généreuse, volontairement DIFFÉRENTE de celle
         du noir. C'est l'asymétrie demandée — les quatre blocs ne respirent
         pas pareil, c'est ce qui empêche la grille de ressembler à un tableau. */
      pad: 'p-8 md:p-11',
      /* q2-deep et non l'indigo de marque: le blanc fait 4,3:1 sur #7A5FFF,
         5,1:1 sur #7349FE (WCAG AA texte courant). Le corps passe en blanc plein
         pour la même raison (72 % de blanc tombait à 3:1). */
      bg: '#7349FE',
      fg: 'white',
      bodyFg: '#ffffff',
      accent: 'rgba(255,255,255,0.62)',
      minH: 324,
      edge: '',
      ring: '',
    },
  ];

  /* Trois étapes, et surtout trois hauteurs.
   *
   * C'étaient trois lignes de même gabarit empilées, ce que la charte range
   * parmi les grilles de cartes identiques. Chacune porte donc son propre
   * rythme: la respiration s'allonge en descendant, le retrait se creuse, et la
   * Les trois lignes avaient chacune leur propre respiration et leur propre
   * retrait: c'est la SCÈNE qui règle cela maintenant, comme dans « Tout se
   * passe en ligne », donc les clés de mise en forme sont parties avec la
   * liste qu'elles habillaient. */
  const setup = [
    {
      icon: MessageSquare,
      label: tr('« Ouvre le samedi de 9 h à 13 h »', '“Open Saturdays from 9 to 1”', '“Open op zaterdag van 9 tot 13 uur”'),
      desc: tr('Dites-le dans le chat, c’est réglé.', 'Say it in the chat, it is done.', 'Zeg het in de chat en het is geregeld.'),
    },
    {
      icon: Camera,
      label: tr('Photographiez votre carte', 'Photograph your price list', 'Fotografeer uw prijslijst'),
      desc: tr('Elle en extrait vos tarifs, vous confirmez, rien n’est stocké.', 'She extracts your prices, you confirm, nothing is stored.', 'Ze haalt er uw prijzen uit, u bevestigt, en er wordt niets bewaard.'),
    },
    {
      icon: Mic2,
      label: tr('Appelez-la pour l’essayer', 'Call her to try her out', 'Bel haar om het uit te proberen'),
      desc: tr('Essayez la voix de démonstration dans votre navigateur : un vrai appel test sur une configuration de démo publique, distincte des réglages de votre compte.', 'Try the demo voice in your browser: a real test call on a public demo configuration, separate from your account settings.', 'Probeer de demostem in uw browser: een echte testoproep op een openbare demo-instelling, los van de instellingen van uw account.'),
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
                        Chaque appel a <SerifWord>une suite</SerifWord>
                      </>
                    ,
                      <>
                        Every call <SerifWord>goes somewhere</SerifWord>
                      </>
                    ,
                      <>
                        Elke oproep krijgt <SerifWord>een vervolg</SerifWord>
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
                    Choisissez qui <SerifWord>décroche</SerifWord>
                  </>
                ,
                  <>
                    Choose who <SerifWord>answers</SerifWord>
                  </>
                ,
                  <>
                    Kies wie <SerifWord>opneemt</SerifWord>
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

      {/* ── AU NATUREL, bento: colonne collante + quatre blocs décalés ── */}
      {/* Pas d'`overflow-hidden` ici: il fait d'une section un conteneur de
          défilement, et `position: sticky` cesse alors de tenir la colonne de
          gauche. Les formes se découpent toutes seules, leur calque est déjà
          en `absolute inset-0 overflow-hidden`. */}
      <Section aria-labelledby="conv-heading" hairline className="relative">
        <Container className="relative z-10 grid lg:grid-cols-[1fr_1.6fr] gap-10 md:gap-16 lg:gap-24 items-start">
          {/* La colonne reste au regard pendant que les blocs défilent: c'est
              ce qui fait tenir la comparaison entre le titre et les quatre
              comportements. */}
          <div className="lg:sticky lg:top-28 lg:self-start">
            <RevealV2>
              <Eyebrow tone="indigo" className="mb-3 sm:mb-4">
                {tr('Au naturel', 'Naturally', 'Gewoon natuurlijk')}
              </Eyebrow>
              <H2 id="conv-heading">
                <TextReveal>
                  {tr(
                    <>
                      Parlez-lui comme à <SerifWord>quelqu'un</SerifWord>
                    </>
                  ,
                    <>
                      Talk to her like a <SerifWord>person</SerifWord>
                    </>
                  ,
                    <>
                      Praat met haar zoals met <SerifWord>iemand</SerifWord>
                    </>,
)}
                </TextReveal>
              </H2>
              <p className="text-q2-body text-base leading-relaxed mt-4 max-w-[380px] q2-body-text">
                {tr('Pas de « tapez 1 ». Elle écoute, elle se fait couper, elle relance. Ce sont ces détails qui font qu’un appelant ne demande pas à parler à quelqu’un.', 'No “press 1”. She listens, gets interrupted, picks the thread back up. Those details are why callers stop asking for a human.', 'Geen “druk op 1”. Ze luistert, laat zich onderbreken en vraagt door. Net die details zorgen ervoor dat een beller niet vraagt om iemand te spreken.')}
              </p>
              <Link
                to="/receptionist"
                className="inline-flex items-center gap-1.5 mt-[18px] py-2.5 -mb-2.5 text-sm font-semibold text-[color:var(--q2-indigo-ink)] underline decoration-q2-indigo/30 decoration-2 underline-offset-8 hover:decoration-q2-indigo transition-colors duration-150"
              >
                {tr('Comment elle tient un appel', 'How she holds a call', 'Hoe ze een gesprek voert')}
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </RevealV2>
          </div>

          {/* UN SEUL ÉCART, 20 px, horizontal comme vertical (demande
              utilisateur). Le décalage d'une carte sur deux (`sm:mt-12`) est
              retiré: il valait 48 px, soit plus du double de l'écart de la
              grille, si bien que les cartes ne semblaient plus séparées par une
              gouttière mais par deux valeurs différentes selon le voisin
              regardé.
              `items-start` reste, et il compte toujours: sans lui la grille
              ÉTIRE ses blocs à la hauteur de la rangée, et deux voisins de
              contenu inégal se retrouvent forcés à la même hauteur. Chaque
              carte garde donc la sienne; ce sont les ÉCARTS qui sont réguliers,
              pas les hauteurs. */}
          {/* DEUX COLONNES INDÉPENDANTES, et c'est le seul moyen d'obtenir ce
              qui est demandé: le même écart entre les cartes de gauche
              qu'entre les autres, et la colonne de gauche plus haute que celle
              de droite.
              En grille à deux colonnes, une RANGÉE prend la hauteur de sa plus
              haute carte: la colonne aux cartes courtes hérite donc d'un trou
              (mesuré: 76 px à gauche contre 20 à droite), et aucun réglage
              d'écart ne le corrige, puisque le trou n'est pas un écart mais du
              vide sous une carte trop courte. Deux piles distinctes n'ont pas de
              rangée commune: chacune empile ses cartes à 20 px, point.
              Le décalage passe alors sur la COLONNE, pas sur une carte sur deux:
              la droite descend de 48 px, et la ligne d'horizon se brise sans que
              l'espacement bouge.
              Deux `<ul>` plutôt qu'un: une liste dont les éléments sont enfermés
              dans des `<div>` cesse d'être une liste pour un lecteur d'écran.
              Ici chaque colonne est une vraie liste, et l'ordre de lecture reste
              celui de l'écran. */}
          <div className="grid sm:grid-cols-2 gap-5 items-start">
            {[0, 1].map(col => (
              <ul
                key={col}
                role="list"
                className={`flex flex-col gap-5 ${col === 1 ? 'sm:mt-12' : ''}`}
              >
                {naturally.filter((_, i) => i % 2 === col).map((feat, j) => (
                  /* `as="li"` : le `<li>` est l'enfant DIRECT de la liste.
                     Enveloppé dans le `<div>` de RevealV2, il ne l'était pas,
                     et la liste était invalide pour les lecteurs d'écran. */
                  <RevealV2
                    key={feat.title}
                    as="li"
                    index={j * 2 + col}
                    className={`list-none ${feat.edge ?? ''}`}
                  >
                      <article
                        className={`rounded-3xl flex flex-col ${feat.pad} ${feat.ring}`}
                        style={{
                          background: feat.bg,
                          color: feat.fg,
                          minHeight: feat.minH,
                        }}
                      >
                        <span
                          className="w-11 h-11 rounded-2xl flex items-center justify-center mb-5"
                          style={{
                            background: feat.fg === 'white' ? 'rgba(255,255,255,0.10)' : 'rgba(122,95,255,0.10)',
                          }}
                        >
                          <feat.icon size={18} style={{ color: feat.accent }} aria-hidden="true" />
                        </span>
                        <h3 className="text-[1.2rem] font-semibold tracking-[-0.015em] mb-2.5 leading-snug">
                          {feat.title}
                        </h3>
                        <p
                          className="text-[14.5px] leading-relaxed q2-body-text"
                          style={{ color: feat.bodyFg ?? (feat.fg === 'white' ? 'rgba(255,255,255,0.72)' : '#525257') }}
                        >
                          {feat.body}
                        </p>
                      </article>
                  </RevealV2>
                ))}
              </ul>
            ))}
          </div>
        </Container>
      </Section>

      <BenefitsGrid lang={lang} />

      {/* ── CONFIGUREZ-LA EN LUI PARLANT ── */}
      <Section aria-labelledby="setup-heading" className="relative">
        {/* MÊME SCÈNE AU SCROLL que « Tout se passe en ligne » (demande
            utilisateur): le titre reste épinglé à gauche pendant que les étapes
            défilent à droite, et l'étape courante s'allume.
            C'était ici une liste statique à filets, dont chaque ligne portait
            son propre `pad` et son propre `indent` — trois espacements
            différents entre trois cartes, et un retrait qui grandissait. Le
            réglage se fait maintenant par la SCÈNE, comme dans l'autre section,
            et il n'y a plus qu'une seule mécanique de défilement à entretenir
            sur la page. */}
        <Container className="relative z-10">
          <div className="relative">
          <PinnedScene className="[&_[data-scene-act]]:!opacity-100"
            aside={
              <RevealV2 className="max-w-[420px]">
                <Eyebrow tone="violet" className="mb-4">
                  {tr('Mise en route', 'Setup', 'Aan de slag')}
                </Eyebrow>
                <H2 id="setup-heading">
                  <TextReveal>
                    {tr(
                      <>
                        Configurez-la en lui <SerifWord>parlant</SerifWord>
                      </>
                    ,
                      <>
                        Set her up by <SerifWord>talking</SerifWord>
                      </>
                    ,
                      <>
                        Stel haar in door met haar te <SerifWord>praten</SerifWord>
                      </>,
)}
                  </TextReveal>
                </H2>
                <p className="text-q2-body text-base leading-relaxed mt-4 q2-body-text">
                  {tr('Pas de formulaire interminable. Vous discutez, elle se règle. Écoutez les voix avant de choisir. Le clonage de votre voix est aussi proposé sur les moteurs compatibles.', 'No endless forms. You chat, she adjusts. Listen to the voices before choosing. Voice cloning is also offered on compatible engines.', 'Geen eindeloos formulier. U praat met haar en ze stelt zichzelf in. Beluister de stemmen voor u kiest. Uw eigen stem klonen kan ook, op de engines die het ondersteunen.')}
                </p>
              </RevealV2>
            }
          >
            {setup.map((item, i) => (
              <div
                key={item.label}
                data-step-frame
                /* Exactement la mise en forme de l'autre scène: même gabarit de
                   colonnes, même respiration, même hauteur minimale par étape.
                   C'est cette hauteur qui donne à chaque étape sa propre
                   distance de défilement; sans elle, trois étapes tiennent dans
                   une fenêtre et le compteur saute de 01 à 03. */
                className="relative grid md:grid-cols-[56px_1fr] gap-4 md:gap-8 py-6 sm:py-8 md:py-9 items-start lg:min-h-[32vh] lg:content-center"
              >
                <div className="flex md:flex-col items-center md:items-start gap-3">
                  <span className="w-11 h-11 rounded-full bg-q2-canvas border border-q2-plate flex items-center justify-center transition-colors duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[active=true]:bg-q2-violet group-data-[active=true]:border-q2-violet">
                    <item.icon
                      size={17}
                      className="text-q2-violet transition-colors duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[active=true]:text-white"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="q2-eyebrow text-q2-body tabular-nums transition-colors duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[active=true]:text-[color:var(--q2-violet-ink)]">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                </div>
                <div>
                  <h3 className="q2-h3 text-q2-ink mb-2">{item.label}</h3>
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

      {/* ── QWILLIO EN CHIFFRES, bande taupe: quatre faits, rien d'autre ── */}
      <LaunchSteps lang={lang} />


      <EcosystemMosaic lang={lang} />

      {/* ── LE RESTE DU SITE, carrousel « squeeze » ──
          Placé AVANT l'appel à l'action final, pas après: ces quatre liens sont
          une sortie latérale, et les mettre en dernier reviendrait à enterrer le
          bouton d'essai sous eux. En bande pour se détacher de la section
          canvas qui précède. */}
      <Section variant="band" hairline aria-labelledby="explore-heading" className="relative">
        <Container className="relative z-10">
          <RevealV2 className="max-w-[520px] mb-8 sm:mb-12">
            <Eyebrow tone="violet" className="mb-3 sm:mb-4">
              {tr('Le reste', 'The rest', 'De rest')}
            </Eyebrow>
            <H2 id="explore-heading">
              <TextReveal>
                {tr(
                  <>
                    Il y a plus à voir <SerifWord>par ici</SerifWord>
                  </>
                ,
                  <>
                    There is more to see <SerifWord>over here</SerifWord>
                  </>
                ,
                  <>
                    Er valt hier <SerifWord>meer te zien</SerifWord>
                  </>,
)}
              </TextReveal>
            </H2>
          </RevealV2>
          <RevealV2 index={1}>
            <SqueezeCarousel
              slides={exploreSlides}
              label={tr('Le reste du site', 'The rest of the site', 'De rest van de site')}
              /* Les cotes de la référence: hauteur 190, écart 10, lattes de 8
                 espacées de 5, rayon 20. La hauteur seule est reprise en
                 PROPORTION plutôt qu'en pixels: 190 px dans un cadre de 890
                 font 21 cqi, et c'est ce rapport qui donne la rangée basse et
                 large de la référence. Figée à 190, elle ne l'aurait donné
                 qu'à cette largeur-là et se serait aplatie sur un grand écran,
                 où les quatre colonnes se partagent bien plus de place.
                 24 cqi et non les 21 du rapport d'origine: en dessous, la
                 carte OUVERTE devenait plus étroite que sa voisine (379 contre
                 402 px relevés), parce que la carte ouverte part d'un bloc 16:9
                 tandis que les trois autres se partagent tout le reste. Elle
                 doit dominer, sinon on ne voit plus laquelle est ouverte. */
              height="clamp(160px, 24cqi, 290px)"
              gap={10}
              slatGap={5}
              slatWidth={8}
              radius={20}
              /* Encre, pas mauve: pas d'aplat chromatique sur le canvas clair
                 (DA). L'encre bascule avec le thème, le texte suit. */
              accent="rgb(var(--q2-ink))"
              accentForeground="rgb(var(--q2-canvas))"
            />
          </RevealV2>
        </Container>
      </Section>

      {/* ── NOTE HONNÊTE + CTA FINAL, drenched violet ── */}
      <Section
        variant="drenched-violet"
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
                      Votre prochaine cliente appelle <SerifWord>ce soir</SerifWord>
                    </>
                  ,
                    <>
                      Your next customer calls <SerifWord>tonight</SerifWord>
                    </>
                  ,
                    <>
                      Uw volgende klant belt <SerifWord>vanavond</SerifWord>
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
              <PillLink to="/register" variant="chromatic" size="lg">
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
