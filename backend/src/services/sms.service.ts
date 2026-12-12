import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { env } from '../config/env';
import { smsTemplates } from './sms-templates';
import { toE164 } from '../utils/sms-e164';
import { detectLanguage, getAgentName } from '../config/vapi-templates';
import type { Lang as SmsLang } from './sms-templates';

export class SmsService {
  private twilioClient: any = null;

  /**
   * Le numéro d'ENVOI: la ligne du client d'abord, la plateforme en repli.
   *
   * Un client reçoit une ligne belge mobile à l'inscription (stock acheté
   * d'avance, chez Twilio, importée chez Vapi pour la voix). Cette ligne porte
   * le SMS: l'appelant reçoit la confirmation DU numéro qu'il vient
   * d'appeler, et personne ne pose rien à la main. `TWILIO_PHONE_NUMBER`
   * reste le repli, pour la ligne partagée des essais. Seul le type `mobile`
   * envoie: un numéro local ou gratuit belge ne porte pas le SMS.
   */
  async senderFor(clientId?: string | null): Promise<string | null> {
    if (clientId) {
      try {
        const line = await prisma.phoneNumberStock.findFirst({
          where: { clientId, status: 'assigned', numberType: 'mobile', twilioSid: { not: null } },
          select: { number: true },
        });
        if (line?.number) return line.number;
      } catch {
        /* Base indisponible: le repli plateforme vaut mieux qu'aucun SMS. */
      }
    }
    return env.TWILIO_PHONE_NUMBER || null;
  }

  /**
   * Le pays du client, pour convertir un numéro en forme nationale.
   *
   * Lu en base et MIS EN CACHE : `sendSMS` est appelé depuis des chemins qui ne
   * doivent pas attendre (une alerte de lead, une confirmation de réservation en
   * fin d'appel), et le pays d'un client ne change pas en cours de journée.
   *
   * Rend `null` plutôt que de lever : un pays inconnu fait retomber `toE164` sur
   * son comportement d'avant — un numéro international passe, un numéro
   * national ambigu est refusé avec sa raison dans le log.
   */
  private paysCache = new Map<string, string | null>();

  private async paysDuClient(clientId?: string | null): Promise<string | null> {
    if (!clientId) return null;
    if (this.paysCache.has(clientId)) return this.paysCache.get(clientId) ?? null;
    try {
      const c = await prisma.client.findUnique({
        where: { id: clientId },
        select: { country: true },
      });
      const pays = c?.country || null;
      this.paysCache.set(clientId, pays);
      return pays;
    } catch {
      return null;
    }
  }

  private getTwilioClient() {
    if (this.twilioClient) return this.twilioClient;
    try {
      const twilio = require('twilio');
      // Primary auth: Account SID + Auth Token
      if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN) {
        this.twilioClient = twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
        return this.twilioClient;
      }
      // Fallback: API Key (SK…) + Secret. Twilio's Node SDK still needs
      // the Account SID for the request URL — derive it from any AC…
      // value present in the env (some deployments mis-name vars).
      if (env.TWILIO_API_KEY_SID && env.TWILIO_API_KEY_SECRET) {
        const possibleAcSid =
          env.TWILIO_ACCOUNT_SID ||
          Object.values(process.env).find(v => typeof v === 'string' && /^AC[a-f0-9]{32}$/.test(v));
        if (possibleAcSid) {
          this.twilioClient = twilio(env.TWILIO_API_KEY_SID, env.TWILIO_API_KEY_SECRET, { accountSid: possibleAcSid });
          return this.twilioClient;
        }
        logger.warn('[SMS] TWILIO_API_KEY_SID/SECRET set but no TWILIO_ACCOUNT_SID found — cannot init Twilio client');
      } else {
        logger.warn('[SMS] Twilio not configured (need TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN, or TWILIO_API_KEY_SID + SECRET + accountSid)');
      }
    } catch (e: any) {
      logger.warn('Twilio SDK init failed, SMS disabled:', e?.message);
    }
    return this.twilioClient;
  }

  /**
   * Le client a-t-il demandé WhatsApp plutôt que le SMS ?
   *
   * Lu à l'envoi et non mis en cache: le réglage change depuis le tableau de
   * bord, et un message parti sur le mauvais canal se remarque tout de suite.
   * Silencieux en cas d'échec: une base indisponible ne doit pas empêcher un
   * SMS de partir.
   */
  private async prefersWhatsApp(clientId?: string): Promise<boolean> {
    if (!clientId) return false;
    try {
      const client = await prisma.client.findUnique({
        where: { id: clientId },
        select: { vapiConfig: true },
      });
      const cfg = (client?.vapiConfig ?? {}) as Record<string, unknown>;
      return cfg.notificationChannel === 'whatsapp';
    } catch {
      return false;
    }
  }

  /**
   * Send an SMS via Twilio — ou sur WhatsApp, si le client l'a demandé.
   *
   * Un seul point d'entrée pour les deux canaux, volontairement: les quinze
   * appelants de cette méthode n'ont pas à savoir lequel est actif, et un
   * second chemin d'envoi finirait par diverger de celui-ci.
   *
   * LA RÈGLE, et elle prime sur la préférence du client: **un message ne se
   * perd jamais**. WhatsApp refuse un type sans modèle approuvé, et peut
   * échouer pour dix raisons qui ne nous regardent pas. Dans tous ces cas on
   * envoie le SMS. Une confirmation de rendez-vous qui n'arrive pas coûte un
   * rendez-vous; la même arrivée par SMS plutôt que par WhatsApp ne coûte rien.
   */
  async sendSMS(
    to: string,
    body: string,
    metadata?: {
      messageType?: string;
      prospectId?: string;
      clientId?: string;
      /** Variables du modèle WhatsApp, dans l'ordre approuvé par Meta. */
      whatsappVariables?: Record<string, string>;
    },
  ): Promise<{ success: boolean; messageId?: string; error?: string; channel?: 'sms' | 'whatsapp' }> {
    if (!env.SMS_ENABLED) {
      logger.debug('SMS disabled, skipping send');
      return { success: false, error: 'SMS_ENABLED=false' };
    }
    /* Twilio veut E.164 avec le « + »; le numéro de l'appelant arrive réduit à
       ses chiffres (« 32483620980 », refusé 21211 le 12/09/2026).

       ET SOUVENT EN FORME NATIONALE. Un appelant belge dit « 0483620980 », et
       sans pays ce numéro ne se convertit pas : la réservation existait, le SMS
       de confirmation ne partait nulle part, et rien ne le disait à l'appelant.
       On lit donc le pays du client — celui qui reçoit la confirmation est dans
       le pays de la ligne qu'il a appelée. */
    const pays = await this.paysDuClient(metadata?.clientId);
    const dest = toE164(to, pays) ?? toE164(to);
    if (!dest) {
      logger.warn(`[SMS] destinataire illisible: « ${to} » (pays: ${pays || 'inconnu'})`);
      return { success: false, error: `invalid_to: ${to}` };
    }
    to = dest;

    if (metadata?.messageType && await this.prefersWhatsApp(metadata.clientId)) {
      const { whatsAppService } = await import('./whatsapp.service');
      const wa = await whatsAppService.sendTemplate({
        to,
        messageType: metadata.messageType,
        variables: metadata.whatsappVariables,
        clientId: metadata.clientId,
        body,
      });
      if (wa.sent) return { success: true, channel: 'whatsapp' };
      logger.info(`[SMS] WhatsApp indisponible (${wa.reason}) pour « ${metadata.messageType} »: envoi par SMS`);
    }

    const client = this.getTwilioClient();
    if (!client) {
      const msg = 'Twilio client not initialized — set TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN';
      logger.warn(`[SMS] ${msg}`);
      return { success: false, error: msg };
    }
    const from = await this.senderFor(metadata?.clientId);
    /* ── PAR LE SERVICE DE MESSAGERIE QUAND IL EXISTE (05/10/2026) ──────────
     *
     * Le motif d'échec, répété 15 fois entre le 30/09 et le 05/10, toujours le
     * même, y compris sur des appels par ailleurs réussis :
     *
     *   SMS send failed: 'From' phone number routing configuration is incorrect
     *   [Twilio 21663]
     *
     * Ce n'est pas le DESTINATAIRE qui gênait, c'est l'EXPÉDITEUR : un numéro
     * mobile belge (04xx) passé en `from` nu n'a pas de route d'envoi chez
     * Twilio. Le numéro existe, il porte la voix, et il refuse le SMS tant
     * qu'aucun service de messagerie ne le déclare comme expéditeur.
     *
     * Un Messaging Service (`MG…`) est exactement la pièce qui manquait : il
     * regroupe des expéditeurs et porte la route. Quand son SID est configuré,
     * on envoie PAR LUI et on ne passe plus `from` du tout — Twilio choisit
     * l'expéditeur dans le pool.
     *
     * `from` reste en repli, et pas par élégance : les clients qui ont leur
     * propre ligne mobile doivent pouvoir envoyer depuis LEUR numéro, et un
     * envoi via service imposerait celui du pool. On ne dégrade donc rien de ce
     * qui marchait : tant que `TWILIO_MESSAGING_SERVICE_SID` est vide, le
     * comportement d'avant est intégralement conservé.
     */
    const serviceSid = env.TWILIO_MESSAGING_SERVICE_SID || '';
    if (!serviceSid && !from) {
      logger.warn('[SMS] aucun expéditeur: ni ligne mobile du client, ni TWILIO_PHONE_NUMBER');
      return { success: false, error: 'no SMS sender' };
    }

    try {
      const message = await client.messages.create(
        serviceSid ? { body, to, messagingServiceSid: serviceSid } : { body, to, from: from as string },
      );

      logger.info(`SMS sent to ${to}: ${message.sid}`);

      // Log SMS attempt
      await prisma.smsLog.create({
        data: {
          to,
          body: body.substring(0, 1600),
          messageType: metadata?.messageType || 'unknown',
          twilioSid: message.sid,
          status: 'sent',
          prospectId: metadata?.prospectId || null,
          clientId: metadata?.clientId || null,
        },
      }).catch((err: any) => logger.warn('Failed to log SMS:', err));

      // Track cost in daily analytics
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      await prisma.analyticsDaily.upsert({
        where: { date: today },
        update: {
          smsSent: { increment: 1 },
          costTwilioSms: { increment: 0.0079 }, // ~$0.0079 per SMS in US
        },
        create: {
          date: today,
          smsSent: 1,
          costTwilioSms: 0.0079,
        },
      });

      return { success: true, messageId: message.sid };
    } catch (error: any) {
      // Surface the actual Twilio error so debug is fast.
      // Common ones:
      //   21408 — "Permission to send an SMS has not been enabled for the region indicated by the 'To' number"
      //   21211 — Invalid 'To' phone number
      //   21606 — 'From' number is not a valid, SMS-capable Twilio phone number
      //   21610 — STOP from recipient
      //   20003 — Authentication Error (bad SID / token)
      const code = error?.code ? ` [Twilio ${error.code}]` : '';
      const msg = `${error?.message || 'Twilio error'}${code}`;
      logger.error(`SMS send failed to ${to}: ${msg}`);

      // Log failed SMS attempt
      await prisma.smsLog.create({
        data: {
          to,
          body: body.substring(0, 1600),
          messageType: metadata?.messageType || 'unknown',
          status: 'failed',
          errorMsg: msg.slice(0, 500),
          prospectId: metadata?.prospectId || null,
          clientId: metadata?.clientId || null,
        },
      }).catch((err: any) => logger.warn('Failed to log SMS error:', err));

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      await prisma.analyticsDaily.upsert({
        where: { date: today },
        update: { smsFailed: { increment: 1 } },
        create: { date: today, smsFailed: 1 },
      });

      return { success: false, error: msg };
    }
  }

  /**
   * Send post-call SMS based on outcome
   */
  async sendPostCallSMS(prospect: {
    phone: string | null;
    businessName: string;
    contactName: string | null;
    smsOptedOut?: boolean;
  }, callOutcome: string, registrationUrl?: string): Promise<boolean> {
    if (!prospect.phone || prospect.smsOptedOut) return false;

    const lang = detectLanguage(prospect.phone);
    const firstName = (prospect.contactName?.split(' ')[0]) || (lang === 'fr' ? 'à vous' : 'there');
    const agentName = getAgentName(lang);
    const registrationLink = registrationUrl || 'https://qwillio.com/register';

    let body: string;
    switch (callOutcome) {
      case 'qualified':
      case 'interested':
        body = smsTemplates.interested({ firstName, agentName, registrationLink, lang });
        break;
      case 'callback_later':
        body = smsTemplates.callback({ firstName, agentName, lang });
        break;
      case 'voicemail':
      case 'no-answer':
        body = smsTemplates.noanswer({ firstName, agentName, businessName: prospect.businessName, lang });
        break;
      default:
        return false; // Don't SMS for not_interested, wrong_number, etc.
    }

    const result = await this.sendSMS(prospect.phone, body);
    return result.success;
  }

  /**
   * Send SMS fallback when email bounces or no open after 24h.
   * Asks the prospect to reply with their correct email address.
   */
  async sendEmailFallbackSMS(prospect: {
    phone: string | null;
    businessName: string;
    contactName: string | null;
    smsOptedOut?: boolean;
  }, reason: 'bounce' | 'no_open'): Promise<boolean> {
    if (!prospect.phone || prospect.smsOptedOut) return false;

    const lang = detectLanguage(prospect.phone);
    const firstName = (prospect.contactName?.split(' ')[0]) || (lang === 'fr' ? 'à vous' : 'there');
    const agentName = getAgentName(lang);
    const body = reason === 'bounce'
      ? smsTemplates.emailBounce({ firstName, agentName, businessName: prospect.businessName, lang })
      : smsTemplates.emailNoOpen({ firstName, agentName, businessName: prospect.businessName, lang });

    const result = await this.sendSMS(prospect.phone, body);
    return result.success;
  }

  /**
   * Send final SMS to exhausted prospects (max call attempts reached, no answer)
   * Gives them a way to engage on their own terms.
   */
  async sendExhaustedSMS(prospect: {
    phone: string | null;
    businessName: string;
    contactName: string | null;
    smsOptedOut?: boolean;
  }): Promise<boolean> {
    if (!prospect.phone || prospect.smsOptedOut) return false;

    const lang = detectLanguage(prospect.phone);
    const firstName = (prospect.contactName?.split(' ')[0]) || (lang === 'fr' ? 'à vous' : 'there');
    const body = smsTemplates.exhausted({ firstName, agentName: getAgentName(lang), businessName: prospect.businessName, lang });

    const result = await this.sendSMS(prospect.phone, body);
    return result.success;
  }
  /**
   * Send booking confirmation SMS to customer right after appointment is booked.
   */
  async sendBookingConfirmationSMS(booking: {
    customerPhone: string;
    customerName: string;
    businessName: string;
    bookingDate: string;
    bookingTime: string | null;
    serviceType: string | null;
    /** Le lien « ajouter à l'agenda » (fichier .ics public de la réservation). */
    calendarUrl?: string;
    /** La langue de l'AGENT quand elle est connue: c'est celle de l'appel. */
    lang?: SmsLang;
    clientId?: string;
  }): Promise<boolean> {
    if (!booking.customerPhone) return false;

    const lang = booking.lang ?? detectLanguage(booking.customerPhone);
    const firstName = (booking.customerName?.split(' ')[0]) || (lang === 'fr' ? 'à vous' : lang === 'nl' ? '' : 'there');

    const body = smsTemplates.bookingConfirm({
      firstName,
      businessName: booking.businessName,
      date: booking.bookingDate,
      time: booking.bookingTime,
      service: booking.serviceType,
      lang,
      calendarUrl: booking.calendarUrl,
    });

    const result = await this.sendSMS(booking.customerPhone, body, { messageType: 'booking_confirmation', clientId: booking.clientId });
    if (result.success) {
      logger.info(`Booking confirmation SMS sent to ${booking.customerPhone} for ${booking.businessName}`);
    }
    return result.success;
  }

  /**
   * Send booking reminder SMS 24h before appointment.
   *
   * `clientId` n'est pas optionnel en pratique: sans lui, le point d'envoi
   * ne peut ni convertir un numéro NATIONAL dans le pays du commerce, ni
   * choisir la ligne mobile du client comme expéditeur, ni rattacher le
   * message au client dans `sms_log`. Ces trois pertes étaient réelles:
   * le rappel 24 h partait sans aucune de ces métadonnées.
   */
  async sendBookingReminderSMS(booking: {
    customerPhone: string;
    customerName: string;
    businessName: string;
    bookingDate: string;
    bookingTime: string | null;
    serviceType: string | null;
    clientId?: string;
    /** La langue du commerce (`emailLocale(client)`), sinon devinée du numéro. */
    lang?: SmsLang;
    /** Demande « 1 = confirmer, 2 = annuler » (seulement si les réponses nous arrivent). */
    askReply?: boolean;
  }): Promise<boolean> {
    if (!booking.customerPhone) return false;

    const lang = booking.lang ?? detectLanguage(booking.customerPhone);
    const firstName = (booking.customerName?.split(' ')[0]) || (lang === 'fr' ? 'à vous' : lang === 'nl' ? '' : 'there');

    const body = smsTemplates.bookingReminder({
      firstName,
      businessName: booking.businessName,
      time: booking.bookingTime,
      service: booking.serviceType,
      lang,
      date: booking.bookingDate,
      askReply: booking.askReply,
    });

    const result = await this.sendSMS(booking.customerPhone, body, {
      /* Le type dédié compte: c'est lui qui déclenche la préférence
         WhatsApp ET le bon modèle approuvé Meta. Le confondre avec
         `booking_confirmed` enverrait le mauvais gabarit. */
      messageType: 'booking_reminder',
      clientId: booking.clientId,
    });
    if (result.success) {
      logger.info(`Booking reminder SMS sent to ${booking.customerPhone} for ${booking.businessName}`);
    }
    return result.success;
  }

  /**
   * Relance d'absence (2 h après l'heure dite), quand le client n'a pas de
   * courriel. Canal TRANSACTIONNEL, jamais marketing: c'est le même numéro
   * qui vient de recevoir le rappel 24 h, et le STOP porteur reste géré par
   * le point d'envoi unique (`sendSMS`, erreur Twilio 21610).
   */
  async sendNoShowRescheduleSMS(booking: {
    customerPhone: string;
    customerName: string;
    businessName: string;
    bookingDate: string;
    bookingTime: string | null;
    serviceType: string | null;
    businessPhone: string | null;
    clientId?: string;
    /** La langue du commerce (`emailLocale(client)`), sinon devinée du numéro. */
    lang?: SmsLang;
  }): Promise<boolean> {
    if (!booking.customerPhone) return false;

    const lang = booking.lang ?? detectLanguage(booking.customerPhone);
    const firstName = (booking.customerName?.split(' ')[0]) || (lang === 'fr' ? 'à vous' : lang === 'nl' ? '' : 'there');

    const body = smsTemplates.bookingNoShow({
      firstName,
      businessName: booking.businessName,
      date: booking.bookingDate,
      time: booking.bookingTime,
      service: booking.serviceType,
      lang,
      businessPhone: booking.businessPhone,
    });

    /* `booking_no_show` est un type À PART de `booking_reminder`: le gabarit
       WhatsApp approuvé par Meta n'est pas le même (le contenu l'est
       explicitement: absence constatée + numéro pour reprendre rendez-vous),
       et l'attribuer au type « rappel » aurait envoyé le mauvais modèle —
       voire, sans type, aucune métadonnée du tout: pas de pays pour la
       conversion nationale, pas de ligne du client comme expéditeur, aucun
       rattachement dans `sms_log`. */
    const result = await this.sendSMS(booking.customerPhone, body, {
      messageType: 'booking_no_show',
      clientId: booking.clientId,
    });
    if (result.success) {
      logger.info(`No-show follow-up SMS sent to ${booking.customerPhone} for ${booking.businessName}`);
    }
    return result.success;
  }
}

export const smsService = new SmsService();
