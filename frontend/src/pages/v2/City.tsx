import { useEffect } from 'react';
import { useParams, Navigate, Link } from 'react-router-dom';
import { ArrowRight, Phone, CalendarDays, ShieldCheck } from '../../components/icons';
import { useLang } from '../../stores/langStore';
import { useSEO } from '../../hooks/useSEO';
import { pick } from '../../lib/locale';
import { localizedPath } from '../../lib/locale-routing';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, H2, Lead } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import RevealV2 from '../../components/v2/RevealV2';
import LogoOrbs from '../../components/v2/LogoOrbs';

/* Page ville V2. Le JSON-LD LocalBusiness, le param :ville et la copie FR/EN
   sont ceux de la V1. La grille de trois cards identiques devient une liste
   éditoriale hairline, les secteurs deviennent des pilules navigables. */

const SECTOR_SLUGS = ['plombier', 'dentiste', 'garagiste', 'kine', 'avocat', 'restaurant', 'immobilier', 'coiffeur', 'notaire'];

const SECTOR_NAMES: Record<string, [fr: string, en: string, nl: string]> = {
  plombier: ['Plombier', 'Plumber', 'Loodgieter'],
  dentiste: ['Dentiste', 'Dentist', 'Tandarts'],
  garagiste: ['Garagiste', 'Garage', 'Garage'],
  kine: ['Kiné', 'Physiotherapist', 'Kinesist'],
  avocat: ['Avocat', 'Lawyer', 'Advocaat'],
  restaurant: ['Restaurant', 'Restaurant', 'Restaurant'],
  immobilier: ['Immobilier', 'Real estate', 'Vastgoed'],
  coiffeur: ['Coiffeur', 'Hairdresser', 'Kapper'],
  notaire: ['Notaire', 'Notary', 'Notaris'],
};

type City = {
  slug: string;
  nameFr: string;
  nameEn: string;
  region: string; // for schema areaServed
  nameNl: string;
  introFr: string;
  introEn: string;
  introNl: string;
};

const CITIES: Record<string, City> = {
  bruxelles: {
    slug: 'bruxelles',
    nameFr: 'Bruxelles',
    nameEn: 'Brussels',
    nameNl: 'Brussel',
    region: 'Brussels-Capital Region, Belgium',
    introFr:
      "À Bruxelles, entre deux langues et une forte densité d'entreprises, un appel manqué part vite chez un concurrent. Qwillio décroche à votre place, en français ou en néerlandais, 24 heures sur 24.",
    introEn:
      'In Brussels, between two languages and dense competition, a missed call quickly goes elsewhere. Qwillio answers for you, in French or Dutch, 24 hours a day.',
    introNl:
      "In Brussel, met twee talen en veel bedrijven dicht bij elkaar, gaat een gemiste oproep snel naar een concurrent. Qwillio neemt voor u op, in het Nederlands of het Frans, 24 uur op 24.",
  },
  namur: {
    slug: 'namur',
    nameFr: 'Namur',
    nameEn: 'Namur',
    nameNl: 'Namen',
    region: 'Wallonia, Belgium',
    introFr:
      "À Namur, les PME et artisans wallons perdent des clients faute de pouvoir décrocher en intervention. Qwillio prend vos appels et vos rendez-vous pendant que vous travaillez.",
    introEn:
      'In Namur, Walloon SMBs and tradespeople lose customers because they cannot answer while on a job. Qwillio takes your calls and bookings while you work.',
    introNl:
      "In Namen verliezen kmo's en vakmensen klanten omdat ze tijdens een interventie niet kunnen opnemen. Qwillio neemt uw oproepen en afspraken aan terwijl u werkt.",
  },
  liege: {
    slug: 'liege',
    nameFr: 'Liège',
    nameEn: 'Liège',
    nameNl: 'Luik',
    region: 'Wallonia, Belgium',
    introFr:
      "À Liège, garages, cabinets et commerces de proximité manquent une part importante de leurs appels. Qwillio répond, qualifie et pose les rendez-vous dans votre agenda, sans embaucher.",
    introEn:
      'In Liège, garages, practices and local shops miss a significant share of their calls. Qwillio answers, qualifies and books appointments into your calendar, without hiring.',
    introNl:
      "In Luik missen garages, praktijken en buurtwinkels een deel van hun oproepen. Qwillio antwoordt, stelt de juiste vragen en zet de afspraken in uw agenda, zonder iemand aan te werven.",
  },
  anvers: {
    slug: 'anvers',
    nameFr: 'Anvers',
    nameEn: 'Antwerp',
    nameNl: 'Antwerpen',
    region: 'Flanders, Belgium',
    introFr:
      "À Anvers, la réceptionniste IA de Qwillio répond en néerlandais, en français ou en anglais et gère vos rendez-vous 24/7, pour une fraction du coût d'un secrétariat.",
    introEn:
      'In Antwerp, Qwillio\'s AI receptionist answers in Dutch, French or English and handles your bookings 24/7, at a fraction of the cost of a front desk.',
    introNl:
      "In Antwerpen antwoordt de AI-receptionist van Qwillio in het Nederlands, Frans of Engels en beheert ze uw afspraken dag en nacht, voor een fractie van de kosten van een secretariaat.",
  },
};

export default function City() {
  const { ville } = useParams<{ ville: string }>();
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const city = ville ? CITIES[ville] : undefined;

  useSEO({
    title: city
      ? tr(`Réceptionniste IA à ${city.nameFr} · Qwillio`, `AI receptionist in ${city.nameEn} · Qwillio`, `AI-receptionist in ${city.nameNl} · Qwillio`)
      : 'Qwillio',
    description: city ? tr(city.introFr, city.introEn, city.introNl) : '',
    canonical: city ? `https://qwillio.com/ville/${city.slug}` : undefined,
  });

  // LocalBusiness / Service JSON-LD with areaServed for local SEO.
  useEffect(() => {
    if (!city) return;
    const id = 'qwillio-city-jsonld';
    document.getElementById(id)?.remove();
    const script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Service',
      serviceType: tr('Réceptionniste IA', 'AI receptionist', 'AI-receptionist'),
      provider: {
        '@type': 'Organization',
        name: 'Qwillio',
        url: 'https://qwillio.com',
      },
      areaServed: { '@type': 'City', name: tr(city.nameFr, city.nameEn, city.nameNl), address: { '@type': 'PostalAddress', addressRegion: city.region, addressCountry: 'BE' } },
      url: `https://qwillio.com${localizedPath(`/ville/${city.slug}`, lang)}`,
      inLanguage: tr('fr', 'en', 'nl'),
    });
    document.head.appendChild(script);
    return () => script.remove();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, lang]);

  if (!city) return <Navigate to="/" replace />;

  const name = tr(city.nameFr, city.nameEn, city.nameNl);
  const benefits = tr(
      [
        { icon: Phone, title: '24/7, dans votre langue', body: 'Décroche en français, en néerlandais ou en anglais, jour et nuit, sans mettre en attente.' },
        { icon: CalendarDays, title: 'RDV dans votre agenda', body: 'Prend les rendez-vous, synchronise Google ou Outlook, envoie la confirmation par SMS si le canal SMS est activé et le mobile renseigné.' },
        { icon: ShieldCheck, title: 'Conformité RGPD', body: 'Données hébergées en Europe (Francfort), transferts encadrés par des clauses contractuelles types, anti-spam inclus, enregistrement annoncé au décrochage lorsqu’il est activé.' },
      ],
      [
        { icon: Phone, title: '24/7, in your language', body: 'Answers in French, Dutch or English, day and night, without putting callers on hold.' },
        { icon: CalendarDays, title: 'Booking in your calendar', body: 'Takes appointments, syncs Google or Outlook, texts the confirmation when the text channel is enabled and a mobile number is provided.' },
        { icon: ShieldCheck, title: 'GDPR compliant', body: 'Data stored in Europe (Frankfurt), transfers covered by standard contractual clauses, spam shield included, recording announced at pickup when enabled.' },
      ],
      [
        { icon: Phone, title: 'Dag en nacht, in uw taal', body: 'Neemt op in het Nederlands, Frans of Engels, dag en nacht, zonder bellers te laten wachten.' },
        { icon: CalendarDays, title: 'Afspraken in uw agenda', body: 'Neemt afspraken aan, synchroniseert met Google of Outlook en bevestigt per sms als het sms-kanaal is ingeschakeld en het gsm-nummer is ingevuld.' },
        { icon: ShieldCheck, title: 'AVG-conform', body: 'Gegevens opgeslagen in Europa (Frankfurt), doorgiften geregeld via standaardcontractbepalingen, spamfilter inbegrepen, opname aangekondigd bij het opnemen als die is ingeschakeld.' },
      ],
  );

  return (
    <PublicShell>
      <Section aria-label={name} className="!pt-16 md:!pt-24 overflow-hidden">
        <Container className="grid lg:grid-cols-[1.25fr_1fr] gap-14 lg:gap-20 items-center">
          <RevealV2>
            <Eyebrow tone="indigo" className="mb-6">
              {name}
            </Eyebrow>
            <Display className="mb-7">
              {tr(
                `La réceptionniste IA pour les entreprises de ${name}`,
                `The AI receptionist for businesses in ${name}`,
                `De AI-receptionist voor bedrijven in ${name}`,
              )}
            </Display>
            <Lead className="max-w-[520px] mb-10 q2-body-text">
              {tr(city.introFr, city.introEn, city.introNl)}
            </Lead>
            <div className="flex flex-wrap items-center gap-3">
              <PillLink to="/register" variant="primary" size="lg">
                {tr('Créer un compte', 'Create an account', 'Account aanmaken')}
                <ArrowRight size={15} aria-hidden="true" />
              </PillLink>
              <PillLink to="/pricing" variant="outline" size="lg">
                {tr('Voir les tarifs', 'See pricing', 'Bekijk de tarieven')}
              </PillLink>
            </div>
          </RevealV2>

          <RevealV2 index={2} className="hidden lg:block">
            <LogoOrbs className="max-w-[380px] mx-auto" />
          </RevealV2>
        </Container>
      </Section>

      <Section variant="band" hairline aria-label={tr('Ce que Qwillio fait', 'What Qwillio does', 'Wat Qwillio doet')}>
        <Container>
          <ol className="border-t border-q2-plate" role="list">
            {benefits.map((b, i) => (
              <RevealV2 key={b.title} index={i} as="li" className="border-b border-q2-plate">
                <div className="grid md:grid-cols-[64px_1fr_1.2fr] gap-4 md:gap-10 py-9 md:py-11 items-start">
                  <span className="w-12 h-12 rounded-full bg-q2-canvas flex items-center justify-center">
                    <b.icon className="h-4 w-4 text-q2-indigo" aria-hidden="true" />
                  </span>
                  <h2 className="q2-h3 text-q2-ink md:pt-2">{b.title}</h2>
                  <p className="text-[15px] leading-relaxed text-q2-body max-w-[440px] q2-body-text md:pt-3">
                    {b.body}
                  </p>
                </div>
              </RevealV2>
            ))}
          </ol>
        </Container>
      </Section>

      <Section>
        <Container className="grid lg:grid-cols-[1fr_1.4fr] gap-12 items-start">
          <RevealV2>
            <Eyebrow tone="neutral" className="mb-4">
              {tr('Secteurs', 'Industries', 'Sectoren')}
            </Eyebrow>
            <H2>
              {tr(`Les secteurs qu'on couvre à ${name}`, `Industries we cover in ${name}`, `De sectoren die we in ${name} bedienen`)}
            </H2>
          </RevealV2>
          <RevealV2 index={1}>
            <nav aria-label={tr('Secteurs', 'Industries', 'Sectoren')} className="flex flex-wrap gap-3 lg:pt-10">
              {SECTOR_SLUGS.map((s) => (
                <Link
                  key={s}
                  to={`/${s}`}
                  className="inline-flex items-center rounded-full border border-q2-plate bg-q2-canvas px-5 py-2.5 text-sm font-medium text-q2-ink hover:border-q2-indigo hover:text-q2-indigo transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo/40"
                >
                  {tr(SECTOR_NAMES[s][0], SECTOR_NAMES[s][1], SECTOR_NAMES[s][2])}
                </Link>
              ))}
            </nav>
          </RevealV2>
        </Container>
      </Section>

      <Section variant="drenched-indigo" aria-label={tr(`Testez Qwillio à ${name}`, `Try Qwillio in ${name}`, `Probeer Qwillio in ${name}`)}>
        <Container className="grid lg:grid-cols-[1.4fr_1fr] gap-10 items-end">
          <RevealV2>
            <h2 className="q2-h2 text-white max-w-[640px]">
              {tr(`Testez Qwillio à ${name}`, `Try Qwillio in ${name}`, `Probeer Qwillio in ${name}`)}
            </h2>
          </RevealV2>
          <RevealV2 index={1} className="flex flex-col items-start gap-5 lg:items-end pb-1">
            <p className="text-q2-fog text-[15px] leading-relaxed max-w-[300px] lg:text-right q2-body-text">
              {tr('7 jours d’essai gratuit, carte requise. Rien n’est débité avant la fin.', '7-day free trial, card required. Nothing is charged before it ends.', '7 dagen gratis proberen, kaart vereist. Er wordt niets aangerekend voor het einde.')}
            </p>
            <PillLink to="/register" variant="chromatic" size="lg">
              {tr('Créer un compte', 'Create an account', 'Account aanmaken')}
              <ArrowRight size={16} aria-hidden="true" />
            </PillLink>
          </RevealV2>
        </Container>
      </Section>
    </PublicShell>
  );
}
