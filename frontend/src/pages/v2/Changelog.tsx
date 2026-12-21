import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, Lead } from '../../components/v2/Primitives';
import RevealV2 from '../../components/v2/RevealV2';
import { pick } from '../../lib/locale';

/* Nouveautés: une liste STATIQUE de ce qui a réellement été livré, datée
   d'après CLAUDE.md et l'historique git. On ajoute une entrée quand une
   fonction est en production, jamais quand elle est prévue. */

interface Entry {
  date: string; // ISO
  fr: [string, string];
  en: [string, string];
  nl: [string, string];
}

const ENTRIES: Entry[] = [
  {
    date: '2026-12-21',
    fr: ['Un chat qui répond comme la réceptionniste', 'Le chat du site et les SMS répondent avec la même base de connaissances et le même agenda que la voix. En Pro, le visiteur peut joindre une photo, dicter son message et choisir une question en un geste.'],
    en: ['A chat that answers like the receptionist', 'The website chat and text messages answer with the same knowledge base and agenda as the voice. On Pro, visitors can attach a photo, dictate and pick a question in one tap.'],
    nl: ['Een chat die antwoordt zoals de receptionist', 'De websitechat en sms antwoorden met dezelfde kennisbank en agenda als de stem. In Pro kan de bezoeker een foto toevoegen, dicteren en met één tik een vraag kiezen.'],
  },
  {
    date: '2026-12-14',
    fr: ['L’agenda se remplit tout seul', 'Rappel de retour au bon moment selon le métier, créneau libéré proposé aux clients suivants, relance d’un appel resté sans rendez-vous, et un bilan du mois par courriel.'],
    en: ['The agenda fills itself', 'Return reminders timed for each trade, freed slots offered to the next customers, a follow-up for calls that ended without a booking, and a monthly report by email.'],
    nl: ['De agenda vult zichzelf', 'Terugkomherinnering op het juiste moment per vak, vrijgekomen plaatsen aangeboden aan volgende klanten, opvolging van oproepen zonder afspraak, en een maandrapport per e-mail.'],
  },
  {
    date: '2026-12-14',
    fr: ['Une page de réservation en ligne', 'Un lien à mettre sur Google, Instagram ou votre site : vos clients choisissent un créneau libre sans appeler, avec les mêmes horaires que la réceptionniste.'],
    en: ['An online booking page', 'A link for Google, Instagram or your website: customers pick a free slot without calling, with the same hours as the receptionist.'],
    nl: ['Een online boekingspagina', 'Een link voor Google, Instagram of uw website: klanten kiezen een vrij moment zonder te bellen, met dezelfde uren als de receptionist.'],
  },
  {
    date: '2026-12-13',
    fr: ['Les présences, en un clic le soir', 'Chaque soir, un récapitulatif des rendez-vous du jour arrive par courriel : un clic pour signaler une absence, et la relance part toute seule.'],
    en: ['Attendance in one click each evening', 'Every evening, a summary of the day’s appointments arrives by email: one click to flag a no-show, and the follow-up goes out on its own.'],
    nl: ['Aanwezigheid met één klik ’s avonds', 'Elke avond komt er een overzicht van de afspraken van de dag per e-mail: één klik om een afwezigheid te melden, en de opvolging vertrekt vanzelf.'],
  },
  {
    date: '2026-12-05',
    fr: ['Le site en néerlandais', 'Toutes les pages publiques existent en néerlandais, avec des adresses /fr et /nl.'],
    en: ['The site in Dutch', 'Every public page now exists in Dutch, with /fr and /nl addresses.'],
    nl: ['De site in het Nederlands', 'Alle publieke pagina’s bestaan nu in het Nederlands, met /fr- en /nl-adressen.'],
  },
  {
    date: '2026-11-24',
    fr: ['Plus de minutes incluses', 'Chaque forfait inclut davantage de minutes, à prix mensuel inchangé, et la minute supplémentaire baisse à chaque palier.'],
    en: ['More included minutes', 'Every plan includes more minutes at the same monthly price, and the extra minute gets cheaper at each tier.'],
    nl: ['Meer inbegrepen minuten', 'Elk abonnement bevat meer minuten aan dezelfde maandprijs, en de extra minuut wordt goedkoper per niveau.'],
  },
  {
    date: '2026-11-15',
    fr: ['Renvoi selon l’heure', 'Pendant les plages que vous choisissez, l’appel vous est passé directement ; en dehors, la réceptionniste répond.'],
    en: ['Time-based forwarding', 'During the hours you choose, the call goes straight to you; outside them, the receptionist answers.'],
    nl: ['Doorschakelen volgens het uur', 'Tijdens de uren die u kiest, gaat de oproep rechtstreeks naar u; daarbuiten neemt de receptionist op.'],
  },
  {
    date: '2026-11-08',
    fr: ['Nouveau moteur vocal', 'Les appels passent par notre propre moteur, hébergé en Allemagne, avec une ligne téléphonique en Irlande.'],
    en: ['New voice engine', 'Calls now run on our own engine, hosted in Germany, with telephony in Ireland.'],
    nl: ['Nieuwe spraakmotor', 'Oproepen lopen nu via onze eigen motor, gehost in Duitsland, met telefonie in Ierland.'],
  },
  {
    date: '2026-09-20',
    fr: ['Aucun rappel promis ne se perd', 'Si l’appelant attend un rappel, la demande arrive chez vous même quand la fiche n’a pas été remplie pendant l’appel. Elle note aussi à qui s’adresse le message et quand rappeler.'],
    en: ['No promised callback gets lost', 'If the caller expects a callback, the request reaches you even when no lead was filled in during the call. She also notes who the message is for and when to call back.'],
    nl: ['Geen beloofde terugbelactie gaat verloren', 'Verwacht de beller een terugbelactie, dan komt de vraag bij u terecht, ook als er tijdens het gesprek geen fiche werd ingevuld. Ze noteert ook voor wie het bericht is en wanneer terugbellen.'],
  },
  {
    date: '2026-09-19',
    fr: ['Annulation au téléphone', 'Un client peut annuler son rendez-vous en appelant. Le créneau se libère dans votre agenda.'],
    en: ['Cancelling by phone', 'A customer can cancel their appointment by calling. The slot is freed in your calendar.'],
    nl: ['Annuleren via de telefoon', 'Een klant kan zijn afspraak annuleren door te bellen. Het tijdslot komt vrij in uw agenda.'],
  },
  {
    date: '2026-09-15',
    fr: ['Calendrier des rendez-vous', 'Le portail affiche vos rendez-vous en calendrier, avec l’historique de chaque appelant et une recherche.'],
    en: ['Appointments calendar', 'The portal shows your appointments as a calendar, with each caller’s history and a search.'],
    nl: ['Afsprakenkalender', 'Het portaal toont uw afspraken als kalender, met de geschiedenis van elke beller en een zoekfunctie.'],
  },
  {
    date: '2026-09-13',
    fr: ['Déplacer un rendez-vous', 'Un client qui rappelle est reconnu à son numéro, et son rendez-vous se déplace sans créer de doublon.'],
    en: ['Moving an appointment', 'A returning caller is recognised by their number, and their appointment moves without creating a duplicate.'],
    nl: ['Een afspraak verplaatsen', 'Een terugkerende beller wordt herkend aan zijn nummer, en zijn afspraak wordt verplaatst zonder dubbele boeking.'],
  },
  {
    date: '2026-09-10',
    fr: ['Les questions sans réponse', 'Quand elle ne sait pas répondre, la question vous est remontée. Vous répondez une fois, elle s’en sert ensuite.'],
    en: ['Unanswered questions', 'When she cannot answer, the question is passed on to you. You answer once, and she uses it from then on.'],
    nl: ['Onbeantwoorde vragen', 'Als ze iets niet weet, krijgt u de vraag door. U antwoordt één keer, en zij gebruikt het daarna.'],
  },
  {
    date: '2026-09-09',
    fr: ['Les numéros dictés à la belge', 'Elle comprend « septante » et « nonante », et propose le clavier quand un numéro reste illisible.'],
    en: ['Belgian-style dictated numbers', 'She understands “septante” and “nonante”, and offers the keypad when a number stays unclear.'],
    nl: ['Nummers op zijn Belgisch', 'Ze begrijpt “septante” en “nonante”, en stelt het toetsenbord voor als een nummer onduidelijk blijft.'],
  },
  {
    date: '2026-09-07',
    fr: ['Un numéro belge par client', 'Chaque client reçoit un numéro mobile belge (04xx), qui reçoit les appels et envoie les SMS de confirmation.'],
    en: ['A Belgian number per customer', 'Each customer gets a Belgian mobile number (04xx) that takes calls and sends confirmation texts.'],
    nl: ['Een Belgisch nummer per klant', 'Elke klant krijgt een Belgisch gsm-nummer (04xx) dat oproepen ontvangt en bevestigings-sms’en verstuurt.'],
  },
];

export default function Changelog() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const locale = tr('fr-BE', 'en-GB', 'nl-BE');
  const fmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  useSEO({
    title: tr('Nouveautés · Qwillio', 'Changelog · Qwillio', 'Nieuw · Qwillio'),
    description: tr(
      'Ce qui a changé dans Qwillio, daté : seulement ce qui est en service.',
      'What changed in Qwillio, dated: only what is live.',
      'Wat er veranderde in Qwillio, gedateerd: alleen wat al werkt.',
    ),
    canonical: 'https://qwillio.com/changelog',
  });

  return (
    <PublicShell>
      <Section aria-labelledby="cl-title" className="!pt-16 md:!pt-24">
        <Container>
          <Eyebrow tone="indigo" className="mb-6">{tr('Nouveautés', 'Changelog', 'Nieuw')}</Eyebrow>
          <Display as="h1" id="cl-title" className="max-w-[820px]">
            {tr('Ce qui a changé', 'What changed', 'Wat er veranderde')}
          </Display>
          <Lead className="mt-6 max-w-[560px]">
            {tr(
              'Seulement ce qui est en service aujourd’hui. Ce qui est prévu n’apparaît pas ici.',
              'Only what is live today. Planned work does not appear here.',
              'Alleen wat vandaag werkt. Wat gepland is, staat hier niet.',
            )}
          </Lead>
        </Container>
      </Section>

      <Section variant="band" hairline aria-label={tr('Liste des nouveautés', 'Changelog entries', 'Lijst met nieuwigheden')}>
        <Container>
          <ol role="list" className="border-t border-q2-plate">
            {ENTRIES.map((e, i) => {
              const [title, body] = tr(e.fr, e.en, e.nl);
              return (
                <RevealV2 key={e.date + title} index={i} as="li" className="border-b border-q2-plate">
                  <div className="grid md:grid-cols-[200px_1fr_1.4fr] gap-2 md:gap-10 py-7 md:py-9 items-start">
                    <time dateTime={e.date} className="text-sm text-q2-body tabular-nums md:pt-1">
                      {fmt.format(new Date(`${e.date}T00:00:00Z`))}
                    </time>
                    <h2 className="q2-h3 text-q2-ink">{title}</h2>
                    <p className="text-q2-body text-[15px] leading-relaxed max-w-[520px] q2-body-text md:pt-1">{body}</p>
                  </div>
                </RevealV2>
              );
            })}
          </ol>
        </Container>
      </Section>
    </PublicShell>
  );
}
