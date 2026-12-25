import { useEffect } from 'react';
import { ArrowRight, CalendarCheck, Heart, Compass, MapPin, PhoneOff, Zap, type LucideIcon } from '../../components/icons';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, H2, Lead } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import RevealV2 from '../../components/v2/RevealV2';
import { pick } from '../../lib/locale';

/* About V2 « Papier & Signal », voir DA/v2-direction.md.
   Seule page « À propos » du site (la copie V1 a été supprimée le 16/08/2026). */

interface Value {
  num: string;
  icon: LucideIcon;
  /* Fond et largeur de la carte: trois cartes, trois gabarits. */
  bg: string;
  span: string;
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
          description: 'Qwillio is an AI receptionist for small and medium businesses in Belgium and France, answering calls in French, Dutch or English.',
          inLanguage: ['fr', 'nl', 'en'],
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
          areaServed: [{ '@type': 'Country', name: 'Belgium' }, { '@type': 'Country', name: 'France' }],
          knowsLanguage: ['fr', 'nl', 'en'],
        },
      ],
    });
    document.head.appendChild(script);
    return () => script.remove();
  }, []);

  const values: Value[] = [
    {
      num: '01',
      bg: 'bg-[color:var(--q2-tint-indigo)]',
      span: 'md:col-span-7 md:min-h-[320px]',
      icon: Heart,
      title: tr('Humain d\'abord', 'Human first', 'Eerst de mens'),
      desc: tr('L\'IA est là pour libérer du temps, pas pour remplacer la relation. Chaque appel garde la chaleur d\'un échange réel.', 'AI is here to free your time, not replace human connection. Every call keeps the warmth of a real conversation.', 'AI is er om tijd vrij te maken, niet om de relatie te vervangen. Elke oproep houdt de warmte van een echt gesprek.'),
    },
    {
      num: '02',
      bg: 'bg-[color:var(--q2-tint-violet)]',
      span: 'md:col-span-5 md:min-h-[320px]',
      icon: Compass,
      title: tr('Honnêteté radicale', 'Radical honesty', 'Volledige eerlijkheid'),
      desc: tr('Pas de fausses promesses. Pas de jargon. On dit ce que l\'IA fait, ce qu\'elle ne fait pas, et combien ça coûte.', 'No false promises. No jargon. We say what the AI does, what it doesn\'t, and what it costs.', 'Geen valse beloftes. Geen jargon. We zeggen wat de AI doet, wat ze niet doet en wat het kost.'),
    },
    {
      num: '03',
      bg: 'bg-q2-band border border-q2-card-line',
      span: 'md:col-span-12',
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
        <Container className="grid lg:grid-cols-[1fr_1fr] gap-10 lg:gap-16 items-center">
          <RevealV2>
            <Eyebrow tone="indigo" className="mb-6">
              {tr('À propos', 'About', 'Over ons')}
            </Eyebrow>
            <Display>
              {tr(
                <>
                  Nous bâtissons l'IA qui décroche
                </>
              ,
                <>
                  Building the AI that picks up
                </>
              ,
<>
                  Wij bouwen de AI die opneemt
                </>,
)}
            </Display>
            <Lead className="max-w-[460px] mt-7 q2-body-text">
              {tr("Construit et opéré depuis Bruxelles. Un outil qui répond vraiment au téléphone, pas une démo.", 'Built and run from Brussels. A tool that actually answers the phone, not a demo.', "Gebouwd en beheerd vanuit Brussel. Een tool die echt de telefoon opneemt, geen demo.")}
            </Lead>
          </RevealV2>
          <RevealV2 index={1} className="grid grid-cols-[1.25fr_1fr] gap-4 sm:gap-5">
            {/* Un appel décroché, puis le rendez-vous noté: décor, le texte à
                gauche dit déjà la même chose. */}
            <div className="row-span-2 flex flex-col rounded-2xl bg-[color:var(--q2-tint-indigo)] p-4 sm:p-6" aria-hidden="true">
              <div className="flex flex-col items-center pt-2 text-center sm:pt-4">
                <img src="/characters/lea.webp" alt="" decoding="async" className="h-24 w-24 rounded-full bg-q2-canvas object-cover sm:h-32 sm:w-32" />
                <p className="mt-4 text-lg font-medium text-q2-ink">Léa</p>
                <p className="mt-0.5 text-sm tabular-nums text-q2-body">{tr('En ligne', 'On a call', 'In gesprek')} · 00:24</p>
                <div className="mt-5 flex h-9 items-center gap-[5px]">
                  {[10, 20, 32, 16, 26, 36, 22, 12, 28, 18, 10].map((h, i) => (
                    <span key={i} className="w-[5px] rounded-full bg-q2-indigo" style={{ height: h }} />
                  ))}
                </div>
              </div>
              <div className="mt-auto space-y-2.5 pt-6 text-[13px] leading-snug sm:text-[15px]">
                <p className="mr-3 rounded-2xl bg-q2-canvas px-4 py-3 text-q2-ink sm:mr-8">
                  {tr('Bonjour, que puis-je faire pour vous ?', 'Hello, how can I help you?', 'Goedendag, waarmee kan ik u helpen?')}
                </p>
                <p className="q2-brand ml-3 rounded-2xl px-4 py-3 sm:ml-8">
                  {tr('Je voudrais un rendez-vous mardi.', 'I would like an appointment on Tuesday.', 'Ik wil graag een afspraak op dinsdag.')}
                </p>
              </div>
            </div>
            <div className="flex min-h-[190px] flex-col justify-between gap-6 rounded-2xl bg-[color:var(--q2-tint-violet)] p-5 sm:min-h-[230px] sm:p-6" aria-hidden="true">
              <CalendarCheck size={22} className="text-[color:var(--q2-violet-ink)]" />
              <div>
                <p className="text-sm text-q2-body">{tr('Rendez-vous noté', 'Appointment booked', 'Afspraak genoteerd')}</p>
                <p className="mt-1 text-2xl font-medium leading-tight text-q2-ink sm:text-[28px]">{tr('Mardi', 'Tuesday', 'Dinsdag')}<br />14:00</p>
              </div>
            </div>
            <div className="q2-brand flex min-h-[150px] flex-col justify-between gap-6 rounded-2xl p-5 sm:p-6">
              <MapPin size={22} aria-hidden="true" />
              <p className="text-lg font-medium leading-snug">{tr('Bruxelles, Belgique', 'Brussels, Belgium', 'Brussel, België')}</p>
            </div>
          </RevealV2>
        </Container>
      </Section>

      {/* HISTOIRE: trois chapitres, trois fonds */}
      <Section aria-labelledby="story-heading" className="!pt-6 md:!pt-10">
        <Container>
          <RevealV2 className="mb-10 md:mb-12">
            <H2 id="story-heading">{tr('Notre histoire.', 'Our story.', 'Ons verhaal.')}</H2>
          </RevealV2>
          <div className="grid gap-5 md:grid-cols-12">
            <RevealV2 className="md:col-span-12">
              <div className="grid h-full items-center gap-8 rounded-2xl bg-[color:var(--q2-tint-violet)] p-6 sm:p-9 lg:grid-cols-[1.2fr_1fr] lg:gap-14 lg:p-11">
                <div>
                  <h3 className="q2-h3 text-q2-ink">{tr('Le constat', 'What we saw', 'De vaststelling')}</h3>
                  <p className="mt-4 text-[17px] leading-[1.65] text-q2-body q2-body-text">
                    {tr('Qwillio est né d\'une observation simple : les petites et moyennes entreprises perdent une part importante de leurs appels entrants par manque de personnel. Chaque appel manqué est un client qui va chez le concurrent.', 'Qwillio started from a simple observation: small and mid-sized businesses miss a significant share of inbound calls due to lack of staff. Every missed call is a customer going to a competitor.', 'Qwillio is ontstaan uit een eenvoudige vaststelling: kleine en middelgrote bedrijven missen een groot deel van hun inkomende oproepen door een gebrek aan personeel. Elke gemiste oproep is een klant die naar de concurrent gaat.')}
                  </p>
                </div>
                <ul className="space-y-3" aria-hidden="true">
                  {['12:04', '12:11', '12:26'].map((time, i) => (
                    <li key={time} className={`flex items-center gap-4 rounded-2xl bg-q2-canvas px-5 py-4 ${['mr-8', 'ml-4 mr-4', 'ml-8'][i]}`}>
                      <PhoneOff size={20} className="shrink-0 text-[#EF4444]" />
                      <span className="text-[15px] font-medium text-q2-ink">{tr('Appel manqué', 'Missed call', 'Gemiste oproep')}</span>
                      <span className="ml-auto text-sm tabular-nums text-q2-body">{time}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </RevealV2>
            <RevealV2 className="md:col-span-7">
              <div className="flex h-full flex-col rounded-2xl border border-q2-card-line bg-q2-band p-6 sm:p-9">
                <h3 className="q2-h3 text-q2-ink">{tr('Ce qui existait', 'What existed', 'Wat er bestond')}</h3>
                <p className="mt-4 text-base leading-[1.65] text-q2-body q2-body-text">
                  {tr('Les solutions existantes coûtaient trop cher (un réceptionniste humain coûte couramment plusieurs dizaines de milliers d\'euros par an une fois charges, congés et turnover compris) ou étaient trop primitives (répondeurs sans intelligence). Personne ne proposait l\'évidence : une IA vocale capable de tenir une vraie conversation, prendre un rendez-vous, et qualifier un lead.', 'Existing solutions were either too expensive (a human receptionist commonly costs tens of thousands of euros a year once social charges, holidays and turnover are counted) or too primitive (dumb voicemail). Nobody offered the obvious: a voice AI that could hold a real conversation, book an appointment, and qualify a lead.', 'De bestaande oplossingen waren te duur (een menselijke receptionist kost al snel enkele tienduizenden euro per jaar, met lasten, verlof en verloop erbij) of te primitief (antwoordapparaten zonder intelligentie). Niemand bood het voor de hand liggende aan: een stem-AI die een echt gesprek kan voeren, een afspraak kan vastleggen en een lead kan inschatten.')}
                </p>
                <dl className="mt-auto pt-9">
                  {[
                    [tr('Un réceptionniste', 'A receptionist', 'Een receptionist'), tr('Trop cher', 'Too expensive', 'Te duur')],
                    [tr('Un répondeur', 'Voicemail', 'Een antwoordapparaat'), tr('Aucune conversation', 'No conversation', 'Geen gesprek')],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-baseline justify-between gap-4 border-t border-q2-plate py-4 last:pb-0">
                      <dt className="text-[17px] font-medium text-q2-ink">{k}</dt>
                      <dd className="text-right text-[15px] text-q2-body">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </RevealV2>
            <RevealV2 index={1} className="md:col-span-5">
              <div className="flex h-full flex-col overflow-hidden rounded-2xl bg-[color:var(--q2-tint-indigo)]">
                <img src="/marketing/restaurant.webp" alt="" loading="lazy" decoding="async" className="h-44 w-full object-cover" />
                <div className="p-6 sm:p-9">
                  <h3 className="q2-h3 text-q2-ink">{tr('Ce que nous construisons', 'What we are building', 'Wat wij bouwen')}</h3>
                  <p className="mt-4 text-base leading-[1.65] text-q2-body q2-body-text">
                    {tr('Qwillio est conçu pour les cliniques, garages, salons, restaurants et cabinets d\'avocats, avec un script propre à chaque métier. Nous sommes en tout début de lancement, et l\'engagement est simple : un outil qui marche, sans engagement de durée en mensuel, sans frais cachés.', 'Qwillio is built for clinics, garages, salons, restaurants and law firms, with a script of its own for each trade. We are very early in launch, and the commitment is simple: a tool that works, no term commitment on monthly billing, no hidden fees.', 'Qwillio is gemaakt voor praktijken, garages, salons, restaurants en advocatenkantoren, met een eigen script per beroep. We staan nog maar aan het begin van de lancering, en onze belofte is eenvoudig: een tool die werkt, zonder verbintenis bij maandelijkse betaling, zonder verborgen kosten.')}
                  </p>
                </div>
              </div>
            </RevealV2>
          </div>
        </Container>
      </Section>

      {/* PRINCIPE FONDATEUR: aplat mauve, la citation reprise de la V1 */}
      <Section variant="brand" aria-label={tr('Notre principe', 'Our principle', 'Ons uitgangspunt')}>
        <Container>
          <RevealV2>
            <Eyebrow tone="indigo" onDark className="mb-8">
              {tr('Le principe', 'The principle', 'Het uitgangspunt')}
            </Eyebrow>
            <blockquote className="q2-h2 text-white max-w-[880px]">
              {tr(
                <>
                  « Un appel manqué est un client qui appelle ailleurs.{' '}
                  Le vôtre ne sonnera plus dans le vide. »
                </>
              ,
                <>
                  &ldquo;A missed call is a customer calling someone else.{' '}
                  Yours will stop ringing into nothing.&rdquo;
                </>
              ,
<>
                  “Een gemiste oproep is een klant die elders belt.{' '}
                  Uw telefoon rinkelt niet langer in het niets.”
                </>,
)}
            </blockquote>
          </RevealV2>
        </Container>
      </Section>

      {/* VALEURS: trois cartes de largeurs et de fonds différents */}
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

          <ol className="grid gap-5 md:grid-cols-12" role="list">
            {values.map((v, i) => (
              <RevealV2 key={v.num} index={i} as="li" className={`flex flex-col justify-between gap-10 rounded-2xl p-6 sm:p-9 ${v.bg} ${v.span}`}>
                <span className="q2-brand inline-flex h-12 w-12 items-center justify-center rounded-full" aria-hidden="true">
                  <v.icon size={22} />
                </span>
                <div>
                  <h3 className="q2-h3 text-q2-ink">{v.title}</h3>
                  <p className="mt-3 max-w-[560px] text-base leading-relaxed text-q2-body q2-body-text">{v.desc}</p>
                </div>
              </RevealV2>
            ))}
          </ol>
        </Container>
      </Section>

      {/* MOT DU FONDATEUR: une carte lavande, le nom à gauche, la lettre à droite */}
      <Section aria-labelledby="founder-heading" className="!pt-0 md:!pt-0">
        <Container>
          <div className="grid items-start gap-10 rounded-2xl bg-[color:var(--q2-tint-indigo)] p-6 sm:p-9 lg:grid-cols-[1fr_1.7fr] lg:gap-16 lg:p-14">
          <RevealV2>
            <span className="q2-brand mb-6 inline-flex h-16 w-16 items-center justify-center rounded-full text-2xl font-medium" aria-hidden="true">M</span>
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
          </div>
        </Container>
      </Section>

      {/* CTA FINAL: drenched, une seule action chromatique */}
      <Section
        variant="brand"
        aria-label={tr('Nous contacter', 'Contact us', 'Contact opnemen')}
      >
        <Container className="grid lg:grid-cols-[1.5fr_1fr] gap-10 items-end">
          <RevealV2>
            <Display as="h2" onDark>
              {tr(
                <>
                  Une question&nbsp;? Parlons.
                </>
              ,
                <>
                  A question? Let's talk.
                </>
              ,
<>
                  Een vraag? Laten we praten.
                </>,
)}
            </Display>
          </RevealV2>
          <RevealV2 index={1} className="flex flex-col items-start gap-5 lg:items-end pb-2">
            <PillLink to="/contact" variant="onDark" size="lg">
              {tr('Nous contacter', 'Contact us', 'Contact opnemen')}
              <ArrowRight size={16} aria-hidden="true" />
            </PillLink>
          </RevealV2>
        </Container>
      </Section>
    </PublicShell>
  );
}
