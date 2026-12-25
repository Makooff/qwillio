import { ArrowRight, Check } from '../icons';
import { Container, Section, H2 } from './Primitives';
import { PillLink } from './Button';
import RevealV2 from './RevealV2';
import SmsPhone from './SmsPhone';
import type { Lang } from '../../i18n';
import { pick } from '../../lib/locale';

/* Ce que le produit fait au-delà du décrochage. L'accueil n'en montre que
   l'essentiel (`BeyondCalls`); le détail et la liste complète sont sur la page
   Réceptionniste. Chaque ligne existe dans le backend, et le forfait affiché est
   celui de `config/plan-features.ts`: une fonction réservée à Pro le dit. */

type Props = { lang: Lang };
type Plan = 'all' | 'starter' | 'pro' | 'enterprise';

function planLabel(plan: Plan, lang: Lang): string {
  if (plan === 'all') return pick(lang, 'Tous les forfaits', 'Every plan', 'Elke formule');
  if (plan === 'enterprise') return 'Enterprise';
  const name = plan === 'pro' ? 'Pro' : 'Starter';
  return pick(lang, `Dès ${name}`, `From ${name}`, `Vanaf ${name}`);
}

function Intro({ id, title, body }: { id: string; title: string; body: string }) {
  return (
    <RevealV2 className="max-w-[640px]">
      <H2 id={id}>{title}</H2>
      <p className="mt-4 text-base leading-relaxed text-q2-body q2-body-text">{body}</p>
    </RevealV2>
  );
}

/** L'accueil: trois idées, un téléphone, et le lien vers tout le reste. */
export function BeyondCalls({ lang }: Props) {
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const rows: { title: string; body: string; plan: string }[] = [
    {
      title: tr('Elle fait revenir vos clients', 'She brings customers back', 'Ze laat klanten terugkomen'),
      body: tr('Rappel la veille, demande d’avis après la visite, message quand il est temps de revenir. Une place se libère ? Elle la propose.', 'A reminder the day before, a review request after the visit, a message when it is time to return. A slot opens up? She offers it.', 'Een herinnering de dag voordien, een vraag om een review na het bezoek, een bericht als het tijd is om terug te komen. Komt er een plaats vrij? Ze stelt ze voor.'),
      plan: tr('Rappels et avis dans tous les forfaits, le reste dès Pro', 'Reminders and reviews in every plan, the rest from Pro', 'Herinneringen en reviews in elke formule, de rest vanaf Pro'),
    },
    {
      title: tr('Elle répond aussi par écrit', 'She answers in writing too', 'Ze antwoordt ook schriftelijk'),
      body: tr('Sur votre site et par SMS, elle répond aux questions et prend le rendez-vous.', 'On your website and by text, she answers questions and books the appointment.', 'Op uw website en per sms beantwoordt ze vragen en boekt ze de afspraak.'),
      plan: planLabel('starter', lang),
    },
    {
      title: tr('Vos clients réservent en ligne', 'Customers book online', 'Uw klanten boeken online'),
      body: tr('Un lien à mettre sur Google ou Instagram, relié au même agenda.', 'A link for Google or Instagram, tied to the same calendar.', 'Een link voor Google of Instagram, gekoppeld aan dezelfde agenda.'),
      plan: planLabel('all', lang),
    },
  ];
  return (
    <Section aria-labelledby="beyond-heading">
      <Container>
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-20">
          <div>
            <Intro
              id="beyond-heading"
              title={tr('Entre deux appels, elle remplit votre agenda', 'Between calls, she fills your calendar', 'Tussen twee oproepen vult ze uw agenda')}
              body={tr('Le téléphone ne sonne pas, elle continue de travailler.', 'The phone is quiet, she keeps working.', 'De telefoon zwijgt, zij werkt door.')}
            />
            <ul role="list" className="mt-10 border-t border-q2-plate">
              {rows.map((r, i) => (
                <RevealV2 key={r.title} as="li" index={i} className="border-b border-q2-plate py-6">
                  <h3 className="q2-h3 text-q2-ink">{r.title}</h3>
                  <p className="mt-2 max-w-[56ch] text-[15px] leading-relaxed text-q2-body q2-body-text">{r.body}</p>
                  <p className="mt-2 text-[13px] text-q2-body">{r.plan}</p>
                </RevealV2>
              ))}
            </ul>
            <p className="mt-5 max-w-[60ch] text-[13px] leading-relaxed text-q2-body">
              {tr('Vous choisissez ce qui part. Il faut les SMS activés et un numéro de mobile connu.', 'You choose what goes out. It takes texting enabled and a known mobile number.', 'U kiest wat er vertrekt. Sms moet ingeschakeld zijn en het gsm-nummer gekend.')}
            </p>
            <PillLink to="/receptionist" variant="outline" className="mt-8">
              {tr('Voir tout ce qu’elle sait faire', 'See everything she can do', 'Bekijk alles wat ze kan')}
              <ArrowRight size={15} aria-hidden="true" />
            </PillLink>
          </div>
          <RevealV2 index={1}>
            <SmsPhone lang={lang} />
          </RevealV2>
        </div>
      </Container>
    </Section>
  );
}

/** Rappels, places libérées, retours, avis: le travail qui se fait entre deux appels. */
export function AgendaSection({ lang }: Props) {
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const rows: { title: string; body: string; plan: Plan }[] = [
    {
      title: tr('Une annulation ne laisse plus de trou', 'A cancellation no longer leaves a gap', 'Een annulering laat geen gat meer'),
      body: tr('La place libérée est proposée aux clients qui ont rendez-vous plus tard. Le premier qui appelle la prend.', 'The freed slot is offered to customers booked for later. The first to call takes it.', 'De vrijgekomen plaats wordt voorgesteld aan klanten die later een afspraak hebben. Wie eerst belt, krijgt ze.'),
      plan: 'pro',
    },
    {
      title: tr('Vos clients reviennent au bon moment', 'Customers come back at the right time', 'Uw klanten komen op tijd terug'),
      body: tr('Six semaines pour une coupe, six mois pour un contrôle dentaire : elle leur écrit, vous choisissez le délai.', 'Six weeks for a haircut, six months for a dental check-up: she writes to them, you choose the interval.', 'Zes weken voor een knipbeurt, zes maanden voor een tandcontrole: ze stuurt een bericht, u kiest de termijn.'),
      plan: 'pro',
    },
    {
      title: tr('Un appel sans rendez-vous est relancé', 'A call without a booking gets a follow-up', 'Een oproep zonder afspraak wordt opgevolgd'),
      body: tr('Le lendemain, un message propose à l’appelant de trouver un créneau.', 'The next day, a message invites the caller to find a time.', 'De dag nadien krijgt de beller een bericht om samen een moment te zoeken.'),
      plan: 'pro',
    },
    {
      title: tr('Moins de rendez-vous oubliés', 'Fewer forgotten appointments', 'Minder vergeten afspraken'),
      body: tr('Un rappel part la veille. Si le client ne vient pas, il est invité à reprendre rendez-vous.', 'A reminder goes out the day before. If the customer does not show up, they are invited to book again.', 'De dag voordien vertrekt een herinnering. Komt de klant niet opdagen, dan wordt een nieuwe afspraak voorgesteld.'),
      plan: 'all',
    },
    {
      title: tr('Vos clients laissent un avis Google', 'Customers leave a Google review', 'Uw klanten laten een Google-review achter'),
      body: tr('Après la visite, elle leur envoie votre lien d’avis.', 'After the visit, she sends them your review link.', 'Na het bezoek stuurt ze hun uw reviewlink.'),
      plan: 'all',
    },
  ];
  return (
    <Section aria-labelledby="agenda-heading">
      <Container>
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-16">
          <div className="lg:sticky lg:top-28">
            <Intro
              id="agenda-heading"
              title={tr('Votre agenda se remplit entre deux appels', 'Your calendar fills up between calls', 'Uw agenda loopt vol tussen twee oproepen')}
              body={tr('Elle écrit à vos clients à votre place.', 'She writes to your customers for you.', 'Ze schrijft in uw plaats naar uw klanten.')}
            />
          </div>
          <div>
            <ul role="list" className="border-t border-q2-plate">
              {rows.map((r, i) => (
                <RevealV2 key={r.title} as="li" index={i} className="border-b border-q2-plate py-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <h3 className="q2-h3 text-q2-ink">{r.title}</h3>
                    <span className="text-[13px] text-q2-body">{planLabel(r.plan, lang)}</span>
                  </div>
                  <p className="mt-2 max-w-[56ch] text-[15px] leading-relaxed text-q2-body q2-body-text">{r.body}</p>
                </RevealV2>
              ))}
            </ul>
            <p className="mt-5 text-[13px] leading-relaxed text-q2-body">
              {tr('Vous choisissez ce qui part. Il faut les SMS activés et un numéro de mobile connu. Le client peut répondre STOP.', 'You choose what goes out. It takes texting enabled and a known mobile number. Customers can reply STOP.', 'U kiest wat er vertrekt. Sms moet ingeschakeld zijn en het gsm-nummer gekend. De klant kan STOP antwoorden.')}
            </p>
          </div>
        </div>
      </Container>
    </Section>
  );
}

/** Le même réceptionniste, par écrit et en ligne. */
export function ChannelsSection({ lang }: Props) {
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const slots = ['09:00', '10:30', '11:15', '14:00', '15:30', '16:45'];
  return (
    <Section variant="band" aria-labelledby="channels-heading">
      <Container>
        <Intro
          id="channels-heading"
          title={tr('Ceux qui n’appellent pas réservent aussi', 'People who do not call can book too', 'Wie niet belt, kan ook boeken')}
          body={tr('Mêmes réponses, mêmes horaires, même agenda qu’au téléphone.', 'Same answers, same hours, same calendar as on the phone.', 'Dezelfde antwoorden, dezelfde uren en dezelfde agenda als aan de telefoon.')}
        />
        <div className="mt-10 grid gap-5 md:mt-14 lg:grid-cols-[1.25fr_1fr]">
          <RevealV2 className="h-full">
            <article className="flex h-full flex-col rounded-2xl bg-q2-canvas p-6 sm:p-9">
              <div aria-hidden="true" className="mb-9 flex flex-col gap-3 text-[14.5px] leading-relaxed">
                <p className="max-w-[80%] self-end rounded-2xl rounded-br-md bg-[#7349fe] px-4 py-3 text-white">
                  {tr('Vous avez une place samedi matin ?', 'Do you have anything on Saturday morning?', 'Hebt u zaterdagochtend nog plaats?')}
                </p>
                <p className="max-w-[80%] self-start rounded-2xl rounded-bl-md bg-q2-band px-4 py-3 text-q2-ink">
                  {tr('Oui, samedi à 10:30. À quel nom je réserve ?', 'Yes, Saturday at 10:30. What name should I book it under?', 'Ja, zaterdag om 10:30. Op welke naam mag ik boeken?')}
                </p>
              </div>
              <div className="mt-auto">
                <h3 className="q2-h3 text-q2-ink">{tr('Le chat, sur votre site et par SMS', 'Chat, on your website and by text', 'Chat, op uw website en per sms')}</h3>
                <p className="mt-2 max-w-[52ch] text-[15px] leading-relaxed text-q2-body q2-body-text">
                  {tr('Elle répond aux questions et prend le rendez-vous dans la conversation.', 'She answers questions and books the appointment in the conversation.', 'Ze beantwoordt vragen en boekt de afspraak in het gesprek zelf.')}
                </p>
                <p className="mt-4 text-[13px] text-q2-body">{planLabel('starter', lang)}</p>
              </div>
            </article>
          </RevealV2>
          <RevealV2 index={1} className="h-full">
            <article className="flex h-full flex-col rounded-2xl bg-q2-canvas p-6 sm:p-9">
              <div aria-hidden="true" className="mb-9 grid grid-cols-3 gap-2 text-center text-[14px] tabular-nums text-q2-ink">
                {slots.map((s) => (
                  <span key={s} className={`rounded-full border py-2.5 ${s === '10:30' ? 'border-[#7349fe] bg-[#7349fe] text-white' : 'border-q2-plate'}`}>{s}</span>
                ))}
              </div>
              <div className="mt-auto">
                <h3 className="q2-h3 text-q2-ink">{tr('Votre page de réservation', 'Your booking page', 'Uw boekingspagina')}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-q2-body q2-body-text">
                  {tr('Un lien à mettre sur Google, Instagram ou votre site. Vos clients choisissent un créneau libre.', 'A link for Google, Instagram or your website. Customers pick a free slot.', 'Een link voor Google, Instagram of uw website. Uw klanten kiezen een vrij moment.')}
                </p>
                <p className="mt-4 text-[13px] text-q2-body">{planLabel('all', lang)}</p>
              </div>
            </article>
          </RevealV2>
        </div>
      </Container>
    </Section>
  );
}

/** Tout, en une liste lisible d'un coup d'œil. Sans étiquette = dans tous les forfaits. */
export function FeatureIndex({ lang }: Props) {
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const groups: { title: string; items: [string, Plan?][] }[] = [
    {
      title: tr('Au téléphone', 'On the phone', 'Aan de telefoon'),
      items: [
        [tr('Répond jour et nuit, tous les jours', 'Answers day and night, every day', 'Neemt dag en nacht op, elke dag')],
        [tr('Français, néerlandais ou anglais', 'French, Dutch or English', 'Nederlands, Frans of Engels')],
        [tr('Urgences transférées avec un résumé', 'Urgent calls transferred with a summary', 'Dringende oproepen doorverbonden met samenvatting')],
        [tr('Appels passés directement à vous, aux heures choisies', 'Calls straight to you, at the hours you choose', 'Oproepen rechtstreeks naar u, op de uren die u kiest')],
        [tr('Vos habitués reconnus à leur numéro', 'Regulars recognised by their number', 'Vaste klanten herkend aan hun nummer')],
        [tr('Numéros dictés à la belge : septante, nonante', 'Belgian number words understood: septante, nonante', 'Belgische getallen in het Frans: septante, nonante')],
        [tr('Spam filtré, sans toucher à vos minutes', 'Spam filtered, without using your minutes', 'Spam gefilterd, zonder uw minuten te gebruiken')],
      ],
    },
    {
      title: tr('Rendez-vous', 'Appointments', 'Afspraken'),
      items: [
        [tr('Agenda Google ou Outlook', 'Google or Outlook calendar', 'Google- of Outlook-agenda')],
        [tr('Page de réservation en ligne', 'Online booking page', 'Online boekingspagina')],
        [tr('Confirmation et rappel la veille', 'Confirmation and day-before reminder', 'Bevestiging en herinnering de dag voordien')],
        [tr('Relance après une absence', 'Follow-up after a no-show', 'Opvolging na een gemiste afspraak')],
        [tr('Demande d’avis Google', 'Google review request', 'Vraag om een Google-review')],
        [tr('Place libérée, rappel de retour, relance d’appel', 'Freed slots, return reminders, call follow-up', 'Vrijgekomen plaats, terugkomherinnering, opvolging na oproep'), 'pro'],
      ],
    },
    {
      title: tr('Par écrit', 'In writing', 'Schriftelijk'),
      items: [
        [tr('Chat sur votre site', 'Chat on your website', 'Chat op uw website'), 'starter'],
        [tr('Réponses aux SMS', 'Replies to texts', 'Antwoorden op sms’en'), 'starter'],
        [tr('Photos, dictée et questions proposées', 'Photos, dictation and suggested questions', 'Foto’s, dicteren en voorgestelde vragen'), 'pro'],
      ],
    },
    {
      title: tr('Pour vous', 'For you', 'Voor u'),
      items: [
        [tr('Le message, à qui il s’adresse et quand rappeler', 'The message, who it is for and when to call back', 'Het bericht, voor wie het is en wanneer terugbellen')],
        [tr('Résumé et transcription de chaque appel', 'Summary and transcript of every call', 'Samenvatting en transcriptie van elke oproep')],
        [tr('Les questions sans réponse vous sont remontées', 'Unanswered questions passed on to you', 'Onbeantwoorde vragen komen bij u terecht')],
        [tr('Le point de la semaine par courriel', 'Weekly summary by email', 'Weekoverzicht per e-mail')],
        [tr('Bilan du mois et analyses avancées', 'Monthly report and advanced analytics', 'Maandrapport en uitgebreide analyses'), 'pro'],
        [tr('HubSpot, Zapier, Make et n8n', 'HubSpot, Zapier, Make and n8n', 'HubSpot, Zapier, Make en n8n'), 'pro'],
        [tr('Plusieurs lignes (sur devis) et API', 'Several lines (on quote) and API', 'Meerdere lijnen (op offerte) en API'), 'enterprise'],
      ],
    },
  ];
  return (
    <Section variant="band" aria-labelledby="features-heading">
      <Container>
        <div className="flex flex-col items-start gap-6 md:flex-row md:items-end md:justify-between">
          <Intro
            id="features-heading"
            title={tr('Tout ce qu’elle sait faire', 'Everything she can do', 'Alles wat ze kan')}
            body={tr('Sans mention, c’est compris dans tous les forfaits.', 'If nothing is noted, it is included in every plan.', 'Staat er niets bij, dan zit het in elke formule.')}
          />
          <PillLink to="/pricing" variant="outline" className="shrink-0">
            {tr('Comparer les forfaits', 'Compare plans', 'Formules vergelijken')}
            <ArrowRight size={15} aria-hidden="true" />
          </PillLink>
        </div>
        <div className="mt-10 grid gap-x-16 gap-y-12 md:mt-14 md:grid-cols-2">
          {groups.map((g, i) => (
            <RevealV2 key={g.title} index={i % 2}>
              <h3 className="q2-h3 mb-4 text-q2-ink">{g.title}</h3>
              <ul role="list" className="border-t border-q2-plate">
                {g.items.map(([label, plan]) => (
                  <li key={label} className="flex items-start gap-3 border-b border-q2-plate py-3 text-[15px] leading-relaxed text-q2-ink">
                    <Check size={16} className="mt-1 shrink-0 text-q2-indigo" aria-hidden="true" />
                    <span className="min-w-0 flex-1">{label}</span>
                    {plan && <span className="mt-0.5 shrink-0 text-[13px] text-q2-body">{planLabel(plan, lang)}</span>}
                  </li>
                ))}
              </ul>
            </RevealV2>
          ))}
        </div>
      </Container>
    </Section>
  );
}
