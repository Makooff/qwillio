import { ArrowRight } from '../../components/icons';
import {
  CalendarCheck, Check, ListChecks, MessageSquare, Phone, PhoneForwarded, Settings, Users,
  type LucideIcon,
} from '../../components/icons';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, H2, Lead, SerifWord } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import RevealV2 from '../../components/v2/RevealV2';
import TryVoiceButton from '../../components/v2/TryVoiceButton';
import { formatEuro, pick } from '../../lib/locale';
import { localizedPath } from '../../lib/locale-routing';
import { CLEAR_ALL_FORWARDS } from '../../lib/forwarding-codes';
import { PLAN_MONTHLY_EUR, TRIAL_DAYS } from './pricing-plans';

/* « Comment ça marche », la page qu'un acheteur ouvre avant de signer.
   Chaque ligne décrit un chemin qui existe dans le code (voir
   competitors.md §0 et CLAUDE.md): langue par ligne, renvoi conditionnel,
   réservation Google ou Outlook, mémoire d'appelant, rattrapage des rappels
   promis. La dernière section dit ce qu'elle ne fait PAS: c'est ce qui rend
   le reste crédible. */

interface Row {
  icon: LucideIcon;
  title: string;
  body: string;
}

export default function HowItWorks() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const solo = formatEuro(PLAN_MONTHLY_EUR.solo, lang);

  useSEO({
    title: tr(
      'Comment ça marche · Qwillio, réceptionniste IA',
      'How it works · Qwillio, AI receptionist',
      'Hoe het werkt · Qwillio, AI-receptionist',
    ),
    description: tr(
      `De l'inscription au premier appel : vous la présentez, vous l'essayez, vous renvoyez votre ligne. Agenda Google ou Outlook, numéro belge, dès ${solo} par mois.`,
      `From sign-up to the first call: brief her, try her, forward your line. Google or Outlook calendar, Belgian number, from ${solo} a month.`,
      `Van inschrijving tot eerste oproep: u brieft haar, test haar en schakelt uw lijn door. Google- of Outlook-agenda, Belgisch nummer, vanaf ${solo} per maand.`,
    ),
    canonical: 'https://qwillio.com/how-it-works',
  });

  const setup: Row[] = [
    {
      icon: Settings,
      title: tr('Vous la présentez', 'You brief her', 'U stelt haar voor'),
      body: tr(
        'Horaires jour par jour, services et prix, questions fréquentes de votre métier, règles de transfert. Vous choisissez sa voix parmi dix et la langue de votre ligne : français, néerlandais ou anglais.',
        'Opening hours day by day, services and prices, the usual questions of your trade, transfer rules. You pick her voice out of ten and the language of your line: French, Dutch or English.',
        'Openingsuren per dag, diensten en prijzen, de vaste vragen in uw sector, regels om door te verbinden. U kiest haar stem uit tien en de taal van uw lijn: Nederlands, Frans of Engels.',
      ),
    },
    {
      icon: CalendarCheck,
      title: tr('Vous connectez votre agenda', 'You connect your calendar', 'U koppelt uw agenda'),
      body: tr(
        'Google Agenda ou Outlook, en un clic depuis le portail. Elle lit vos disponibilités en direct et ne propose que des créneaux dans vos horaires.',
        'Google Calendar or Outlook, in one click from the portal. She reads your availability live and only offers slots inside your opening hours.',
        'Google Agenda of Outlook, met één klik vanuit het portaal. Ze leest uw beschikbaarheid live en stelt alleen momenten binnen uw openingsuren voor.',
      ),
    },
    {
      icon: Phone,
      title: tr('Vous l’appelez pour l’essayer', 'You call her to try her', 'U belt haar om te testen'),
      body: tr(
        'Un appel test depuis le navigateur, sans toucher à votre ligne. Vous corrigez ce qui vous gêne et vous recommencez jusqu’à ce que ça vous convienne.',
        'A test call from the browser, without touching your line. You fix what bothers you and call again until you are happy with it.',
        'Een testoproep vanuit de browser, zonder aan uw lijn te komen. U past aan wat u stoort en belt opnieuw tot het goed zit.',
      ),
    },
    {
      icon: PhoneForwarded,
      title: tr('Vous renvoyez votre ligne', 'You forward your line', 'U schakelt uw lijn door'),
      body: tr(
        `Vous gardez votre numéro. Un code tapé sur votre téléphone renvoie les appels vers votre ligne Qwillio, soit tous, soit seulement quand vous ne décrochez pas ou que vous êtes en ligne. Le portail affiche le code exact ; ${CLEAR_ALL_FORWARDS} annule tout.`,
        `You keep your number. A code dialled on your phone forwards calls to your Qwillio line, either all of them, or only when you do not pick up or are busy. The portal shows the exact code; ${CLEAR_ALL_FORWARDS} cancels everything.`,
        `U houdt uw nummer. Met een code op uw toestel stuurt u oproepen door naar uw Qwillio-lijn: allemaal, of alleen als u niet opneemt of in gesprek bent. Het portaal toont de juiste code; ${CLEAR_ALL_FORWARDS} schakelt alles weer uit.`,
      ),
    },
  ];

  const during: Row[] = [
    {
      icon: MessageSquare,
      title: tr('Elle répond avec vos informations', 'She answers from your information', 'Ze antwoordt met uw informatie'),
      body: tr(
        'Ce qu’elle ne sait pas, elle ne l’invente pas : elle le dit, prend le message, et la question remonte dans votre portail pour que vous y répondiez une fois.',
        'What she does not know, she does not make up: she says so, takes a message, and the question shows up in your portal so you answer it once.',
        'Wat ze niet weet, verzint ze niet: ze zegt het, noteert het bericht en de vraag verschijnt in uw portaal, zodat u ze één keer beantwoordt.',
      ),
    },
    {
      icon: CalendarCheck,
      title: tr('Elle réserve, déplace, annule', 'She books, moves, cancels', 'Ze boekt, verplaatst, annuleert'),
      body: tr(
        'Pendant l’appel, dans votre agenda. Pour toucher à un rendez-vous existant, elle vérifie d’abord qu’elle parle à la bonne personne.',
        'During the call, in your calendar. Before touching an existing appointment, she first checks she is talking to the right person.',
        'Tijdens het gesprek, in uw agenda. Voor ze aan een bestaande afspraak raakt, controleert ze eerst of ze de juiste persoon aan de lijn heeft.',
      ),
    },
    {
      icon: Users,
      title: tr('Elle reconnaît vos habitués', 'She recognises your regulars', 'Ze herkent uw vaste klanten'),
      body: tr(
        'Au numéro qui appelle : le nom, les derniers appels, le prochain rendez-vous. Elle ne redemande pas ce qu’elle sait déjà.',
        'From the calling number: the name, the last calls, the next appointment. She does not ask again for what she already knows.',
        'Aan het nummer dat belt: de naam, de vorige oproepen, de volgende afspraak. Wat ze al weet, vraagt ze niet opnieuw.',
      ),
    },
    {
      icon: PhoneForwarded,
      title: tr('Elle vous passe ce qui compte', 'She hands you what matters', 'Ze verbindt door wat telt'),
      body: tr(
        'Une urgence est transférée vers le numéro que vous avez choisi. Vous pouvez aussi faire sonner votre téléphone en premier à certaines heures, et la laisser prendre le relais le reste du temps.',
        'An emergency is transferred to the number you chose. You can also have your own phone ring first at certain hours, and let her take over the rest of the time.',
        'Een dringende oproep gaat naar het nummer dat u koos. U kunt ook op bepaalde uren eerst uw eigen telefoon laten rinkelen, en haar de rest van de tijd laten overnemen.',
      ),
    },
    {
      icon: ListChecks,
      title: tr('Elle comprend un numéro dicté à la belge', 'She understands a number dictated the Belgian way', 'Ze begrijpt een nummer zoals Belgen het dicteren'),
      body: tr(
        '« Septante-cinq », « nonante-et-un » : lus correctement. Au deuxième numéro illisible, elle propose de le taper au clavier.',
        '“Septante-cinq”, “nonante-et-un”: read correctly. If a number is unclear twice, she asks the caller to type it on the keypad.',
        '“Septante-cinq”, “nonante-et-un”: correct gelezen. Is een nummer twee keer onduidelijk, dan vraagt ze om het in te tikken.',
      ),
    },
  ];

  const after: string[] = tr(
    [
      'Un résumé et la transcription de chaque appel, dans le portail.',
      'Le contact et sa demande, avec à qui le message s’adresse et quand rappeler.',
      'Un SMS de confirmation au client après une réservation, et un rappel la veille, si les SMS sont activés.',
      'Un rappel promis n’est jamais perdu : s’il n’a pas été noté pendant l’appel, il est reconstruit après.',
      'Les appels indésirables sont filtrés et ne sont pas décomptés de vos minutes.',
    ],
    [
      'A summary and the transcript of every call, in the portal.',
      'The contact and their request, with who the message is for and when to call back.',
      'A confirmation text to the customer after a booking, and a reminder the day before, if texting is enabled.',
      'A promised callback is never lost: if it was not noted during the call, it is rebuilt afterwards.',
      'Spam calls are filtered and not counted against your minutes.',
    ],
    [
      'Een samenvatting en de transcriptie van elke oproep, in het portaal.',
      'Het contact en zijn vraag, met voor wie het bericht is en wanneer terugbellen.',
      'Een sms ter bevestiging naar de klant na een boeking, en een herinnering de dag ervoor, als sms aan staat.',
      'Een beloofd terugbelverzoek raakt nooit verloren: werd het tijdens het gesprek niet genoteerd, dan wordt het achteraf opgemaakt.',
      'Spamoproepen worden gefilterd en tellen niet mee voor uw minuten.',
    ],
  );

  const limits: string[] = tr(
    [
      'Elle ne change pas de langue au milieu d’un appel : une ligne parle une langue.',
      'Elle ne passe pas d’appels sortants pour vous.',
      'Elle ne prend pas de paiement au téléphone.',
      'Elle ne se connecte pas encore aux logiciels de réservation métier (Planity, Doctolib, Zenchef…) : l’agenda de référence est Google ou Outlook.',
    ],
    [
      'She does not switch language mid-call: a line speaks one language.',
      'She does not make outbound calls for you.',
      'She does not take payments over the phone.',
      'She does not connect yet to trade booking software (Planity, Doctolib, Zenchef…): the reference calendar is Google or Outlook.',
    ],
    [
      'Ze wisselt niet van taal midden in een gesprek: een lijn spreekt één taal.',
      'Ze belt niet zelf naar buiten voor u.',
      'Ze neemt geen betalingen aan via de telefoon.',
      'Ze is nog niet gekoppeld aan boekingssoftware per sector (Planity, Doctolib, Zenchef…): de referentieagenda is Google of Outlook.',
    ],
  );

  return (
    <PublicShell>
      <Section aria-labelledby="hiw-title" className="!pt-16 md:!pt-24">
        <Container className="grid lg:grid-cols-[1.45fr_1fr] gap-10 lg:gap-16 items-end">
          <RevealV2>
            <Eyebrow tone="indigo" className="mb-6">
              {tr('Comment ça marche', 'How it works', 'Hoe het werkt')}
            </Eyebrow>
            <Display id="hiw-title">
              {tr(
                <>De l’inscription au <SerifWord>premier appel</SerifWord></>,
                <>From sign-up to the <SerifWord>first call</SerifWord></>,
                <>Van inschrijving tot <SerifWord>eerste oproep</SerifWord></>,
              )}
            </Display>
          </RevealV2>
          <RevealV2 index={1}>
            <Lead className="max-w-[460px] lg:pb-3 q2-body-text">
              {tr(
                'Quatre étapes, à votre rythme. Vous gardez votre numéro, et rien ne passe par elle tant que vous n’avez pas activé le renvoi.',
                'Four steps, at your own pace. You keep your number, and nothing goes through her until you switch forwarding on.',
                'Vier stappen, op uw eigen tempo. U houdt uw nummer, en niets loopt via haar zolang u het doorschakelen niet aanzet.',
              )}
            </Lead>
          </RevealV2>
        </Container>
      </Section>

      <Section variant="band" hairline aria-labelledby="hiw-setup">
        <Container>
          <RevealV2 className="mb-12 md:mb-14">
            <Eyebrow tone="neutral" className="mb-4">
              {tr('Mise en route', 'Setup', 'Opstart')}
            </Eyebrow>
            <H2 id="hiw-setup" className="max-w-[720px]">
              {tr('Avant le premier appel', 'Before the first call', 'Voor de eerste oproep')}
            </H2>
          </RevealV2>
          <ol className="border-t border-q2-plate" role="list">
            {setup.map((row, i) => (
              <RevealV2 key={row.title} index={i} as="li" className="border-b border-q2-plate">
                <div className="grid md:grid-cols-[96px_1fr_1.4fr] gap-3 md:gap-10 py-8 md:py-10 items-start">
                  <p className="q2-price text-q2-faint tabular-nums" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </p>
                  <div className="flex items-center gap-3 md:pt-1">
                    <row.icon size={18} aria-hidden="true" className="shrink-0 text-[color:var(--q2-indigo-ink)]" />
                    <h3 className="q2-h3 text-q2-ink">{row.title}</h3>
                  </div>
                  <p className="text-q2-body text-[15px] leading-relaxed max-w-[520px] q2-body-text md:pt-1.5">
                    {row.body}
                  </p>
                </div>
              </RevealV2>
            ))}
          </ol>
          <RevealV2 className="mt-10 flex flex-wrap items-center gap-3">
            <TryVoiceButton variant="outline">
              {tr('L’entendre décrocher', 'Hear her answer', 'Luister hoe ze opneemt')}
            </TryVoiceButton>
            <p className="text-sm text-q2-body">
              {tr('Démo dans votre navigateur, micro requis.', 'Demo in your browser, microphone required.', 'Demo in uw browser, microfoon nodig.')}
            </p>
          </RevealV2>
        </Container>
      </Section>

      <Section variant="drenched-indigo" aria-labelledby="hiw-during">
        <Container className="grid lg:grid-cols-[1fr_1.5fr] gap-10 lg:gap-20 items-start">
          <RevealV2>
            <Eyebrow tone="indigo" onDark className="mb-4">
              {tr('Pendant l’appel', 'During the call', 'Tijdens het gesprek')}
            </Eyebrow>
            <H2 id="hiw-during" onDark className="max-w-[380px]">
              {tr(
                <>Ce qu’elle fait, <SerifWord>en direct</SerifWord></>,
                <>What she does, <SerifWord>live</SerifWord></>,
                <>Wat ze doet, <SerifWord>live</SerifWord></>,
              )}
            </H2>
            <p className="mt-6 text-q2-fog text-[15px] leading-relaxed max-w-[360px] q2-body-text">
              {tr(
                'Elle annonce en début d’appel qu’elle est une assistante IA, et que l’appel est enregistré si vous l’enregistrez.',
                'She says at the start of the call that she is an AI assistant, and that the call is recorded if you record it.',
                'Ze zegt bij het begin van het gesprek dat ze een AI-assistent is, en dat het gesprek wordt opgenomen als u opneemt.',
              )}
            </p>
          </RevealV2>
          <ul role="list" className="border-t border-q2-graphite-d">
            {during.map((row, i) => (
              <RevealV2 key={row.title} index={i} as="li" className="border-b border-q2-graphite-d py-7">
                <div className="flex items-start gap-4">
                  <row.icon size={18} aria-hidden="true" className="mt-1 shrink-0 text-q2-lift" />
                  <div>
                    <h3 className="text-[18px] font-normal tracking-[-0.01em] text-white">{row.title}</h3>
                    <p className="mt-2 text-q2-mist/80 text-[15px] leading-relaxed q2-body-text">{row.body}</p>
                  </div>
                </div>
              </RevealV2>
            ))}
          </ul>
        </Container>
      </Section>

      <Section aria-labelledby="hiw-after">
        <Container className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-start">
          <RevealV2>
            <Eyebrow tone="neutral" className="mb-4">
              {tr('Après l’appel', 'After the call', 'Na het gesprek')}
            </Eyebrow>
            <H2 id="hiw-after" className="mb-8">
              {tr('Ce que vous recevez', 'What you get', 'Wat u ontvangt')}
            </H2>
            <ul role="list" className="space-y-4">
              {after.map((line) => (
                <li key={line} className="flex gap-3 text-q2-graphite text-[15px] leading-relaxed q2-body-text">
                  <Check size={16} aria-hidden="true" className="mt-1 shrink-0 text-[color:var(--q2-indigo-ink)]" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </RevealV2>
          <RevealV2 index={1} className="rounded-[20px] bg-q2-band p-7 md:p-9">
            <Eyebrow tone="neutral" className="mb-4">
              {tr('Ce qu’elle ne fait pas', 'What she does not do', 'Wat ze niet doet')}
            </Eyebrow>
            <p className="q2-h3 text-q2-ink mb-6">
              {tr(
                'Mieux vaut le savoir avant de signer.',
                'Better to know before you sign.',
                'Beter om te weten voor u tekent.',
              )}
            </p>
            <ul role="list" className="space-y-3.5">
              {limits.map((line) => (
                <li key={line} className="text-q2-body text-[15px] leading-relaxed q2-body-text">
                  {line}
                </li>
              ))}
            </ul>
          </RevealV2>
        </Container>
      </Section>

      <Section variant="drenched-violet" aria-labelledby="hiw-cta" className="border-t border-q2-graphite-d">
        <Container className="grid lg:grid-cols-[1.5fr_1fr] gap-10 items-end">
          <RevealV2>
            <Display as="h2" id="hiw-cta" onDark>
              {tr(
                <>Essayez-la <SerifWord>{TRIAL_DAYS} jours</SerifWord></>,
                <>Try her for <SerifWord>{TRIAL_DAYS} days</SerifWord></>,
                <>Test haar <SerifWord>{TRIAL_DAYS} dagen</SerifWord></>,
              )}
            </Display>
          </RevealV2>
          <RevealV2 index={1} className="flex flex-col items-start gap-5 lg:items-end pb-2">
            <p className="text-q2-fog text-[15px] leading-relaxed max-w-[320px] lg:text-right q2-body-text">
              {tr(
                `Dès ${solo} par mois. Carte requise, rien n’est débité avant la fin de l’essai.`,
                `From ${solo} a month. Card required, nothing is charged before the trial ends.`,
                `Vanaf ${solo} per maand. Kaart vereist, er wordt niets afgeschreven voor het einde van de proefperiode.`,
              )}
            </p>
            <div className="flex flex-wrap gap-3 lg:justify-end">
              <PillLink to="/register" variant="chromatic" size="lg">
                {tr('Créer un compte', 'Create an account', 'Account aanmaken')}
                <ArrowRight size={16} aria-hidden="true" />
              </PillLink>
              <PillLink to={localizedPath('/pricing', lang)} variant="onDark" size="lg">
                {tr('Voir les tarifs', 'See pricing', 'Bekijk de prijzen')}
              </PillLink>
            </div>
          </RevealV2>
        </Container>
      </Section>
    </PublicShell>
  );
}
