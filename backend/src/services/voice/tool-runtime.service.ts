import { prisma } from '../../config/database';
import { outboundWebhookService } from '../webhooks/outbound-webhook.service';
import { spokenDate, spokenDateAloud, todayIso } from './clock';
import { logger } from '../../config/logger';
import { googleCalendarService } from '../google-calendar.service';
import { outlookCalendarService } from '../outlook-calendar.service';
import { activeBookingBackend, syncBookingToBackend } from '../booking-backends/booking-backend.service';
import {
  resolveCalendar,
  backendBookingInput,
  moveBookingEvent,
  storeEventRef,
  parseStoredEventRef,
  bookingInstants,
  bookingSubject,
  bookingDescription,
} from '../calendar-provider.service';
import { realtimeContextService, type ClientVoiceProfile } from './realtime-context.service';
import { isKnownTool } from './voice-tools';
import { callSessionStore } from './call-session.store';
import { voiceTracing } from './voice-tracing';
import { callerMemoryService } from './caller-memory.service';
import { businessMemoryService } from './business-memory.service';
import { knowledgeGapService } from './knowledge-gap.service';
import { availabilitySpeculator } from './availability-speculator';
import { parseSpokenPhone } from '../../utils/phone-spoken';
import { phoneWords, timeWords } from '../../utils/text-for-speech';
import { normaliseAddress } from '../../utils/be-communes';
import { normaliseSpelledName, familyName, spellOut, nameProblem, isPlaceholderName, type NameProblem } from '../../utils/spelled-name';
import { nameSimilarity, NAME_MATCH_THRESHOLD } from '../../utils/name-match';
import { ymdOf } from '../../utils/zoned-time';
import { dayWindow, nextOpenDay, minutesOf } from '../../utils/opening-hours';
import { smsReadiness } from '../sms-ready';
/* LA MEME FONCTION QUE LE PORTAIL. L'annulation est QUATRE ecritures
   (evenement Google, statut, `googleEventId`, cache appelant) et en oublier
   une ne se voit pas tout de suite: une ligne restee `confirmed` est celle
   que l'agent relit, celle qui tient le creneau, et celle qui fera promettre
   un SMS au prochain appel. Deux copies d'une meme decision divergent en
   moins d'un mois (6vicies). */
import { cancelBooking as cancelBookingRecord } from '../booking-cancel';
import { persistCapture, type LeadCaptureContent } from './lead-capture-store.service';

/** Durée de validité de « ce client a un expéditeur SMS », lu en base sinon. */
const SMS_SENDER_MEMO_MS = 5 * 60 * 1000;
import { env } from '../../config/env';
import { phoneForms } from '../../utils/phone-forms';

/**
 * Tool runtime (Phase 4).
 *
 * Executes the function calls the model emits mid-conversation and returns a
 * result the model can read aloud. Three rules govern everything here:
 *
 *  1. **Bounded.** Every external call is raced against a timeout shorter than
 *     Vapi's own tool timeout, so a hung Google API degrades into "let me take
 *     your details instead" rather than dead air.
 *  2. **Short results.** The result string is replayed into the model's context
 *     on every subsequent turn. A verbose JSON blob is paid for repeatedly, so
 *     results are trimmed to what the agent must actually say.
 *  3. **Never throws.** A rejected promise inside a call becomes a spoken
 *     apology, not a 500 on the webhook.
 */

export interface ToolCallInput {
  toolCallId: string;
  name: string;
  args: Record<string, any>;
}

export interface ToolCallResult {
  toolCallId: string;
  result: string;
}

/** Hard ceiling on any single external call inside a tool. */
const EXTERNAL_TIMEOUT_MS = 2_500;
/** Slots we offer in one breath — more than three is unlistenable on a phone. */

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)),
  ]);
}

/** Parse "2026-08-14" (or an ISO datetime) into a Date, rejecting nonsense. */
/**
 * Une date déjà passée ne se consulte pas, elle se CORRIGE.
 *
 * Le modèle qui demande le 17 juin un 12 septembre s'est trompé de mois, pas
 * de créneau: lui répondre « aucun créneau » le ferait proposer le 18 juin.
 * La réponse nomme le jour d'aujourd'hui, seule information qui lui manquait.
 */
function pastDateReply(profile: ClientVoiceProfile, raw: unknown): string | null {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return null;
  const today = todayIso(profile.timezone);
  if (raw.trim() >= today) return null;
  const now = spokenDate(new Date(), profile.language, profile.timezone);
  return profile.language === 'fr'
    ? `DATE PASSEE: le ${raw.trim()} est deja passe. Nous sommes le ${now}. Recalcule la date voulue par l'appelant a partir d'aujourd'hui, puis rappelle l'outil.`
    : `DATE IN THE PAST: ${raw.trim()} is already gone. Today is ${now}. Recompute the date the caller wants from today, then call the tool again.`;
}

/**
 * UN DEPLACEMENT DE PLUSIEURS MOIS SE CONFIRME, AVEC L'ANNEE (17/09/2026).
 *
 * Appel reel. L'appelant dit « le 22 MARDI ». Le modele entend « le 22 MARS »,
 * constate que mars 2026 est passe, et projette donc sur 2027. Il annonce meme
 * « lundi 22 mars », ce qui est exact pour 2027 — l'appelant disait mardi, et
 * personne n'a releve. Un rendez-vous du 24 septembre est parti six mois plus
 * loin, et il a DISPARU de la vue du gerant: le calendrier charge un mois, donc
 * rien ne montre un rendez-vous expedie en 2027.
 *
 * Le garde-fou « date passee » ne pouvait rien: 2027 est dans le futur.
 *
 * LE SIGNAL EST L'ANNEE, pas la distance. Un premier essai bornait l'ECART a
 * deux mois, et c'etait faux: un controle dentaire a six mois est la norme du
 * metier, et douze tests existants sont tombes en le disant. Ce que personne ne
 * fait, en revanche, c'est demander en septembre un rendez-vous l'annee
 * SUIVANTE sans jamais prononcer l'annee. C'est exactement ce que le modele a
 * insere en silence, et c'est donc cela qu'on fait confirmer.
 *
 * On ne REFUSE pas, on fait confirmer: c'est une conversation, l'appelant peut
 * trancher lui-meme, et un refus sec lui ferait perdre son rendez-vous pour une
 * homophonie. L'annonce vaut une fois par date (`noteFarDateAnnounced`): sans
 * ca, le modele repasserait par la meme question a l'infini.
 */
function farDateReply(
  profile: ClientVoiceProfile,
  vapiCallId: string | null,
  raw: unknown,
): string | null {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return null;
  const ymd = raw.trim();
  const year = ymd.slice(0, 4);
  /* Meme annee que le jour de l'appel: rien a confirmer, quelle que soit la
     distance. Decembre depuis septembre reste une date que l'appelant a
     nommee en clair. */
  if (year === todayIso(profile.timezone).slice(0, 4)) return null;
  /* Deja annonce pour CETTE date: l'appelant a eu l'occasion de dire non. */
  if (callSessionStore.noteFarDateAnnounced(vapiCallId, ymd) > 1) return null;
  /* L'ANNEE EST AJOUTEE JUSTE APRES, EN CLAIR, et c'est tout l'objet de ce
     repli: la date elle-meme ne doit donc PAS la porter, sinon elle se dit
     DEUX fois (« le vendredi 22 mars 2027 2027 »). En passant la date comme
     « maintenant », `spokenDateAloud` la voit dans son propre millesime et
     l'omet, ce qui laisse l'annee au seul endroit qui la met en valeur. */
  const target = parseDate(ymd)!;
  const spoken = spokenDateAloud(target, profile.language, profile.timezone, target);
  return profile.language === 'fr'
    ? `RIEN N'EST ENCORE ENREGISTRE. La date que tu t'apprêtes a poser tombe en ${year}, pas cette annee: le ${spoken} ${year}. Dis-la a voix haute AVEC L'ANNEE et demande a l'appelant si c'est bien ce qu'il veut. S'il confirme, rappelle l'outil avec la meme date. Sinon, demande-lui la date exacte: il a peut-etre dit un JOUR DE LA SEMAINE que tu as pris pour un mois.`
    : `NOTHING IS SAVED YET. The date you are about to set falls in ${year}, not this year: ${spoken} ${year}. Say it out loud WITH THE YEAR and ask the caller to confirm. If they confirm, call the tool again with the same date. If not, ask for the exact date: they may have said a WEEKDAY you took for a month.`;
}

function parseDate(raw: unknown): Date | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw.trim()) ? `${raw.trim()}T12:00:00Z` : raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Un jour FERMÉ n'a pas de créneau, et « aucun créneau » ferait proposer le
 * lendemain, fermé lui aussi le week-end. Un rendez-vous a été pris un
 * dimanche chez un commerce fermé le dimanche (appel réel, 12/09/2026): les
 * horaires du portail n'étaient lus nulle part. La réponse nomme le prochain
 * jour ouvert, avec son jour de semaine.
 */
function closedDayReply(profile: ClientVoiceProfile, raw: unknown): string | null {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return null;
  const ymd = raw.trim();
  const window = dayWindow(profile.weekHours, ymd, profile.timezone, profile.closures);
  if (window.open) return null;
  const day = spokenDateAloud(parseDate(ymd)!, profile.language, profile.timezone);
  const next = nextOpenDay(profile.weekHours, ymd, profile.timezone, profile.closures);
  const nextDay = next ? spokenDateAloud(parseDate(next)!, profile.language, profile.timezone) : null;
  /* Une FERMETURE EXCEPTIONNELLE (congés, pont) se dit comme telle, avec le
     message du gérant: « fermé le mardi » ferait croire à un horaire. */
  if (window.closure) {
    const msg = window.closure.message ? ` Message du gerant a transmettre: « ${window.closure.message} ».` : '';
    if (profile.language === 'fr') {
      return `FERMETURE EXCEPTIONNELLE le ${day} (jusqu'au ${window.closure.until} inclus).${msg}`
        + (nextDay ? ` Prochain jour ouvert: ${nextDay} (${next}). Propose-le, ou prends un message avec captureLead.` : ' Prends un message avec captureLead.');
    }
    const msgEn = window.closure.message ? ` Manager's message to pass on: "${window.closure.message}".` : '';
    return `EXCEPTIONALLY CLOSED on ${day} (until ${window.closure.until} inclusive).${msgEn}`
      + (nextDay ? ` Next open day: ${nextDay} (${next}). Offer it, or take a message with captureLead.` : ' Take a message with captureLead.');
  }
  if (profile.language === 'fr') {
    return `FERME le ${day}: l'entreprise n'ouvre pas ce jour-la.`
      + (nextDay ? ` Prochain jour ouvert: ${nextDay} (${next}). Propose-le, ou demande un autre jour.` : ' Demande un autre jour.');
  }
  return `CLOSED on ${day}: the business does not open that day.`
    + (nextDay ? ` Next open day: ${nextDay} (${next}). Offer it, or ask for another day.` : ' Ask for another day.');
}

/** Une heure hors de la fenetre d'ouverture du jour ne se reserve pas. */
function outsideHoursReply(profile: ClientVoiceProfile, ymd: string, minutes: number): string | null {
  const window = dayWindow(profile.weekHours, ymd, profile.timezone, profile.closures);
  if (!window.open) return null;
  const from = minutesOf(window.from) ?? 0;
  const to = minutesOf(window.to) ?? 24 * 60;
  if (minutes >= from && minutes < to) return null;
  const day = spokenDateAloud(parseDate(ymd)!, profile.language, profile.timezone);
  return profile.language === 'fr'
    ? `HORS HORAIRES: le ${day}, l'entreprise est ouverte de ${window.from} a ${window.to}. Propose un horaire dans cette plage.`
    : `OUTSIDE OPENING HOURS: on ${day} the business is open from ${window.from} to ${window.to}. Offer a time within that window.`;
}

/**
 * Ce que l'agent doit FAIRE quand le numéro dicté ne tient pas debout.
 *
 * Formulé comme un geste et pas comme un diagnostic: « relis chiffre par
 * chiffre et redemande » se joue, « numéro invalide » se commente. La
 * relecture est aussi la seule chose qui lève une ambiguïté que la machine ne
 * voit pas (un mobile belge et un fixe français peuvent avoir la même suite).
 */
function retryPhone(lang: string, heard: string): string {
  /* Les chiffres ENTENDUS sont rendus à l'agent en toutes lettres, et c'est le
     cœur du geste: relire un numéro faux est précisément ce qui permet à
     l'appelant de repérer LEQUEL de ses chiffres a été mal compris. Lui
     demander de tout redicter à l'aveugle recommence la même erreur.
     En toutes lettres, parce qu'une suite de chiffres bruts envoyée au
     synthétiseur se prononce d'une façon qu'on ne contrôle pas (BEL-12). */
  const spelled = heard ? phoneWords(heard) : '';
  const readBack = {
    fr: spelled ? ` J'ai entendu: ${spelled}.` : '',
    en: spelled ? ` What I heard: ${spelled}.` : '',
    nl: spelled ? ` Wat ik hoorde: ${spelled}.` : '',
  };

  const base: Record<string, string> = {
    fr: 'NUMÉRO NON RECONNU. Le reste de la fiche est noté.' + readBack.fr
      + ' Relis-le à l\'appelant chiffre par chiffre, demande-lui de corriger, '
      + 'puis rappelle captureLead avec le numéro corrigé.',
    en: 'PHONE NOT RECOGNISED. The rest of the lead is saved.' + readBack.en
      + ' Read it back digit by digit, ask the caller to correct it, '
      + 'then call captureLead again with the corrected number.',
    nl: 'NUMMER NIET HERKEND. De rest van de fiche is genoteerd.' + readBack.nl
      + ' Lees het cijfer voor cijfer terug, vraag de beller om te corrigeren, '
      + 'en roep captureLead opnieuw aan met het juiste nummer.',
  };
  return base[lang] ?? base.en;
}

/**
 * Ce que l'agent doit faire quand le numéro dicté est VALIDE: le relire.
 *
 * La validation dit qu'une suite de chiffres forme un numéro, elle ne dit pas
 * que c'est CELUI de l'appelant. Un chiffre mal transcrit au milieu d'un mobile
 * belge donne un autre mobile belge, tout aussi valide: rien ne le signale, la
 * fiche part au CRM, le SMS de rappel porte le mauvais numéro, et le lead est
 * perdu sans que personne ne voie jamais pourquoi. C'est le mode d'échec le
 * plus cher, parce qu'il est silencieux des deux côtés.
 *
 * La relecture chiffre par chiffre est le seul contrôle disponible, et elle est
 * gratuite: l'appelant est en ligne, il vient de le dire. En toutes lettres et
 * par groupes nationaux, pour les mêmes raisons que sur le chemin d'échec — une
 * suite de chiffres bruts se prononce d'une façon qu'on ne contrôle pas.
 *
 * Demandé une seule fois par numéro (`needsPhoneReadBack`): l'agent rappelle
 * `captureLead` avec le numéro confirmé, et redemander la relecture à ce
 * moment-là les ferait tourner en boucle tous les deux.
 */
function readBackPhone(lang: string, national: string): string {
  const spelled = phoneWords(national);
  const base: Record<string, string> = {
    fr: `NUMÉRO NOTÉ: ${spelled}. Relis-le à l'appelant chiffre par chiffre pour confirmer, `
      + 'puis continue. S\'il te corrige, rappelle captureLead avec le numéro corrigé.',
    en: `NUMBER SAVED: ${spelled}. Read it back to the caller digit by digit to confirm, `
      + 'then carry on. If they correct you, call captureLead again with the corrected number.',
    nl: `NUMMER GENOTEERD: ${spelled}. Lees het cijfer voor cijfer terug ter bevestiging, `
      + 'en ga dan verder. Verbetert de beller je, roep captureLead dan opnieuw aan.',
  };
  return base[lang] ?? base.en;
}

/**
 * Le NOM se relit, comme le numéro.
 *
 * « Polle » entendu « Paul », « Mathieu » entendu « Matthieu », sur un appel
 * réel (12/09/2026): un transcripteur n'a aucune chance sur un nom propre
 * qu'il ne connaît pas, et le rendez-vous a été pris au mauvais nom. La
 * relecture est demandée UNE fois par nom et par appel; si l'appelant corrige,
 * on lui demande d'épeler le nom de famille, et un nom épelé est recollé par
 * `normaliseSpelledName`.
 */
function readBackName(lang: string, name: string): string {
  /* L'AGENT épelle le nom de famille lui-même: « Polle » relu se confond
     encore avec « Paul », les lettres non (retour du 12/09/2026). */
  const spelled = spellOut(familyName(name));
  const base: Record<string, string> = {
    fr: `NOM NOTÉ: « ${name} ». Répète-le à l'appelant, puis ÉPELLE toi-même le nom de famille lettre par lettre: ${spelled}. `
      + "Demande si c'est exact. S'il corrige une lettre, rappelle l'outil avec le nom exact.",
    en: `NAME SAVED: "${name}". Repeat it to the caller, then SPELL the family name yourself letter by letter: ${spelled}. `
      + 'Ask if that is right. If they correct a letter, call the tool again with the exact name.',
    nl: `NAAM GENOTEERD: « ${name} ». Herhaal hem voor de beller en SPEL de familienaam zelf letter voor letter: ${spelled}. `
      + 'Vraag of dat klopt. Verbetert de beller een letter, roep de tool opnieuw aan met de exacte naam.',
  };
  return base[lang] ?? base.en;
}

/**
 * Un appelant INCONNU épelle son nom de famille, à la première présentation.
 *
 * Demande du 13/09/2026: « le prénom ça va, mais le nom de famille il faudra
 * demander au client d'épeler, et une fois l'orthographe validée on garde
 * celle-là pour le lead et à chaque rappel ». Rien n'est enregistré avant:
 * un nom entendu qui entre dans la mémoire d'appelant y reste, et l'agent le
 * redit à l'appel suivant (« Jean Lucas » pour « Jean-Luc »).
 */
function askCallerToSpell(lang: string, name: string): string {
  const base: Record<string, string> = {
    fr: `NOM ENTENDU: « ${name} », correspondant INCONNU, et il peut être FAUX: c'est justement pourquoi on fait épeler. `
      + "Demande-lui d'ÉPELER son nom de famille lettre par lettre (le prénom suffit tel quel), laisse-le finir sans l'interrompre ni dire « merci » entre les lettres. "
      + "CE QU'IL ÉPELLE FAIT FOI, même plus court ou tout autre: n'exige JAMAIS un nombre de lettres et ne conteste pas la longueur, « Bar » et « Ng » sont de vrais noms. "
      + "Rappelle l'outil avec le prénom et le nom TEL QU'ÉPELÉ, jamais celui ci-dessus. Un nom ne contient jamais de chiffre: « O » est la lettre O.",
    en: `NAME HEARD: "${name}", UNKNOWN caller, and it may be WRONG: that is precisely why you ask them to spell. `
      + 'Ask them to SPELL their family name letter by letter (the first name is fine as is), let them finish without interrupting. '
      + 'WHAT THEY SPELL PREVAILS, even if shorter or entirely different: NEVER demand a number of letters and do not argue about length, "Bar" and "Ng" are real names. '
      + 'Call the tool again with the first name and the family name EXACTLY AS SPELLED, never the one above. A name never contains a digit: "O" is the letter O.',
    nl: `NAAM GEHOORD: « ${name} », ONBEKENDE beller, en hij kan FOUT zijn: daarom laat je juist spellen. `
      + 'Vraag om de familienaam letter voor letter te SPELLEN (de voornaam volstaat zo) en laat de beller uitspreken zonder te onderbreken. '
      + 'WAT HIJ SPELT IS BEPALEND, ook als het korter of heel anders is: eis NOOIT een aantal letters en betwist de lengte niet, « Bar » en « Ng » zijn echte namen. '
      + 'Roep de tool opnieuw aan met de voornaam en de familienaam ZOALS GESPELD, nooit die hierboven. Een naam bevat nooit een cijfer: « O » is de letter O.',
  };
  return base[lang] ?? base.en;
}

/**
 * LES HEURES D'UNE PHRASE, TELLES QU'ELLES SE DISENT (21/09/2026).
 *
 * Appel réel: le résultat de `lookupBooking` porte l'heure STOCKÉE, « 09:00 »,
 * et le modèle l'a prononcée « à 9 », sans « heures ». C'est 6sexagesies une
 * fois de plus: ce que le modèle doit DIRE, il le lit dans un résultat
 * d'outil, il ne le reformate pas de façon fiable. Lui écrire « neuf heures »
 * ne lui laisse rien à reformater.
 *
 * SEULEMENT dans les phrases qu'on lui ordonne de PRONONCER. La liste des
 * réservations garde `HH:MM`, parce que c'est elle qu'il recopie en argument
 * (`currentDate`, `time`) et qu'une heure en toutes lettres y deviendrait un
 * argument illisible. Même partage que `spokenDate`, pour raisonner, et
 * `spokenDateAloud`, pour dire.
 *
 * Le néerlandais et l'anglais ressortent inchangés: `timeWords` écrit du
 * français, et rendre une heure française dans une phrase néerlandaise serait
 * exactement ce qui fait déraper la langue du modèle. Les heures tiennent dans
 * 0-23 et les minutes sous 60, donc la variante belge ne change rien ici:
 * septante et nonante ne peuvent pas apparaître.
 */
function hoursAloud(text: string, lang: string): string {
  return lang === 'fr' ? timeWords(text) : text;
}

/**
 * Il manque quelque chose pour réserver: rien n'est pris, et le modèle doit
 * le savoir. Le nom est le cas courant (l'appelant a dit oui à une heure,
 * jamais qui il est): l'agent demande prénom et nom de famille, un inconnu
 * épelle, puis rappelle l'outil. « Je vous réserve ça » ne se dit qu'après
 * un retour RESERVE.
 */
function missingBookingInfo(lang: string, missing: { name: NameProblem; date: boolean; time: boolean }, given = ''): string {
  /* Le nom, selon ce qui cloche: absent, bidon (« client », posé par le modèle
     pour remplir le champ, appel réel du 15/09/2026), ou prénom seul. */
  const nameFr = missing.name === 'placeholder' ? `un vrai nom (« ${given} » n'est pas un nom, ne l'invente pas)`
    : missing.name === 'firstOnly' ? `le NOM DE FAMILLE (tu n'as que « ${given} »)`
    : missing.name ? 'le prénom et le NOM DE FAMILLE' : '';
  const nameEn = missing.name === 'placeholder' ? `a real name ("${given}" is not a name, do not make one up)`
    : missing.name === 'firstOnly' ? `the FAMILY NAME (you only have "${given}")`
    : missing.name ? 'the first name and FAMILY NAME' : '';
  const nameNl = missing.name === 'placeholder' ? `een echte naam (« ${given} » is geen naam, verzin er geen)`
    : missing.name === 'firstOnly' ? `de FAMILIENAAM (je hebt alleen « ${given} »)`
    : missing.name ? 'de voornaam en de FAMILIENAAM' : '';
  const fr = [nameFr, missing.date && 'la date', missing.time && "l'heure exacte"].filter(Boolean).join(', ');
  const en = [nameEn, missing.date && 'the date', missing.time && 'the exact time'].filter(Boolean).join(', ');
  const nl = [nameNl, missing.date && 'de datum', missing.time && 'het exacte uur'].filter(Boolean).join(', ');
  const askFr = missing.name === 'firstOnly' ? "Demande à l'appelant son nom de famille (un inconnu l'épelle), "
    : missing.name ? "Demande à l'appelant son prénom et son nom de famille (un inconnu l'épelle), " : 'Demande ce qui manque, ';
  const askEn = missing.name === 'firstOnly' ? 'Ask the caller for their family name (an unknown caller spells it), '
    : missing.name ? 'Ask the caller for their first name and family name (an unknown caller spells it), ' : 'Ask for what is missing, ';
  const askNl = missing.name === 'firstOnly' ? 'Vraag de beller om de familienaam (een onbekende beller spelt die), '
    : missing.name ? 'Vraag de beller om voornaam en familienaam (een onbekende beller spelt die), ' : 'Vraag wat ontbreekt, ';
  const base: Record<string, string> = {
    fr: `RIEN N'EST RESERVE: il manque ${fr}. ` + askFr
      + "puis rappelle bookAppointment avec le nom, la date et l'heure. Ne dis pas « je vous réserve » ni « c'est noté » avant un retour RESERVE, et ne raccroche pas.",
    en: `NOTHING IS BOOKED: missing ${en}. ` + askEn
      + 'then call bookAppointment again with the name, the date and the time. Do not say it is booked before a BOOKED result, and do not hang up.',
    nl: `NIETS IS GEBOEKT: ontbreekt ${nl}. ` + askNl
      + 'en roep bookAppointment daarna opnieuw aan met naam, datum en uur. Zeg niet dat het geboekt is voor een GEBOEKT-resultaat, en hang niet op.',
  };
  return base[lang] ?? base.en;
}

/**
 * Posé devant toute relecture ou épellation demandée par bookAppointment:
 * le modèle a lu « demande-lui d'épeler » et a quand même annoncé la
 * réservation avant de raccrocher (appel réel, 15/09/2026). Le résultat
 * commence donc par l'état, avant la consigne.
 */
function notBookedYet(lang: string): string {
  const base: Record<string, string> = {
    fr: "RIEN N'EST ENCORE RESERVE, ne l'annonce pas et ne raccroche pas. ",
    en: 'NOTHING IS BOOKED YET, do not announce it and do not hang up. ',
    nl: 'ER IS NOG NIETS GEBOEKT, kondig het niet aan en hang niet op. ',
  };
  return base[lang] ?? base.en;
}

/** Avant de RÉSERVER: le nom va dans l'agenda du commerçant, il doit être juste. */
function confirmNameBeforeBooking(lang: string, name: string): string {
  const spelled = spellOut(familyName(name));
  const base: Record<string, string> = {
    fr: `NOM À CONFIRMER AVANT DE RÉSERVER: « ${name} ». Répète-le EXACTEMENT ainsi, sans recoller les mots, puis épelle le nom de famille en redisant ces lettres telles quelles: ${spelled}. `
      + 'Recopie-les sans en changer aucune et sans les coller: un nom ne contient JAMAIS de chiffre, écris O et pas zéro. '
      + "S'il confirme, rappelle bookAppointment avec ce nom. S'il corrige, demande-lui d'épeler le nom, laisse-le finir sans l'interrompre ni dire « merci » entre les lettres, puis rappelle bookAppointment avec le nom exact, sans le refaire confirmer.",
    en: `CONFIRM THE NAME BEFORE BOOKING: "${name}". Repeat it EXACTLY as written, without merging the words, then spell the family name back using these letters as they are: ${spelled}. `
      + 'Copy them without changing or joining any: a name never contains a digit, write O and not zero. '
      + 'If they confirm, call bookAppointment again with this name. If they correct you, ask them to spell it, then call bookAppointment with the exact name.',
    nl: `NAAM BEVESTIGEN VOOR HET BOEKEN: « ${name} ». Herhaal hem PRECIES zo, zonder de woorden aan elkaar te plakken, en spel de familienaam met deze letters zoals ze staan: ${spelled}. `
      + 'Neem ze letterlijk over zonder er een te wijzigen of samen te voegen: een naam bevat NOOIT een cijfer, schrijf O en geen nul. '
      + 'Bevestigt de beller, roep bookAppointment opnieuw aan met deze naam. Verbetert hij je, vraag om te spellen en roep bookAppointment aan met de exacte naam.',
  };
  return base[lang] ?? base.en;
}

/**
 * Le repli clavier, au DEUXIÈME échec (BEL-4).
 *
 * Redemander une troisième dictée après deux échecs, c'est refaire ce qui
 * vient de rater deux fois: si le transcripteur n'entend pas ce numéro, il ne
 * l'entendra pas mieux au troisième essai — accent, ligne bruyante, chiffres
 * collés, la cause ne bouge pas. Les touches, elles, ne passent pas par la
 * reconnaissance vocale du tout: c'est le seul canal du téléphone qui ne se
 * trompe jamais, et c'est ce qui sauve l'appel au lieu de le faire abandonner.
 *
 * La phrase dit à l'appelant de terminer par dièse, et c'est utile aux deux
 * bouts: lui sait quand il a fini, et la saisie part sans attendre le délai.
 */
function keypadFallback(lang: string, heard: string): string {
  const spelled = heard ? phoneWords(heard) : '';
  const readBack = {
    fr: spelled ? ` J'ai entendu: ${spelled}.` : '',
    en: spelled ? ` What I heard: ${spelled}.` : '',
    nl: spelled ? ` Wat ik hoorde: ${spelled}.` : '',
  };
  const base: Record<string, string> = {
    fr: 'DEUXIÈME ÉCHEC SUR LE NUMÉRO. Le reste de la fiche est noté.' + readBack.fr
      + ' Ne le fais PAS redicter une troisième fois. Excuse-toi brièvement de la ligne, '
      + 'et demande-lui de composer son numéro sur le clavier du téléphone, puis dièse. '
      + 'Les chiffres tapés te reviendront comme un message: rappelle alors captureLead avec eux.',
    en: 'SECOND FAILURE ON THE PHONE NUMBER. The rest of the lead is saved.' + readBack.en
      + ' Do NOT ask them to say it a third time. Apologise briefly for the line, '
      + 'and ask them to key the number in on their phone keypad, then hash. '
      + 'The typed digits come back to you as a message: call captureLead again with them.',
    nl: 'TWEEDE MISLUKKING OP HET NUMMER. De rest van de fiche is genoteerd.' + readBack.nl
      + ' Vraag het GEEN derde keer. Verontschuldig je kort voor de lijn, '
      + 'en vraag om het nummer op het toetsenbord in te tikken, gevolgd door hekje. '
      + 'De ingetikte cijfers komen als bericht terug: roep captureLead dan opnieuw aan.',
  };
  return base[lang] ?? base.en;
}

/** "14:30" → 870 minutes. Returns null on anything that is not a 24h clock. */
function parseTimeToMinutes(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

const PART_OF_DAY_WINDOWS: Record<string, [number, number]> = {
  morning: [0, 12 * 60],
  afternoon: [12 * 60, 17 * 60],
  evening: [17 * 60, 24 * 60],
  any: [0, 24 * 60],
};

const PART_OF_DAY_LABELS: Record<string, { fr: string; en: string }> = {
  morning: { fr: 'le MATIN', en: 'the MORNING' },
  afternoon: { fr: "l'APRES-MIDI", en: 'the AFTERNOON' },
  evening: { fr: 'la SOIREE', en: 'the EVENING' },
};

/**
 * Ce que le résultat doit dire quand la liste a été FILTRÉE sur une plage.
 *
 * Appel réel du 16/09/2026, cabinet ouvert 9 h-18 h le vendredi. L'appelant
 * veut « plus tôt », le modèle appelle l'outil avec `partOfDay: 'morning'`, et
 * le résultat rend les créneaux du matin en disant « Ce sont TOUS les creneaux
 * libres de la plage ». Le modèle a lu la fin de la liste comme la fin de la
 * journée, a répondu « on est fermé l'après-midi », et l'a CONFIRMÉ quand
 * l'appelant l'a répété. Une fermeture inventée est pire qu'un créneau manqué:
 * c'est un fait sur l'entreprise, faux, dit à un client qui voulait venir.
 *
 * C'est 6untrigesies (« le plus tard, c'est 11 heures ») d'un cran plus haut:
 * le correctif d'alors a ajouté la fenêtre d'ouverture au résultat, mais
 * jamais le nom du FILTRE. Un résultat tronqué doit dire qu'il est tronqué,
 * et par quoi.
 */
/**
 * LE JOUR DE LA SEMAINE FAIT FOI, ET IL FAUT LE DIRE (17/09/2026).
 *
 * « J'avais demandé lundi prochain, et il a dit lundi 22 septembre. Sauf que
 * le 22 septembre, c'est un mardi, il n'a pas vérifié. »
 *
 * Le résultat de l'outil disait pourtant « LIBRE le mardi 22 septembre »: le
 * jour y est depuis 6novovicies. Ce qui manquait n'est pas le FAIT, c'est la
 * consigne de s'y tenir. Le modèle a gardé sa propre résolution (« lundi
 * prochain ») et l'a collée devant la date du résultat, exactement comme il
 * annonçait une fermeture par-dessus une fenêtre d'ouverture qui la
 * contredisait (6duoquinquagesies). Ajouter un fait ne suffit pas quand le
 * modèle a déjà une phrase à lui; il faut lui dire laquelle des deux gagne.
 *
 * Vit dans le RÉSULTAT D'OUTIL, donc zéro caractère au prompt rejoué.
 */
function weekdayNote(day: string, lang: string): string {
  /* « mardi 22 septembre 2026 » → « mardi ». `spokenDate` met toujours le jour
     de semaine en tête, dans les trois langues. */
  const weekday = day.split(' ')[0];
  if (lang === 'fr') {
    return ` Ce jour est un ${weekday.toUpperCase()}, et c'est cette date qui fait foi: si l'appelant a nomme un AUTRE jour de la semaine, dis-lui que c'est un ${weekday} et demande lequel il veut. N'annonce jamais un jour de semaine different de celui-ci.`;
  }
  if (lang === 'nl') {
    return ` Die dag is een ${weekday.toUpperCase()}: noemde de beller een ANDERE weekdag, zeg het hem en vraag welke hij wil. Noem nooit een andere weekdag dan deze.`;
  }
  return ` That day is a ${weekday.toUpperCase()}, and this date is authoritative: if the caller named a DIFFERENT weekday, tell them and ask which one they want. Never announce a weekday other than this one.`;
}

/**
 * L'heure demandée, ramenée à la forme des créneaux (« 13:00 »).
 *
 * TOLÉRANTE À DESSEIN, et ce n'est pas du confort. `parseTimeToMinutes` exige
 * `HH:MM` strict, ce qui est juste pour l'heure qu'on ÉCRIT en base; ici on lit
 * ce qu'un modèle a tapé d'après une phrase parlée, et il écrit « 13h »,
 * « 13 » ou « 13h00 » aussi souvent que « 13:00 ». Une heure qu'on ne sait pas
 * lire retombe en silence sur la liste entière, c'est-à-dire exactement le
 * défaut que cet argument existe pour fermer.
 */
function slotForm(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const m = raw.trim().toLowerCase().replace(/\s+/g, '').match(/^(\d{1,2})(?:[:h](\d{2}))?h?$/);
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = m[2] === undefined ? 0 : Number(m[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Les deux créneaux libres les plus proches de l'heure demandée, rendus dans
 * l'ordre de la journée: « le plus proche » se calcule sur l'écart, mais se DIT
 * dans l'ordre, sinon « 14:00 et 12:00 » sort de la bouche de l'agent.
 */
function nearestSlots(free: string[], wantedMinutes: number, howMany = 2): string[] {
  return [...free]
    .sort((a, b) => {
      const da = Math.abs((parseTimeToMinutes(a) ?? 0) - wantedMinutes);
      const db = Math.abs((parseTimeToMinutes(b) ?? 0) - wantedMinutes);
      return da - db;
    })
    .slice(0, howMany)
    .sort((a, b) => (parseTimeToMinutes(a) ?? 0) - (parseTimeToMinutes(b) ?? 0));
}

/**
 * CE QUE LES CRENEAUX NE DISENT PAS (20/09/2026).
 *
 * Appel reel du 16/09: « nos rendez-vous se prennent a l'heure pile, pas a la
 * demi-heure ». Personne n'a jamais ecrit cette regle. C'est la GRANULARITE de
 * nos creneaux, une commodite de calcul, que le modele a lue comme une
 * POLITIQUE de l'entreprise et annoncee a un client.
 *
 * Meme famille que la fermeture inventee de 6duoquinquagesies, et meme
 * correctif: le modele comble un vide avec une regle plausible, donc il faut
 * lui dire ce que la liste NE prouve PAS. Un fait faux sur l'entreprise, dit a
 * quelqu'un qui voulait venir, coute plus cher qu'un creneau manque, parce que
 * l'appelant repart en le croyant et le repete.
 *
 * Dans le RESULTAT D'OUTIL, donc zero caractere au prompt rejoue a chaque tour.
 */
export function policyNote(lang: string): string {
  return lang === 'fr'
    ? ' Ces heures sont les creneaux LIBRES, pas une regle de la maison:'
      + " n'annonce aucune politique de reservation (heure pile, duree, delai,"
      + " nombre de personnes) que les horaires ne disent pas."
    : ' These times are the FREE slots, not a house rule: announce no booking'
      + ' policy (on the hour, duration, notice, party size) that the opening'
      + ' hours do not state.';
}

function windowNote(partOfDay: unknown, lang: string, open: string): string {
  const key = String(partOfDay || 'any');
  const label = PART_OF_DAY_LABELS[key];
  if (lang === 'fr') {
    const jamais = ` N'annonce JAMAIS une fermeture que les horaires ne disent pas: ce jour est ouvert ${open}.`;
    if (!label) return ` Ce sont TOUS les creneaux libres de la journee.${jamais}`;
    return ` Liste filtree sur ${label.fr} UNIQUEMENT: le reste de la journee n'a pas ete regarde.`
      + ` Si l'appelant veut une autre plage, rappelle checkAvailability avec partOfDay=any.${jamais}`;
  }
  const never = ` NEVER announce a closing the opening hours do not state: this day is open ${open}.`;
  if (!label) return ` These are ALL the free slots of the day.${never}`;
  return ` List filtered to ${label.en} ONLY: the rest of the day was not checked.`
    + ` If the caller wants another range, call checkAvailability again with partOfDay=any.${never}`;
}

class ToolRuntimeService {
  /**
   * Execute one tool call. `clientId` comes from the webhook path, never from
   * the model's arguments — a prompt-injected transcript must not be able to
   * make the agent read another tenant's calendar.
   */
  async execute(clientId: string, vapiCallId: string | null, call: ToolCallInput): Promise<ToolCallResult> {
    const started = Date.now();

    if (!isKnownTool(call.name)) {
      logger.warn(`[VoiceTools] Unknown tool requested: ${call.name}`);
      return { toolCallId: call.toolCallId, result: 'That action is not available on this line.' };
    }

    const profile = await realtimeContextService.getClientProfile(clientId);
    if (!profile) {
      return { toolCallId: call.toolCallId, result: 'I could not reach the booking system right now.' };
    }

    try {
      let result: string;
      switch (call.name) {
        case 'checkAvailability':
          result = await this.checkAvailability(profile, call.args);
          break;
        case 'bookAppointment':
          result = await this.bookAppointment(profile, vapiCallId, call.args);
          break;
        case 'lookupBooking':
          result = await this.lookupBooking(profile, vapiCallId, call.args);
          break;
        case 'rescheduleBooking':
          result = await this.rescheduleBooking(profile, vapiCallId, call.args);
          break;
        case 'cancelBooking':
          result = await this.cancelBooking(profile, vapiCallId, call.args);
          break;
        case 'captureLead':
          result = await this.captureLead(profile, vapiCallId, call.args);
          break;
        case 'lookupKnowledge':
          result = await this.lookupKnowledge(profile, call.args);
          break;
        default:
          result = 'That action is not available on this line.';
      }

      const elapsed = Date.now() - started;
      callSessionStore.recordToolCall(vapiCallId, call.name, elapsed);
      voiceTracing.recordTool(vapiCallId, { name: call.name, startedAt: started, endedAt: started + elapsed, ok: true });
      logger.info(`[VoiceTools] ${call.name} for ${profile.businessName} in ${elapsed}ms`);
      return { toolCallId: call.toolCallId, result };
    } catch (error) {
      const message = (error as Error).message;
      logger.error(`[VoiceTools] ${call.name} failed for client ${clientId}: ${message}`);
      callSessionStore.recordToolCall(vapiCallId, `${call.name}:error`, Date.now() - started);
      voiceTracing.recordTool(vapiCallId, { name: call.name, startedAt: started, endedAt: Date.now(), ok: false });
      return {
        toolCallId: call.toolCallId,
        result: this.degradedMessage(profile, call.name),
      };
    }
  }

  /**
   * What the agent says when a tool fails. Always an actionable fallback — the
   * caller must never be told "an error occurred", they must be offered the
   * next best thing.
   */
  private degradedMessage(profile: ClientVoiceProfile, tool: string): string {
    const fr = profile.language === 'fr';
    /* L'ANNULATION A SON PROPRE REPLI. Le message d'agenda parle de « confirmer
       un creneau », ce qui ne veut rien dire pour quelqu'un qui annule, et
       surtout ne dit pas l'essentiel: RIEN n'a ete annule. Un appelant qui
       raccroche en croyant son rendez-vous annule ne rappellera pas, et le
       commerce l'attendra. */
    if (tool === 'cancelBooking') {
      return fr
        ? "RIEN N'EST ANNULE: l'annulation n'a pas pu etre enregistree. Dis-le clairement, ne dis pas que c'est annule, "
          + 'propose de noter ses coordonnees pour que quelqu\'un s\'en occupe, puis appelle captureLead.'
        : 'NOTHING IS CANCELLED: the cancellation could not be recorded. Say so plainly, do not say it is cancelled, '
          + 'offer to take their details so someone handles it, then call captureLead.';
    }
    if (tool === 'checkAvailability' || tool === 'bookAppointment' || tool === 'rescheduleBooking') {
      return fr
        ? 'AGENDA INDISPONIBLE: dis au correspondant que tu ne peux pas confirmer le creneau maintenant, propose de noter ses coordonnees pour un rappel rapide, puis appelle captureLead.'
        : 'CALENDAR UNAVAILABLE: tell the caller you cannot confirm a slot right now, offer to take their details for a quick call back, then call captureLead.';
    }
    return fr
      ? 'ACTION ECHOUEE: continue la conversation normalement sans mentionner de probleme technique.'
      : 'ACTION FAILED: continue the conversation normally without mentioning a technical problem.';
  }

  // ── checkAvailability ───────────────────────────────────────────────────

  private async checkAvailability(profile: ClientVoiceProfile, args: Record<string, any>): Promise<string> {
    const date = parseDate(args.date);
    if (!date) {
      return profile.language === 'fr'
        ? 'DATE INVALIDE: demande au correspondant de preciser le jour souhaite.'
        : 'INVALID DATE: ask the caller which day they would like.';
    }
    const past = pastDateReply(profile, args.date);
    if (past) return past;
    /* Pas de garde « date lointaine » ici: `checkAvailability` ne fait que
       LIRE, et regarder un jour dans six mois ne coûte rien. La confirmation
       est due au moment d'ÉCRIRE, sur les deux outils qui posent la ligne. */
    const closed = closedDayReply(profile, args.date);
    if (closed) return closed;

    // Single read path, shared with the speculator: a day already pre-loaded
    // from the transcript is served from cache and costs nothing here.
    const slots = await withTimeout(
      availabilitySpeculator.freeSlots(profile.clientId, date),
      EXTERNAL_TIMEOUT_MS,
      'freeBusy',
    );

    const [windowStart, windowEnd] = PART_OF_DAY_WINDOWS[String(args.partOfDay || 'any')] ?? PART_OF_DAY_WINDOWS.any;
    const filtered = slots.filter(slot => {
      const minutes = parseTimeToMinutes(slot);
      return minutes !== null && minutes >= windowStart && minutes < windowEnd;
    });

    // Also exclude slots already promised on another live call today: two
    // simultaneous callers must not both be offered 14:00.
    const held = callSessionStore.heldSlots(profile.clientId, date);
    const free = filtered.filter(slot => !held.includes(slot));

    /* La fenêtre d'ouverture du jour, DITE avec les créneaux: sans elle,
       une liste coupée à trois faisait dire « le plus tard, c'est 11 heures »
       à un cabinet ouvert jusqu'à 18 h (appel réel, 13/09/2026). Le modèle
       lisait la fin de la liste comme la fin de la journée. La liste est
       désormais ENTIÈRE, et c'est la parole qui se limite à un créneau à la
       fois, pas la connaissance. */
    const window = dayWindow(profile.weekHours, String(args.date).trim(), profile.timezone, profile.closures);
    const hours = window.open ? `${window.from}-${window.to}` : '';
    const day = spokenDateAloud(date, profile.language, profile.timezone);

    const note = windowNote(args.partOfDay, profile.language, hours || '?')
      + weekdayNote(day, profile.language)
      + policyNote(profile.language);

    if (free.length === 0) {
      const fallback = slots.filter(s => !held.includes(s));
      if (fallback.length === 0) {
        /* « Tout est pris » n'est pas « c'est fermé », et le résultat le dit:
           sans cette ligne le modèle transforme un agenda plein en fermeture. */
        return profile.language === 'fr'
          ? `AUCUN CRENEAU le ${day} (${args.date}, ouvert ${hours}): tout est pris, l'entreprise est OUVERTE ce jour-la. Propose un autre jour.${weekdayNote(day, profile.language)}`
          : `NO SLOTS on ${day} (${args.date}, open ${hours}): fully booked, the business IS open that day. Offer another day.${weekdayNote(day, profile.language)}`;
      }
      return profile.language === 'fr'
        ? `RIEN sur la plage demandee le ${day} (${args.date}, ouvert ${hours}), mais libre a: ${fallback.join(', ')}. Propose ces horaires, un par un.${note}`
        : `NOTHING in the requested window on ${day} (${args.date}, open ${hours}), but free at: ${fallback.join(', ')}. Offer these instead, one at a time.${note}`;
    }

    /* L'HEURE DEMANDÉE EST RENDUE AVANT LA LISTE, et elle est la seule chose à
       dire quand elle est libre. Appel réel du 18/09/2026: neuf créneaux lus à
       voix haute (« 09, 10 heures, 11 heures... 17 heures »), l'appelant répond
       « 13 heures », et l'agent propose « 14 heures » — l'heure de son
       rendez-vous existant — trois fois, malgré deux corrections.
       « Propose-les un par un » était déjà écrit ici et n'a pas été suivi: une
       consigne noyée dans un résultat ne gagne pas contre une liste que le
       modèle a sous les yeux. Ce qu'il faut lui donner, c'est la PHRASE à dire,
       pas la règle à appliquer (6novoquadragesies, weekdayNote). */
    const wanted = slotForm(args.preferredTime);
    const wantedMinutes = wanted === null ? null : parseTimeToMinutes(wanted);
    if (wanted && wantedMinutes !== null) {
      if (free.includes(wanted)) {
        return profile.language === 'fr'
          ? `${wanted} EST LIBRE le ${day} (${args.date}, ouvert ${hours}). C'est l'heure que l'appelant vient de demander: confirme ${wanted}, exactement ce chiffre, et ne propose AUCUNE autre heure.${note} Il te faut son prenom et son nom de famille (s'il ne les a pas deja donnes, un inconnu epelle le nom), puis bookAppointment, ou rescheduleBooking s'il deplace un rendez-vous existant; c'est fait seulement apres le retour de l'outil.`
          : `${wanted} IS FREE on ${day} (${args.date}, open ${hours}). That is the time the caller just asked for: confirm ${wanted}, that exact figure, and offer NO other time.${note} You need their first name and family name (unless already given; an unknown caller spells it), then bookAppointment, or rescheduleBooking if they are moving an existing appointment; it is done only after the tool returns.`;
      }
      const near = nearestSlots(free, wantedMinutes);
      return profile.language === 'fr'
        ? `${wanted} N'EST PAS LIBRE le ${day} (${args.date}, ouvert ${hours}). Dis-lui que ${wanted} est deja pris, puis propose ${near[0]} — une seule heure, pas la liste.${near[1] ? ` S'il refuse: ${near[1]}.` : ''}${note}`
        : `${wanted} IS NOT FREE on ${day} (${args.date}, open ${hours}). Tell them ${wanted} is taken, then offer ${near[0]} — one time only, not the list.${near[1] ? ` If they decline: ${near[1]}.` : ''}${note}`;
    }

    /* Le jour de la semaine est DIT avec la date: « lundi 17 juin » annoncé
       pour un jour qui n'était pas un lundi (appel réel, 12/09/2026). Le
       modèle ne calcule pas les jours, il les lit. */
    /* La suite est dite ICI, au moment où le modèle la lit: réserver demande
       prénom et nom de famille. Sans cette ligne, « oui je confirme » menait
       droit à « je vous réserve ça » sans nom, donc sans réservation
       (appel réel, 15/09/2026). */
    return profile.language === 'fr'
      ? `LIBRE le ${day} (${args.date}, ouvert ${hours}) a: ${free.join(', ')}.${note} NE LIS PAS CETTE LISTE A VOIX HAUTE: propose ${free[0]} d'abord, et une autre heure seulement s'il refuse. Quand l'appelant accepte ou nomme une heure: prenom et nom de famille (s'il ne les a pas deja donnes, un inconnu epelle le nom), puis bookAppointment; c'est reserve seulement apres son retour RESERVE.`
      : `FREE on ${day} (${args.date}, open ${hours}) at: ${free.join(', ')}.${note} DO NOT READ THIS LIST OUT LOUD: offer ${free[0]} first, and another time only if they decline. Once the caller accepts or names a time: first name and family name (unless already given; an unknown caller spells it), then bookAppointment; it is booked only after its BOOKED result.`;
  }

  // ── bookAppointment ─────────────────────────────────────────────────────

  private async bookAppointment(
    profile: ClientVoiceProfile,
    vapiCallId: string | null,
    args: Record<string, any>,
  ): Promise<string> {
    const date = parseDate(args.date);
    const minutes = parseTimeToMinutes(args.time);
    const customerName = typeof args.customerName === 'string' ? normaliseSpelledName(args.customerName) : '';

    /* RIEN n'est réservé tant qu'il manque quelque chose, et le résultat le
       DIT, en nommant ce qui manque. Appel réel du 15/09/2026, appelant
       inconnu: créneau proposé, « oui je confirme », « parfait, je vous
       réserve ça », au revoir. Aucun nom demandé, aucune réservation, aucun
       SMS. L'ancien « INFOS MANQUANTES » ne disait ni que rien n'était pris,
       ni quoi faire: le modèle a annoncé une réservation qui n'existait pas. */
    /* Les noms de CE client sont interdits: l'agent se presente a chaque appel,
       donc son prenom est le seul nom propre d'un transcript ou l'appelant n'a
       rien dit (19/09/2026, trois rendez-vous au nom de l'agent). */
    const nameIssue = nameProblem(customerName, [profile.agentName, profile.businessName]);
    if (!date || minutes === null || nameIssue) {
      return missingBookingInfo(profile.language, { name: nameIssue, date: !date, time: minutes === null }, customerName);
    }
    const past = pastDateReply(profile, args.date);
    if (past) return past;
    const far = farDateReply(profile, vapiCallId, args.date);
    if (far) return far;
    const closed = closedDayReply(profile, args.date);
    if (closed) return closed;
    const outside = outsideHoursReply(profile, String(args.date).trim(), minutes);
    if (outside) return outside;

    /* Un appelant inconnu ÉPELLE d'abord son nom de famille (13/09). */
    if (await this.needsCallerSpelling(profile, vapiCallId)) {
      return notBookedYet(profile.language) + askCallerToSpell(profile.language, customerName);
    }
    /* Le nom est relu AVANT d'écrire dans l'agenda: une réservation au
       mauvais nom se corrige à la main par le commerçant, et il ne le sait
       même pas. Une fois par nom et par appel; un nom déjà relu pendant
       `captureLead` ne l'est pas deux fois. */
    if (callSessionStore.needsNameReadBack(vapiCallId, customerName)) {
      return notBookedYet(profile.language) + confirmNameBeforeBooking(profile.language, customerName);
    }

    const session = callSessionStore.get(vapiCallId);
    const clientCallId = session?.clientCallId ?? null;

    let booking;
    try {
      booking = await prisma.clientBooking.create({
        data: {
          clientId: profile.clientId,
          clientCallId,
          customerName,
          customerPhone: session?.callerNumber ?? null,
          customerEmail: typeof args.customerEmail === 'string' ? args.customerEmail : null,
          bookingDate: date,
          bookingTime: args.time,
          serviceType: typeof args.serviceType === 'string' ? args.serviceType : null,
          partySize: Number.isFinite(args.partySize) ? Number(args.partySize) : null,
          specialRequests: typeof args.specialRequests === 'string' ? args.specialRequests : null,
          status: 'confirmed',
          notes: 'Booked live during the call by the AI receptionist',
        },
      });
    } catch (error) {
      /* P2002 = l'index unique partiel a parlé: quelqu'un d'autre a pris ce
         créneau entre la vérification de disponibilité et cette écriture. Les
         « holds » en mémoire ne couvrent qu'un processus, donc ce cas est réel
         dès qu'il y a deux appels simultanés ou deux instances.
         L'agent doit proposer autre chose, pas annoncer une réservation qui
         n'existe pas. */
      if ((error as { code?: string }).code === 'P2002') {
        logger.info(`[VoiceTools] créneau déjà pris (${profile.clientId}, ${args.date} ${args.time})`);
        return profile.language === 'fr'
          ? "CRENEAU DEJA PRIS: quelqu'un vient de reserver cet horaire. Excuse-toi brievement et propose un autre creneau."
          : 'SLOT TAKEN: someone just booked that time. Apologise briefly and offer another slot.';
      }
      throw error;
    }

    callSessionStore.holdSlot(profile.clientId, date, String(args.time));
    callSessionStore.markBooked(vapiCallId, booking.id);
    void outboundWebhookService.emitBooking(profile.clientId, 'booking.created', booking.id);

    // Calendar write is deliberately NOT awaited: the caller already has their
    // confirmation, and the booking row is the source of truth. A slow Google
    // API must not hold the line open.
    void this.syncBookingToCalendar(profile.clientId, booking.id);

    /* Le SMS de confirmation part PENDANT l'appel, avec le lien d'agenda:
       l'appelant repart avec le rendez-vous dans la poche, et l'agent peut le
       lui dire. Non attendu, comme l'agenda: la ligne ne reste pas ouverte
       sur Twilio. La phrase rendue au modèle dépend de ce qui est possible:
       promettre un SMS sans numéro serait un mensonge de plus. */
    const smsTo = session?.callerNumber ?? null;
    const smsPromised = !!smsTo && (await this.canSendSms(profile.clientId));
    if (smsPromised) {
      void this.sendBookingSms(profile, booking.id, smsTo, customerName, date, String(args.time), args.serviceType);
    }

    const day = spokenDateAloud(date, profile.language, profile.timezone);
    if (profile.language === 'fr') {
      return `RESERVE: ${customerName}, le ${day} a ${hoursAloud(String(args.time), profile.language)}. Confirme a voix haute, en nommant le jour.`
        + (smsPromised ? " Dis-lui qu'un SMS de confirmation avec le lien pour l'agenda part sur son numero." : '')
        + " Demande s'il faut autre chose.";
    }
    return `BOOKED: ${customerName}, ${day} at ${args.time}. Confirm it out loud, naming the day.`
      + (smsPromised ? ' Tell them a confirmation text with a calendar link is on its way to their number.' : '')
      + ' Ask if they need anything else.';
  }

  /**
   * Un SMS ne se promet que s'il peut partir: identifiants, et un expéditeur
   * pour CE client. La réponse est retenue quelques minutes par client: elle
   * était relue en base sur le chemin critique de `bookAppointment`, entre
   * l'écriture de la réservation et la phrase rendue au modèle, alors que
   * l'expéditeur d'un client ne change qu'à l'attribution d'une ligne.
   */
  private readonly smsSenderMemo = new Map<string, { ok: boolean; at: number }>();
  /** Le même relevé, lancé à l'ouverture de l'appel pour ne pas le payer à la réservation. */
  async warmSmsSender(clientId: string): Promise<void> {
    await this.canSendSms(clientId);
  }

  /**
   * FRAPPE LE JETON GOOGLE PENDANT L'ACCUEIL (20/09/2026).
   *
   * Le jeton d'accès vaut une HEURE et il est retenu depuis le 17/09, mais ce
   * cache est VIDE au premier appel servi par un processus: la première
   * lecture d'agenda paie donc encore deux allers-retours au lieu d'un, et
   * c'est `checkAvailability` qui les paie, c'est-à-dire le tour où l'appelant
   * attend une réponse (relevé à 6,5 s après le cache de jeton).
   *
   * Déplacé ici, il est payé pendant que l'accueil se dit, quand l'appelant
   * n'attend rien. Même raison que `warmSmsSender` juste au-dessus, et même
   * contrat: jamais attendu, un échec ne coûte rien puisque l'outil relira.
   */
  async warmCalendarToken(clientId: string): Promise<void> {
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: { googleCalendarRefreshToken: true },
    });
    if (!client?.googleCalendarRefreshToken) return;
    await googleCalendarService.getAccessTokenFromRefresh(client.googleCalendarRefreshToken);
  }
  private async canSendSms(clientId: string): Promise<boolean> {
    if (!smsReadiness().ok) return false;
    const memo = this.smsSenderMemo.get(clientId);
    if (memo && Date.now() - memo.at < SMS_SENDER_MEMO_MS) return memo.ok;
    const { smsService } = await import('../sms.service');
    const ok = !!(await smsService.senderFor(clientId));
    this.smsSenderMemo.set(clientId, { ok, at: Date.now() });
    return ok;
  }

  /** Le SMS de confirmation, avec le lien d'agenda public de la réservation.
   *
   * Public depuis le 28/09/2026 : le pont `voice-core` enregistre ses propres
   * réservations et doit envoyer LE MÊME SMS. Recopier la construction du
   * message de l'autre côté aurait donné deux gabarits, deux liens d'agenda et
   * deux façons de marquer `smsConfirmationSent` — divergents au premier des
   * deux qu'on modifie. Un seul chemin, appelé de deux endroits. */
  async sendBookingSms(
    profile: ClientVoiceProfile,
    bookingId: string,
    to: string,
    customerName: string,
    date: Date,
    time: string,
    serviceType: unknown,
  ): Promise<void> {
    try {
      const { smsService } = await import('../sms.service');
      const sent = await smsService.sendBookingConfirmationSMS({
        customerPhone: to,
        customerName,
        businessName: profile.businessName,
        bookingDate: date.toISOString(),
        bookingTime: time,
        serviceType: typeof serviceType === 'string' ? serviceType : null,
        /* `/agenda`: le gabarit Google Agenda, pour tous (un .ics tapé depuis Messages sur iPhone ouvre un abonnement, pas un rendez-vous). */
        calendarUrl: `${env.API_BASE_URL}/api/public/booking/${bookingId}/agenda`,
        lang: profile.language,
        clientId: profile.clientId,
      });
      if (sent) {
        await prisma.clientBooking.update({ where: { id: bookingId }, data: { smsConfirmationSent: true } });
      }
    } catch (error) {
      logger.warn(`[VoiceTools] SMS de confirmation non envoyé (${bookingId}): ${(error as Error).message}`);
    }
    /* L'acompte, si le commerce en demande un. Un seul par rendez-vous : un
       déplacement repasse ici et ne le redemande pas. */
    void import('../deposit.service')
      .then(({ depositService }) => depositService.request(profile.clientId, bookingId, to, profile.language))
      .catch((error) => logger.warn(`[VoiceTools] acompte non demandé (${bookingId}): ${(error as Error).message}`));
  }

  /**
   * Écrit le rendez-vous au calendrier, et — c'est ce qui manquait — laisse une
   * trace de l'issue.
   *
   * L'échec n'est toujours pas remonté à l'appelant: sa réservation existe, la
   * ligne en base fait foi. Mais il n'est plus perdu non plus. Le compteur de
   * tentatives et l'horodatage de succès sont ce qui permet au job de
   * réconciliation (`bot-loop`) de reprendre les seules lignes qui le méritent.
   */
  async syncBookingToCalendar(clientId: string, bookingId: string): Promise<boolean> {
    try {
      const client = await prisma.client.findUnique({
        where: { id: clientId },
      });
      /* L'agenda ACTIF, quel qu'il soit. Lire `googleCalendarRefreshToken` en
         direct faisait sortir par le chemin « pas de calendrier lié » tout
         client dont l'agenda est Outlook : le rendez-vous se posait en base,
         l'appelant l'entendait confirmer, et il n'apparaissait dans aucun
         agenda à lui. Le repli sur Google est conservé pour les comptes créés
         avant Outlook (voir calendar-provider.service.ts). */
      /* Calendly / Cal.com: la réservation part chez eux, et ils écrivent
         eux-mêmes dans l'agenda du client. */
      const backend = activeBookingBackend(client);
      if (client && backend) {
        await syncBookingToBackend(client, backend, bookingId, booking => backendBookingInput(booking, client));
        await this.markCalendarSynced(bookingId);
        return true;
      }
      const target = resolveCalendar(client);
      if (!target) {
        /* Pas de calendrier lié: il n'y a rien à synchroniser, et ce n'est pas
           un échec. On marque la ligne comme réglée, sinon le job la
           reprendrait indéfiniment. */
        await this.markCalendarSynced(bookingId);
        return true;
      }
      await this.syncBookingToResolvedCalendar(bookingId, target);
      await this.markCalendarSynced(bookingId);
      return true;
    } catch (error) {
      logger.warn(`[VoiceTools] Calendar sync failed for booking ${bookingId}: ${(error as Error).message}`);
      await prisma.clientBooking
        .update({ where: { id: bookingId }, data: { calendarSyncAttempts: { increment: 1 } } })
        .catch(() => { /* la trace ne doit pas masquer l'erreur d'origine */ });
      return false;
    }
  }

  /**
   * Pose le rendez-vous chez le fournisseur résolu.
   *
   * Google garde son implémentation d'origine (`createEventFromBooking`), qui
   * relit la réservation en base, écrit `googleEventId` et sait déjà gérer le
   * fuseau de l'entreprise. On ne la double pas : deux écritures pour un même
   * rendez-vous seraient deux occasions de divergence.
   *
   * Outlook n'a pas d'équivalent « depuis la base », donc on lui passe l'objet
   * réservation directement, et c'est NOUS qui rangeons l'identifiant rendu.
   */
  private async syncBookingToResolvedCalendar(
    bookingId: string,
    target: { provider: 'google' | 'outlook'; refreshToken: string; calendarId: string | null },
  ): Promise<void> {
    if (target.provider === 'google') {
      const accessToken = await googleCalendarService.getAccessTokenFromRefresh(target.refreshToken);
      await googleCalendarService.createEventFromBooking(bookingId, accessToken, target.calendarId || 'primary');
      /* createEventFromBooking range l'identifiant NU. On l'étiquette pour que
         toute annulation/déplacement ultérieur vise Google sans tenter Outlook
         en prime (les identifiants nu = legacy restent, eux, essayés chez les
         deux). Écriture best-effort : l'identifiant nu reste utilisable. */
      const row = await prisma.clientBooking.findUnique({ where: { id: bookingId }, select: { googleEventId: true } });
      if (row?.googleEventId) {
        const parsed = parseStoredEventRef(row.googleEventId);
        if (parsed.provider === null) {
          await prisma.clientBooking
            .update({ where: { id: bookingId }, data: { googleEventId: storeEventRef(parsed.eventId, 'google') } })
            .catch(() => { /* best-effort : l'identifiant nu reste décodé legacy */ });
        }
      }
      return;
    }

    const booking = await prisma.clientBooking.findUnique({
      where: { id: bookingId },
      include: { client: true },
    });
    if (!booking) throw new Error(`Booking not found: ${bookingId}`);

    const { startIso, endIso, timeZone } = bookingInstants(booking, booking.client);
    const accessToken = await outlookCalendarService.getAccessTokenFromRefresh(
      target.refreshToken,
      /* Microsoft fait tourner son refresh token : sans cette réécriture, on
         garderait un jeton déjà révoqué de son côté, et l'agenda du client se
         débrancherait tout seul au bout d'une heure. */
      async (next) => {
        await prisma.client.update({
          where: { id: booking.clientId },
          data: { outlookRefreshToken: next },
        });
      },
    );
    const eventId = await outlookCalendarService.createEvent(accessToken, {
      subject: bookingSubject(booking),
      bodyText: bookingDescription(booking),
      startIso,
      endIso,
      timeZone,
      attendees: booking.customerEmail ? [booking.customerEmail] : [],
    }, target.calendarId);
    /* Référence ÉTIQUETÉE : sans `outlook:`, une annulation ou un déplacement
       ultérieur tenterait la suppression chez Google, et l'événement
       survivrait dans l'agenda du gérant (identifiant nu = Google). */
    await prisma.clientBooking.update({
      where: { id: bookingId },
      data: { googleEventId: storeEventRef(eventId, 'outlook') },
    });
  }

  private async markCalendarSynced(bookingId: string): Promise<void> {
    await prisma.clientBooking
      .update({ where: { id: bookingId }, data: { calendarSyncedAt: new Date() } })
      .catch(() => { /* best-effort */ });
  }

  // ── lookupBooking ───────────────────────────────────────────────────────

  private async lookupBooking(
    profile: ClientVoiceProfile,
    vapiCallId: string | null,
    args: Record<string, any>,
  ): Promise<string> {
    const session = callSessionStore.get(vapiCallId);
    const found = await this.findCallerBookings(profile, session?.callerNumber ?? null, args);

    if (!found.length) {
      return this.bookingNotFoundReply(profile, vapiCallId, 'lookupBooking');
    }

    /* TOUTES les réservations à venir de l'appelant, pas la première par
       date. Appel réel du 13/09: `findFirst` rendait un autre rendez-vous du
       même numéro (« Lucas van Devel, aujourd'hui 9 h »), et le modèle en
       concluait que celui du 14 n'existait pas, cinq lectures du nom de
       suite. La liste dit ce qu'il y a; le modèle choisit ce que l'appelant
       décrit. */
    const lines = found.slice(0, 3).map((b, i) => {
      const day = spokenDateAloud(b.bookingDate, profile.language, profile.timezone);
      return `${i + 1}) ${b.customerName}, ${profile.language === 'fr' ? 'le ' : ''}${day}${b.bookingTime ? ` ${profile.language === 'fr' ? 'a' : 'at'} ${b.bookingTime}` : ''}${b.serviceType ? ` (${b.serviceType})` : ''}`;
    });
    /* LA PHRASE A DIRE EN PREMIER, ET LA PROCEDURE APRES (19/09/2026).
       Appel reel, et c'est le defaut le plus cher de la journee. L'outil a
       rendu la bonne reservation en 1207 ms, puis une seconde fois en 784 ms,
       et le modele a passe SOIXANTE-HUIT SECONDES a dire « un instant, je
       verifie », « la verification est toujours en cours », en tenant la
       reponse. L'appelant a raccroche en disant « vous etes trop lent ».
       La cause est la FORME de ce resultat. Il portait un fait suivi de CINQ
       phrases de procedure, 550 caracteres. Le petit modele a lu la procedure
       au lieu du fait, et le mot qu'il a repete — « je verifie » — est celui
       de « verifie avec checkAvailability ». Il est entre en mode verification
       sans rien a verifier.
       C'est 6sexagesies par l'autre bout: ce que le modele doit DIRE, il le
       lit dans un resultat d'outil, il ne le retient pas. Donc la premiere
       ligne est la phrase a prononcer, a l'imperatif, et tout le reste vient
       apres. La procedure de DEPLACEMENT ne s'affiche plus que si l'appelant
       peut en avoir besoin: la poser d'office, c'est souffler « verifie » a un
       modele qui n'a qu'une date a lire. */
    /* UNE seule reservation: on donne la phrase toute faite. PLUSIEURS: on ne
       peut pas choisir a sa place, et en nommer une d'office ferait affirmer
       la mauvaise (meme raison qu'en 6octotrigesies, ou un numero qui reserve
       pour deux personnes ne doit nommer PERSONNE). L'ordre de parler tout de
       suite, lui, vaut dans les deux cas: c'est lui qui manquait. */
    /* La phrase A DIRE porte l'heure en toutes lettres; la LISTE, plus bas,
       garde `HH:MM`, que le modèle recopie en argument. */
    const spokenOne = hoursAloud(lines[0].replace(/^\d\)\s*/, '').replace(/^[^,]+,\s*/, ''), profile.language);
    const lead = found.length === 1
      ? (profile.language === 'fr'
          ? `DIS CECI MAINTENANT, a voix haute, avant toute autre chose: « Vous avez rendez-vous ${spokenOne}. »`
          : `SAY THIS NOW, out loud, before anything else: "You have an appointment ${spokenOne}."`)
      : (profile.language === 'fr'
          ? `DIS MAINTENANT, a voix haute, celle qui correspond a ce qu'il decrit, avec sa date et son heure.`
          : `SAY NOW, out loud, the one matching what they describe, with its date and time.`);
    return profile.language === 'fr'
      ? `${lead}`
        + ` N'appelle AUCUN outil pour cette phrase, tu as deja la reponse: ne dis pas que tu verifies, ne dis pas d'attendre.`
        + ` RESERVATION(S) DE CE CORRESPONDANT: ${lines.join(' ; ')}.`
        + ` Le nom ecrit ici est le sien: appelle-le ainsi, pas comme tu l'as entendu. S'il dit que ce n'est PAS lui, crois-le: demande son nom et rappelle lookupBooking avec ce nom.`
        + ` S'IL VEUT LA DEPLACER, et seulement alors: demande la nouvelle date, checkAvailability, puis rescheduleBooking avec le nom EXACTEMENT tel qu'ecrit ici et currentDate. Jamais bookAppointment pour un deplacement. S'IL VEUT L'ANNULER: cancelBooking avec currentDate, jamais rescheduleBooking.`
      : `${lead}`
        + ` Call NO tool for this sentence, you already have the answer: do not say you are checking, do not ask them to wait.`
        + ` BOOKING(S) FOR THIS CALLER: ${lines.join(' ; ')}.`
        + ` The name written here is theirs: use it, not what you heard. If they say it is NOT them, believe them: ask their name and call lookupBooking again with it.`
        + ` IF THEY WANT TO MOVE IT, and only then: ask for the new date, checkAvailability, then rescheduleBooking with the name EXACTLY as written here and currentDate. Never bookAppointment for a move. IF THEY WANT TO CANCEL IT: cancelBooking with currentDate, never rescheduleBooking.`;
  }

  /**
   * Les réservations à venir de l'appelant, les plus probables d'abord.
   *
   * Par le numéro d'abord; par le nom ensuite, mais en RESSEMBLANCE et non en
   * égalité: « de la Ford », « Delaforde », « de la foireux » étaient tous
   * « de la forge » (13/09). Une date ou une heure dites par l'appelant
   * départagent deux rendez-vous du même numéro. Les lignes sont relues en
   * mémoire sur les 90 prochains jours: la base ne sait pas comparer deux
   * noms entendus, et un commerce n'a pas des milliers de rendez-vous à venir.
   */
  /**
   * « Aucune réservation trouvée », dit une fois comme une invitation à
   * chercher, la seconde fois comme un arrêt.
   *
   * Le 16/09/2026, `rescheduleBooking` a été appelé NEUF fois avec les mêmes
   * arguments. Deux causes qui se renforçaient: le résultat disait « puis
   * rappelle rescheduleBooking avec ce nom », donc il INVITAIT le rappel; et
   * rien ne comptait les essais. L'appelant a entendu « je déplace votre
   * rendez-vous » sept fois, puis l'agent a inventé un repli qui n'existe pas
   * (« je note votre demande et je transmets à l'équipe ») sans appeler le
   * moindre outil: personne n'a jamais été rappelé.
   *
   * La règle vient de 6septies, payée sur les numéros dictés: au DEUXIÈME
   * échec on change de canal. La cause (réservation inexistante, nom qui ne
   * correspond à rien) ne bouge pas entre deux essais, donc un troisième essai
   * refait ce qui vient de rater deux fois.
   *
   * Le second message dit AUSSI d'appeler `captureLead`: annoncer un rappel
   * sans l'enregistrer est le plus coûteux des défauts de cette nuit, parce
   * que l'appelant raccroche en croyant qu'on s'occupe de lui.
   */
  private bookingNotFoundReply(
    profile: ClientVoiceProfile,
    vapiCallId: string | null,
    tool: 'lookupBooking' | 'rescheduleBooking' | 'cancelBooking',
  ): string {
    const attempts = callSessionStore.noteToolFailure(vapiCallId, `${tool}:not-found`);
    const fr = profile.language === 'fr';

    if (attempts >= 2) {
      return fr
        ? `AUCUNE RESERVATION trouvee, et c'est le ${attempts}e essai. N'appelle PLUS ${tool} sur cet appel: `
          + 'la cause ne changera pas. Dis simplement que tu ne retrouves pas la reservation, '
          + 'puis appelle captureLead pour enregistrer la demande et le rappel. '
          + "N'annonce ni deplacement ni rappel tant que captureLead n'a pas repondu."
        : `NO BOOKING found, and this is attempt ${attempts}. Do NOT call ${tool} again on this call: `
          + 'the cause will not change. Say plainly that you cannot find the booking, '
          + 'then call captureLead to record the request and the callback. '
          + 'Do not promise a move or a callback until captureLead has answered.';
    }

    return fr
      ? 'AUCUNE RESERVATION trouvee pour ce correspondant. Demande sous quel nom elle a ete prise, '
        + `puis rappelle ${tool} avec ce nom. Une seule fois: si ca echoue encore, prends le message.`
      : 'NO BOOKING found for this caller. Ask which name it was booked under, '
        + `then call ${tool} again with that name. Once only: if it fails again, take a message.`;
  }

  private async findCallerBookings(
    profile: ClientVoiceProfile,
    callerNumber: string | null,
    args: Record<string, any>,
  ): Promise<Array<{ id: string; customerName: string; customerPhone: string | null; bookingDate: Date; bookingTime: string | null; serviceType: string | null; googleEventId: string | null; score: number }>> {
    const name = typeof args.customerName === 'string' ? normaliseSpelledName(args.customerName) : '';
    /* `currentDate`, jamais `date`: sur rescheduleBooking, `date` est la
       NOUVELLE date, pas celle du rendez-vous à retrouver. */
    const saidYmd = typeof args.currentDate === 'string' && parseDate(args.currentDate) ? args.currentDate.trim() : null;
    const saidTime = typeof args.currentTime === 'string' ? args.currentTime : null;
    if (!callerNumber && !name) return [];

    const now = new Date();
    const select = { id: true, customerName: true, customerPhone: true, bookingDate: true, bookingTime: true, serviceType: true, googleEventId: true };

    /* LE NUMÉRO DE L'APPELANT N'A PAS D'HORIZON, et c'est le correctif du
       17/09/2026. La lecture unique bornait à 90 jours, avec un `take: 300`
       pris sur les plus PROCHES. Un rendez-vous plus loin était donc
       invisible, et `lookupBooking` répondait « AUCUNE RESERVATION trouvee »
       sur une réservation qui existait, sous le bon nom et le bon numéro:
       relevé sur un appel réel, trois échecs de suite, l'appelant raccrochant
       avec un rappel promis. Le rendez-vous était au 22 mars 2027, poussé là
       par la dérive d'année de 6octoquadragesies — mais 90 jours coupent aussi
       un simple contrôle dentaire à six mois, qui est la NORME du métier
       (douze tests l'ont dit quand on a essayé de borner `farDateReply` à deux
       mois). La borne était une commodité de lecture, jamais une règle.

       Le numéro se compare par ses ÉCRITURES (`phoneForms`): stocké tantôt
       « 32483620980 » par `normalizeNumber`, tantôt « +32… » selon la source.
       Une égalité exacte ratait donc le même numéro sans rien dire. */
    const numberForms = callerNumber ? phoneForms(callerNumber) : [];

    /* LES DEUX LECTURES PARTENT ENSEMBLE (20/09/2026).
       Elles étaient enchaînées par deux `await`, donc un appelant qui donne
       son nom payait DEUX allers-retours Neon là où un seul suffit. Elles sont
       indépendantes par construction: la seconde EXCLUT les numéros que la
       première sélectionne (`notIn`), donc aucune ne peut dépendre du résultat
       de l'autre. Relevé sur appels réels: `lookupBooking` à 2,5 s puis 6,1 s,
       et l'audit avait déjà écarté l'agenda Google, ce sont des requêtes
       Prisma (6unsexagesies).
       Ce que ça coûte ne se limite pas à l'attente: « il met du temps à
       répondre donc il répond en même temps que moi ». La lenteur FABRIQUE le
       chevauchement (6octoquinquagesies). */
    const [byNumber, byName] = await Promise.all([
      numberForms.length
        ? prisma.clientBooking.findMany({
            where: { clientId: profile.clientId, status: 'confirmed', bookingDate: { gte: now }, customerPhone: { in: numberForms } },
            orderBy: { bookingDate: 'asc' },
            take: 20,
            select,
          })
        : Promise.resolve([]),
      /* La recherche par NOM garde une fenêtre: elle est relue en mémoire sur
         toutes les réservations à venir du commerce, pas sur celles d'un
         appelant, parce que la base ne sait pas comparer deux noms ENTENDUS
         (« de la Ford », « Delaforde » et « de la foireux » sont tous « de la
         forge »). Un an couvre ce que prend un client qui réserve à l'avance,
         et `take` garde la lecture petite. */
      name
        ? prisma.clientBooking.findMany({
            where: {
              clientId: profile.clientId,
              status: 'confirmed',
              bookingDate: { gte: now, lte: new Date(now.getTime() + 366 * 24 * 3600 * 1000) },
              ...(numberForms.length ? { customerPhone: { notIn: numberForms } } : {}),
            },
            orderBy: { bookingDate: 'asc' },
            take: 300,
            select,
          })
        : Promise.resolve([]),
    ]);

    const rows = [...byNumber, ...byName];

    return rows
      .map(row => {
        let score = 0;
        if (row.customerPhone && numberForms.includes(row.customerPhone)) score += 2;
        const sim = name ? nameSimilarity(name, row.customerName) : 0;
        if (name && sim >= NAME_MATCH_THRESHOLD) score += 2 * sim;
        if (score === 0) return null;
        if (saidYmd && ymdOf(row.bookingDate) === saidYmd) score += 1;
        if (saidTime && row.bookingTime === saidTime) score += 0.5;
        return { ...row, score };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => b.score - a.score || a.bookingDate.getTime() - b.bookingDate.getTime());
  }

  // ── rescheduleBooking ───────────────────────────────────────────────────

  /**
   * Déplace le rendez-vous à venir de l'appelant, au lieu d'en créer un second.
   *
   * « Je dois modifier la date » finissait en bookAppointment: un nouveau
   * rendez-vous, et l'ancien toujours dans l'agenda du commerçant (appel réel,
   * 12/09/2026). La réservation est retrouvée comme dans lookupBooking, par le
   * numéro d'abord; la ligne est mise à jour, l'ancien événement Google
   * supprimé et le nouveau créé, le SMS repart avec le nouveau lien.
   */
  private async rescheduleBooking(
    profile: ClientVoiceProfile,
    vapiCallId: string | null,
    args: Record<string, any>,
  ): Promise<string> {
    const date = parseDate(args.date);
    const minutes = parseTimeToMinutes(args.time);
    if (!date || minutes === null) {
      return profile.language === 'fr'
        ? 'INFOS MANQUANTES: il faut la nouvelle date et l\'heure exacte avant de deplacer.'
        : 'MISSING INFO: you need the new date and the exact time before moving.';
    }
    const past = pastDateReply(profile, args.date);
    if (past) return past;
    const far = farDateReply(profile, vapiCallId, args.date);
    if (far) return far;
    const closed = closedDayReply(profile, args.date);
    if (closed) return closed;
    const outside = outsideHoursReply(profile, String(args.date).trim(), minutes);
    if (outside) return outside;

    const session = callSessionStore.get(vapiCallId);
    /* Le même chercheur que lookupBooking: par numéro, par ressemblance de
       nom, départagé par `currentDate`. Deux rendez-vous à venir et rien
       pour les départager: on demande lequel, on ne déplace pas au hasard. */
    const candidates = await this.findCallerBookings(profile, session?.callerNumber ?? null, args);
    const booking = candidates[0];
    if (booking && candidates.length > 1 && candidates[1].score === booking.score) {
      const list = candidates.slice(0, 3).map(b => `${b.customerName} ${spokenDateAloud(b.bookingDate, profile.language, profile.timezone)}${b.bookingTime ? ` ${b.bookingTime}` : ''}`).join(' ; ');
      return profile.language === 'fr'
        ? `PLUSIEURS RESERVATIONS: ${list}. Demande laquelle deplacer, puis rappelle rescheduleBooking avec currentDate (AAAA-MM-JJ) de celle-la.`
        : `SEVERAL BOOKINGS: ${list}. Ask which one to move, then call rescheduleBooking again with that one's currentDate (YYYY-MM-DD).`;
    }
    if (!booking) {
      return this.bookingNotFoundReply(profile, vapiCallId, 'rescheduleBooking');
    }

    const time = String(args.time);

    /* DÉJÀ LÀ: on ne redéplace pas un rendez-vous vers l'endroit où il est.
     *
     * Appel réel du 17/09/2026: `rescheduleBooking` appelé DEUX fois à quatre
     * secondes d'intervalle, avec les mêmes arguments, et l'agenda Google du
     * gérant s'est retrouvé avec DEUX événements sur le même créneau, pour une
     * seule ligne en base. La capture d'écran le montre: « Appointment - la
     * forge » et « Appointment - Jean-Luc de la », mardi 22, 14 h.
     *
     * La course: la mise à jour posait `googleEventId: null` AVANT un
     * `moveCalendarEvent` qui n'est pas attendu. Le second appel relisait donc
     * `null`, n'avait plus rien à supprimer, et créait un second événement.
     * Le correctif d'en dessous ferme la course; celui-ci ferme la CAUSE, car
     * un modèle qui rappelle un outil avec les mêmes arguments est le
     * comportement connu de ce chemin (6sexquadragesies, neuf appels).
     *
     * Et c'est aussi la bonne réponse métier: l'appelant n'a rien demandé de
     * neuf, donc il n'y a rien à faire ni à annoncer autrement. */
    if (ymdOf(booking.bookingDate) === ymdOf(date) && booking.bookingTime === time) {
      const already = spokenDateAloud(date, profile.language, profile.timezone);
      return profile.language === 'fr'
        ? `DEJA FAIT: le rendez-vous de ${booking.customerName} est deja au ${already} a ${time}. N'appelle PLUS rescheduleBooking. Confirme simplement a voix haute, en nommant le jour, et demande s'il faut autre chose.`
        : `ALREADY DONE: ${booking.customerName}'s appointment is already on ${already} at ${time}. Do NOT call rescheduleBooking again. Just confirm out loud, naming the day, and ask if they need anything else.`;
    }

    try {
      await prisma.clientBooking.update({
        where: { id: booking.id },
        /* `googleEventId` N'EST PAS EFFACÉ ICI. L'effacer avant un déplacement
           d'agenda qu'on n'attend pas perd la seule référence de l'ancien
           événement, et c'est ce qui a produit le doublon. `moveCalendarEvent`
           écrit le nouvel identifiant quand il a fini; d'ici là, l'ancien
           reste la bonne réponse à « quel événement porte ce rendez-vous ». */
        data: { bookingDate: date, bookingTime: time, calendarSyncedAt: null },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        return profile.language === 'fr'
          ? "CRENEAU DEJA PRIS: quelqu'un vient de reserver cet horaire. Excuse-toi brievement et propose un autre creneau."
          : 'SLOT TAKEN: someone just booked that time. Apologise briefly and offer another slot.';
      }
      throw error;
    }

    callSessionStore.holdSlot(profile.clientId, date, time);
    callSessionStore.markBooked(vapiCallId, booking.id);
    void outboundWebhookService.emitBooking(profile.clientId, 'booking.rescheduled', booking.id,
      { bookingDate: booking.bookingDate, bookingTime: booking.bookingTime });
    const calendarOk = await this.moveCalendarEvent(profile.clientId, booking.id, booking.googleEventId);

    const smsTo = session?.callerNumber ?? null;
    const smsPromised = !!smsTo && (await this.canSendSms(profile.clientId));
    if (smsPromised) {
      void this.sendBookingSms(profile, booking.id, smsTo, booking.customerName, date, time, booking.serviceType);
    }

    const oldDay = spokenDateAloud(booking.bookingDate, profile.language, profile.timezone);
    const newDay = spokenDateAloud(date, profile.language, profile.timezone);
    if (!calendarOk) {
      return profile.language === 'fr'
        ? `DEPLACE DANS QWILLIO au ${newDay} a ${time}, mais synchronisation de l'agenda externe en attente. Explique cette limite, ne promets pas que l'ancien creneau externe est libere.`
        : `MOVED IN QWILLIO to ${newDay} at ${time}, but external calendar sync is pending. Explain that limitation; do not claim the old external slot is released.`;
    }
    if (profile.language === 'fr') {
      return `DEPLACE: ${booking.customerName}, du ${oldDay}${booking.bookingTime ? ` ${booking.bookingTime}` : ''} au ${newDay} a ${time}. L'ancien creneau est libere. Confirme a voix haute, en nommant le nouveau jour.`
        + (smsPromised ? " Dis-lui qu'un SMS de confirmation avec le lien pour l'agenda part sur son numero." : '')
        + " Demande s'il faut autre chose.";
    }
    return `MOVED: ${booking.customerName}, from ${oldDay}${booking.bookingTime ? ` ${booking.bookingTime}` : ''} to ${newDay} at ${time}. The old slot is released. Confirm it out loud, naming the new day.`
      + (smsPromised ? ' Tell them a confirmation text with a calendar link is on its way to their number.' : '')
      + ' Ask if they need anything else.';
  }

  /**
   * L'ancien événement part, le nouveau est créé par la synchronisation ordinaire.
   *
   * GARDE-FOU DU DOUBLON : si la suppression échoue pour de vrai (5xx), on
   * N'APPELLE PAS la synchronisation. Avant, l'échec était avalé et la
   * synchronisation recréait l'événement pendant que l'ancien survivait — et
   * le job de réconciliation (qui ne reprend que les lignes `confirmed`)
   * aurait fini le doublon à l'heure. La ligne est sortie de ce filet, la
   * référence conservée pointe vers l'événement vivant : une annulation
   * ultérieure le retirera proprement.
   */
  private async moveCalendarEvent(clientId: string, bookingId: string, oldEventId: string | null): Promise<boolean> {
    return moveBookingEvent(clientId, bookingId, oldEventId, () => this.syncBookingToCalendar(clientId, bookingId));
  }

  // ── cancelBooking ───────────────────────────────────────────────────────

  /**
   * Annule le rendez-vous de l'appelant et libère le créneau.
   *
   * L'outil qui MANQUAIT. Appel réel du 19/09/2026: « je voudrais ANNULER
   * celui du 22 », et l'agent a répondu « votre rendez-vous du 22 septembre
   * est DEPLACE au vendredi 25 septembre à 14 heures ». Il n'a pas désobéi:
   * il avait six outils, dont `rescheduleBooking`, et aucun pour annuler. Un
   * agent privé d'un outil ne dit pas « je ne peux pas », il fait la chose la
   * plus proche et l'annonce comme faite (6quindecies, où l'agent sans
   * transfert proposait de prendre un message).
   *
   * Les écritures sont celles du portail, par la MÊME fonction: quatre, et en
   * oublier une ne se voit qu'au prochain appel (voir `booking-cancel.ts`).
   */
  private async cancelBooking(
    profile: ClientVoiceProfile,
    vapiCallId: string | null,
    args: Record<string, any>,
  ): Promise<string> {
    const session = callSessionStore.get(vapiCallId);
    const candidates = await this.findCallerBookings(profile, session?.callerNumber ?? null, args);
    if (!candidates.length) {
      return this.bookingNotFoundReply(profile, vapiCallId, 'cancelBooking');
    }

    /* PLUS STRICT QUE LE DEPLACEMENT, et c'est voulu. `rescheduleBooking` ne
       demande laquelle qu'en cas d'EGALITE de score; ici la moindre ambiguïté
       suffit à s'arrêter, parce que les deux gestes ne se défont pas pareil:
       un rendez-vous déplacé au mauvais endroit se redéplace, un rendez-vous
       annulé par erreur ne se rattrape pas — l'agent n'a aucun outil pour
       reprendre le créneau qu'il vient de rendre au public, et il peut très
       bien être repris entre-temps. Avec plusieurs rendez-vous, il faut donc
       que l'appelant ait NOMMÉ le jour, et qu'un seul y corresponde. */
    const saidYmd = typeof args.currentDate === 'string' && parseDate(args.currentDate)
      ? String(args.currentDate).trim()
      : null;
    let target = candidates[0];
    if (candidates.length > 1) {
      const named = saidYmd ? candidates.filter(b => ymdOf(b.bookingDate) === saidYmd) : [];
      if (named.length !== 1) {
        const list = candidates.slice(0, 3)
          .map(b => `${b.customerName} ${spokenDateAloud(b.bookingDate, profile.language, profile.timezone)}${b.bookingTime ? ` ${b.bookingTime}` : ''}`)
          .join(' ; ');
        return profile.language === 'fr'
          ? `RIEN N'EST ANNULE. PLUSIEURS RESERVATIONS: ${list}. Demande laquelle annuler, puis rappelle cancelBooking avec currentDate (AAAA-MM-JJ) de celle-la. N'annonce aucune annulation avant.`
          : `NOTHING IS CANCELLED. SEVERAL BOOKINGS: ${list}. Ask which one to cancel, then call cancelBooking again with that one's currentDate (YYYY-MM-DD). Announce no cancellation before that.`;
      }
      target = named[0];
    }

    /* UN INCONNU N'ANNULE PAS SUR UN NOM SEUL.
       `findCallerBookings` cherche AUSSI par ressemblance de nom, sur toutes
       les reservations a venir du commerce, et le seuil est a 0,6 parce qu'un
       nom ENTENDU est toujours approximatif (« de la Ford », « Delaforde » et
       « de la foireux » sont tous « de la forge »). C'est ce qu'il faut pour
       RETROUVER un rendez-vous; c'est beaucoup trop lache pour en SUPPRIMER
       un. Sans cette garde, un appel depuis un numero inconnu qui prononce un
       nom plausible libere le creneau de quelqu'un d'autre, et ni le titulaire
       ni le commerce n'apprennent quoi que ce soit avant le jour dit.
       Le numero de l'appelant, lui, est une preuve: il n'est pas choisi par
       celui qui parle. A defaut, on exige qu'il ait NOMME le jour — ce que
       celui qui a vraiment pris le rendez-vous sait, et ce qu'un appel depuis
       une autre ligne (le cas legitime) coute alors: une phrase. */
    const byNumber = !!target.customerPhone
      && !!session?.callerNumber
      && phoneForms(session.callerNumber).includes(target.customerPhone);
    if (!byNumber && (!saidYmd || ymdOf(target.bookingDate) !== saidYmd)) {
      return profile.language === 'fr'
        ? "RIEN N'EST ANNULE: cet appel ne vient pas du numero de la reservation. Demande la DATE exacte du rendez-vous a annuler, puis rappelle cancelBooking avec currentDate (AAAA-MM-JJ). N'annonce aucune annulation avant."
        : "NOTHING IS CANCELLED: this call is not from the number on the booking. Ask for the exact DATE of the appointment to cancel, then call cancelBooking again with currentDate (YYYY-MM-DD). Announce no cancellation before that.";
    }

    const outcome = await cancelBookingRecord(profile.clientId, target.id);
    if (!outcome.ok) {
      return this.bookingNotFoundReply(profile, vapiCallId, 'cancelBooking');
    }

    /* LE POST-APPEL NE DOIT PAS LE RECRÉER. `analyzeClientCallTranscript` lit
       « rendez-vous du 22 septembre » dans la transcription et crée une ligne
       quand rien ne dit qu'elle a déjà été traitée en direct: l'appelant
       aurait annulé, puis reçu un SMS de confirmation pour le rendez-vous
       qu'il venait d'annuler. C'est le doublon du 12/09/2026 (6trigesies)
       retourné, et il se ferme au même endroit. */
    callSessionStore.markCancelled(vapiCallId, target.id);
    if (!outcome.alreadyCancelled) {
      void import('../notification-center.service')
        .then(m => m.notifyCallerCancellation(profile.clientId, outcome))
        .catch(() => undefined);
    }
    /* Le créneau rendu au public: la spéculation d'agenda le tient encore pour
       pris sinon, et l'appelant suivant s'entendrait refuser une heure libre. */
    availabilitySpeculator.invalidate(profile.clientId, target.bookingDate);

    const day = spokenDateAloud(target.bookingDate, profile.language, profile.timezone);
    const at = target.bookingTime ? ` ${profile.language === 'fr' ? 'a' : 'at'} ${hoursAloud(target.bookingTime, profile.language)}` : '';

    /* IDEMPOTENT, et ce n'est pas du confort: le modèle rappelle un outil avec
       les mêmes arguments, c'est le comportement connu de ce chemin
       (6sexquadragesies, neuf appels d'affilée). Le second appel ne refait
       aucune écriture et ne doit pas se lire comme un échec, sinon le modèle
       cherche une autre voie pour un geste déjà accompli. */
    if (outcome.calendarSync === 'retained') {
      return profile.language === 'fr'
        ? `ANNULE DANS QWILLIO pour ${day}${at}, mais synchronisation de l'agenda externe en attente. Ne promets pas la suppression dans l'agenda externe.`
        : `CANCELLED IN QWILLIO for ${day}${at}, but external calendar cleanup is pending. Do not claim deletion from the external calendar.`;
    }
    if (outcome.alreadyCancelled) {
      return profile.language === 'fr'
        ? `DEJA ANNULE: le rendez-vous de ${target.customerName}, le ${day}${at}, est deja annule. N'appelle PLUS cancelBooking. Confirme simplement a voix haute et demande s'il faut autre chose.`
        : `ALREADY CANCELLED: ${target.customerName}'s appointment on ${day}${at} is already cancelled. Do NOT call cancelBooking again. Just confirm out loud and ask if they need anything else.`;
    }

    /* LA PHRASE A DIRE EN PREMIER (19/09/2026): un fait suivi de cinq phrases
       de procédure a fait tenir la réponse soixante-huit secondes. */
    return profile.language === 'fr'
      ? `DIS CECI MAINTENANT, a voix haute: « C'est annule, votre rendez-vous du ${day}${at}. »`
        + ` N'appelle AUCUN outil pour cette phrase: c'est fait, le creneau est libere.`
        + ` S'IL VEUT UNE AUTRE DATE, et seulement alors: checkAvailability puis bookAppointment. Demande ensuite s'il faut autre chose.`
      : `SAY THIS NOW, out loud: "That is cancelled, your appointment on ${day}${at}."`
        + ` Call NO tool for this sentence: it is done, the slot is released.`
        + ` IF THEY WANT ANOTHER DATE, and only then: checkAvailability then bookAppointment. Then ask if they need anything else.`;
  }

  // ── captureLead ─────────────────────────────────────────────────────────

  /**
   * Record the caller and why they rang.
   *
   * This writes to durable storage during the call, not at the end of it, for
   * two reasons: a call that drops mid-sentence still leaves a followable lead,
   * and the sales follow-up can start the second the line clears rather than
   * waiting on the transcript-analysis pass.
   *
   * Three destinations, each with a distinct job:
   *  - `AgentCrmActivity` (status `pending`) — the durable record and the
   *    payload the external CRM sync drains.
   *  - `CallerMemory` — so a callback thirty seconds later already knows them.
   *  - the live session — so the end-of-call rollup can link the lead to the
   *    `ClientCall` row once it exists.
   */
  private async captureLead(
    profile: ClientVoiceProfile,
    vapiCallId: string | null,
    args: Record<string, any>,
  ): Promise<string> {
    const session = callSessionStore.get(vapiCallId);
    const lead = {
      /* Un nom bidon (« client », « inconnu ») n'entre ni dans le CRM ni
         dans la mémoire d'appelant: il y resterait, et l'agent le redirait. */
      name: typeof args.name === 'string' && !isPlaceholderName(args.name, [profile.agentName, profile.businessName]) ? normaliseSpelledName(args.name) || null : null,
      email: typeof args.email === 'string' ? args.email.trim() || null : null,
      reason: typeof args.reason === 'string' ? args.reason.trim() : '',
      urgency: ['low', 'normal', 'high'].includes(args.urgency) ? String(args.urgency) : 'normal',
      /* Coupes court: ces deux champs partent dans un SMS borne a 320
         caracteres, et c'est le MOTIF qui doit pouvoir s'y etaler, pas eux. */
      forPerson: typeof args.forPerson === 'string' ? args.forPerson.trim().slice(0, 40) || null : null,
      callbackWhen: typeof args.callbackWhen === 'string' ? args.callbackWhen.trim().slice(0, 40) || null : null,
    };
    /* `recordLead` attend maintenant le numéro, donc il attend `phone`, calculé
       plus bas. Le lead n'est plus posé ici: le poser avant le numéro était
       exactement ce qui le perdait. */

    /* AVANT toute écriture: un appelant inconnu épelle son nom de famille, et
       c'est l'orthographe épelée qui entre dans le CRM et la mémoire, jamais
       le nom entendu (13/09/2026). */
    if (lead.name && await this.needsCallerSpelling(profile, vapiCallId)) {
      return askCallerToSpell(profile.language, lead.name);
    }

    /* L'adresse, avec sa commune ramenée à UNE forme (BEL-6).
       Ixelles et Elsene sont le même endroit et deux noms également
       officiels. Sans cette normalisation, deux appelants qui donnent la même
       adresse produisent deux lignes différentes dans le CRM, le client croit
       à deux clients, et il rappelle pour demander où il doit aller.
       La langue retenue est celle du CLIENT, pas de l'appelant: c'est lui qui
       relit la fiche. */
    const address = typeof args.address === 'string' && args.address.trim()
      ? normaliseAddress(args.address.trim(), profile.language)
      : null;

    /* Le numéro DICTÉ, validé avant d'être cru (BEL-3).
       Sur une séquence structurée, un transcripteur est juste une fois sur
       deux: enregistrer sans contrôle produit un rappel sur un chiffre faux,
       c'est-à-dire un lead perdu que personne ne voit jamais.
       Le pays de l'appelant vient de sa propre ligne quand elle est connue: il
       tranche l'ambiguïté réelle entre un mobile belge et un fixe français du
       Sud-Est, que le numéro seul ne permet pas de lever. */
    const dictated =
      typeof args.phone === 'string' && args.phone.trim()
        ? parseSpokenPhone(args.phone, { country: profile.country, callerNumber: session?.callerNumber ?? null })
        : null;

    if (dictated && !dictated.ok && dictated.reason === 'invalid') {
      /* Le LEAD est enregistré quand même, sans le numéro: refuser toute la
         fiche pour un chiffre douteux perdrait le nom, le motif et l'urgence
         que l'appelant vient de donner. Seul le numéro est écarté, et le
         modèle sait qu'il doit le redemander. */
      logger.info(
        `[VoiceTools] numéro dicté refusé pour ${profile.businessName}: ` +
          `${dictated.digits.length} chiffre(s) ne formant aucun numéro belge ni français`,
      );
    }

    /* Un numéro donné de vive voix l'emporte sur l'identifiant d'appelant: si
       l'appelant en dicte un autre, c'est là qu'il veut être rappelé. */
    const phone = (dictated?.ok ? dictated.e164 : null) ?? session?.callerNumber ?? null;

    /* APRÈS le numéro, pas avant: c'est tout l'objet du correctif.
       Et APRÈS la persistance durable, pas avant: `recordLead`/`markLeadActivity`
       ne posent en session que ce qui a réellement été écrit — une session
       qui croit un lead durable qui n'existe pas est exactement ce qui
       produisait des captures orphelines. */
    const contenuCapture: LeadCaptureContent = {
      source: 'ai_receptionist',
      vapiCallId,
      capturedAt: new Date().toISOString(),
      contact: { name: lead.name, email: lead.email, phone, address },
      reason: lead.reason,
      urgency: lead.urgency,
      /* Dans le CRM aussi: le SMS se perd, la fiche reste. */
      forPerson: lead.forPerson,
      callbackWhen: lead.callbackWhen,
      language: profile.language,
      businessName: profile.businessName,
    };

    /* Une correction relue dans le même appel (l'appelant change un chiffre,
       épelle son nom) réutilise la ligne posée par le passage précédent via
       `session.leadActivityId`: UNE capture logique par appel, les faits les
       plus récents gagnant et l'ancien contenu partant en `revisions` — au
       lieu d'empiler un lead par relecture pour un seul appelant. */
    const activite = await persistCapture({
      clientId: profile.clientId,
      activityId: session?.leadActivityId ?? null,
      content: contenuCapture,
    });

    callSessionStore.recordLead(vapiCallId, { ...lead, phone });
    callSessionStore.markLeadActivity(vapiCallId, activite.id);

    // The transport line identifies the memory; a dictated callback is only a
    // contact fact. Await best-effort persistence for an immediate next call.
    await callerMemoryService
      .remember({
        clientId: profile.clientId,
        callerNumber: session?.callerNumber ?? null,
        callbackNumber: phone,
        callId: vapiCallId ?? undefined,
        phase: 'capture',
        identitySource: 'capture',
        name: lead.name,
        email: lead.email,
        summary: lead.reason || null,
        outcome: 'lead',
        request: lead.reason ? {
          text: lead.reason, callbackWhen: lead.callbackWhen, forPerson: lead.forPerson,
        } : undefined,
      })
      .catch(() => logger.warn('[VoiceTools] caller memory write failed'));

    if (dictated && !dictated.ok && dictated.reason === 'invalid') {
      /* La consigne nomme le geste attendu, elle ne décrit pas l'erreur: un
         modèle à qui l'on dit « invalide » s'excuse, un modèle à qui l'on dit
         « relis chiffre par chiffre et redemande » le fait.
         Au deuxième échec, le geste change de nature: on quitte la voix. */
      const failures = callSessionStore.recordPhoneCaptureFailure(vapiCallId);
      return failures >= 2
        ? keypadFallback(profile.language, dictated.digits)
        : retryPhone(profile.language, dictated.digits);
    }

    /* Le numéro a passé la validation, ce qui ne veut pas dire qu'il est le
       bon: c'est là que la relecture se demande, et une seule fois. Le nom
       suit la même règle; les deux relectures partent ensemble quand elles
       tombent sur le même appel. */
    const readBacks: string[] = [];
    if (lead.name && callSessionStore.needsNameReadBack(vapiCallId, lead.name)) {
      readBacks.push(readBackName(profile.language, lead.name));
    }
    if (dictated?.ok && callSessionStore.needsPhoneReadBack(vapiCallId, dictated.e164)) {
      readBacks.push(readBackPhone(profile.language, dictated.national));
    }
    if (readBacks.length) return readBacks.join(' ');

    return profile.language === 'fr' ? 'NOTE. Continue la conversation.' : 'NOTED. Continue the conversation.';
  }

  /**
   * L'appelant est-il INCONNU, et l'épellation pas encore demandée ?
   *
   * Connu = un nom sur une réservation confirmée, la mémoire d'appelant ou un
   * appel passé (`getCallerHistory`, lu en cache, une fois par appel). Si
   * l'historique est illisible, on ne demande pas d'épeler: la relecture
   * épelée par l'agent, qui suit, reste le filet.
   */
  private async needsCallerSpelling(profile: ClientVoiceProfile, vapiCallId: string | null): Promise<boolean> {
    const session = callSessionStore.get(vapiCallId);
    if (!session) return false;
    try {
      const history = await realtimeContextService.getCallerHistory(profile.clientId, session.callerNumber ?? null);
      if (history.knownName) return false;
    } catch (error) {
      logger.warn(`[VoiceTools] historique appelant illisible, pas d'épellation demandée: ${(error as Error).message}`);
      return false;
    }
    return callSessionStore.needsNameSpelling(vapiCallId);
  }

  // ── lookupKnowledge ─────────────────────────────────────────────────────

  /**
   * Answer from the client's knowledge base. Only the highest-priority entries
   * live in the prompt; this reaches the rest without paying for them on every
   * model turn.
   */
  private async lookupKnowledge(profile: ClientVoiceProfile, args: Record<string, any>): Promise<string> {
    const query = typeof args.question === 'string' ? args.question : '';
    const hits = await businessMemoryService.search(profile.clientId, query);

    /* Une recherche vide est la seule occasion d'apprendre.
       L'agent promet déjà de « faire remonter la question » — c'est la phrase
       que `formatForSpeech` lui souffle. Elle n'était tenue nulle part: la
       question mourait ici, et l'appelant suivant reposait la même. Elle est
       maintenant consignée, dans SES mots, qui sont les seuls dont on dispose:
       ni le gérant ni nous n'aurions su l'écrire d'avance.
       Sans `await`: le correspondant attend cette réponse, et une écriture en
       base n'a rien à faire dans son tour de parole. */
    if (hits.length === 0 && query.trim()) {
      void knowledgeGapService.record({
        clientId: profile.clientId,
        question: query,
        language: profile.language,
        source: 'lookup',
      });
    }

    return businessMemoryService.formatForSpeech(hits, profile.language);
  }
}

export const toolRuntimeService = new ToolRuntimeService();
