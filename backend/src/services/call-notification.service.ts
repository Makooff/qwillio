import { emailLocale, type EmailLang } from '../utils/client-locale';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { env } from '../config/env';
import { emailService } from './email.service';
import { smsService } from './sms.service';
import { brandWrap, brandTitle, brandText, brandList, brandButton, brandSmall } from './email-template';
import { notificationCenter, inboxUsers } from './notification-center.service';
import { eventForCall } from './notification-prefs';

/**
 * « Une notification à chaque appel pris. »
 *
 * C'était écrit sur la page d'accueil et ce n'était pas vrai: le seul message
 * qui partait après un appel était le SMS de confirmation adressé au CLIENT
 * FINAL lors d'une réservation. Le propriétaire, lui, ne recevait rien tant
 * qu'il n'ouvrait pas son tableau de bord.
 *
 * Ce service comble ce trou. Trois choix structurent le reste:
 *
 *   - le SMS porte l'essentiel (qui, pourquoi, ce qui a été fait) et rien
 *     d'autre. On lit un SMS en marchant, pas un rapport;
 *   - le spam ne notifie jamais. Un bouclier qui réveille le téléphone à
 *     chaque robot n'est pas un bouclier;
 *   - le canal est réglable et bornable. Vingt appels dans la journée font
 *     vingt SMS et vingt fois le prix Twilio: le propriétaire choisit, et un
 *     plafond quotidien protège autant sa tranquillité que la facture.
 */

export type CallNotifyChannel = 'sms' | 'email' | 'both' | 'off';

export interface CallNotifyPrefs {
  channel: CallNotifyChannel;
  /** Ne notifier que les appels qui ont produit quelque chose. */
  leadsAndBookingsOnly: boolean;
  /** Plafond de SMS par jour, garde-fou de facture. */
  dailySmsCap: number;
}

const DEFAULT_PREFS: CallNotifyPrefs = {
  /* Tout actif par défaut (décision utilisateur): le SMS pour lire l'essentiel
     sans rien ouvrir, le courriel pour retrouver le détail ensuite. Chaque
     client reste libre de couper l'un, l'autre ou les deux depuis ses
     paramètres, et le plafond quotidien continue de borner la facture Twilio
     quoi qu'il arrive. */
  channel: 'both',
  leadsAndBookingsOnly: false,
  dailySmsCap: 30,
};

interface NotifiableCall {
  id: string;
  callerNumber: string | null;
  callerName: string | null;
  summary: string | null;
  outcome: string | null;
  sentiment: string | null;
  durationSeconds: number | null;
  isSpam: boolean;
  isLead: boolean;
  bookingRequested: boolean;
  /* Le rendez-vous a-t-il ÉTÉ FIXÉ, et pas seulement demandé. La distinction
     est tout ce qui sépare une bonne nouvelle d'un rappel à passer: un appelant
     qui demande un créneau et repart sans, c'est le client qui doit décrocher
     dans l'heure. La notification disait « Rendez-vous demandé » dans les deux
     cas. */
  bookingConfirmed?: boolean;
}

interface NotifiableClient {
  id: string;
  /** Le propriétaire: sans lui, seuls les membres de l'équipe sont joints. */
  userId?: string | null;
  businessName: string;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  agentLanguage?: string | null;
  country?: string | null;
  vapiConfig?: unknown;
}

export function readPrefs(client: NotifiableClient): CallNotifyPrefs {
  const cfg = client.vapiConfig as {
    callNotify?: Partial<CallNotifyPrefs>;
    notifications?: { notifEmail?: boolean; notifLeads?: boolean; notifSms?: boolean };
  } | null | undefined;
  const raw = cfg?.callNotify;

  /* LES INTERRUPTEURS DE LA PAGE COMPTE SONT ENFIN ÉCOUTÉS.
     Ils écrivent depuis toujours dans `vapiConfig.notifications`, alors que ce
     service ne lisait que `vapiConfig.callNotify`, qu'aucune interface
     n'alimente. Un client qui coupait « Notifications email » continuait donc
     de tout recevoir, et rien dans l'écran ne le lui disait: le réglage était
     décoratif.
     `callNotify` garde la priorité quand il existe, parce qu'il est plus fin
     (canal, plafond quotidien) et qu'il sert aux réglages posés à la main. */
  if (!raw) {
    const ui = cfg?.notifications;
    if (ui && (ui.notifEmail !== undefined || ui.notifLeads !== undefined || ui.notifSms !== undefined)) {
      /* ── LES DEUX CANAUX SE DÉCIDENT SÉPARÉMENT (06/10/2026) ──────────────
       *
       * Avant, seul l'email avait un interrupteur, et couper l'email laissait
       * le SMS. C'était un choix, mais il rendait impossible ce qu'un client
       * demande légitimement : « ne me texte pas, écrivez-moi ». Le SMS est
       * facturé à la pièce chez Twilio, donc c'est aussi le canal qu'on veut
       * pouvoir couper quand on en reçoit trop.
       *
       * Les deux cases se lisent donc pour elles-mêmes, et le canal est la
       * combinaison des deux. Une case ABSENTE (jamais enregistrée) vaut
       * « actif » : c'est le défaut, et c'est ce qui garde le comportement des
       * clients existants qui n'ont que `notifEmail` en base.
       *
       *   email  sms   -> canal
       *   on     on    -> both
       *   on     off   -> email
       *   off    on    -> sms
       *   off    off   -> off      (les deux coupés : plus rien)
       */
      const email = ui.notifEmail !== false;
      const sms = ui.notifSms !== false;
      const canal: CallNotifyChannel =
        email && sms ? 'both' : email ? 'email' : sms ? 'sms' : 'off';
      return {
        ...DEFAULT_PREFS,
        channel: canal,
        /* « Nouveaux leads » décoché veut dire « ne me préviens que pour ce qui
           compte », pas « ne me préviens jamais »: le filtre reste sur les
           leads et les rendez-vous. */
        leadsAndBookingsOnly: ui.notifLeads === false ? true : DEFAULT_PREFS.leadsAndBookingsOnly,
      };
    }
    return DEFAULT_PREFS;
  }
  const channel: CallNotifyChannel =
    raw.channel === 'off' || raw.channel === 'email' || raw.channel === 'both' || raw.channel === 'sms'
      ? raw.channel
      : DEFAULT_PREFS.channel;
  return {
    channel,
    leadsAndBookingsOnly: raw.leadsAndBookingsOnly === true,
    dailySmsCap:
      typeof raw.dailySmsCap === 'number' && raw.dailySmsCap >= 0 ? raw.dailySmsCap : DEFAULT_PREFS.dailySmsCap,
  };
}

/* L'alphabet GSM-7, celui qui tient 153 signes par segment. Tout ce qui en
   sort, un « ô », un « ç », un point médian, fait basculer le message entier en
   UCS-2 et divise la capacité par plus de deux. */
const GSM7 =
  /^[@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà\n\r^{}\\[~\]|€]*$/;

/* Dix signes du GSM-7 vivent dans une TABLE D'EXTENSION et coûtent deux
   septets, pas un: le crochet, l'accolade, le tilde, la barre verticale,
   l'antislash, l'accent circonflexe et l'euro. Compter les caractères plutôt
   que les septets sous-estimait donc la longueur, et une adresse contenant un
   tilde pouvait faire payer un segment de plus. */
const GSM7_EXTENDED = /[\^{}\\[~\]|€]/;

/** Longueur en SEPTETS, seule mesure qui décide du nombre de segments. */
function gsmLength(text: string): number {
  let n = 0;
  for (const ch of text) n += GSM7_EXTENDED.test(ch) ? 2 : 1;
  return n;
}

/**
 * Raccourcit une valeur qui n'a pas à occuper tout le message.
 *
 * `businessName` accepte 500 signes en base, `callerName` 255: sans borne ici,
 * un nom à rallonge remplissait le SMS à lui seul et le résumé se réduisait à
 * « ... » sans que le plafond soit tenu pour autant. Ces champs sont des
 * repères, pas le contenu.
 */
function clip(text: string, max: number): string {
  const t = (text || '').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}

/**
 * Coupe le résumé pour que le SMS ENTIER tienne dans son plafond de segments.
 *
 * Le budget portait sur le seul résumé et ignorait le nom du commerce, celui de
 * l'appelant, la durée, l'issue et le lien: un message annoncé « sous deux
 * segments » en coûtait cinq, mesuré par le test qui accompagne cette fonction.
 *
 * La limite dépend de l'alphabet, et l'alphabet dépend du texte: un résumé
 * français contient presque toujours un signe absent du GSM-7 (« contrôle »,
 * « ça »), donc 67 caractères par segment est le cas courant, pas l'exception.
 *
 * Le plafond dépend donc de l'alphabet, lui aussi: DEUX segments quand le texte
 * tient en GSM-7, TROIS quand un accent le pousse en UCS-2. Ce n'est pas une
 * faveur accordée au second cas, c'est une mesure: l'en-tête seul, nom du
 * commerce, appelant, durée, issue et lien, pèse environ 150 signes, soit plus
 * de deux segments UCS-2. Viser deux partout aurait voulu dire ne plus envoyer
 * de résumé dès qu'un « ô » apparaît.
 */
function fitSummary(prefix: string, summary: string, suffix: string): string {
  /* La mesure suit l'alphabet: septets en GSM-7, unités UTF-16 en UCS-2. */
  const sizeOf = (text: string) => (GSM7.test(text) ? gsmLength(text) : text.length);
  const limitFor = (text: string) => (GSM7.test(text) ? 2 * 153 : 3 * 67);
  const fixed = sizeOf(prefix) + sizeOf(suffix);
  let budget = limitFor(prefix + summary + suffix) - fixed;
  if (sizeOf(summary) <= budget) return summary;
  /* Couper peut retirer le caractère qui imposait UCS-2, ce qui rouvre du
     budget: on recalcule une fois, jamais en boucle. */
  let short = `${summary.slice(0, Math.max(0, budget - 3))}...`;
  budget = limitFor(prefix + short + suffix) - fixed;
  if (sizeOf(summary) <= budget) return summary;
  short = `${summary.slice(0, Math.max(0, budget - 3))}...`;
  return short;
}

/** Un libellé dans la langue du client, les trois écrits côte à côte. */
function tr(l: EmailLang, fr: string, nl: string, en: string): string {
  return l === 'fr' ? fr : l === 'nl' ? nl : en;
}

/** « 2 min 14 » plutôt que « 134 s ». */
function duration(seconds: number | null, l: EmailLang): string {
  const s = Math.max(0, Math.round(seconds ?? 0));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const rest = String(s % 60).padStart(2, '0');
  return tr(l, `${m} min ${rest}`, `${m} min ${rest}`, `${m}m ${rest}s`);
}

function outcomeLabel(outcome: string | null, l: EmailLang): string {
  switch (outcome) {
    case 'lead_captured': return tr(l, 'Coordonnées prises', 'Gegevens genoteerd', 'Details taken');
    case 'transferred': return tr(l, 'Transféré', 'Doorverbonden', 'Transferred');
    case 'booking': return tr(l, 'Rendez-vous pris', 'Afspraak gemaakt', 'Appointment booked');
    case 'info': return tr(l, 'Renseignement', 'Inlichting', 'Information');
    default: return tr(l, 'Appel traité', 'Oproep beantwoord', 'Call handled');
  }
}

class CallNotificationService {
  /**
   * Prévenir le propriétaire d'un appel qui vient de se terminer.
   *
   * Jamais await par l'appelant: la fin d'appel ne doit pas attendre Twilio.
   * Toute erreur est absorbée, un SMS raté ne fait pas perdre l'appel.
   */
  async notify(client: NotifiableClient, call: NotifiableCall): Promise<{ sms: boolean; email: boolean }> {
    const none = { sms: false, email: false };

    // Le spam ne réveille personne. C'est la raison d'être du bouclier.
    if (call.isSpam) return none;

    const l = emailLocale(client);
    const link = `${env.FRONTEND_URL?.split(',')[0] || 'https://qwillio.com'}/dashboard/calls`;
    const event = eventForCall(call);

    /* Chaque membre a SES préférences (`notification-prefs.ts`). Le
       propriétaire garde une exception: un `callNotify` posé à la main (canal,
       plafond) reste prioritaire pour lui, comme avant. */
    const recipients = await notificationCenter.recipients({
      id: client.id,
      userId: client.userId ?? null,
      contactEmail: client.contactEmail,
      contactPhone: client.contactPhone,
      vapiConfig: client.vapiConfig,
    }).catch(err => {
      logger.warn(`[CallNotify] destinataires illisibles: ${(err as Error).message}`);
      return [];
    });

    if (event !== 'call' && recipients.length > 0) {
      await notificationCenter.recordInbox(
        client.id,
        inboxUsers(recipients),
        event,
        {
          caller: call.callerName || call.callerNumber || null,
          callId: call.id,
          outcome: call.outcome,
          bookingRequested: call.bookingRequested,
          bookingConfirmed: !!call.bookingConfirmed,
        },
        '/dashboard/calls',
      );
    }

    const legacy = readPrefs(client);
    const manualOverride = !!(client.vapiConfig as { callNotify?: unknown } | null | undefined)?.callNotify;
    let anySms = false;
    let anyEmail = false;

    /* Fiche sans propriétaire résolu (anciens comptes, tests): le contact de la
       fiche reste joint selon l'ancienne règle, pour ne rien perdre. */
    type Target = { isOwner: boolean; email: string | null; phone: string | null; prefs: (typeof recipients)[number]['prefs'] | null };
    const targets: Target[] = recipients.length > 0
      ? recipients
      : [{ isOwner: true, email: client.contactEmail, phone: client.contactPhone, prefs: null }];

    for (const r of targets) {
      let wantsSms: boolean;
      let wantsEmail: boolean;
      if (r.isOwner && (manualOverride || !r.prefs)) {
        if (legacy.channel === 'off') continue;
        if (legacy.leadsAndBookingsOnly && !call.isLead && !call.bookingRequested) continue;
        wantsSms = legacy.channel === 'sms' || legacy.channel === 'both';
        wantsEmail = legacy.channel === 'email' || legacy.channel === 'both';
      } else if (r.prefs) {
        wantsSms = r.prefs[event].sms;
        wantsEmail = r.prefs[event].email;
      } else {
        continue;
      }
      if (wantsSms && r.phone && await this.sendSms(client, r.phone, call, legacy, l, link)) anySms = true;
      if (wantsEmail && r.email && await this.sendEmail(client, r.email, call, l, link)) anyEmail = true;
    }
    return { sms: anySms, email: anyEmail };
  }

  private async sendSms(
    client: NotifiableClient,
    to: string,
    call: NotifiableCall,
    prefs: CallNotifyPrefs,
    l: EmailLang,
    link: string,
  ): Promise<boolean> {
    /* Plafond quotidien: compté sur les SMS RÉELLEMENT envoyés de ce type, pas
       sur les appels reçus. Un jour d'affluence coûterait sinon autant en
       Twilio qu'en minutes de voix. */
    if (prefs.dailySmsCap > 0) {
      const since = new Date();
      since.setHours(0, 0, 0, 0);
      const sentToday = await prisma.smsLog.count({
        where: { clientId: client.id, messageType: 'call_notification', status: 'sent', createdAt: { gte: since } },
      }).catch(() => 0);
      if (sentToday >= prefs.dailySmsCap) {
        logger.info(`[CallNotify] plafond quotidien atteint pour ${client.businessName} (${sentToday})`);
        return false;
      }
    }

    const who = call.callerName || call.callerNumber || tr(l, 'Numéro masqué', 'Verborgen nummer', 'Unknown number');
    const summary = (call.summary || '').replace(/\s+/g, ' ').trim();

    /* La ligne qui appelle une action passe EN TÊTE du SMS: un rendez-vous
       demandé et non fixé se lit sur l'écran verrouillé, sans ouvrir le
       message, ce qui est le seul endroit où il sera vu à temps. */
    /* Les accents sont RENDUS: « é », « è », « à » appartiennent à l'alphabet
       GSM-7, contrairement au pictogramme et au tiret cadratin qui, eux, sont
       partis. Les retirer ne faisait donc rien gagner et donnait un français
       fautif au client. */
    const alert = call.bookingRequested && !call.bookingConfirmed
      ? tr(l, 'RDV demandé, non fixé : à rappeler\n', 'Afspraak gevraagd, niet vastgelegd: terugbellen\n', 'Appointment requested, not booked: call back\n')
      : '';

    /* Le séparateur est un TIRET, plus le point médian: U+00B7 n'appartient pas
       à l'alphabet GSM-7, et un seul caractère hors alphabet bascule TOUT le
       message en UCS-2, où un segment ne porte plus que 67 signes au lieu de
       153. Trois points médians par SMS suffisaient à faire payer le double. */
    const sep = ' - ';
    /* Les champs libres sont BORNÉS avant d'entrer dans le message: la base
       accepte 500 signes de raison sociale et 255 de nom d'appelant, de quoi
       dépasser le plafond à eux seuls, quel que soit le sort du résumé. */
    const line2 = `${clip(who, 32)}${sep}${duration(call.durationSeconds, l)}${sep}${outcomeLabel(call.outcome, l)}`;
    const prefix = `Qwillio${sep}${clip(client.businessName, 40)}\n${alert}${line2}\n`;
    const suffix = `\n${link}`;
    const body = prefix + fitSummary(prefix, summary, suffix) + suffix;

    try {
      const r = await smsService.sendSMS(to, body, {
        messageType: 'call_notification',
        clientId: client.id,
      });
      return r.success;
    } catch (error) {
      logger.warn(`[CallNotify] SMS à ${to} échoué:`, error);
      return false;
    }
  }

  private async sendEmail(
    client: NotifiableClient,
    to: string,
    call: NotifiableCall,
    l: EmailLang,
    link: string,
  ): Promise<boolean> {

    const who = call.callerName || call.callerNumber || tr(l, 'Numéro masqué', 'Verborgen nummer', 'Unknown number');
    const facts = [
      `${tr(l, 'Appelant : ', 'Beller: ', 'Caller: ')}<strong>${who}</strong>`,
      `${tr(l, 'Durée : ', 'Duur: ', 'Duration: ')}${duration(call.durationSeconds, l)}`,
      `${tr(l, 'Issue : ', 'Resultaat: ', 'Outcome: ')}${outcomeLabel(call.outcome, l)}`,
    ];
    if (call.bookingRequested) {
      facts.push(
        call.bookingConfirmed
          ? tr(l, '<strong>Rendez-vous fixé</strong>', '<strong>Afspraak vastgelegd</strong>', '<strong>Appointment booked</strong>')
          : tr(l,
            '<strong>Rendez-vous demandé, NON fixé</strong> : à rappeler',
            '<strong>Afspraak gevraagd, NIET vastgelegd</strong>: terugbellen',
            '<strong>Appointment requested, NOT booked</strong>: needs a call back'),
      );
    }
    if (call.isLead) facts.push(tr(l, '<strong>Lead qualifié</strong>', '<strong>Gekwalificeerde lead</strong>', '<strong>Qualified lead</strong>'));

    const html = brandWrap({
      lang: l,
      title: tr(l, `Appel pris · ${client.businessName}`, `Oproep beantwoord · ${client.businessName}`, `Call handled · ${client.businessName}`),
      preheader: (call.summary || '').slice(0, 140),
      body: [
        brandTitle(tr(l, 'Un appel vient d’être pris', 'Er werd net een oproep beantwoord', 'A call was just handled')),
        brandText(call.summary || tr(l, 'Pas de résumé disponible.', 'Geen samenvatting beschikbaar.', 'No summary available.')),
        brandList(facts),
        brandButton(tr(l, 'Écouter et lire le transcript', 'Beluisteren en transcript lezen', 'Listen and read the transcript'), link),
        brandSmall('Qwillio'),
      ].join(''),
    });

    try {
      await emailService.send({
        to,
        subject: tr(l,
          `${who} vient d’appeler ${client.businessName}`,
          `${who} belde net naar ${client.businessName}`,
          `${who} just called ${client.businessName}`),
        html,
        tags: [{ name: 'campaign', value: 'call_notification' }],
      });
      return true;
    } catch (error) {
      logger.warn(`[CallNotify] courriel à ${to} échoué:`, error);
      return false;
    }
  }
}

export const callNotificationService = new CallNotificationService();
