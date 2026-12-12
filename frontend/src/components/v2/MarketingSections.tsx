import type { ReactNode } from 'react';
import { ArrowRight, CalendarCheck, Check, ClipboardList, Headphones, MessageSquare, Mic2, PhoneForwarded, ShieldCheck, Users, Webhook } from '../icons';
import QwillioLogo from '../QwillioLogo';
import { Container, Section, H2 } from './Primitives';
import { PillLink } from './Button';
import RevealV2 from './RevealV2';
import TryVoiceButton from './TryVoiceButton';
import { useTheme } from '../../stores/themeStore';
import './marketing-sections.css';
import type { Lang } from '../../i18n';
import { pick } from '../../lib/locale';

type Props = { lang: Lang };
type Scene = 'shield' | 'calendar' | 'languages' | 'sms' | 'transfer' | 'summary' | 'knowledge' | 'business' | 'setup' | 'crm' | 'workflow';

/** Original illustrative fragments, not screenshots or real customer activity. */
function ImageStage({ scene, label, children }: { scene?: Scene; label: string; children: ReactNode }) {
  const photo = scene === 'languages' ? 'scene-salon-blur.webp' : scene === 'setup' ? 'scene-business-blur.webp' : scene === 'sms' ? 'scene-service-blur.webp' : scene === 'transfer' ? 'scene-restaurant-blur.webp' : `unique-${scene ?? 'calendar'}-blur.webp`;
  return <div className={`qms-media qms-media--${scene ?? 'photo'}`} role="img" aria-label={label}>
    <img className="qms-media-bg" src={`/marketing/${photo}`} alt="" loading="lazy" decoding="async" width={1100} height={800} />
    <div className="qms-media-art" aria-hidden="true">{children}</div>
  </div>;
}
function Paper({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`qms-paper ${className}`}>{children}</div>;
}
function Visual({ scene, lang }: { scene: Scene; lang: Lang }) {
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  if (scene === 'shield') return <ImageStage scene={scene} label={tr('Illustration : filtrage des appels indésirables', 'Illustration: filtering unwanted calls', 'Illustratie: ongewenste oproepen worden gefilterd')}>
    <Paper><span className="qms-label"><ShieldCheck size={19} />{tr('Filtre anti-spam', 'Spam filter', 'Spamfilter')}</span><strong className="qms-scene-title">{tr('Les vrais appels passent.', 'Real calls get through.', 'Echte oproepen komen erdoor.')}</strong><p>{tr('Les appels identifiés comme spam sont filtrés sans entamer votre quota.', 'Calls identified as spam are filtered without using your allowance.', 'Oproepen die als spam herkend worden, worden gefilterd zonder uw minuten op te gebruiken.')}</p><span className="qms-state"><Check size={15} />{tr('Votre accueil reste disponible', 'Your reception stays available', 'Uw onthaal blijft bereikbaar')}</span></Paper>
  </ImageStage>;
  if (scene === 'calendar') return <ImageStage scene={scene} label={tr('Illustration : un créneau choisi dans un agenda connecté', 'Illustration: choosing a slot in a connected calendar', 'Illustratie: een tijdslot gekozen in een gekoppelde agenda')}>
    <Paper><span className="qms-label"><CalendarCheck size={19} />{tr('Votre agenda', 'Your calendar', 'Uw agenda')}</span><strong className="qms-scene-title">{tr('Ce soir', 'Tonight', 'Vanavond')}</strong><div className="qms-slots">{['18:30', '19:00', '19:30', '20:00', '20:30', '21:00'].map((s, i) => <span className={i === 2 ? 'is-selected' : ''} key={s}>{s}</span>)}</div><small>{tr('Google ou Outlook connecté', 'Google or Outlook connected', 'Google of Outlook gekoppeld')}</small></Paper>
  </ImageStage>;
  if (scene === 'languages') return <ImageStage scene={scene} label={tr('Illustration : une conversation au téléphone', 'Illustration: a phone conversation', 'Illustratie: een telefoongesprek')}>
    <div className="qms-speech-stack"><Paper><span className="qms-label"><Mic2 size={19} />Français</span><p>« Bonjour, je vous écoute. »</p></Paper><Paper className="qms-speech-reply"><span className="qms-label">English</span><p>“Hello, how can I help you?”</p></Paper></div>
  </ImageStage>;
  if (scene === 'sms') return <ImageStage scene={scene} label={tr('Illustration : confirmation de rendez-vous par SMS', 'Illustration: appointment confirmation by text', 'Illustratie: afspraakbevestiging per sms')}>
    <Paper className="qms-notification"><span className="qms-label"><MessageSquare size={19} />SMS</span><strong className="qms-scene-title">{tr('Rendez-vous confirmé', 'Appointment confirmed', 'Afspraak bevestigd')}</strong><p>{tr('Le jour, l’heure et l’adresse. Directement sur son téléphone.', 'The date, time and address. Straight to their phone.', 'De dag, het uur en het adres. Rechtstreeks op de gsm van uw klant.')}</p><span className="qms-state"><Check size={15} />{tr('Après réservation', 'After booking', 'Na de boeking')}</span></Paper>
  </ImageStage>;
  if (scene === 'transfer') return <ImageStage scene={scene} label={tr('Illustration : un appel transféré à votre équipe', 'Illustration: a call handed to your team', 'Illustratie: een oproep doorverbonden naar uw team')}>
    <div className="qms-handoff"><div className="qms-handoff-top"><span><Headphones size={21} />Qwillio</span><ArrowRight size={22} /><span><Users size={21} />{tr('Votre équipe', 'Your team', 'Uw team')}</span></div><Paper><span className="qms-label"><PhoneForwarded size={19} />{tr('Le contexte, avant l’appel', 'Context before the call', 'De context, nog voor de oproep')}</span><strong className="qms-scene-title">{tr('Un événement privé', 'A private event', 'Een privéfeest')}</strong><p>{tr('La demande, les coordonnées, la raison du transfert.', 'The request, the contact details, the reason for the handoff.', 'De vraag, de contactgegevens en de reden van het doorverbinden.')}</p></Paper></div>
  </ImageStage>;
  if (scene === 'summary') return <ImageStage scene={scene} label={tr('Illustration : résumé exploitable après un appel', 'Illustration: an actionable note after a call', 'Illustratie: een bruikbare samenvatting na een oproep')}>
    <Paper><span className="qms-label"><ClipboardList size={19} />{tr('Après l’appel', 'After the call', 'Na de oproep')}</span><strong className="qms-scene-title">{tr('L’essentiel, au même endroit.', 'Everything you need, together.', 'Het belangrijkste, op één plek.')}</strong><div className="qms-note-rows">{(tr(
['Demande et coordonnées', 'Résumé et transcription', 'Prochaine action à suivre'],
['Request and contact details', 'Summary and transcript', 'Next action to follow up'],
['Vraag en contactgegevens', 'Samenvatting en transcriptie', 'Volgende stap om op te volgen'],
)).map(s => <span key={s}><Check size={15} />{s}</span>)}</div></Paper>
  </ImageStage>;
  if (scene === 'business') return <ImageStage scene={scene} label={tr('Illustration : les informations de votre établissement', 'Illustration: your business information', 'Illustratie: de gegevens van uw zaak')}>
    <Paper><span className="qms-label">{tr('Votre établissement', 'Your business', 'Uw zaak')}</span><div className="qms-form-row"><small>{tr('Nom et adresse', 'Name and address', 'Naam en adres')}</small><span>{tr('Vos informations', 'Your details', 'Uw gegevens')}</span></div><div className="qms-form-row"><small>{tr('Horaires et services', 'Hours and services', 'Openingsuren en diensten')}</small><span>{tr('Vos règles d’accueil', 'Your reception rules', 'Uw afspraken voor het onthaal')}</span></div></Paper>
  </ImageStage>;
  if (scene === 'setup') return <ImageStage scene={scene} label={tr('Illustration : voix et consignes de votre assistant', 'Illustration: voice and instructions for your assistant', 'Illustratie: stem en instructies van uw assistent')}>
    <Paper><span className="qms-label"><Mic2 size={19} />{tr('Votre assistant', 'Your assistant', 'Uw assistent')}</span><strong className="qms-scene-title">{tr('À votre façon.', 'Your way.', 'Op uw manier.')}</strong><div className="qms-note-rows">{(tr(
['La voix qui vous correspond', 'Vos réponses habituelles', 'Vos consignes de transfert'],
['The right voice for you', 'Your usual answers', 'Your handoff instructions'],
['De stem die bij u past', 'Uw gebruikelijke antwoorden', 'Uw instructies voor doorverbinden'],
)).map(s => <span key={s}><Check size={15} />{s}</span>)}</div></Paper>
  </ImageStage>;
  if (scene === 'crm') return <ImageStage scene={scene} label={tr('Illustration : votre CRM relié par webhook', 'Illustration: your CRM connected over a webhook', 'Illustratie: uw CRM gekoppeld via een webhook')}>
    <Paper><span className="qms-label"><Webhook size={19} />Webhook</span><strong className="qms-scene-title">{tr('Du téléphone à vos outils.', 'From the phone to your tools.', 'Van de telefoon naar uw tools.')}</strong><p>{tr('Zapier, Make, n8n via webhook', 'Zapier, Make, n8n over webhook', 'Zapier, Make, n8n via een webhook')}</p><span className="qms-state">{tr('À configurer avec vos outils', 'Configure with your tools', 'In te stellen met uw tools')}</span></Paper>
  </ImageStage>;
  return <ImageStage scene="knowledge" label={tr('Illustration : les réponses propres à votre entreprise', 'Illustration: answers tailored to your business', 'Illustratie: antwoorden die bij uw bedrijf horen')}><Paper><span className="qms-label"><MessageSquare size={19} />{tr('Vos réponses', 'Your answers', 'Uw antwoorden')}</span><strong className="qms-scene-title">{tr('« Êtes-vous ouverts samedi ? »', '“Are you open on Saturday?”', '“Bent u zaterdag open?”')}</strong><p>{tr('Elle s’appuie sur les horaires et les consignes que vous lui donnez.', 'She uses the opening hours and instructions you provide.', 'Ze baseert zich op de openingsuren en de instructies die u haar geeft.')}</p></Paper></ImageStage>;
}

export function BenefitsGrid({ lang }: Props) {
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const theme = useTheme(state => state.theme);
  const darkMedia = theme === 'system' ? '(prefers-color-scheme: dark)' : theme === 'dark' ? 'all' : 'not all';
  const items: { scene: Scene; title: string; body: string }[] = tr(
[
    { scene: 'shield', title: 'Votre quota est réservé aux vrais appels', body: 'Les appels indésirables sont filtrés. Vous ne dépensez pas vos minutes à écouter du spam.' },
    { scene: 'languages', title: 'Une conversation, pas un menu vocal', body: 'Elle écoute, répond et laisse la place à votre interlocuteur. En français, en néerlandais ou en anglais : vous choisissez la langue de votre ligne.' },
    { scene: 'sms', title: 'La confirmation part toute seule', body: 'SMS activés et numéro de mobile renseigné : la confirmation part après la réservation. Vous n’avez pas à la rédiger.' },
    { scene: 'transfer', title: 'La bonne personne, au bon moment', body: 'Quand il faut passer la main, elle transfère l’appel vers le numéro que vous avez choisi, aux heures que vous avez choisies.' },
    { scene: 'summary', title: 'Chaque appel laisse une trace utile', body: 'Résumé, transcription, coordonnées et suite à donner : retrouvez ce qui compte, même sur mobile.' },
    { scene: 'knowledge', title: 'Elle connaît votre façon de travailler', body: 'Horaires, services, questions fréquentes et règles d’accueil : elle répond avec vos informations, pas des généralités.' },
  ],
[
    { scene: 'shield', title: 'Your allowance is for real calls', body: 'Unwanted calls are filtered. Your minutes are not spent listening to spam.' },
    { scene: 'languages', title: 'A conversation, not a phone menu', body: 'She listens, responds and makes room for the caller. In French, Dutch or English: you choose the language of your line.' },
    { scene: 'sms', title: 'The confirmation sends itself', body: 'With text messaging enabled and a mobile number provided, the confirmation sends after booking. No message to write yourself.' },
    { scene: 'transfer', title: 'The right person at the right moment', body: 'When a person needs to take over, she transfers the call to the number you chose, at the hours you chose.' },
    { scene: 'summary', title: 'Every call leaves a useful record', body: 'Summary, transcript, contact details and next steps: find what matters, even on your phone.' },
    { scene: 'knowledge', title: 'She knows how your business works', body: 'Hours, services, FAQs and reception rules: answers based on your information, not generalities.' },
  ],
[
    { scene: 'shield', title: 'Uw minuten zijn voor echte oproepen', body: 'Ongewenste oproepen worden gefilterd. U verbruikt geen minuten aan spam.' },
    { scene: 'languages', title: 'Een gesprek, geen keuzemenu', body: 'Ze luistert, antwoordt en laat uw beller aan het woord. In het Nederlands, het Frans of het Engels: u kiest de taal van uw lijn.' },
    { scene: 'sms', title: 'De bevestiging vertrekt vanzelf', body: 'Met sms ingeschakeld en een gsm-nummer ingevuld vertrekt de bevestiging na de boeking. U hoeft ze niet zelf te schrijven.' },
    { scene: 'transfer', title: 'De juiste persoon op het juiste moment', body: 'Moet iemand het gesprek overnemen, dan verbindt ze door naar het nummer dat u koos, op de uren die u koos.' },
    { scene: 'summary', title: 'Elke oproep laat een bruikbaar spoor na', body: 'Samenvatting, transcriptie, contactgegevens en de volgende stap: u vindt terug wat telt, ook op uw gsm.' },
    { scene: 'knowledge', title: 'Ze kent uw manier van werken', body: 'Openingsuren, diensten, veelgestelde vragen en afspraken voor het onthaal: ze antwoordt met uw gegevens, niet met algemeenheden.' },
  ],
);
  const feature = (index: number) => <div data-benefit={items[index].scene} key={items[index].scene}><h3>{items[index].title}</h3><p>{items[index].body}</p></div>;
  return <Section aria-labelledby="benefits-heading" className="qms qms-benefits">
    <Container>
      <div className="qms-benefits-intro"><div><H2 id="benefits-heading">{tr('Ce qu’elle fait après avoir décroché', 'What it does after it picks up', 'Wat ze doet nadat ze heeft opgenomen')}</H2><p>{tr('Les appels sont pris. Le travail avance aussi. Voilà ce que Qwillio prend réellement en charge.', 'Calls get answered. Work moves forward too. Here is what Qwillio actually takes care of.', 'De oproepen worden aangenomen en het werk gaat vooruit. Dit is wat Qwillio echt voor u doet.')}</p></div><PillLink to="/register" variant="primary">{tr('Essayer Qwillio', 'Try Qwillio', 'Qwillio proberen')}<ArrowRight size={16} /></PillLink></div>
      <div className="qms-benefit-stories">
        <article className="qms-benefit-editorial qms-benefit-mobile" data-benefit-story>
          <div className="qms-phone-stage" role="img" aria-label={tr('Mockup de téléphone : fiche d’appel Qwillio, données de démonstration', 'Phone mockup: Qwillio call record, demonstration data', 'Mockup van een gsm: oproepfiche in Qwillio, demogegevens')}>
            <div className="qms-device-phone" aria-hidden="true"><div className="qms-phone-screen"><img src="/screens/fiche-appel-phone.webp" alt="" loading="lazy" decoding="async" width={780} height={1691} /><span className="qms-phone-island" /></div><span className="qms-phone-button" /></div>

          </div>
          <div className="qms-story-copy">{feature(4)}</div>
        </article>
        <article className="qms-benefit-support" data-benefit-story>
          <span className="qms-benefit-symbol" aria-hidden="true"><MessageSquare size={25} /></span>
          <div className="qms-story-copy">{feature(2)}</div>
        </article>
        <article className="qms-benefit-editorial qms-benefit-life" data-benefit-story>
          <figure><img src="/marketing/owner-phone.webp" alt={tr('Une personne consulte son téléphone, mise en situation illustrative', 'A person checking their phone, an illustrative use scene', 'Iemand bekijkt de gsm, illustratieve situatie')} loading="lazy" decoding="async" width={1200} height={1800} /></figure>
          <div className="qms-story-copy">{feature(1)}</div>
        </article>
        <article className="qms-benefit-support" data-benefit-story>
          <span className="qms-benefit-symbol" aria-hidden="true"><PhoneForwarded size={25} /></span>
          <div className="qms-story-copy">{feature(3)}</div>
        </article>
        <article className="qms-benefit-editorial qms-benefit-desktop" data-benefit-story>
          <div className="qms-story-copy">{feature(5)}</div>
          <figure className="qms-mac-stage">
            <picture className="qms-device-mac" data-figma-node="1:2"><source srcSet="/marketing/macbook-figma-safari-dark.webp" media={darkMedia} /><img src="/marketing/macbook-figma-safari.webp" alt={tr('MacBook Pro : le portail Qwillio et sa base de connaissances dans Safari maximisé, données de démonstration', 'MacBook Pro: Qwillio and its knowledge base in maximized Safari, demonstration data', 'MacBook Pro: het Qwillio-portaal met de kennisbank in Safari, demogegevens')} loading="lazy" decoding="async" width={2400} height={1600} /></picture>
            <figcaption className="qms-mockup-credit">{tr('Mockup adapté de ', 'Mockup adapted from ', 'Mockup gebaseerd op ')}<a href="https://www.figma.com/community/file/1176558805861554548/macbook-pro-mockups" target="_blank" rel="noopener noreferrer">Mr.Mockup</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a></figcaption>
          </figure>
        </article>
      </div>
      <article className="qms-benefit-support qms-benefit-antispam" data-benefit-story>
        <span className="qms-benefit-symbol" aria-hidden="true"><ShieldCheck size={25} /></span>
        <div className="qms-story-copy">{feature(0)}</div>
      </article>
    </Container>
  </Section>;
}

export function LaunchSteps({ lang }: Props) {
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const steps = tr(
[
    ['Présentez votre établissement', 'Vos horaires, vos services, les questions que l’on vous pose. Le point de départ, c’est votre quotidien.'],
    ['Donnez-lui votre façon d’accueillir', 'Choisissez une voix et précisez vos réponses, votre agenda et les situations à transférer à votre équipe.'],
    ['Essayez avant de lui confier la ligne', 'Passez un appel test, vérifiez ses réponses et ajustez vos consignes. Vous décidez quand activer le renvoi.'],
  ],
[
    ['Introduce your business', 'Your hours, services and common questions. Your everyday work is the starting point.'],
    ['Make the welcome your own', 'Choose a voice and set the answers, calendar and situations that need your team.'],
    ['Try it before handing over the line', 'Make a test call, check the answers and adjust your instructions. You decide when to forward calls.'],
  ],
[
    ['Stel uw zaak voor', 'Uw openingsuren, uw diensten, de vragen die u gesteld worden. Het vertrekpunt is uw dagelijkse werk.'],
    ['Geef haar uw manier van onthalen', 'Kies een stem en leg uw antwoorden vast, uw agenda en de situaties die naar uw team moeten.'],
    ['Probeer het voor u de lijn toevertrouwt', 'Doe een testoproep, controleer haar antwoorden en pas uw instructies aan. U beslist wanneer u het doorschakelen activeert.'],
  ],
);
  return <Section aria-labelledby="launch-heading" className="qms qms-launch" hairline>
    <Container><div className="qms-section-intro"><H2 id="launch-heading">{tr('De vos consignes au premier appel', 'From your instructions to the first call', 'Van uw instructies tot de eerste oproep')}</H2><p>{tr('Trois étapes concrètes. Et la possibilité d’essayer avant de changer vos habitudes.', 'Three practical steps. And a chance to try before changing your routine.', 'Drie concrete stappen. En de kans om het uit te proberen voor u iets verandert aan uw gewoontes.')}</p></div>
      <ol className="qms-launch-grid">{steps.map(([title, body], i) => <li key={title} data-launch-step><RevealV2 index={i}>
        {i < 2 ? <Visual scene={i === 0 ? 'business' : 'setup'} lang={lang} /> : <div className="qms-media qms-media--test" role="group" aria-label={tr('Essayer la démo vocale', 'Try the voice demo', 'De spraakdemo proberen')}>
          <img className="qms-media-bg" src="/marketing/unique-test-blur.webp" alt="" loading="lazy" decoding="async" width={1100} height={800} />
          <div className="qms-media-art"><Paper className="qms-call-preview"><div className="qms-call-header"><span className="qms-call-avatar"><Headphones size={23} aria-hidden="true" /></span><div><span className="qms-label">Qwillio</span><strong>{tr('Parlez-lui pour de vrai', 'Have a real conversation', 'Spreek echt met haar')}</strong></div></div><div className="qms-call-wave" aria-hidden="true">{[8, 15, 24, 13, 30, 20, 34, 16, 26, 12, 21, 8].map((height, j) => <i key={j} style={{ height }} />)}</div><TryVoiceButton variant="primary">{tr('Tester un appel', 'Try a call', 'Een oproep testen')}</TryVoiceButton><small>{tr('Démo dans votre navigateur · Micro requis', 'Browser demo · Microphone required', 'Demo in uw browser · Microfoon vereist')}</small></Paper></div>
        </div>}
        <div className="qms-step-heading"><span>{i + 1}</span><h3>{title}</h3></div><p>{body}</p>
      </RevealV2></li>)}</ol>
    </Container>
  </Section>;
}

export function EcosystemMosaic({ lang }: Props) {
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  return <Section aria-labelledby="ecosystem-heading" className="qms qms-ecosystem" hairline>
    <Container><div className="qms-ecosystem-intro"><H2 id="ecosystem-heading">{tr('Vos outils. Le même accueil.', 'Your tools. One connected welcome.', 'Uw tools. Hetzelfde onthaal.')}</H2><p>{tr('Connectez les outils que vous utilisez déjà. L’agenda sert de référence ; les autres échanges passent par vos intégrations et vos webhooks.', 'Connect the tools you already use. Your calendar is the source of truth; other exchanges use your integrations and webhooks.', 'Koppel de tools die u al gebruikt. De agenda is het vertrekpunt; de rest loopt via uw integraties en webhooks.')}</p></div>
      <div className="qms-ecosystem-grid">
        <div className="qms-ecosystem-photo"><img src="/marketing/restaurant.webp" alt={tr('Intérieur de restaurant, illustration métier', 'Restaurant interior, an illustrative business context', 'Interieur van een restaurant, illustratie')} loading="lazy" width={1100} height={800} /><div><QwillioLogo size={46} /><h3>{tr('Vous accueillez sur place. Elle garde la ligne.', 'You welcome people in. She keeps the line covered.', 'U ontvangt de klanten ter plaatse. Zij houdt de lijn bezet.')}</h3></div></div>
        <div className="qms-ecosystem-calendar">
          <ImageStage scene="calendar" label={tr('Schéma : Qwillio relié à votre agenda et vos automatisations', 'Diagram: Qwillio connected to your calendar and automations', 'Schema: Qwillio gekoppeld aan uw agenda en uw automatiseringen')}>
            <Paper className="qms-connections"><QwillioLogo size={48} /><div className="qms-connection-nodes"><span><CalendarCheck size={24} />Google Calendar</span><span><MessageSquare size={24} />SMS</span><span><Webhook size={24} />Webhook</span></div></Paper>
          </ImageStage>
          <div className="qms-connection-caption"><CalendarCheck size={20} /><div><h3>{tr('Un agenda de référence', 'One source of availability', 'Eén agenda als referentie')}</h3><p>{tr('Les disponibilités viennent de votre agenda Google ou Outlook, après connexion de votre compte.', 'Availability comes from your Google or Outlook calendar once your account is connected.', 'De beschikbaarheden komen uit uw Google- of Outlook-agenda, nadat u uw account hebt gekoppeld.')}</p></div></div>
        </div>
        <div className="qms-ecosystem-crm"><Visual scene="crm" lang={lang} /><h3>{tr('Vos automatisations', 'Your automations', 'Uw automatiseringen')}</h3></div>
        <div className="qms-ecosystem-sms"><ImageStage scene="workflow" label={tr('Illustration : vous choisissez les données transmises à vos outils', 'Illustration: choose what data reaches your tools', 'Illustratie: u kiest welke gegevens naar uw tools gaan')}><Paper><span className="qms-label"><Users size={19} />{tr('Votre organisation', 'Your workflow', 'Uw werkwijze')}</span><strong className="qms-scene-title">{tr('Vos données, au bon endroit.', 'Your data, where it belongs.', 'Uw gegevens, op de juiste plek.')}</strong><div className="qms-note-rows"><span><Check size={15} />{tr('Règles définies par vous', 'Rules defined by you', 'Regels die u zelf bepaalt')}</span><span><Check size={15} />{tr('Champs choisis pour vos outils', 'Fields chosen for your tools', 'Velden gekozen voor uw tools')}</span></div></Paper></ImageStage><h3>{tr('Votre circuit de suivi', 'Your follow-up workflow', 'Uw opvolging')}</h3></div>
      </div>
    </Container>
  </Section>;
}
