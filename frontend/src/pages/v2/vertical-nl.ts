import type { FaqEntry } from '../../components/v2/FaqAccordion';

/* Nederlandse versie (Vlaanderen, Brussel) van de sectorpagina's. Zelfde
   beloftes als de Franse tekst, niets meer: een lijn spreekt één taal
   (Nederlands, Frans of Engels), nooit een taalwissel midden in het gesprek. Een sector zonder vermelding hier valt terug
   op het Frans; `vertical-nl.test.ts` bewaakt dat elke sector er een heeft. */

export type SectorNl = {
  /** Meervoud, voor « Voor ... ». */
  metierPlural: string;
  /** Enkelvoud, voor de paginatitel. */
  metier: string;
  headline: string;
  pain: string;
  scenario: string;
  wins: { title: string; body: string }[];
};

export const SECTORS_NL: Record<string, SectorNl> = {
  fiduciaire: {
    metierPlural: 'boekhoudkantoren',
    metier: 'boekhoudkantoren',
    headline: 'De AI-receptionist voor boekhoudkantoren, in het Nederlands of het Frans',
    pain: 'Tijdens de aangifteperiode staat de lijn roodgloeiend en zit het team in de dossiers. Elke gemiste oproep is een klant die drie keer terugbelt, zich ergert en dan aan zijn buur de naam van een ander kantoor vraagt. Hoeveel mist u er per week in die periode?',
    scenario: 'Een klant belt op een dinsdag in maart over een btw-termijn. Qwillio antwoordt in de taal van uw lijn, zoekt het dossier op, stelt een moment voor met de juiste medewerker en verbindt meteen door als het dringend is.',
    wins: [
      { title: 'De taal van uw klanten', body: 'Nederlands, Frans of Engels: u kiest de taal van uw lijn, zonder keuzemenu “druk op 1” voor de beller.' },
      { title: 'Seizoenspieken opgevangen', body: 'Btw-termijnen en jaarafsluitingen verdrievoudigen het aantal oproepen. Qwillio heeft geen interimkracht nodig.' },
      { title: 'AVG-conform', body: 'De opname wordt, als ze is ingeschakeld, aangekondigd bij het opnemen. Niets wordt verkocht of zonder uw toestemming gebruikt om een extern model te trainen, en alles wordt op verzoek gewist.' },
      { title: 'Een extra terugkerend inkomen', body: 'Uw kmo-klanten missen de hele dag oproepen. Raadt u hen Qwillio aan, dan ontvangt u op elk van hen een terugkerende commissie.' },
    ],
  },
  plombier: {
    metierPlural: 'loodgieters',
    metier: 'loodgieters',
    headline: 'De AI-receptionist die 24/7 dringende loodgietersoproepen aanneemt',
    pain: 'U zit met uw armen in de leidingen, uw telefoon gaat, niemand neemt op. Binnen 60 seconden belt uw klant de concurrent. 5 gemiste oproepen per week kunnen jaarlijks enkele duizenden euro omzet kosten.',
    scenario: 'Een verwarmingsketel die het op zondagavond begeeft. Qwillio neemt op, noteert het adres, stelt een dringend moment voor, stuurt u de afspraak per sms als dat kanaal is ingeschakeld en zet ze in uw agenda.',
    wins: [
      { title: 'Noodgevallen 24/7', body: 'Stuurt echte noodgevallen naar uw gsm en neemt de andere afspraken aan zonder u te storen.' },
      { title: 'Snel een offerte', body: 'Vraagt naar het soort interventie, het adres en de dringendheid, en kan details per sms ontvangen (sms-kanaal ingeschakeld en gsm-nummer ingevuld).' },
      { title: 'Gekoppelde agenda', body: 'Zet de afspraak rechtstreeks in uw gekoppelde Google- of Outlook-agenda. Geen dubbele boekingen.' },
    ],
  },
  dentiste: {
    metierPlural: 'tandartsen',
    metier: 'tandartsen',
    headline: 'De AI-receptionist die uw no-shows meteen herplant',
    pain: 'Om half een is uw secretariaat al in gesprek met een patiënt. De volgende oproepen gaan over zonder dat iemand opneemt, en een patiënt die annuleert zonder herplanning laat een lege stoel achter.',
    scenario: 'Een patiënt annuleert dinsdag om 15 uur. Qwillio noteert de annulering, stelt twee andere momenten voor, herplant de afspraak, stuurt de bevestiging per sms als dat kanaal is ingeschakeld en geeft het tijdslot vrij voor de volgende beller.',
    wins: [
      { title: 'Minder no-shows', body: 'Herinnert de dag voor de afspraak en stelt een ander moment voor als de patiënt annuleert.' },
      { title: 'Nederlands of Frans', body: 'Uw lijn spreekt de taal van uw klanten: Nederlands, Frans of Engels.' },
      { title: 'Patiëntenfiches', body: 'Stuurt de volledige fiche via een webhook (Zapier, Make, n8n) naar uw praktijksoftware. De patiëntenfiche blijft ook beschikbaar in uw portaal.' },
    ],
  },
  notaire: {
    metierPlural: 'notarissen',
    metier: 'notarissen',
    headline: 'De AI-receptionist die uw dossiers voorbereidt voor uw secretariaat',
    pain: 'Een prospect voor een aan- of verkoop belt terwijl u een akte laat ondertekenen. Niemand neemt de tijd om het dossier in te schatten, en hij belt het kantoor ernaast.',
    scenario: 'Een prospect belt om een huis te verkopen. Qwillio peilt: compromis getekend of niet, prijs, koper, dringendheid. Zet de afspraak vast. Stuurt de notaris een samenvatting per e-mail voor hij het dossier opent.',
    wins: [
      { title: 'Voorafgaande inschatting', body: 'Soort dossier, bedrag, dringendheid en context per e-mail, nog voor de afspraak.' },
      { title: 'Slim filteren', body: 'Stuurt verkopers, spam, prospecten en dringende dossiers naar de juiste personen.' },
      { title: 'AVG-conform', body: 'De opname wordt, als ze is ingeschakeld, aangekondigd bij het opnemen. Geen gegevens verkocht of zonder uw toestemming gebruikt om een extern model te trainen, wissen op verzoek.' },
    ],
  },
  garagiste: {
    metierPlural: 'garagehouders',
    metier: 'garagehouders',
    headline: 'De AI-receptionist die werkplaatsafspraken aanneemt terwijl u herstelt',
    pain: 'U ligt onder een motorkap, de telefoon gaat, niemand neemt op. De klant belt de garage verderop. 4 gemiste oproepen per week kunnen jaarlijks duizenden euro aan onderhoudsbeurten en banden kosten.',
    scenario: 'Een klant wil een offerte voor zijn remmen. Qwillio noteert merk, model en kilometerstand, stelt een moment in de werkplaats voor, stuurt de bevestiging per sms als dat kanaal is ingeschakeld en zet de afspraak in uw planning.',
    wins: [
      { title: 'Werkplaatsafspraken', body: 'Noteert merk, model en dienst en zet het tijdslot in uw planning.' },
      { title: 'Snel een offerte', body: 'Peilt naar de vraag (onderhoud, banden, carrosserie) en bezorgt u de samenvatting.' },
      { title: 'Geen gemiste oproepen', body: 'Neemt op terwijl u in de werkplaats staat, 24/7, zonder extra personeel.' },
    ],
  },
  kine: {
    metierPlural: 'kinesisten',
    metier: 'kinesisten',
    headline: 'De AI-receptionist die uw agenda vult tijdens uw sessies',
    pain: 'Tijdens een sessie kunt u niet opnemen. Elke patiënt die op de voicemail terechtkomt en inhaakt, is een tijdslot dat leeg blijft en een sessie die niet gefactureerd wordt.',
    scenario: 'Een patiënt belt voor een revalidatiesessie. Qwillio stelt twee momenten voor, boekt, stuurt de dag voordien een herinnering (per sms als dat kanaal is ingeschakeld, anders per e-mail) en geeft het tijdslot automatisch vrij als de patiënt annuleert.',
    wins: [
      { title: 'Volle agenda', body: 'Neemt afspraken aan tijdens uw sessies, rechtstreeks gesynchroniseerd met uw agenda.' },
      { title: 'Minder no-shows', body: 'Sms-herinnering de dag voordien (sms ingeschakeld en gsm-nummer ingevuld), herplanning binnen 60 seconden als de patiënt annuleert.' },
      { title: 'In de taal van uw patiënten', body: 'Antwoordt in het Nederlands, het Frans of het Engels, volgens de taal die u voor uw lijn koos.' },
    ],
  },
  avocat: {
    metierPlural: 'advocaten',
    metier: 'advocaten',
    headline: 'De AI-receptionist die uw dossiers inschat voor de eerste afspraak',
    pain: 'Een prospect die op de voicemail terechtkomt, belt het volgende kantoor. En zonder inschatting besteedt u tijd aan dossiers buiten uw vakgebied. Elk gemist goed dossier kost duizenden euro.',
    scenario: 'Een prospect belt over een handelsgeschil. Qwillio peilt naar het rechtsdomein, de dringendheid en de tegenpartij, filtert duidelijke belangenconflicten en stuurt een samenvatting per e-mail voor u terugbelt.',
    wins: [
      { title: 'Voorafgaande inschatting', body: 'Rechtsdomein, dringendheid, tegenpartij en context per e-mail, nog voor de afspraak.' },
      { title: 'Vertrouwelijk', body: 'AVG, opname bij elke oproep aangekondigd als ze is ingeschakeld, wissen op verzoek.' },
      { title: 'Filteren', body: 'Houdt spam en verkoopoproepen tegen en stuurt echte prospecten naar u door.' },
    ],
  },
  restaurant: {
    metierPlural: 'restaurants',
    metier: 'restaurants',
    headline: 'De AI-receptionist die reservaties aanneemt in volle drukte',
    pain: 'Om 20 uur heeft niemand tijd om op te nemen. Elke gemiste oproep is een lege tafel of een klant die naar de concurrent gaat. Eén gemiste service per avond weegt zwaar op een maand.',
    scenario: 'Een klant belt om zaterdagavond een tafel voor 4 te reserveren. Qwillio kijkt de beschikbaarheid na, noteert de naam, stelt een alternatief voor als het volzet is, bevestigt per sms als dat kanaal is ingeschakeld en noteert eventuele allergieën.',
    wins: [
      { title: 'Reservaties 24/7', body: 'Neemt tafels aan, zelfs in volle service, zonder een kelner op te houden.' },
      { title: 'Volzet? Geen probleem', body: 'Groepsgrootte, uur, allergieën en een alternatief als het volzet is.' },
      { title: 'Bevestiging per sms', body: 'De klant krijgt zijn bevestiging per sms (sms ingeschakeld en gsm-nummer ingevuld), u hebt minder no-shows.' },
    ],
  },
  immobilier: {
    metierPlural: 'vastgoedkantoren',
    metier: 'vastgoedkantoren',
    headline: 'De AI-receptionist die kopers en verkopers inschat voor u',
    pain: 'Tijdens een bezoek neemt u niet op. Een warme koper die op de voicemail terechtkomt, belt het volgende kantoor. Elke verloren opdracht of compromis kost duizenden euro commissie.',
    scenario: 'Een prospect belt over een pand. Qwillio peilt naar budget, financiering, type pand en termijn, noteert de contactgegevens, plant een bezoek en stuurt u de lead per e-mail.',
    wins: [
      { title: 'Ingeschatte leads', body: 'Budget, financiering, termijn en type pand bij elke oproep vastgelegd.' },
      { title: 'Bezoeken inplannen', body: 'Zet het bezoek in uw agenda en bevestigt het aan de prospect per sms als dat kanaal is ingeschakeld.' },
      { title: 'Verkopers en kopers', body: 'Stuurt mogelijke opdrachten naar u door en filtert nieuwsgierigen.' },
    ],
  },
  coiffeur: {
    metierPlural: 'kappers',
    metier: 'kappers',
    headline: 'De AI-receptionist die uw stoelen vult terwijl u knipt',
    pain: 'Met uw handen in het haar kunt u niet opnemen. Elke klant die op de voicemail terechtkomt, boekt ergens anders. Eén lege stoel per dag is honderden euro verlies per maand.',
    scenario: 'Een klant belt voor knippen en kleuren op zaterdag. Qwillio stelt een tijdslot voor volgens de behandeling en de duur ervan, boekt, stuurt de dag voordien een herinnering en geeft het tijdslot vrij als ze annuleert.',
    wins: [
      { title: 'Boeken per behandeling', body: 'Past de duur van het tijdslot aan voor knippen, kleuren of brushen.' },
      { title: 'Minder no-shows', body: 'Sms-herinnering de dag voordien (sms ingeschakeld en gsm-nummer ingevuld), meteen herplannen bij annulering.' },
      { title: 'Geen lege stoel', body: 'Neemt op terwijl u knipt, 24/7, ook in het weekend.' },
    ],
  },
};

export const OBJECTIONS_NL: FaqEntry[] = [
  {
    q: 'Gaan mijn klanten merken dat het een AI is?',
    a: 'Sommigen wel, anderen niet: de stemkwaliteit is sterk verbeterd, en de stem aarzelt, verontschuldigt zich en herformuleert zoals een mens, met een natuurlijke dictie. Oordeel het best zelf door naar de demo te luisteren. En stel uzelf de echte vraag: uw klant vergelijkt niet mens met AI, maar iemand die opneemt met een voicemail.',
  },
  {
    q: 'Hoelang duurt de installatie van Qwillio?',
    a: "Enkele instellingen: uw openingsuren, uw antwoorden, uw agenda. U houdt uw nummer en schakelt het door naar Qwillio zodra een testoproep u bevalt. De ingebruikname hangt af van de beschikbaarheid van het nummer, het doorschakelen bij uw operator en een test van de lijn.",
  },
  {
    q: 'Kan ik gemakkelijk opzeggen?',
    a: 'Ja. Bij maandelijkse betaling is er geen verbintenis: u zegt op met één klik vanuit uw dashboard. Bij jaarlijkse betaling verbindt u zich voor 12 maanden, in ruil voor 20 % korting.',
  },
];

export const INCLUDED_NL = [
  'Tien stemmen om uit te kiezen, eerst te beluisteren',
  'Nederlands, Frans of Engels, te kiezen voor uw lijn',
  'Afspraken: gekoppelde Google- of Outlook-agenda',
  'Bevestiging per sms aan de klant (sms ingeschakeld en gsm-nummer ingevuld)',
  'Samenvatting per e-mail aan de zaakvoerder na elke oproep',
  'Volledige transcriptie + sentiment',
  'Doorsturen: noodgevallen / verkoop / spam',
  'AVG-conform, wissen op verzoek',
];
