import { useEffect } from 'react';
import { ArrowRight } from '../../components/icons';
import { useLang } from '../../stores/langStore';
import { useSEO } from '../../hooks/useSEO';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, H2, Lead } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import RevealV2 from '../../components/v2/RevealV2';
import FaqAccordion from '../../components/v2/FaqAccordion';
import { PLAN_MINUTES, PLAN_MONTHLY_EUR, PLAN_OVERAGE_EUR } from './pricing-plans';
import { formatEuro, formatNumber, pick } from '../../lib/locale';

/* FAQ V2. Le mur de texte déplié de la V1 devient un accordéon replié.
   L'injection JSON-LD FAQPage reste identique et couvre la totalité des
   questions, indépendamment de ce qui est ouvert à l'écran. */

type QA = { q: string; a: string };

const FAQ_FR: QA[] = [
  {
    q: 'Prend-elle vraiment le rendez-vous pendant l’appel ?',
    a: "Oui, avec votre agenda Google ou Outlook connecté. Elle propose un créneau libre et l’inscrit pendant l’appel. Elle peut aussi retrouver, déplacer ou annuler un rendez-vous existant, après vérification de l’identité de l’appelant. Sans agenda connecté, elle note la demande et vous rappelez.",
  },
  {
    q: 'Que se passe-t-il quand elle me passe l’appel ?',
    a: "Avant de vous passer l’appelant, elle vous dit qui est en ligne et pourquoi. Elle peut aussi vous envoyer ce résumé par SMS, si les SMS sont activés et votre numéro renseigné. Si le transfert échoue, vous avez les coordonnées déjà recueillies pour rappeler.",
  },
  {
    q: 'Reconnaît-elle un client qui rappelle ?',
    a: "Oui. Elle le salue par son prénom et retrouve son dernier appel et son prochain rendez-vous. Elle ne redemande pas ce qu’elle sait déjà. Cette mémoire n’est ni vendue ni utilisée pour entraîner un modèle externe sans votre accord, et elle peut être effacée sur demande, conformément au RGPD.",
  },
  {
    q: 'Puis-je importer mes tarifs depuis une photo ?',
    a: "Oui. Photographiez votre carte, votre menu ou votre grille de prix, et elle en lit les lignes. Rien n'est ajouté sans que vous ayez relu et confirmé la liste extraite. Aucune image n'est conservée : la photo est traitée puis abandonnée, seules les lignes que vous validez sont enregistrées.",
  },
  {
    q: 'Puis-je l’essayer avant de brancher ma ligne ?',
    a: "Oui. Depuis votre tableau de bord, vous l’appelez dans le navigateur et vous lui parlez comme un client. Vous corrigez, vous rappelez, et vous ne renvoyez votre vrai numéro que lorsque le résultat vous convient.",
  },
  {
    q: 'Combien de voix, et puis-je changer le ton ?',
    a: "Dix personnages, chacun avec sa voix, et chacun parle la langue de votre ligne : français, néerlandais ou anglais. Vous les écoutez avant de choisir. Le ton se règle séparément de la voix, parmi six réglages (chaleureux, professionnel, décontracté, énergique, haut de gamme, rassurant), et vous pouvez le changer à tout moment. Vous pouvez aussi cloner votre propre voix.",
  },
  {
    q: 'Puis-je utiliser ma propre voix ?',
    a: "Oui. Depuis le tableau de bord, enregistrez votre voix au micro ou importez un fichier audio. Nous confirmons à la mise en route si votre configuration le permet. Le clonage exige votre consentement explicite ; la voix doit être la vôtre ou enregistrée avec l’accord écrit de la personne. Vous pouvez la remplacer ou demander sa suppression.",
  },
  {
    q: 'Quelles langues parle-t-elle ?',
    a: "Le français, le néerlandais et l'anglais. Une ligne parle une langue, celle que vous choisissez dans vos réglages : elle ne change pas de langue au milieu d'un appel. Si votre clientèle est à la fois francophone et néerlandophone, dites-le-nous : nous regardons avec vous comment organiser vos lignes.",
  },
  {
    q: 'Les appels spam comptent-ils dans mes minutes ?',
    a: "Non, sur tous les plans. Le bouclier anti-spam détecte les robocalls, les appels silencieux et les numéros qui inondent la ligne, les écarte de vos rendez-vous et de vos leads, et ne les décompte pas de vos minutes incluses.",
  },
  {
    q: 'Et si elle ne sait pas répondre ?',
    a: "Elle ne l’invente pas. Selon vos règles, elle vous passe l’appel ou prend les coordonnées pour que vous rappeliez. La question remonte dans votre portail : vous y répondez une fois, et elle saura la prochaine fois.",
  },
  {
    q: 'Dit-elle qu’elle est une IA ?',
    a: 'Oui, au début de chaque appel. Si vous enregistrez les appels, elle l’annonce aussi.',
  },
  {
    q: 'Combien ça coûte ?',
    a: "Le plan Solo est à 99 € par mois : 500 minutes incluses. Au-delà, les minutes supplémentaires sont à 0,29 €. Les plans supérieurs ajoutent du volume et des fonctions avancées : Starter 249 € (1 400 min), Pro 599 € (3 500 min), Enterprise 1 290 € (8 000 min). Le rappel automatique la veille du rendez-vous est inclus sur tous les plans (par SMS si le canal est activé, sinon par email). 7 jours d'essai gratuit, carte requise à l'inscription et rien n'est débité avant la fin, remise de 20 % en annuel.",
  },
  {
    q: 'Puis-je résilier facilement ?',
    a: "Oui. En mensuel, aucun engagement : résiliez en un clic depuis votre tableau de bord, à tout moment. En annuel, vous vous engagez sur 12 mois en échange de la remise de 20 %. Aucun frais d'installation dans les deux cas.",
  },
];

const FAQ_EN: QA[] = [
  {
    q: 'Does she really book the appointment during the call?',
    a: "Yes, with your Google or Outlook calendar connected. She offers a free slot and writes it in during the call. She can also look up, reschedule or cancel an existing booking, after verification of the caller’s identity. Without a connected calendar, she takes the request and you call back.",
  },
  {
    q: 'What happens when she hands the call over to me?',
    a: "Before putting the caller through, she tells you who is on the line and why. She can also text you that summary, if texting is enabled and your number is provided. If the transfer fails, you have the details already collected to call back.",
  },
  {
    q: 'Does she recognise a customer calling back?',
    a: "Yes. She greets them by first name and has their last call and next appointment at hand. She does not ask again for what she already knows. That memory is never sold, never used to train an external model without your consent, and can be erased on request, in line with GDPR.",
  },
  {
    q: 'Can I import my rates from a photo?',
    a: 'Yes. Photograph your rate card, menu or price list and she reads the lines off it. Nothing is added until you have reviewed and confirmed the extracted list. No image is kept: the photo is processed then dropped, and only the lines you approve are stored.',
  },
  {
    q: 'Can I try her before forwarding my line?',
    a: "Yes. From your dashboard you call her in the browser and talk to her the way a customer would. You adjust, call again, and only forward your real number once you are happy with the result.",
  },
  {
    q: 'How many voices, and can I change the tone?',
    a: 'Ten characters, each with its own voice, and each speaks the language of your line: French, Dutch or English. You listen before you pick. Tone is set separately from the voice, across six settings (warm, professional, casual, energetic, premium, reassuring), and you can change it at any time. You can also clone your own voice.',
  },
  {
    q: 'Can I use my own voice?',
    a: 'Yes. Record your voice with your microphone or import an audio file from the dashboard. We confirm during setup whether your configuration supports it. Cloning requires explicit consent; the voice must be yours or recorded with the person’s written permission. You can replace it or request deletion.',
  },
  {
    q: 'Which languages does she speak?',
    a: 'French, Dutch and English. A line speaks one language, the one you choose in your settings: she does not switch language mid-call. If your callers speak both French and Dutch, tell us and we will work out with you how to organise your lines.',
  },
  {
    q: 'Do spam calls count against my minutes?',
    a: 'No, on every plan. The spam shield detects robocalls, silent calls and numbers flooding the line, keeps them out of your appointments and leads, and does not count them against your included minutes.',
  },
  {
    q: 'What if she does not know the answer?',
    a: "She does not make it up. Depending on your rules, she puts the call through or takes the contact details so you can call back. The question shows up in your portal: you answer it once, and she knows next time.",
  },
  {
    q: 'Does she say she is an AI?',
    a: 'Yes, at the start of every call. If you record calls, she says that too.',
  },
  {
    q: 'How much does it cost?',
    a: 'The Solo plan is €99 per month: 500 minutes included. Beyond that, extra minutes are €0.29. Higher plans add volume and advanced features: Starter €249 (1,400 min), Pro €599 (3,500 min), Enterprise €1,290 (8,000 min). The automatic day-before appointment reminder is included on every plan (by text if the channel is enabled, otherwise by email). 7-day free trial, card required at signup and nothing charged until it ends, 20% off annually.',
  },
  {
    q: 'Can I cancel easily?',
    a: 'Yes. On monthly billing, no commitment: cancel in one click from your dashboard, anytime. On annual, you commit for 12 months in exchange for the 20% discount. No setup fee either way.',
  },
];

const FAQ_NL: QA[] = [
  {
    q: 'Neemt ze de afspraak echt tijdens het gesprek aan?',
    a: "Ja, met uw gekoppelde Google- of Outlook-agenda. Ze stelt een vrij moment voor en noteert het tijdens het gesprek. Ze kan ook een bestaande afspraak terugvinden, verplaatsen of annuleren, na controle van de identiteit van de beller. Zonder gekoppelde agenda noteert ze de vraag en belt u terug.",
  },
  {
    q: 'Wat gebeurt er als ze de oproep naar mij doorverbindt?',
    a: "Voor ze doorverbindt, zegt ze u wie er aan de lijn is en waarom. Ze kan u die samenvatting ook per sms sturen, als sms ingeschakeld is en uw nummer is ingevuld. Mislukt het doorverbinden, dan belt u terug met de gegevens die ze al noteerde.",
  },
  {
    q: 'Herkent ze een klant die terugbelt?',
    a: "Ja. Ze begroet die klant bij de voornaam en vindt de vorige oproep en de volgende afspraak terug. Ze vraagt niet opnieuw wat ze al weet. Dat geheugen wordt niet verkocht of zonder uw toestemming gebruikt om een extern model te trainen, en kan op verzoek gewist worden, conform de AVG.",
  },
  {
    q: 'Kan ik mijn tarieven importeren via een foto?',
    a: 'Ja. Fotografeer uw kaart, uw menu of uw prijslijst en ze leest de regels eruit. Er wordt niets toegevoegd voor u de gevonden lijst hebt nagelezen en bevestigd. Er wordt geen enkele afbeelding bewaard: de foto wordt verwerkt en daarna weggegooid, alleen de regels die u goedkeurt worden opgeslagen.',
  },
  {
    q: 'Kan ik het proberen voor ik mijn lijn doorschakel?',
    a: "Ja. Vanuit uw dashboard belt u haar in de browser en praat u met haar zoals een klant. U past aan, belt opnieuw, en schakelt uw echte nummer pas door als het resultaat u bevalt.",
  },
  {
    q: 'Hoeveel stemmen zijn er, en kan ik de toon aanpassen?',
    a: 'Tien personages, elk met een eigen stem, en elk spreekt de taal van uw lijn: Nederlands, Frans of Engels. U beluistert ze voor u kiest. De toon stelt u los van de stem in, met zes instellingen (hartelijk, professioneel, ontspannen, energiek, premium, geruststellend), en u kunt hem altijd wijzigen. U kunt ook uw eigen stem klonen.',
  },
  {
    q: 'Kan ik mijn eigen stem gebruiken?',
    a: 'Ja. Neem vanuit het dashboard uw stem op met de microfoon of importeer een audiobestand. Bij de opstart bevestigen we of uw configuratie dat toelaat. Klonen vereist uw uitdrukkelijke toestemming; de stem moet de uwe zijn of opgenomen met de schriftelijke toestemming van de persoon. U kunt ze vervangen of laten verwijderen.',
  },
  {
    q: 'Welke talen spreekt ze?',
    a: 'Nederlands, Frans en Engels. Een lijn spreekt één taal, die u in uw instellingen kiest: ze wisselt niet van taal midden in een gesprek. Hebt u zowel Nederlandstalige als Franstalige klanten, laat het ons weten: we bekijken samen hoe u uw lijnen het best organiseert.',
  },
  {
    q: 'Tellen spamoproepen mee in mijn minuten?',
    a: 'Nee, op alle formules. Het spamfilter herkent robotoproepen, stille oproepen en nummers die de lijn overspoelen, houdt ze weg uit uw afspraken en leads, en trekt ze niet af van uw inbegrepen minuten.',
  },
  {
    q: 'En als ze het antwoord niet weet?',
    a: "Dan verzint ze niets. Volgens uw regels verbindt ze door of noteert ze de contactgegevens, zodat u kunt terugbellen. De vraag verschijnt in uw portaal: u antwoordt één keer, en de volgende keer weet ze het.",
  },
  {
    q: 'Zegt ze dat ze een AI is?',
    a: 'Ja, bij het begin van elk gesprek. Neemt u de gesprekken op, dan zegt ze dat ook.',
  },
  {
    q: 'Wat kost het?',
    a: `De formule Solo kost ${formatEuro(PLAN_MONTHLY_EUR.solo, 'nl')} per maand, met ${formatNumber(PLAN_MINUTES.solo, 'nl')} minuten inbegrepen. Daarboven kost een extra minuut ${formatEuro(PLAN_OVERAGE_EUR.solo, 'nl', 2)}. De hogere formules bieden meer volume en uitgebreide functies: Starter ${formatEuro(PLAN_MONTHLY_EUR.starter, 'nl')} (${formatNumber(PLAN_MINUTES.starter, 'nl')} min), Pro ${formatEuro(PLAN_MONTHLY_EUR.pro, 'nl')} (${formatNumber(PLAN_MINUTES.pro, 'nl')} min), Enterprise ${formatEuro(PLAN_MONTHLY_EUR.enterprise, 'nl')} (${formatNumber(PLAN_MINUTES.enterprise, 'nl')} min). De automatische herinnering de dag voor de afspraak zit in alle formules (per sms als dat kanaal is ingeschakeld, anders per e-mail). 7 dagen gratis proberen, kaart vereist bij de inschrijving en er wordt niets afgeschreven voor het einde, 20 % korting bij jaarlijkse betaling.`,
  },
  {
    q: 'Kan ik gemakkelijk opzeggen?',
    a: 'Ja. Bij maandelijkse betaling is er geen verbintenis: u zegt op met één klik vanuit uw dashboard, wanneer u wilt. Bij jaarlijkse betaling verbindt u zich voor 12 maanden, in ruil voor 20 % korting. In beide gevallen zijn er geen installatiekosten.',
  },
];

export default function Faq() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const faqs = tr(FAQ_FR, FAQ_EN, FAQ_NL);

  useSEO({
    title: tr('Questions fréquentes · Qwillio', 'Frequently asked questions · Qwillio', 'Veelgestelde vragen · Qwillio'),
    description: tr('Réponses aux questions sur Qwillio : prise de rendez-vous pendant l’appel, transfert avec résumé, mémoire des habitués, import des tarifs par photo, appel test, voix, RGPD, tarifs et résiliation.', 'Answers about Qwillio: booking during the call, warm transfer with a brief, memory of regulars, importing rates from a photo, test call, voices, GDPR, pricing and cancellation.', 'Antwoorden op vragen over Qwillio: afspraken tijdens het gesprek, doorverbinden met een samenvatting, geheugen voor vaste klanten, tarieven importeren via een foto, testoproep, stemmen, AVG, tarieven en opzeggen.'),
    canonical: 'https://qwillio.com/faq',
  });

  // FAQPage JSON-LD, targets Google "People Also Ask" and rich results.
  useEffect(() => {
    const id = 'qwillio-faq-jsonld';
    document.getElementById(id)?.remove();
    const script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      inLanguage: tr('fr', 'en', 'nl'),
      mainEntity: faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    });
    document.head.appendChild(script);
    return () => script.remove();
  }, [faqs, lang]);

  return (
    <PublicShell>
      <Section aria-label={tr('Questions fréquentes', 'Frequently asked questions', 'Veelgestelde vragen')} className="relative !pt-16 md:!pt-24 !pb-0">
        <Container className="grid lg:grid-cols-[1.2fr_1fr] gap-10 lg:gap-20 items-end">
          <RevealV2>
            <Eyebrow tone="indigo" className="mb-6">
              FAQ
            </Eyebrow>
            <Display>
              {tr(
                <>
                  Questions fréquentes
                </>
              ,
                <>
                  Frequently asked questions
                </>
              ,
<>
                  Veelgestelde vragen
                </>,
)}
            </Display>
          </RevealV2>
          <RevealV2 index={1}>
            <Lead className="max-w-[400px] q2-body-text lg:pb-3">
              {tr('Tout ce qu\u2019on nous demande avant de démarrer. Une autre question\u00A0? Écrivez-nous.', 'Everything people ask before getting started. Another question? Get in touch.', 'Alles wat men ons vraagt voor de start. Nog een vraag? Schrijf ons.')}
            </Lead>
          </RevealV2>
        </Container>
      </Section>

      <Section className="!pt-16 md:!pt-20">
        <Container className="grid lg:grid-cols-[1fr_1.9fr] gap-10 lg:gap-16 items-start">
          <RevealV2>
            <H2 className="!text-[clamp(1.6rem,2.4vw,2.2rem)] lg:sticky lg:top-24">
              {tr('Avant de démarrer', 'Before you start', 'Voor u begint')}
            </H2>
          </RevealV2>
          <RevealV2 index={1}>
            <FaqAccordion items={faqs} />
          </RevealV2>
        </Container>
      </Section>

      <Section variant="brand" aria-label={tr('Essayer Qwillio', 'Try Qwillio', 'Qwillio proberen')}>
        <Container className="grid lg:grid-cols-[1.4fr_1fr] gap-10 items-end">
          <RevealV2>
            <h2 className="q2-h2 text-white max-w-[560px]">
              {tr('Prêt à essayer\u00A0?', 'Ready to try it?', 'Klaar om het te proberen?')}
            </h2>
          </RevealV2>
          <RevealV2 index={1} className="flex flex-col items-start gap-5 lg:items-end pb-1">
            <p className="text-q2-fog text-[15px] leading-relaxed max-w-[320px] lg:text-right q2-body-text">
              {tr('7 jours d\u2019essai gratuit, carte requise. Mise en service après configuration et test de ligne.', '7-day free trial, card required. Activation after configuration and line testing.', '7 dagen gratis proberen, kaart vereist. Ingebruikname na configuratie en test van de lijn.')}
            </p>
            <div className="flex flex-wrap gap-3 lg:justify-end">
              <PillLink to="/register" variant="chromatic" size="lg">
                {tr('Créer un compte', 'Create an account', 'Account aanmaken')}
                <ArrowRight size={16} aria-hidden="true" />
              </PillLink>
              <PillLink to="/contact" variant="onDark" size="lg">
                {tr('Nous contacter', 'Contact us', 'Contact opnemen')}
              </PillLink>
            </div>
          </RevealV2>
        </Container>
      </Section>
    </PublicShell>
  );
}
