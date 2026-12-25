/**
 * Central source of truth for all transactional & marketing SMS bodies.
 * Production senders AND the admin test panel pull from this module so
 * the preview always matches what real prospects/customers receive.
 *
 * Trilingual (FR + NL + EN). Every template takes a `lang` field; callers
 * derive it from the client with `emailLocale(client)` (the shared rule), or
 * from the recipient when that is all they know.
 *
 * Style rules (mirror the Qwillio email brand):
 *   - Plain text only. No emojis. No "Powered by Qwillio".
 *   - Short, professional, one clear CTA.
 *   - Marketing/post-call SMS end with the opt-out line (TCPA / Loi 25).
 *   - Transactional booking SMS skip the opt-out line (not marketing).
 */

export type Lang = 'fr' | 'nl' | 'en';

import { PLANS } from '../config/plans';

/* La duree d'essai vient de `PLANS`, jamais d'un nombre ecrit ici.
   Six messages de ce fichier — celui que les envois reels ET le panneau de test
   de l'admin lisent — annonçaient « essai gratuit de 30 jours » et « free
   30-day trial ». `PLANS` porte `trialDays: 7` aux quatre paliers, et
   l'inscription demande une carte des le premier jour. Le fichier se declare
   lui-meme « source of truth » des SMS: un chiffre faux y est donc diffuse
   partout. */
const ESSAI_JOURS = PLANS.solo.trialDays;

const STOP: Record<Lang, string> = {
  en: 'Reply STOP to opt out.',
  fr: 'Répondez STOP pour vous désinscrire.',
  nl: 'Antwoord STOP om u uit te schrijven.',
};

const DATE_LOCALE: Record<Lang, string> = { fr: 'fr-BE', nl: 'nl-BE', en: 'en-US' };

function bookingDate(date: string | Date, lang: Lang): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleDateString(DATE_LOCALE[lang] ?? 'en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

export const smsTemplates = {
  /** Standard follow-up after a qualified call (admin test "welcome"). */
  welcome: (d: { firstName: string; agentName: string; registrationLink: string; lang: Lang }) =>
    d.lang === 'nl'
      ? `Dag ${d.firstName}, ${d.agentName} van Qwillio hier. Start uw gratis proefperiode van ${ESSAI_JOURS} dagen: ${d.registrationLink}. Zonder verbintenis. ${STOP.nl}`
      : d.lang === 'fr'
      ? `Bonjour ${d.firstName}, ${d.agentName} de Qwillio. Démarrez votre essai gratuit de ${ESSAI_JOURS} jours : ${d.registrationLink}. Sans engagement. ${STOP.fr}`
      : `Hi ${d.firstName}, it's ${d.agentName} from Qwillio. Start your free ${ESSAI_JOURS}-day trial: ${d.registrationLink}. No commitment. ${STOP.en}`,

  /** Bot dropped to voicemail — leave a written follow-up. */
  voicemail: (d: { niche: string; registrationLink: string; lang: Lang }) =>
    d.lang === 'nl'
      ? `Dag, ik liet u een bericht na over Qwillio, de AI-receptionist voor zaken in ${d.niche}. Gratis proefperiode van ${ESSAI_JOURS} dagen: ${d.registrationLink}. ${STOP.nl}`
      : d.lang === 'fr'
      ? `Bonjour, je vous ai laissé un message au sujet de Qwillio — réceptionniste IA pour les entreprises ${d.niche}. Essai gratuit de ${ESSAI_JOURS} jours : ${d.registrationLink}. ${STOP.fr}`
      : `Hi, I left you a voicemail about Qwillio — AI receptionist for ${d.niche} businesses. Start your free ${ESSAI_JOURS}-day trial: ${d.registrationLink}. ${STOP.en}`,

  /** Outcome "interested" / "qualified" on a live call. */
  interested: (d: { firstName: string; agentName: string; registrationLink: string; lang: Lang }) =>
    d.lang === 'nl'
      ? `Dag ${d.firstName}, bedankt voor het gesprek met ${d.agentName} van Qwillio. Start uw gratis proefperiode van ${ESSAI_JOURS} dagen: ${d.registrationLink}. Zonder verbintenis, op elk moment opzegbaar. ${STOP.nl}`
      : d.lang === 'fr'
      ? `Bonjour ${d.firstName}, merci d'avoir discuté avec ${d.agentName} de Qwillio. Démarrez votre essai gratuit de ${ESSAI_JOURS} jours : ${d.registrationLink}. Sans engagement, annulable à tout moment. ${STOP.fr}`
      : `Hi ${d.firstName}, thanks for chatting with ${d.agentName} from Qwillio. Start your free ${ESSAI_JOURS}-day trial: ${d.registrationLink}. No commitment, cancel anytime. ${STOP.en}`,

  /** Outcome "callback_later". */
  callback: (d: { firstName: string; agentName: string; lang: Lang }) =>
    d.lang === 'nl'
      ? `Dag ${d.firstName}, ${d.agentName} van Qwillio hier. Jammer dat we elkaar vandaag niet konden spreken, we nemen binnenkort opnieuw contact op. Meer info: qwillio.com. ${STOP.nl}`
      : d.lang === 'fr'
      ? `Bonjour ${d.firstName}, ${d.agentName} de Qwillio. Désolée de ne pas avoir pu vous joindre aujourd'hui — on se reparle bientôt. En savoir plus : qwillio.com. ${STOP.fr}`
      : `Hi ${d.firstName}, ${d.agentName} from Qwillio here. Sorry we couldn't connect today — we'll follow up soon. Learn more: qwillio.com. ${STOP.en}`,

  /** Outcome "voicemail" or "no-answer". */
  noanswer: (d: { firstName: string; agentName: string; businessName: string; lang: Lang }) =>
    d.lang === 'nl'
      ? `Dag ${d.firstName}, ${d.agentName} van Qwillio probeerde u te bereiken over ${d.businessName}. Wij helpen zaken om geen oproep meer te missen. Meer info: qwillio.com. ${STOP.nl}`
      : d.lang === 'fr'
      ? `Bonjour ${d.firstName}, ${d.agentName} de Qwillio a tenté de vous joindre au sujet de ${d.businessName}. On aide les entreprises à ne jamais manquer un appel. En savoir plus : qwillio.com. ${STOP.fr}`
      : `Hi ${d.firstName}, ${d.agentName} from Qwillio tried to reach you about ${d.businessName}. We help businesses never miss a call. Learn more: qwillio.com. ${STOP.en}`,

  /** Email bounced — fallback to SMS asking for a correct address. */
  emailBounce: (d: { firstName: string; agentName: string; businessName: string; lang: Lang }) =>
    d.lang === 'nl'
      ? `Dag ${d.firstName}, ${d.agentName} van Qwillio hier. Ik probeerde de demo voor ${d.businessName} te mailen, maar de e-mail kwam terug. Kunt u antwoorden met het juiste adres? Bedankt.`
      : d.lang === 'fr'
      ? `Bonjour ${d.firstName}, ${d.agentName} de Qwillio. J'ai essayé d'envoyer la démo pour ${d.businessName} mais le courriel a rebondi. Pourriez-vous me répondre avec la bonne adresse ? Merci.`
      : `Hi ${d.firstName}, ${d.agentName} from Qwillio. I tried sending the demo for ${d.businessName} but the email bounced. Could you reply with your correct email? Thanks.`,

  /** Email sent but never opened — fallback nudge. */
  emailNoOpen: (d: { firstName: string; agentName: string; businessName: string; lang: Lang }) =>
    d.lang === 'nl'
      ? `Dag ${d.firstName}, ${d.agentName} van Qwillio hier. Gisteren stuurde ik een demo voor ${d.businessName}, misschien zit ze in uw spam. Antwoord met uw e-mailadres en ik stuur ze opnieuw. Bedankt.`
      : d.lang === 'fr'
      ? `Bonjour ${d.firstName}, ${d.agentName} de Qwillio. J'ai envoyé une démo pour ${d.businessName} hier — elle est peut-être tombée dans les indésirables. Répondez avec votre courriel et je la renvoie. Merci.`
      : `Hi ${d.firstName}, ${d.agentName} from Qwillio. I sent a demo for ${d.businessName} yesterday — looks like it may have hit spam. Reply with your email and I'll resend. Thanks.`,

  /** callAttempts >= 3 with no contact — final outreach. */
  exhausted: (d: { firstName: string; agentName: string; businessName: string; lang: Lang }) =>
    d.lang === 'nl'
      ? `Dag ${d.firstName}, ${d.agentName} van Qwillio hier. Ik probeerde u een paar keer te bereiken over ${d.businessName}. Geen probleem: wilt u zien hoe de AI ervoor zorgt dat u geen oproep mist, hier is een video van 2 minuten: qwillio.com/demo.`
      : d.lang === 'fr'
      ? `Bonjour ${d.firstName}, ${d.agentName} de Qwillio. J'ai tenté de vous joindre quelques fois au sujet de ${d.businessName}. Sans souci — si vous voulez voir comment l'IA évite de manquer des appels, voici une vidéo de 2 min : qwillio.com/demo.`
      : `Hi ${d.firstName}, ${d.agentName} from Qwillio. Tried reaching you about ${d.businessName} a couple times. No worries — if you're curious how AI helps you never miss a call, here's a 2-min video: qwillio.com/demo.`,

  /** Booking just confirmed — sent to the customer. Raw fields, localized here. */
  bookingConfirm: (d: {
    firstName: string;
    businessName: string;
    date: string | Date;
    time: string | null;
    service: string | null;
    lang: Lang;
    /** Lien « ajouter à l'agenda »: le rendez-vous dans la poche de l'appelant. */
    calendarUrl?: string;
  }) => {
    const dateStr = bookingDate(d.date, d.lang);
    if (d.lang === 'nl') {
      const when = d.time ? ` om ${d.time}` : '';
      const svc = d.service ? ` (${d.service})` : '';
      const link = d.calendarUrl ? ` Zet ze in uw agenda: ${d.calendarUrl}` : '';
      return `Dag ${d.firstName}, uw afspraak bij ${d.businessName} is bevestigd op ${dateStr}${when}${svc}.${link} Wilt u verzetten of annuleren? Neem rechtstreeks contact op met ${d.businessName}.`;
    }
    if (d.lang === 'fr') {
      const when = d.time ? ` à ${d.time}` : '';
      const svc = d.service ? ` (${d.service})` : '';
      const link = d.calendarUrl ? ` Ajouter à votre agenda : ${d.calendarUrl}` : '';
      return `Bonjour ${d.firstName}, votre rendez-vous chez ${d.businessName} est confirmé pour le ${dateStr}${when}${svc}.${link} Pour reporter ou annuler, contactez directement ${d.businessName}.`;
    }
    const when = d.time ? ` at ${d.time}` : '';
    const svc = d.service ? ` (${d.service})` : '';
    const link = d.calendarUrl ? ` Add it to your calendar: ${d.calendarUrl}` : '';
    return `Hi ${d.firstName}, your appointment at ${d.businessName} is confirmed for ${dateStr}${when}${svc}.${link} To reschedule or cancel, contact ${d.businessName} directly.`;
  },

  /**
   * Weekly receptionist digest, sent to the CLIENT (not a prospect). The
   * findings themselves go by email: the SMS exists so the client knows there
   * is something to read without opening their inbox first.
   */
  weeklyInsights: (d: { businessName: string; count: number; link: string; lang: Lang }) =>
    d.lang === 'nl'
      ? `Qwillio: het overzicht van de week voor ${d.businessName}. ${d.count} punt${d.count > 1 ? 'en' : ''} om bij te sturen, de details staan in uw mailbox. Regel het in de chat: ${d.link}. ${STOP.nl}`
      : d.lang === 'fr'
      ? `Qwillio : le point de la semaine sur ${d.businessName}. ${d.count} point${d.count > 1 ? 's' : ''} à corriger, le détail est dans votre courriel. Réglez-le dans le chat : ${d.link}. ${STOP.fr}`
      : `Qwillio: this week's check on ${d.businessName}. ${d.count} thing${d.count > 1 ? 's' : ''} to fix, details are in your inbox. Sort it in the chat: ${d.link}. ${STOP.en}`,

  /** 24h reminder before booking. Raw fields, localized here. */
  bookingReminder: (d: {
    firstName: string;
    businessName: string;
    time: string | null;
    service: string | null;
    lang: Lang;
    /** Le jour du rendez-vous: dit en toutes lettres, jamais « demain » deviné. */
    date?: string | Date;
    /** Ajoute « 1 = confirmer, 2 = annuler » quand les réponses nous arrivent. */
    askReply?: boolean;
  }) => {
    const day = d.date ? bookingDate(d.date, d.lang) : null;
    if (d.lang === 'nl') {
      const on = day ? ` op ${day}` : ' morgen';
      const when = d.time ? `${on} om ${d.time}` : on;
      const svc = d.service ? ` voor uw ${d.service}` : '';
      const ask = d.askReply ? ' Antwoord 1 om te bevestigen, 2 om te annuleren.' : ' Tot dan.';
      return `Herinnering: dag ${d.firstName}, uw afspraak bij ${d.businessName} is${when}${svc}.${ask}`;
    }
    if (d.lang === 'fr') {
      const on = day ? ` le ${day}` : ' demain';
      const when = d.time ? `${on} à ${d.time}` : on;
      const svc = d.service ? ` pour votre ${d.service}` : '';
      const ask = d.askReply ? ' Répondez 1 pour confirmer, 2 pour annuler.' : ' À bientôt.';
      return `Rappel : Bonjour ${d.firstName}, votre rendez-vous chez ${d.businessName} est${when}${svc}.${ask}`;
    }
    const on = day ? ` on ${day}` : ' tomorrow';
    const when = d.time ? `${on} at ${d.time}` : on;
    const svc = d.service ? ` for your ${d.service}` : '';
    const ask = d.askReply ? ' Reply 1 to confirm, 2 to cancel.' : ' See you soon.';
    return `Reminder: Hi ${d.firstName}, your appointment at ${d.businessName} is${when}${svc}.${ask}`;
  },

  /** Réponse au « 1 »: le rendez-vous est confirmé, rien d'autre ne change. */
  reminderConfirmed: (d: { businessName: string; lang: Lang }) =>
    d.lang === 'nl'
      ? `Bedankt, uw afspraak bij ${d.businessName} is bevestigd. Tot dan.`
      : d.lang === 'fr'
      ? `Merci, votre rendez-vous chez ${d.businessName} est confirmé. À bientôt.`
      : `Thank you, your appointment at ${d.businessName} is confirmed. See you soon.`,

  /** Réponse au « 2 », SEULEMENT après l'annulation réelle en base. */
  reminderCancelled: (d: { businessName: string; businessPhone: string | null; lang: Lang }) => {
    if (d.lang === 'nl') {
      const again = d.businessPhone ? ` Voor een nieuwe afspraak: ${d.businessPhone}.` : '';
      return `Uw afspraak bij ${d.businessName} is geannuleerd.${again}`;
    }
    if (d.lang === 'fr') {
      const again = d.businessPhone ? ` Pour reprendre rendez-vous : ${d.businessPhone}.` : '';
      return `Votre rendez-vous chez ${d.businessName} est annulé.${again}`;
    }
    const again = d.businessPhone ? ` To book again, call ${d.businessPhone}.` : '';
    return `Your appointment at ${d.businessName} is cancelled.${again}`;
  },

  /** Plusieurs rendez-vous possibles: on n'annule rien au hasard. */
  reminderAmbiguous: (d: { businessName: string; businessPhone: string | null; lang: Lang }) => {
    const call = d.businessPhone ?? d.businessName;
    if (d.lang === 'nl') return `U heeft meerdere afspraken bij ${d.businessName}. Er is niets geannuleerd: bel ${call} om te zeggen welke.`;
    if (d.lang === 'fr') return `Vous avez plusieurs rendez-vous chez ${d.businessName}. Rien n'est annulé : appelez le ${call} pour préciser lequel.`;
    return `You have several appointments at ${d.businessName}. Nothing was cancelled: call ${call} to say which one.`;
  },

  /** Demande d'avis après un rendez-vous. Sollicitation: la ligne STOP est obligatoire. */
  reviewRequest: (d: { firstName: string; businessName: string; link: string; lang: Lang }) => {
    const hi = d.firstName ? ` ${d.firstName}` : '';
    if (d.lang === 'nl') return `Dag${hi}, bedankt voor uw bezoek aan ${d.businessName}. Hebt u een minuutje voor een review? ${d.link} ${STOP.nl}`;
    if (d.lang === 'fr') return `Bonjour${hi}, merci pour votre visite chez ${d.businessName}. Auriez-vous une minute pour laisser un avis ? ${d.link} ${STOP.fr}`;
    return `Hi${hi}, thank you for visiting ${d.businessName}. Would you have a minute to leave a review? ${d.link} ${STOP.en}`;
  },

  /**
   * Rappel de retour, quelques semaines après le dernier rendez-vous. C'est une
   * sollicitation : la ligne STOP est obligatoire. Sans ligne à rappeler, le
   * SMS ne part pas (l'appelant n'aurait rien à faire du message).
   */
  recall: (d: { firstName: string; businessName: string; businessPhone: string; lang: Lang }) => {
    const hi = d.firstName ? ` ${d.firstName}` : '';
    if (d.lang === 'nl') return `Dag${hi}, het is alweer even geleden sinds uw laatste bezoek aan ${d.businessName}. Tijd voor een nieuwe afspraak? Bel ${d.businessPhone}. ${STOP.nl}`;
    if (d.lang === 'fr') return `Bonjour${hi}, votre dernier rendez-vous chez ${d.businessName} date déjà d'un moment. Envie de reprendre rendez-vous ? Appelez le ${d.businessPhone}. ${STOP.fr}`;
    return `Hi${hi}, it has been a while since your last visit to ${d.businessName}. Time for a new appointment? Call ${d.businessPhone}. ${STOP.en}`;
  },

  /**
   * Un créneau libéré par une annulation, proposé à un client qui a un rendez-vous
   * plus tard. Rien n'est déplacé par ce SMS : c'est l'appel qui déplace, après
   * avoir revérifié que la place est toujours libre.
   */
  slotOffer: (d: { firstName: string; businessName: string; businessPhone: string; date: string | Date; time: string; lang: Lang }) => {
    const hi = d.firstName ? ` ${d.firstName}` : '';
    const day = bookingDate(d.date, d.lang);
    if (d.lang === 'nl') return `Dag${hi}, er is een plaats vrijgekomen bij ${d.businessName}: ${day} om ${d.time}, vroeger dan uw afspraak. Wilt u vervroegen? Bel ${d.businessPhone}, wie eerst belt krijgt de plaats. ${STOP.nl}`;
    if (d.lang === 'fr') return `Bonjour${hi}, une place s'est libérée chez ${d.businessName} : ${day} à ${d.time}, plus tôt que votre rendez-vous. Pour avancer le vôtre, appelez le ${d.businessPhone}, premier arrivé, premier servi. ${STOP.fr}`;
    return `Hi${hi}, a slot just opened at ${d.businessName}: ${day} at ${d.time}, earlier than your appointment. To move yours forward, call ${d.businessPhone}, first come, first served. ${STOP.en}`;
  },

  /** Le lendemain d'un appel qui voulait un rendez-vous et n'en a pas eu. */
  callFollowUp: (d: { firstName: string; businessName: string; businessPhone: string; lang: Lang }) => {
    const hi = d.firstName ? ` ${d.firstName}` : '';
    if (d.lang === 'nl') return `Dag${hi}, bedankt voor uw oproep naar ${d.businessName}. Wenst u nog altijd een afspraak? Bel ${d.businessPhone}, we zoeken samen een moment. ${STOP.nl}`;
    if (d.lang === 'fr') return `Bonjour${hi}, merci pour votre appel chez ${d.businessName}. Vous souhaitez toujours un rendez-vous ? Appelez le ${d.businessPhone}, nous trouverons un créneau ensemble. ${STOP.fr}`;
    return `Hi${hi}, thank you for calling ${d.businessName}. Still looking for an appointment? Call ${d.businessPhone} and we will find a time together. ${STOP.en}`;
  },

  /** L'acompte d'un rendez-vous qui vient d'être pris : transactionnel, donc sans mention STOP. */
  depositRequest: (d: { businessName: string; amount: string; link: string; lang: Lang }) => {
    if (d.lang === 'nl') return `${d.businessName}: voor uw afspraak vragen we een voorschot van ${d.amount}. Veilig betalen: ${d.link}`;
    if (d.lang === 'fr') return `${d.businessName} : un acompte de ${d.amount} est demandé pour votre rendez-vous. Paiement sécurisé : ${d.link}`;
    return `${d.businessName}: a ${d.amount} deposit is required for your appointment. Pay securely: ${d.link}`;
  },

  /**
   * No-show follow-up: the missed appointment, and how to rebook. Sent over
   * the SAME transactional channel as the booking SMS to the caller's own
   * number — no marketing line, no opt-out footer (transactional, exactly
   * like `bookingReminder` and `bookingConfirm`). Carrier-level refusals
   * (STOP / Twilio 21610) are handled by the single send path in sms.service.
   */
  bookingNoShow: (d: {
    firstName: string;
    businessName: string;
    date: string | Date;
    time: string | null;
    service: string | null;
    lang: Lang;
    businessPhone: string | null;
  }) => {
    const dateStr = bookingDate(d.date, d.lang);
    if (d.lang === 'nl') {
      const when = d.time ? ` om ${d.time}` : '';
      const svc = d.service ? ` voor uw ${d.service}` : '';
      const rebook = d.businessPhone ? ` Voor een nieuwe afspraak belt u naar ${d.businessPhone}.` : '';
      return `Dag ${d.firstName}, we hebben u gemist op uw afspraak bij ${d.businessName} (${dateStr}${when}${svc}).${rebook}`;
    }
    if (d.lang === 'fr') {
      const when = d.time ? ` à ${d.time}` : '';
      const svc = d.service ? ` pour votre ${d.service}` : '';
      const rebook = d.businessPhone ? ` Pour reprendre un rendez-vous, appelez le ${d.businessPhone}.` : '';
      return `Bonjour ${d.firstName}, nous avons manqué votre rendez-vous chez ${d.businessName} (${dateStr}${when}${svc}).${rebook}`;
    }
    const when = d.time ? ` at ${d.time}` : '';
    const svc = d.service ? ` for your ${d.service}` : '';
    const rebook = d.businessPhone ? ` To book a new slot, call ${d.businessPhone}.` : '';
    return `Hi ${d.firstName}, we missed your appointment at ${d.businessName} (${dateStr}${when}${svc}).${rebook}`;
  },
};

export type SmsTemplateKey = keyof typeof smsTemplates;
