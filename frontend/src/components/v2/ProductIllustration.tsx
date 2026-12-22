import type { CSSProperties, ReactNode } from 'react';
import {
  Building2,
  Calendar,
  CalendarCheck,
  Check,
  Clock,
  FileText,
  Lightbulb,
  MessageSquare,
  Mic,
  PhoneForwarded,
  Send,
  Smartphone,
  UserVoice,
  Users,
} from '../icons';
import './product-illustration.css';
import type { Lang } from '../../i18n';
import { pick } from '../../lib/locale';

export type ProductIllustrationKind =
  | 'overview'
  | 'booking'
  | 'transfer'
  | 'intake'
  | 'returning'
  | 'knowledge'
  | 'setup'
  | 'conversation'
  | 'summary'
  | 'insight';

export interface ProductIllustrationProps {
  kind: ProductIllustrationKind;
  lang: Lang;
  compact?: boolean;
}

const KINDS: ProductIllustrationKind[] = [
  'overview',
  'booking',
  'transfer',
  'intake',
  'returning',
  'knowledge',
  'setup',
  'conversation',
  'summary',
  'insight',
];

function rise(i: number): CSSProperties {
  return { ['--i' as string]: i };
}

/* Chaque dessin est un diagramme STATIQUE: aucun bouton, aucun
   champ de formulaire réel — uniquement des <span>. Le dessin est
   aria-hidden; c'est le <figure> qui porte le libellé accessible. */

function Overview({ lang }: { lang: Lang }) {
  const t = {
    phone: pick(lang, 'Appel entrant', 'Incoming call', 'Inkomende oproep'),
    caller: pick(lang, '« Table pour 2, ce soir ? »', '“Table for 2 tonight?”', '“Een tafel voor 2, vanavond?”'),
    booking: pick(lang, 'Réservation proposée', 'Proposed booking', 'Voorgestelde reservatie'),
    date: pick(lang, 'Ce soir · 19:30', 'Tonight · 7:30 pm', 'Vanavond · 19:30'),
    slots: pick(lang, ['19:00', '19:30', '20:00'], ['7:00', '7:30', '8:00'], ['19:00', '19:30', '20:00']),
  };
  return (
    <span className="pi-overview">
      <span className="pi__card pi-overview__phone pi__rise" style={rise(0)}>
        <span className="pi__chip">
          <Smartphone />
          {t.phone}
        </span>
        <span className="pi__text">{t.caller}</span>
        <span className="pi-overview__wave" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      </span>
      <span className="pi__link pi-overview__link" aria-hidden="true" />
      <span className="pi__tile pi-overview__tile pi__rise" style={rise(1)}>
        <UserVoice />
      </span>
      <span className="pi__card pi-overview__booking pi__rise" style={rise(2)}>
        <span className="pi__chip">
          <CalendarCheck />
          {t.booking}
        </span>
        <span className="pi__title">{t.date}</span>
        <span className="pi-overview__row">
          {t.slots.map((s, i) => (
            <span
              key={s}
              className={
                i === 1
                  ? 'pi-overview__slot pi-overview__slot--pick'
                  : 'pi-overview__slot'
              }
            >
              {s}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

function Booking({ lang }: { lang: Lang }) {
  const t = {
    title: pick(lang, 'Choix de l’horaire', 'Pick a time slot', 'Kies een uur'),
    hours: pick(lang, 
      ['12:00', '12:30', '13:00', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30'],
      ['12:00', '12:30', '1:00', '7:00', '7:30', '8:00', '8:30', '9:00', '9:30'],
      ['12:00', '12:30', '13:00', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30'],
    ),
    cond: pick(lang, 'Agenda connecté requis', 'Connected calendar required', 'Gekoppelde agenda vereist'),
    condText: pick(lang, 
      'Les créneaux libres ne sont proposés que si votre agenda est relié.',
      'Free slots are only offered once your calendar is connected.',
      'Vrije momenten worden alleen voorgesteld als uw agenda gekoppeld is.',
    ),
    confirm: pick(lang, 'Créneau confirmé au client', 'Slot confirmed to the caller', 'Moment bevestigd aan de klant'),
    ok: pick(lang, 'Confirmé', 'Confirmed', 'Bevestigd'),
  };
  const off = [1, 6, 8];
  return (
    <span className="pi-booking">
      <span className="pi__card pi-booking__macro pi__rise" style={rise(0)}>
        <span className="pi__chip">
          <Clock />
          {t.title}
        </span>
        <span className="pi-booking__hours">
          {t.hours.map((h, i) => (
            <span
              key={h}
              className={
                i === 4
                  ? 'pi-booking__hour pi-booking__hour--sel'
                  : off.includes(i)
                    ? 'pi-booking__hour pi-booking__hour--off'
                    : 'pi-booking__hour'
              }
            >
              {h}
            </span>
          ))}
        </span>
      </span>
      <span className="pi-booking__cond pi__rise" style={rise(1)}>
        <span className="pi-booking__condcard">
          <span className="pi__chip">
            <Calendar />
            {t.cond}
          </span>
          <span className="pi__text">{t.condText}</span>
        </span>
        <span className="pi__card pi-booking__confirm">
          <span className="pi__title">{t.confirm}</span>
          <span className="pi__ok">
            <Check />
            {t.ok}
          </span>
        </span>
      </span>
    </span>
  );
}

function Transfer({ lang }: { lang: Lang }) {
  const t = {
    from: pick(lang, 'Qwillio', 'Qwillio', 'Qwillio'),
    fromSub: pick(lang, 'Réceptionne l’appel', 'Answers the call', 'Neemt de oproep aan'),
    brief: pick(lang, 'Brief de la demande', 'Request brief', 'Samenvatting van de vraag'),
    name: pick(lang, 'Nom de l’appelant', 'Caller name', 'Naam van de beller'),
    need: pick(lang, 'Objet de la demande', 'What they need', 'Onderwerp van de vraag'),
    when: pick(lang, 'Moment souhaité', 'Preferred time', 'Gewenst moment'),
    to: pick(lang, 'Votre équipe', 'Your team', 'Uw team'),
    toSub: pick(lang, 'Reprend la main', 'Takes over', 'Neemt over'),
  };
  return (
    <span className="pi-transfer">
      <span className="pi__card pi-transfer__col pi-transfer__col--a pi__rise" style={rise(0)}>
        <span className="pi-transfer__icon">
          <Mic />
        </span>
        <span className="pi__title">{t.from}</span>
        <span className="pi__text">{t.fromSub}</span>
      </span>
      <span className="pi__link pi-transfer__link1" aria-hidden="true" />
      <span className="pi__tile pi-transfer__tile1 pi__rise" style={rise(1)}>
        <PhoneForwarded />
      </span>
      <span className="pi__card pi-transfer__brief pi__rise" style={rise(2)}>
        <span className="pi__chip">
          <FileText />
          {t.brief}
        </span>
        <span>
          <span className="pi__field-label">{t.name}</span>
          <span className="pi__field">{pick(lang, 'Client au téléphone', 'Caller on the line', 'Klant aan de lijn')}</span>
        </span>
        <span>
          <span className="pi__field-label">{t.need}</span>
          <span className="pi__field">{pick(lang, 'Événement privé', 'Private event', 'Privé-evenement')}</span>
        </span>
        <span>
          <span className="pi__field-label">{t.when}</span>
          <span className="pi__field">{pick(lang, 'Vendredi soir', 'Friday evening', 'Vrijdagavond')}</span>
        </span>
      </span>
      <span className="pi__link pi-transfer__link2" aria-hidden="true" />
      <span className="pi__tile pi-transfer__tile2 pi__rise" style={rise(3)}>
        <Users />
      </span>
      <span className="pi__card pi-transfer__col pi-transfer__col--c pi__rise" style={rise(4)}>
        <span className="pi-transfer__icon">
          <UserVoice />
        </span>
        <span className="pi__title">{t.to}</span>
        <span className="pi__text">{t.toSub}</span>
      </span>
    </span>
  );
}

function Intake({ lang }: { lang: Lang }) {
  const t = {
    title: pick(lang, 'Votre établissement', 'Your establishment', 'Uw zaak'),
    sub: pick(lang, 'Informations partagées aux appelants', 'Details shared with callers', 'Informatie die bellers te horen krijgen'),
    name: pick(lang, 'Nom affiché', 'Displayed name', 'Weergegeven naam'),
    hours: pick(lang, 'Horaires d’ouverture', 'Opening hours', 'Openingsuren'),
    hoursVal: pick(lang, 'Mar–Dim · 12:00–14:30 · 19:00–22:30', 'Tue–Sun · 12–2:30 pm · 7–10:30 pm', 'Di–zo · 12:00–14:30 · 19:00–22:30'),
    addr: pick(lang, 'Adresse', 'Address', 'Adres'),
    addrVal: pick(lang, 'Votre adresse', 'Your address', 'Uw adres'),
    notes: pick(lang, 'Instructions particulières', 'Special instructions', 'Bijzondere instructies'),
    notesVal: pick(lang, 'Terrasse accessible · chiens acceptés', 'Patio accessible · dogs welcome', 'Terras toegankelijk · honden welkom'),
  };
  return (
    <span className="pi-intake">
      <span className="pi__card pi-intake__card pi__rise" style={rise(0)}>
        <span className="pi-intake__head">
          <span className="pi-intake__mark">
            <Building2 />
          </span>
          <span>
            <span className="pi__title">{t.title}</span>
            <span className="pi__text pi__text--small" style={{ display: 'block' }}>
              {t.sub}
            </span>
          </span>
        </span>
        <span className="pi-intake__grid">
          <span>
            <span className="pi__field-label">{t.name}</span>
            <span className="pi__field pi__field--active">{t.title}</span>
          </span>
          <span>
            <span className="pi__field-label">{t.addr}</span>
            <span className="pi__field">{t.addrVal}</span>
          </span>
          <span className="pi-intake__full">
            <span className="pi__field-label">{t.hours}</span>
            <span className="pi__field">{t.hoursVal}</span>
          </span>
          <span className="pi-intake__full">
            <span className="pi__field-label">{t.notes}</span>
            <span className="pi__field">{t.notesVal}</span>
          </span>
        </span>
      </span>
    </span>
  );
}

function Setup({ lang }: { lang: Lang }) {
  return <span className="pi-setup pi-configuration">
    <span className="pi__card pi__rise" style={rise(0)}><span className="pi__chip"><MessageSquare />{pick(lang, 'Votre consigne', 'Your instruction', 'Uw instructie')}</span><span className="pi__text">{pick(lang, 
      '« Le samedi, nous ouvrons de 9 h à 13 h. »',
      '“On Saturdays, we open from 9 am to 1 pm.”',
      '“Op zaterdag zijn we open van 9 tot 13 uur.”',
    )}</span></span>
    <span className="pi__card pi__rise" style={rise(1)}><span className="pi__chip"><Clock />{pick(lang, 'Horaires du samedi', 'Saturday hours', 'Openingsuren op zaterdag')}</span><span className="pi__title">09:00–13:00</span><span className="pi__ok"><Check />{pick(lang, 'Consigne appliquée et relue', 'Instruction applied and read back', 'Instructie toegepast en nagelezen')}</span></span>
  </span>;
}

function Knowledge({ lang }: { lang: Lang }) {
  return <span className="pi-knowledge">
    <span className="pi__card pi__rise" style={rise(0)}>
      <span className="pi__chip"><FileText />{pick(lang, 'Base de connaissances', 'Knowledge base', 'Kennisbank')}</span>
      <span className="pi__text pi__text--small">{pick(lang, 'Horaires · Services · Règles d’accueil', 'Hours · Services · House rules', 'Openingsuren · Diensten · Huisregels')}</span>
      <span className="pi__field pi__field--active"><span className="pi__chip">FAQ</span><span className="pi__title">{pick(lang, 'Les chiens sont-ils acceptés ?', 'Are dogs allowed?', 'Zijn honden toegelaten?')}</span><span className="pi__text">{pick(lang, 'Oui, uniquement sur la terrasse.', 'Yes, on the patio only.', 'Ja, alleen op het terras.')}</span></span>
    </span>
    <span className="pi__card pi-knowledge__answer pi__rise" style={rise(1)}>
      <span className="pi__chip"><Mic />Qwillio</span><span className="pi__text">{pick(lang, 
        '« Votre chien est le bienvenu sur la terrasse. »',
        '“Your dog is welcome on the patio.”',
        '“Uw hond is welkom op het terras.”',
      )}</span><span className="pi__ok"><Check />{pick(lang, 'Réponse fondée sur votre FAQ', 'Answer based on your FAQ', 'Antwoord op basis van uw FAQ')}</span>
    </span>
  </span>;
}

function ReturningCaller({ lang }: { lang: Lang }) {
  return <span className="pi-intake pi-returning">
    <span className="pi__card pi__rise" style={rise(0)}>
      <span className="pi__chip"><UserVoice />{pick(lang, 'Client déjà connu', 'Returning caller', 'Bekende klant')}</span>
      <span className="pi__title">Camille</span>
      <span className="pi__text"><Check /> {pick(lang, 
        'Résumé du dernier appel disponible',
        'Previous call summary available',
        'Samenvatting van het vorige gesprek beschikbaar',
      )}</span>
      <span className="pi__text"><CalendarCheck /> {pick(lang, 'Rendez-vous à venir retrouvé', 'Upcoming appointment on hand', 'Komende afspraak teruggevonden')}</span>
    </span>
    <span className="pi__card pi__rise" style={rise(1)}>
      <span className="pi__chip"><Mic />Qwillio</span>
      <span className="pi__text">{pick(lang, 
        '« Bonjour Camille, je vous écoute. »',
        '“Hello Camille, how can I help?”',
        '“Dag Camille, waarmee kan ik u helpen?”',
      )}</span>
    </span>
  </span>;
}

function Conversation({ lang }: { lang: Lang }) {
  const t = {
    caller: pick(lang, 'Appelant', 'Caller', 'Beller'),
    callerMsg: pick(lang, '« Pardon, je voulais dire vendredi… »', '“Sorry, I meant Friday…”', '“Sorry, ik bedoelde vrijdag…”'),
    qwillio: pick(lang, 'Qwillio', 'Qwillio', 'Qwillio'),
    reply: pick(lang, '« Bien sûr, allez-y. »', '“Of course, go ahead.”', '“Natuurlijk, zegt u maar.”'),
    live: pick(lang, 'Elle vous laisse la parole', 'She gives you room to speak', 'Ze laat u aan het woord'),
  };
  return (
    <span className="pi-conv">
      <span className="pi-conv__bubble pi-conv__bubble--caller pi__rise" style={rise(0)}>
        <span className="pi-conv__who">
          <UserVoice />
          {t.caller}
        </span>
        {t.callerMsg}
      </span>
      <span className="pi-conv__bubble pi-conv__bubble--qwillio pi__rise" style={rise(1)}>
        <span className="pi-conv__who pi-conv__who--deep">
          <Mic />
          {t.qwillio}
        </span>
        {t.reply}
      </span>
      <span className="pi-conv__wavecard pi__rise" style={rise(2)}>
        <span className="pi-conv__who pi-conv__who--deep" style={{ margin: 0 }}>
          <MessageSquare />
        </span>
        <span className="pi-conv__wave" aria-hidden="true">
          {Array.from({ length: 24 }, (_, i) => (
            <i key={i} />
          ))}
        </span>
        <span className="pi__text pi__text--small">{t.live}</span>
      </span>
    </span>
  );
}

function Summary({ lang }: { lang: Lang }) {
  const t = {
    title: pick(lang, 'Note de fin d’appel', 'End-of-call note', 'Nota na het gesprek'),
    duration: pick(lang, 'Durée', 'Duration', 'Duur'),
    durationVal: pick(lang, '2 min 10', '2 min 10 s', '2 min 10'),
    contact: pick(lang, 'Contact', 'Contact', 'Contact'),
    contactPh: pick(lang, 'nom + numéro', 'name + number', 'naam + nummer'),
    lines: pick(lang, 
      ['Demande : table pour 2, ce soir.', 'Créneau proposé : 19 h 30.'],
      ['Request: table for 2, tonight.', 'Slot offered: 7:30 pm.'],
      ['Vraag: tafel voor 2, vanavond.', 'Voorgesteld uur: 19.30 uur.'],
    ),
    ph: pick(lang, 'coordonnées de rappel…', 'callback details…', 'gegevens om terug te bellen…'),
  };
  return (
    <span className="pi-summary">
      <span className="pi__card pi-summary__card pi__rise" style={rise(0)}>
        <span className="pi__chip">
          <FileText />
          {t.title}
        </span>
        <span className="pi-summary__meta">
          <span className="pi-summary__pill">
            <Clock />
            {t.duration} · {t.durationVal}
          </span>
          <span className="pi-summary__pill">
            <UserVoice />
            {t.contact} · <span className="pi-summary__ph">{t.contactPh}</span>
          </span>
        </span>
        <span className="pi-summary__lines">
          {t.lines.map((l) => (
            <span key={l} className="pi__text">
              {l}
            </span>
          ))}
          <span className="pi__text pi-summary__ph">{t.ph}</span>
        </span>
      </span>
    </span>
  );
}

function Insight({ lang }: { lang: Lang }) {
  const t = {
    found: pick(lang, 'Question identifiée', 'Spotted question', 'Vraag opgemerkt'),
    quote: pick(lang, '« Vous ouvrez le dimanche soir ? »', '“Are you open on Sunday evenings?”', '“Bent u open op zondagavond?”'),
    ctx: pick(lang, 
      'Une question récurrente, absente de vos instructions.',
      'A recurring question not covered by your instructions.',
      'Een terugkerende vraag die niet in uw instructies staat.',
    ),
    suggest: pick(lang, 'Instruction suggérée', 'Suggested instruction', 'Voorgestelde instructie'),
    suggestVal: pick(lang, '« Le dimanche, service uniquement le midi. »', '“On Sundays, lunch service only.”', '“Op zondag alleen lunch.”'),
  };
  return (
    <span className="pi-insight">
      <span className="pi__card pi__card--cream pi-insight__q pi__rise" style={rise(0)}>
        <span className="pi__chip">
          <Lightbulb />
          {t.found}
        </span>
        <span className="pi-insight__quote">{t.quote}</span>
        <span className="pi__text pi__text--small">{t.ctx}</span>
      </span>
      <span className="pi__link pi-insight__link" aria-hidden="true" />
      <span className="pi__card pi-insight__a pi__rise" style={rise(1)}>
        <span className="pi__chip">
          <Send />
          {t.suggest}
        </span>
        <span className="pi-insight__suggest">{t.suggestVal}</span>
      </span>
    </span>
  );
}

const DRAWINGS: Record<ProductIllustrationKind, (p: { lang: Lang }) => ReactNode> = {
  overview: Overview,
  booking: Booking,
  transfer: Transfer,
  intake: Intake,
  returning: ReturningCaller,
  knowledge: Knowledge,
  setup: Setup,
  conversation: Conversation,
  summary: Summary,
  insight: Insight,
};

const LABELS: Record<ProductIllustrationKind, { fr: string; en: string; nl: string }> = {
  overview: {
    fr: 'Illustration du fonctionnement : de l’appel entrant à la réservation proposée',
    en: 'How it works illustration: from the incoming call to the proposed booking',
    nl: 'Illustratie van de werking: van de inkomende oproep tot de voorgestelde reservatie',
  },
  booking: {
    fr: 'Illustration du fonctionnement : sélection d’un horaire selon l’agenda connecté',
    en: 'How it works illustration: picking a slot based on the connected calendar',
    nl: 'Illustratie van de werking: een uur kiezen volgens de gekoppelde agenda',
  },
  transfer: {
    fr: 'Illustration du fonctionnement : Qwillio transmet un brief à votre équipe',
    en: 'How it works illustration: Qwillio hands a brief to your team',
    nl: 'Illustratie van de werking: Qwillio geeft een samenvatting door aan uw team',
  },
  intake: {
    fr: 'Illustration du fonctionnement : la fiche de votre établissement renseignée',
    en: 'How it works illustration: your establishment profile filled in',
    nl: 'Illustratie van de werking: de ingevulde fiche van uw zaak',
  },
  knowledge: {
    fr: 'Illustration du fonctionnement : FAQ et base de connaissances utilisées pour répondre',
    en: 'How it works illustration: answering from your FAQs and knowledge base',
    nl: 'Illustratie van de werking: antwoorden op basis van uw FAQ en kennisbank',
  },
  returning: {
    fr: 'Illustration du fonctionnement : un client habituel reconnu et son contexte retrouvé',
    en: 'How it works illustration: a returning caller recognised with their context',
    nl: 'Illustratie van de werking: een vaste klant wordt herkend, met de context erbij',
  },
  setup: {
    fr: 'Illustration du fonctionnement : une consigne dans le chat met à jour les horaires',
    en: 'How it works illustration: a chat instruction updates opening hours',
    nl: 'Illustratie van de werking: een instructie in de chat past de openingsuren aan',
  },
  conversation: {
    fr: 'Illustration du fonctionnement : la conversation entre l’appelant et Qwillio',
    en: 'How it works illustration: the conversation between caller and Qwillio',
    nl: 'Illustratie van de werking: het gesprek tussen de beller en Qwillio',
  },
  summary: {
    fr: 'Illustration du fonctionnement : la note de fin d’appel',
    en: 'How it works illustration: the end-of-call note',
    nl: 'Illustratie van de werking: de nota na het gesprek',
  },
  insight: {
    fr: 'Illustration du fonctionnement : une question identifiée devient une instruction',
    en: 'How it works illustration: a spotted question becomes an instruction',
    nl: 'Illustratie van de werking: een opgemerkte vraag wordt een instructie',
  },
};

export { KINDS as PRODUCT_ILLUSTRATION_KINDS };

export default function ProductIllustration({
  kind,
  lang,
  compact = false,
}: ProductIllustrationProps) {
  const Draw = DRAWINGS[kind];
  const label = pick(lang, LABELS[kind].fr, LABELS[kind].en, LABELS[kind].nl);
  return (
    <figure
      className={compact ? 'pi pi--compact' : 'pi'}
      data-kind={kind}
      role="img"
      aria-label={label}
    >
      <span className="pi__frame">
        <span className="pi__draw" aria-hidden="true">
          <Draw lang={lang} />
        </span>
      </span>

    </figure>
  );
}
