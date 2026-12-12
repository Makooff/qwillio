import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import { SerifWord } from '../../../components/v2/Primitives';
import LegalShell, {
  LEGAL_LINK,
  LegalCloser,
  LegalList,
  LegalNote,
  LegalP,
  LegalSection,
  LegalTable,
  type LegalSectionRef,
} from '../../../components/v2/LegalShell';
import { COMPANY, pick, type Copy } from '../../../config/company';
import { RETENTION, TRUST_UPDATED } from '../../../config/trust';

/* Transparence IA. Chaque phrase est vérifiée dans le code:
   - l'annonce IA et la notice d'enregistrement: qwillio-voice-core,
     `prompts.py` (`completer_divulgation`, `variantes_accueil`): la mention IA
     est ajoutée à tout accueil qui ne la porte pas, la notice n'est dite que si
     l'appel est réellement enregistré (`shouldRecord` côté pont);
   - le transfert: `transferNumber` et `humanFirst` du profil
     (routes/voice-core.routes.ts);
   - la conservation: backend/src/services/data-retention.service.ts.
   Aucune certification n'est revendiquée: il n'y en a pas. */

const C = {
  title: { fr: 'Transparence sur l’IA', nl: 'Transparantie over AI', en: 'AI transparency' },
  seoDesc: {
    fr: 'Ce que fait la réceptionniste IA de Qwillio, ce qu’elle annonce aux appelants, quand elle passe la main à un humain et combien de temps les appels sont gardés.',
    nl: 'Wat de AI-receptionist van Qwillio doet, wat ze aan bellers meldt, wanneer ze doorverbindt met een mens en hoe lang gesprekken bewaard worden.',
    en: 'What Qwillio’s AI receptionist does, what it tells callers, when it hands over to a person and how long calls are kept.',
  },
  eyebrow: { fr: 'Intelligence artificielle', nl: 'Artificiële intelligentie', en: 'Artificial intelligence' },
  lead: {
    fr: 'Quand vos clients appellent, c’est une IA qui répond. Elle le dit, et voici tout ce qu’il faut savoir sur la façon dont elle travaille.',
    nl: 'Wanneer uw klanten bellen, antwoordt een AI. Ze zegt dat ook, en hier staat alles wat u moet weten over hoe ze werkt.',
    en: 'When your customers call, an AI answers. It says so, and here is everything you need to know about how it works.',
  },
  noteLabel: { fr: 'En une phrase', nl: 'In één zin', en: 'In one sentence' },
  note: {
    fr: 'Chaque appel commence par l’annonce que l’appelant parle à une assistante IA, et, si l’appel est enregistré, par la mention de l’enregistrement, avant que l’appelant ne dise un mot.',
    nl: 'Elk gesprek begint met de melding dat de beller met een AI-assistent spreekt en, als het gesprek wordt opgenomen, met de vermelding van de opname, nog voor de beller iets zegt.',
    en: 'Every call opens by telling the caller they are speaking to an AI assistant and, if the call is recorded, that it is recorded, before the caller says a word.',
  },
  sDoes: { fr: 'Ce que fait l’IA', nl: 'Wat de AI doet', en: 'What the AI does' },
  sDisclosure: { fr: 'L’annonce en début d’appel', nl: 'De melding bij het begin van het gesprek', en: 'The announcement at the start of the call' },
  sHuman: { fr: 'Passer à un humain', nl: 'Doorverbinden met een mens', en: 'Handing over to a person' },
  sLimits: { fr: 'Ses limites', nl: 'Haar beperkingen', en: 'Its limits' },
  sRetention: { fr: 'Ce qui est gardé, et combien de temps', nl: 'Wat bewaard wordt, en hoe lang', en: 'What is kept, and for how long' },
  sLaw: { fr: 'Cadre légal', nl: 'Wettelijk kader', en: 'Legal framework' },
  sCallers: { fr: 'Pour les appelants', nl: 'Voor bellers', en: 'For callers' },
  does: [
    { fr: 'Répondre aux appels entrants au nom de l’entreprise, en français, en néerlandais ou en anglais.', nl: 'Inkomende oproepen beantwoorden namens de onderneming, in het Frans, Nederlands of Engels.', en: 'Answer incoming calls on the business’s behalf, in French, Dutch or English.' },
    { fr: 'Répondre aux questions à partir de ce que l’entreprise a renseigné : horaires, services, tarifs, accès.', nl: 'Vragen beantwoorden op basis van wat de onderneming heeft ingevuld: openingsuren, diensten, prijzen, bereikbaarheid.', en: 'Answer questions from what the business has filled in: hours, services, prices, access.' },
    { fr: 'Proposer, prendre ou annuler un rendez-vous dans l’agenda de l’entreprise, dans ses heures d’ouverture.', nl: 'Een afspraak voorstellen, maken of annuleren in de agenda van de onderneming, binnen de openingsuren.', en: 'Offer, book or cancel an appointment in the business’s calendar, within its opening hours.' },
    { fr: 'Prendre un message et le transmettre au gérant par e-mail et dans son espace client.', nl: 'Een bericht noteren en het per e-mail en in de klantenzone aan de zaakvoerder bezorgen.', en: 'Take a message and pass it to the owner by email and in their client area.' },
  ],
  doesNot: {
    fr: 'Elle ne prend aucune décision qui produit des effets juridiques sur l’appelant, ne fixe aucun prix et ne promet rien que l’entreprise n’a pas écrit. Quand une information lui manque, elle le dit et propose un rappel plutôt que d’inventer.',
    nl: 'Ze neemt geen beslissingen met rechtsgevolgen voor de beller, bepaalt geen prijzen en belooft niets wat de onderneming niet heeft vastgelegd. Ontbreekt haar informatie, dan zegt ze dat en stelt ze een terugbelverzoek voor in plaats van iets te verzinnen.',
    en: 'It makes no decision with legal effects on the caller, sets no price and promises nothing the business has not written down. When it lacks information, it says so and offers a callback rather than making something up.',
  },
  disclosure: {
    fr: 'Les premiers mots de l’appel donnent le nom de l’entreprise, le prénom de l’assistante et le fait que c’est une IA, par exemple : « Cabinet Dupont, bonjour ! Léa, assistante IA. » Si l’entreprise écrit son propre message d’accueil et qu’il ne le dit pas, la mention est ajoutée automatiquement : l’entreprise ne peut pas la retirer. Si l’entreprise enregistre ses appels, « Cet appel est enregistré » est dit dans la même phrase, avant l’invitation à parler. Si elle ne les enregistre pas, rien n’est annoncé, parce qu’annoncer un enregistrement qui n’a pas lieu serait faux aussi.',
    nl: 'De eerste woorden van het gesprek geven de naam van de onderneming, de voornaam van de assistent en het feit dat het een AI is, bijvoorbeeld: ‘Praktijk Peeters, goedendag! Lea, AI-assistent.’ Schrijft de onderneming een eigen begroeting die dat niet zegt, dan wordt de vermelding automatisch toegevoegd: de onderneming kan ze niet weghalen. Neemt de onderneming haar gesprekken op, dan wordt ‘Dit gesprek wordt opgenomen’ in dezelfde zin gezegd, vóór de uitnodiging om te spreken. Neemt ze niet op, dan wordt niets gemeld, want een opname aankondigen die niet plaatsvindt, zou evengoed onjuist zijn.',
    en: 'The first words of the call give the business name, the assistant’s first name and the fact that it is an AI, for example: “Dupont Practice, hello! Lea, AI assistant.” If the business writes its own greeting and it does not say so, the statement is added automatically: the business cannot remove it. If the business records its calls, “This call is recorded” is said in the same sentence, before the caller is invited to speak. If it does not record, nothing is announced, because announcing a recording that does not happen would be just as untrue.',
  },
  human: [
    { fr: 'Si l’entreprise a donné un numéro de transfert, l’appelant qui demande à parler à quelqu’un, ou qui signale une urgence, est transféré vers ce numéro. L’entreprise choisit si ce transfert vaut tout le temps ou seulement pendant ses heures d’ouverture.', nl: 'Heeft de onderneming een doorschakelnummer opgegeven, dan wordt een beller die naar iemand vraagt, of die een noodgeval meldt, naar dat nummer doorverbonden. De onderneming kiest of dat altijd geldt of enkel tijdens de openingsuren.', en: 'If the business has given a transfer number, a caller who asks to speak to someone, or reports an emergency, is transferred to it. The business chooses whether this applies at all times or only during opening hours.' },
    { fr: 'L’entreprise peut aussi choisir des plages horaires où les appels vont d’abord à un humain : l’IA annonce le transfert et passe la main, sans conversation.', nl: 'De onderneming kan ook tijdsvakken kiezen waarin oproepen eerst naar een mens gaan: de AI meldt de doorschakeling en geeft over, zonder gesprek.', en: 'The business can also set time windows when calls go to a person first: the AI announces the transfer and hands over, without a conversation.' },
    { fr: 'Sans transfert possible, l’IA prend un message avec un numéro de rappel, et le gérant le reçoit. Un transfert accepté qui n’est pas décroché aboutit à la messagerie du numéro de transfert.', nl: 'Is doorschakelen niet mogelijk, dan noteert de AI een bericht met een terugbelnummer, en de zaakvoerder ontvangt het. Een aanvaarde doorschakeling die niet wordt opgenomen, komt op de voicemail van het doorschakelnummer terecht.', en: 'When no transfer is possible, the AI takes a message with a callback number, and the owner receives it. An accepted transfer that nobody picks up ends on the transfer number’s voicemail.' },
  ],
  limits: [
    { fr: 'Elle peut mal comprendre, surtout un nom propre ou un numéro dicté. C’est pourquoi elle fait épeler les noms, relit les numéros et confirme les rendez-vous avant de les écrire.', nl: 'Ze kan iets verkeerd verstaan, vooral een eigennaam of een gedicteerd nummer. Daarom laat ze namen spellen, herhaalt ze nummers en bevestigt ze afspraken voor ze die noteert.', en: 'It can mishear, especially a proper name or a dictated number. That is why it has names spelled, reads numbers back and confirms appointments before writing them.' },
    { fr: 'Ses réponses ne valent que ce que l’entreprise a renseigné. L’entreprise reste responsable de ces informations et de la supervision de son agent.', nl: 'Haar antwoorden zijn maar zo goed als wat de onderneming heeft ingevuld. De onderneming blijft verantwoordelijk voor die informatie en voor het toezicht op haar agent.', en: 'Its answers are only as good as what the business has filled in. The business remains responsible for that information and for supervising its agent.' },
    { fr: 'Elle ne donne aucun avis médical, juridique ou financier : elle propose un rappel par l’équipe ou un transfert.', nl: 'Ze geeft geen medisch, juridisch of financieel advies: ze stelt een terugbelverzoek door het team of een doorschakeling voor.', en: 'It gives no medical, legal or financial advice: it offers a callback from the team or a transfer.' },
  ],
  colWhat: { fr: 'Donnée', nl: 'Gegeven', en: 'Data' },
  colHow: { fr: 'Durée', nl: 'Duur', en: 'Duration' },
  rec: { fr: 'Enregistrement et transcription de l’appel', nl: 'Opname en transcriptie van het gesprek', en: 'Call recording and transcript' },
  recHow: {
    fr: `${RETENTION.defaultDays} jours par défaut, réglable par l’entreprise entre ${RETENTION.minDays} jours et 5 ans. Effacés automatiquement chaque jour, y compris chez le fournisseur de téléphonie.`,
    nl: `Standaard ${RETENTION.defaultDays} dagen, door de onderneming instelbaar tussen ${RETENTION.minDays} dagen en 5 jaar. Dagelijks automatisch gewist, ook bij de telefonieleverancier.`,
    en: `${RETENTION.defaultDays} days by default, adjustable by the business between ${RETENTION.minDays} days and 5 years. Erased automatically every day, including at the telephony provider.`,
  },
  memory: { fr: 'Mémoire de l’appelant (nom, préférences, dernier échange)', nl: 'Geheugen van de beller (naam, voorkeuren, laatste gesprek)', en: 'Caller memory (name, preferences, last exchange)' },
  memoryHow: {
    fr: 'Supprimée quand le dernier appel dépasse la même durée.',
    nl: 'Gewist zodra het laatste gesprek ouder is dan dezelfde termijn.',
    en: 'Deleted once the last call is older than the same period.',
  },
  optout: { fr: 'Demande de ne plus être rappelé', nl: 'Verzoek om niet meer gebeld te worden', en: 'Request not to be called again' },
  optoutHow: {
    fr: 'Le numéro et le refus sont gardés, et rien d’autre, pour que le refus continue d’être respecté.',
    nl: 'Het nummer en de weigering worden bewaard, en niets anders, zodat de weigering gerespecteerd blijft.',
    en: 'The number and the refusal are kept, nothing else, so the refusal keeps being honoured.',
  },
  call: { fr: 'Fiche d’appel (date, durée, statut)', nl: 'Gespreksfiche (datum, duur, status)', en: 'Call record (date, duration, status)' },
  callHow: {
    fr: 'Gardée pour la facturation, vidée de toute donnée sur l’appelant à l’échéance.',
    nl: 'Bewaard voor de facturatie, bij het verstrijken ontdaan van alle gegevens over de beller.',
    en: 'Kept for billing, emptied of all caller data when the period ends.',
  },
  law: {
    fr: 'L’article 50 du règlement européen sur l’intelligence artificielle (règlement (UE) 2024/1689) impose qu’une personne soit informée qu’elle échange avec un système d’IA, sauf si c’est évident. Qwillio le fait au premier mot de chaque appel, quel que soit le réglage de l’entreprise. Qwillio n’est titulaire d’aucune certification ou label IA, et n’en revendique pas. Les données des appels sont traitées selon le RGPD : l’entreprise est responsable du traitement, Qwillio son sous-traitant.',
    nl: 'Artikel 50 van de Europese AI-verordening (verordening (EU) 2024/1689) vereist dat een persoon geïnformeerd wordt dat hij met een AI-systeem communiceert, tenzij dat evident is. Qwillio doet dat vanaf het eerste woord van elk gesprek, ongeacht de instelling van de onderneming. Qwillio heeft geen AI-certificering of -label en beweert dat ook niet. Gespreksgegevens worden verwerkt volgens de AVG: de onderneming is verwerkingsverantwoordelijke, Qwillio haar verwerker.',
    en: 'Article 50 of the EU Artificial Intelligence Act (Regulation (EU) 2024/1689) requires that people be told they are interacting with an AI system, unless it is obvious. Qwillio does so from the first word of every call, whatever the business’s settings. Qwillio holds no AI certification or label and claims none. Call data is processed under the GDPR: the business is the controller, Qwillio its processor.',
  },
  callers: {
    fr: 'Vous avez appelé une entreprise et une IA vous a répondu ? Vous pouvez demander à parler à quelqu’un à tout moment. Pour accéder à vos données ou les faire effacer, adressez-vous à l’entreprise appelée ; vous pouvez aussi nous écrire et nous transmettrons votre demande.',
    nl: 'Hebt u een onderneming gebeld en antwoordde een AI? U kunt op elk moment vragen om iemand te spreken. Voor inzage in of wissing van uw gegevens richt u zich tot de gebelde onderneming; u kunt ons ook schrijven en wij geven uw verzoek door.',
    en: 'Called a business and an AI answered? You can ask to speak to someone at any time. To access or erase your data, contact the business you called; you can also write to us and we will pass your request on.',
  },
  related: { fr: 'Sous-traitants', nl: 'Subverwerkers', en: 'Sub-processors' },
  privacy: { fr: 'Confidentialité', nl: 'Privacy', en: 'Privacy' },
} satisfies Record<string, Copy | Copy[]>;

export default function TransparenceIa() {
  const { lang } = useLang();
  const t = (c: Copy) => pick(c, lang);
  const updated = TRUST_UPDATED.ai;

  useSEO({ title: t(C.title), description: t(C.seoDesc), canonical: 'https://qwillio.com/transparence-ia' });

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'what-it-does', label: t(C.sDoes) },
      { id: 'disclosure', label: t(C.sDisclosure) },
      { id: 'human', label: t(C.sHuman) },
      { id: 'limits', label: t(C.sLimits) },
      { id: 'retention', label: t(C.sRetention) },
      { id: 'law', label: t(C.sLaw) },
      { id: 'callers', label: t(C.sCallers) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  return (
    <LegalShell
      eyebrow={t(C.eyebrow)}
      title={<SerifWord>{t(C.title)}</SerifWord>}
      lead={t(C.lead)}
      updatedISO={updated.iso}
      updatedLabel={t(updated.label)}
      sections={sections}
    >
      <LegalNote label={t(C.noteLabel)} ariaLabel={t(C.noteLabel)}>
        <p>{t(C.note)}</p>
      </LegalNote>
      <LegalSection id="what-it-does" title={t(C.sDoes)}>
        <LegalList items={C.does.map(t)} />
        <LegalP className="mt-6">{t(C.doesNot)}</LegalP>
      </LegalSection>
      <LegalSection id="disclosure" title={t(C.sDisclosure)}>
        <LegalP>{t(C.disclosure)}</LegalP>
      </LegalSection>
      <LegalSection id="human" title={t(C.sHuman)}>
        <LegalList items={C.human.map(t)} />
      </LegalSection>
      <LegalSection id="limits" title={t(C.sLimits)}>
        <LegalList items={C.limits.map(t)} />
      </LegalSection>
      <LegalSection id="retention" title={t(C.sRetention)}>
        <LegalTable
          caption={t(C.sRetention)}
          head={[t(C.colWhat), t(C.colHow)]}
          rows={[
            [t(C.rec), t(C.recHow)],
            [t(C.memory), t(C.memoryHow)],
            [t(C.optout), t(C.optoutHow)],
            [t(C.call), t(C.callHow)],
          ]}
        />
      </LegalSection>
      <LegalSection id="law" title={t(C.sLaw)}>
        <LegalP>{t(C.law)}</LegalP>
      </LegalSection>
      <LegalSection id="callers" title={t(C.sCallers)} last>
        <LegalP>
          {t(C.callers)}{' '}
          <a href={`mailto:${COMPANY.privacyEmail}`} className={LEGAL_LINK}>{COMPANY.privacyEmail}</a>
        </LegalP>
      </LegalSection>
      <LegalCloser>
        <Link to="/sous-traitants" className={LEGAL_LINK}>{t(C.related)}</Link>
        {' · '}
        <Link to="/privacy" className={LEGAL_LINK}>{t(C.privacy)}</Link>
      </LegalCloser>
    </LegalShell>
  );
}
