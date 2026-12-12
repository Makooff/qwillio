import { useEffect } from 'react';
import { ArrowRight, Heart, Compass, Zap, type LucideIcon } from '../../components/icons';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, H2, Lead, SerifWord } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import RevealV2 from '../../components/v2/RevealV2';
import { pick } from '../../lib/locale';

/* About V2 « Papier & Signal », voir DA/v2-direction.md.
   Seule page « À propos » du site (la copie V1 a été supprimée le 16/08/2026). */

interface Value {
  num: string;
  icon: LucideIcon;
  tone: 'indigo' | 'violet';
  title: string;
  desc: string;
}

export default function About() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);

  useSEO({
    title: tr('À propos · Qwillio', 'About · Qwillio', 'Over ons · Qwillio'),
    description: tr('La mission, la vision et l\'histoire de Qwillio, plateforme de réceptionniste IA basée à Bruxelles.', 'Qwillio mission, vision and story: AI receptionist platform headquartered in Brussels.', 'De missie, de visie en het verhaal van Qwillio, een platform voor AI-receptionisten met hoofdzetel in Brussel.'),
    canonical: 'https://qwillio.com/about',
  });

  useEffect(() => {
    const id = 'qwillio-about-jsonld';
    document.getElementById(id)?.remove();
    const script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'AboutPage',
          '@id': 'https://qwillio.com/about#page',
          url: 'https://qwillio.com/about',
          name: 'About Qwillio',
          description: 'Qwillio is an AI receptionist for small and medium businesses in Belgium, answering calls in French, Dutch or English.',
          inLanguage: ['en', 'fr'],
          isPartOf: { '@id': 'https://qwillio.com#website' },
        },
        {
          '@type': 'Organization',
          '@id': 'https://qwillio.com#organization',
          name: 'Qwillio',
          url: 'https://qwillio.com',
          /* Ni date ni lieu de fondation, ni adresse: aucune n'est vérifiable
             tant que config/company.ts ne porte pas l'identité légale. Un
             JSON-LD faux est lu par les moteurs comme un fait. */
          areaServed: { '@type': 'Country', name: 'Belgium' },
          knowsLanguage: ['en', 'fr'],
        },
      ],
    });
    document.head.appendChild(script);
    return () => script.remove();
  }, []);

  const values: Value[] = [
    {
      num: '01',
      tone: 'indigo',
      icon: Heart,
      title: tr('Humain d\'abord', 'Human first', 'Eerst de mens'),
      desc: tr('L\'IA est là pour libérer du temps, pas pour remplacer la relation. Chaque appel garde la chaleur d\'un échange réel.', 'AI is here to free your time, not replace human connection. Every call keeps the warmth of a real conversation.', 'AI is er om tijd vrij te maken, niet om de relatie te vervangen. Elke oproep houdt de warmte van een echt gesprek.'),
    },
    {
      num: '02',
      tone: 'violet',
      icon: Compass,
      title: tr('Honnêteté radicale', 'Radical honesty', 'Volledige eerlijkheid'),
      desc: tr('Pas de fausses promesses. Pas de jargon. On dit ce que l\'IA fait, ce qu\'elle ne fait pas, et combien ça coûte.', 'No false promises. No jargon. We say what the AI does, what it doesn\'t, and what it costs.', 'Geen valse beloftes. Geen jargon. We zeggen wat de AI doet, wat ze niet doet en wat het kost.'),
    },
    {
      num: '03',
      tone: 'indigo',
      icon: Zap,
      title: tr('Dire ce qu’elle ne fait pas', 'Saying what she does not do', 'Zeggen wat ze niet doet'),
      /* Sans chiffres inventés: aucune mesure publique ne justifie une
         fourchette précise (la page en annonçait une, 800 → 40 000, qui
         n'existait nulle part dans la config ni les métriques). */
      desc: tr('Pas d’appels sortants, pas de paiement, une langue par ligne : nous l’écrivons avant que vous ne le découvriez.', 'No outbound calls, no payments, one language per line: we write it down before you find out.', 'Geen uitgaande oproepen, geen betalingen, één taal per lijn: we schrijven het op voor u het ontdekt.'),
    },
  ];

  return (
    <PublicShell>
      {/* HERO: titre whisper à gauche, description à droite */}
      <Section aria-label={tr('À propos de Qwillio', 'About Qwillio', 'Over Qwillio')} className="!pt-16 md:!pt-24">
        <Container className="grid lg:grid-cols-[1.45fr_1fr] gap-10 lg:gap-16 items-end">
          <RevealV2>
            <Eyebrow tone="indigo" className="mb-6">
              {tr('À propos', 'About', 'Over ons')}
            </Eyebrow>
            <Display>
              {tr(
                <>
                  Nous bâtissons l'IA <SerifWord>qui décroche</SerifWord>
                </>
              ,
                <>
                  Building the AI <SerifWord>that picks up</SerifWord>
                </>
              ,
<>
                  Wij bouwen de AI <SerifWord>die opneemt</SerifWord>
                </>,
)}
            </Display>
          </RevealV2>
          <RevealV2 index={1}>
            <Lead className="max-w-[460px] lg:pb-3 q2-body-text">
              {tr("Construit et opéré depuis Bruxelles. Un outil qui répond vraiment au téléphone, pas une démo.", 'Built and run from Brussels. A tool that actually answers the phone, not a demo.', "Gebouwd en beheerd vanuit Brussel. Een tool die echt de telefoon opneemt, geen demo.")}
            </Lead>
          </RevealV2>
        </Container>
      </Section>

      {/* HISTOIRE: deux colonnes, intitulé à gauche, récit à droite */}
      <Section variant="band" hairline aria-labelledby="story-heading" className="relative">
        <Container className="grid lg:grid-cols-[1fr_1.5fr] gap-10 lg:gap-20 items-start">
          <RevealV2>
            <Eyebrow tone="neutral" className="mb-4">
              {tr('Origine', 'Origin', 'Oorsprong')}
            </Eyebrow>
            <H2 id="story-heading" className="max-w-[380px]">
              {tr('Notre histoire.', 'Our story.', 'Ons verhaal.')}
            </H2>
          </RevealV2>

          <RevealV2 index={1}>
            <div className="space-y-6 text-q2-body text-[17px] leading-[1.7] max-w-[640px] q2-body-text">
              <p>
                {tr('Qwillio est né d\'une observation simple : les petites et moyennes entreprises perdent une part importante de leurs appels entrants par manque de personnel. Chaque appel manqué est un client qui va chez le concurrent.', 'Qwillio started from a simple observation: small and mid-sized businesses miss a significant share of inbound calls due to lack of staff. Every missed call is a customer going to a competitor.', 'Qwillio is ontstaan uit een eenvoudige vaststelling: kleine en middelgrote bedrijven missen een groot deel van hun inkomende oproepen door een gebrek aan personeel. Elke gemiste oproep is een klant die naar de concurrent gaat.')}
              </p>
              <p>
                {tr('Les solutions existantes coûtaient trop cher (un réceptionniste humain coûte couramment plusieurs dizaines de milliers d\'euros par an une fois charges, congés et turnover compris) ou étaient trop primitives (répondeurs sans intelligence). Personne ne proposait l\'évidence : une IA vocale capable de tenir une vraie conversation, prendre un rendez-vous, et qualifier un lead.', 'Existing solutions were either too expensive (a human receptionist commonly costs tens of thousands of euros a year once social charges, holidays and turnover are counted) or too primitive (dumb voicemail). Nobody offered the obvious: a voice AI that could hold a real conversation, book an appointment, and qualify a lead.', 'De bestaande oplossingen waren te duur (een menselijke receptionist kost al snel enkele tienduizenden euro per jaar, met lasten, verlof en verloop erbij) of te primitief (antwoordapparaten zonder intelligentie). Niemand bood het voor de hand liggende aan: een stem-AI die een echt gesprek kan voeren, een afspraak kan vastleggen en een lead kan inschatten.')}
              </p>
              <p>
                {tr('Qwillio est conçu pour les cliniques, garages, salons, restaurants et cabinets d\'avocats, avec un script propre à chaque métier. Nous sommes en tout début de lancement, et l\'engagement est simple : un outil qui marche, sans engagement de durée en mensuel, sans frais cachés.', 'Qwillio is built for clinics, garages, salons, restaurants and law firms, with a script of its own for each trade. We are very early in launch, and the commitment is simple: a tool that works, no term commitment on monthly billing, no hidden fees.', 'Qwillio is gemaakt voor praktijken, garages, salons, restaurants en advocatenkantoren, met een eigen script per beroep. We staan nog maar aan het begin van de lancering, en onze belofte is eenvoudig: een tool die werkt, zonder verbintenis bij maandelijkse betaling, zonder verborgen kosten.')}
              </p>
            </div>
          </RevealV2>
        </Container>
      </Section>

      {/* PRINCIPE FONDATEUR: drenched indigo, la citation reprise de la V1 */}
      <Section variant="drenched-indigo" aria-label={tr('Notre principe', 'Our principle', 'Ons uitgangspunt')}>
        <Container>
          <RevealV2>
            <Eyebrow tone="indigo" onDark className="mb-8">
              {tr('Le principe', 'The principle', 'Het uitgangspunt')}
            </Eyebrow>
            <blockquote className="q2-h2 text-white max-w-[880px]">
              {tr(
                <>
                  « Un appel manqué est un client qui appelle ailleurs.{' '}
                  <SerifWord>Le vôtre ne sonnera plus dans le vide.</SerifWord> »
                </>
              ,
                <>
                  &ldquo;A missed call is a customer calling someone else.{' '}
                  <SerifWord>Yours will stop ringing into nothing.</SerifWord>&rdquo;
                </>
              ,
<>
                  “Een gemiste oproep is een klant die elders belt.{' '}
                  <SerifWord>Uw telefoon rinkelt niet langer in het niets.</SerifWord>”
                </>,
)}
            </blockquote>
          </RevealV2>
        </Container>
      </Section>

      {/* VALEURS: rangées hairline numérotées, jamais une grille de tuiles */}
      <Section aria-labelledby="values-heading">
        <Container>
          <RevealV2 className="mb-14">
            <Eyebrow tone="neutral" className="mb-4">
              {tr('Valeurs', 'Values', 'Waarden')}
            </Eyebrow>
            <H2 id="values-heading" className="max-w-[700px]">
              {tr(
                <>
                  Trois valeurs. <span className="text-q2-body">Qui guident chaque décision.</span>
                </>
              ,
                <>
                  Three values. <span className="text-q2-body">Guiding every decision.</span>
                </>
              ,
<>
                  Drie waarden. <span className="text-q2-body">Die elke beslissing sturen.</span>
                </>,
)}
            </H2>
          </RevealV2>

          <ol className="border-t border-q2-plate" role="list">
            {values.map((v, i) => (
              <RevealV2 key={v.num} index={i} as="li" className="border-b border-q2-plate">
                <div className="grid md:grid-cols-[110px_1fr_1.4fr] gap-4 md:gap-10 py-10 md:py-12 items-start">
                  <p className="q2-price text-q2-plate select-none tabular-nums" aria-hidden="true">
                    {v.num}
                  </p>
                  <div className="flex items-center gap-3 md:pt-1">
                    <v.icon
                      size={18}
                      aria-hidden="true"
                      className={`shrink-0 ${v.tone === 'indigo' ? 'text-q2-indigo' : 'text-q2-violet'}`}
                    />
                    <h3 className="q2-h3 text-q2-ink">{v.title}</h3>
                  </div>
                  <p className="text-q2-body text-[15px] leading-relaxed max-w-[480px] q2-body-text md:pt-1.5">
                    {v.desc}
                  </p>
                </div>
              </RevealV2>
            ))}
          </ol>
        </Container>
      </Section>

      {/* MOT DU FONDATEUR: bande taupe, prose éditoriale */}
      <Section variant="band" hairline aria-labelledby="founder-heading" className="relative">
        <Container className="grid lg:grid-cols-[1fr_1.5fr] gap-10 lg:gap-20 items-start">
          <RevealV2>
            <Eyebrow tone="violet" className="mb-4">
              {tr('Mot du fondateur', 'Founder note', 'Woord van de oprichter')}
            </Eyebrow>
            <H2 id="founder-heading" className="max-w-[320px]">
              Mathieu&nbsp;P.
            </H2>
            <p className="text-q2-body text-sm mt-3">{tr('Fondateur, Bruxelles', 'Founder, Brussels', 'Oprichter, Brussel')}</p>
          </RevealV2>

          <RevealV2 index={1}>
            <div className="space-y-5 text-q2-body text-[17px] leading-[1.7] max-w-[640px] q2-body-text">
              <p>
                {tr("J'ai démarré Qwillio seul, depuis Bruxelles, avec une obsession simple : que chaque appel téléphonique trouve toujours quelqu'un au bout du fil. On est en tout début de lancement, et j'accompagne personnellement chaque nouveau client, du premier appel jusqu'au support au quotidien.", "I started Qwillio alone, from Brussels, with one simple obsession: every phone call should always find someone on the other end. We are very early in launch, and I personally support every new customer, from the first call onward.", "Ik ben Qwillio alleen begonnen, vanuit Brussel, met één eenvoudige obsessie: dat er bij elke telefoonoproep altijd iemand aan de lijn is. We staan nog maar aan het begin van de lancering, en ik begeleid elke nieuwe klant persoonlijk, van de eerste oproep tot de dagelijkse support.")}
              </p>
              <p>
                {tr('Si vous voulez nous écrire, l\'adresse de contact arrive directement dans ma boîte. Bienvenue.', 'If you want to write to us, the contact address lands straight in my inbox. Welcome.', 'Wilt u ons schrijven? Het contactadres komt rechtstreeks in mijn mailbox terecht. Welkom.')}
              </p>
            </div>
          </RevealV2>
        </Container>
      </Section>

      {/* CTA FINAL: drenched, une seule action chromatique */}
      <Section
        variant="drenched-violet"
        aria-label={tr('Nous contacter', 'Contact us', 'Contact opnemen')}
        className="border-t border-q2-graphite-d"
      >
        <Container className="grid lg:grid-cols-[1.5fr_1fr] gap-10 items-end">
          <RevealV2>
            <Display as="h2" onDark>
              {tr(
                <>
                  Une question&nbsp;? <SerifWord>Parlons.</SerifWord>
                </>
              ,
                <>
                  A question? <SerifWord>Let's talk.</SerifWord>
                </>
              ,
<>
                  Een vraag? <SerifWord>Laten we praten.</SerifWord>
                </>,
)}
            </Display>
          </RevealV2>
          <RevealV2 index={1} className="flex flex-col items-start gap-5 lg:items-end pb-2">
            <PillLink to="/contact" variant="chromatic" size="lg">
              {tr('Nous contacter', 'Contact us', 'Contact opnemen')}
              <ArrowRight size={16} aria-hidden="true" />
            </PillLink>
          </RevealV2>
        </Container>
      </Section>
    </PublicShell>
  );
}
