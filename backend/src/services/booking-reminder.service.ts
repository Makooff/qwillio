import { emailLocale, asEmailLang, type EmailLang } from '../utils/client-locale';
import { phoneForms } from '../utils/phone-forms';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { emailService } from './email.service';
import { discordService } from './discord.service';
import { smsService } from './sms.service';
import { businessTimezone, ymdOf, zonedInstant } from '../utils/zoned-time';
import { env } from '../config/env';
import { reminderDue, reminderSendAt } from './sms-automation/schedule';
import { isOptedOut, settingsFor } from './sms-automation/settings';

/**
 * LA LANGUE DU SMS: celle de L'APPELANT quand on la connaît, sinon celle du
 * commerce. `CallerMemory.language` est écrite en fin d'appel par le moteur
 * vocal (la langue dans laquelle l'appel s'est réellement tenu): un client
 * néerlandophone d'un commerce francophone reçoit son rappel en néerlandais.
 * Lecture sur les écritures du numéro (`phoneForms`), et tout échec retombe
 * sur la langue du commerce: un rappel qui part vaut mieux qu'un rappel bloqué
 * par une lecture de préférence.
 */
export async function smsLangFor(
  client: { id: string; agentLanguage?: string | null; country?: string | null },
  phone: string | null | undefined,
): Promise<EmailLang> {
  const fallback = emailLocale(client);
  if (!phone) return fallback;
  try {
    const mem = await prisma.callerMemory.findFirst({
      where: { clientId: client.id, callerNumber: { in: phoneForms(phone) }, language: { not: null } },
      select: { language: true },
    });
    return mem?.language ? asEmailLang(mem.language, fallback) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * L'INSTANT réel d'un rendez-vous, ou null si l'heure est illisible.
 *
 * `bookingDate` porte le JOUR, posé à MIDI UTC — une convention voulue, qui
 * fait que l'index unique anti-double-réservation compare des dates
 * comparables. L'heure vit à part, en chaîne, et elle est MURALE: « 14:30 »
 * veut dire 14 h 30 chez le client, pas en UTC.
 *
 * Comparer `bookingDate` à `Date.now()` — ce que faisait la fenêtre de rappel
 * — revient donc à comparer midi à l'heure qu'il est. Conséquence mesurable:
 * un rendez-vous AUJOURD'HUI à 20 h porte une date à midi, déjà passée dès
 * 13 h, et ne reçoit JAMAIS de rappel. Dans l'autre sens, un rendez-vous
 * après-demain matin peut entrer dans la fenêtre trop tôt. Le décalage va
 * jusqu'à douze heures, et personne ne s'en aperçoit: un rappel qui manque
 * ne fait aucun bruit.
 *
 * `null` plutôt qu'une heure par défaut: rappeler à midi un rendez-vous dont
 * on ignore l'heure, c'est affirmer quelque chose de faux à quelqu'un qui
 * nous croira.
 */
export function bookingInstant(
  booking: { bookingDate: Date; bookingTime: string | null },
  timezone: string,
): Date | null {
  const raw = (booking.bookingTime ?? '').trim();
  /* « 14:30 », « 9:05 », et la forme parlée « 14h30 » que le portail laisse
     parfois passer. Le reste est illisible, et le dire vaut mieux que le
     deviner. */
  const m = /^(\d{1,2})[:hH](\d{2})$/.exec(raw);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  const hhmm = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  const instant = zonedInstant(ymdOf(booking.bookingDate), hhmm, timezone);
  return Number.isNaN(instant.getTime()) ? null : instant;
}


/** Au-delà, le rendez-vous est trop vieux pour qu'une relance ait du sens. */
const NO_SHOW_WINDOW_MS = 24 * 60 * 60 * 1000;

export class BookingReminderService {

  // ═══════════════════════════════════════════════════════════
  // PROCESS BOOKING REMINDERS - Called by CRON every hour
  // Sends email reminders to customers 24h before their booking
  // ═══════════════════════════════════════════════════════════
  async processBookingReminders(now: Date = new Date()): Promise<number> {
    /* LA PRÉSÉLECTION PORTE SUR LE JOUR, LARGE.
       Le jour est à midi UTC et l'heure est murale, donc un rendez-vous à
       portée de rappel peut porter la date d'hier comme celle de demain selon
       le fuseau du commerce. On ratisse donc ±36 h et on tranche en mémoire,
       une fois l'instant reconstruit: filtrer finement en SQL demanderait au
       moteur de connaître le fuseau de chaque client. */
    const margin = 36 * 60 * 60 * 1000;
    /* Le rappel part la VEILLE à l'heure choisie: à minuit, il vise un
       rendez-vous jusqu'à 48 h plus loin, d'où la borne haute élargie. */
    const ahead = 60 * 60 * 60 * 1000;

    const upcomingBookings = await prisma.clientBooking.findMany({
      where: {
        bookingDate: {
          gte: new Date(now.getTime() - margin),
          lte: new Date(now.getTime() + ahead),
        },
        status: 'confirmed',
        /* PLUS AUCUN FILTRE DE FORFAIT: LE RAPPEL EST DANS LE SOCLE.
           Il était réservé à Pro et Enterprise par un tableau écrit ici
           même, dans le service d'envoi — pas dans `plan-features.ts`, le
           seul endroit où un droit de forfait a le droit de vivre. La
           restriction ne figurait donc ni dans ce qui est vendu ni dans ce
           qui est autorisé, et un commerce en Solo perdait le message qui
           fait revenir ses clients sans l'avoir jamais vu proposé.
           Le plafond n'est plus le forfait mais le `take` plus bas:
           cinquante rappels par passage horaire, et les lignes servies
           sortent du `OR` au passage suivant. */
        OR: [
          { reminderSent: false, customerEmail: { not: null } },
          { smsReminderSent: false, customerPhone: { not: null } },
        ],
      },
      include: {
        client: {
          select: {
            /* L'id compte autant que le nom: c'est lui qui donne au point
               d'envoi SMS le pays (conversion d'un numéro national), la ligne
               mobile du client comme expéditeur, la préférence WhatsApp et le
               rattachement dans `sms_log`. Sans lui, le rappel partait
               dégradé et rien ne le disait. */
            id: true,
            businessName: true,
            businessType: true,
            contactPhone: true,
            vapiPhoneNumber: true,
            planType: true,
            /* Ce qu'il faut pour connaître le fuseau du commerce, et donc
               l'heure réelle du rendez-vous. */
            onboardingData: true,
            country: true,
            city: true,
            agentLanguage: true,
          },
        },
      },
      /* Les rendez-vous pas encore dus restent dans le lot jusqu'à leur veille:
         un plafond bas les laisserait affamer ceux qui le sont. */
      take: 500,
      orderBy: { bookingDate: 'asc' },
    });

    if (upcomingBookings.length === 0) return 0;

    const settings = await settingsFor(Array.from(new Set(upcomingBookings.map((b) => b.client.id))));

    let sent = 0;

    for (const booking of upcomingBookings) {
      /* LA FENÊTRE, SUR L'INSTANT RÉEL ET PLUS SUR LA DATE À MIDI.
         Au-dessus de 24 h: trop tôt. En dessous de 2 h: trop tard, et surtout
         inutile — un rendez-vous pris le matin pour l'après-midi vient de
         déclencher une confirmation, et un « rappel » une heure après double
         le message sans rien apprendre à personne. */
      const prefs = settings.get(booking.client.id);
      if (prefs && !prefs.remindersEnabled) continue;
      const tz = businessTimezone(booking.client);
      const start = bookingInstant(booking, tz);
      if (!start) {
        logger.warn(`[REMINDERS] ${booking.id}: heure illisible (${booking.bookingTime}), pas de rappel`);
        continue;
      }
      /* LA VEILLE, À L'HEURE CHOISIE PAR LE COMMERCE, DANS SON FUSEAU.
         Ce qui est vendu, c'est « le rappel la veille »: une fenêtre glissante
         de 24 h envoyait un rappel à 3 h du matin pour un rendez-vous à 3 h. */
      const sendAt = reminderSendAt(booking.bookingDate, tz, prefs?.reminderHour ?? 18);
      if (!reminderDue({ start, sendAt, createdAt: booking.createdAt ?? new Date(0), now })) continue;

      try {
        /* ON RÉSERVE AVANT D'ENVOYER, ET ON REND SI L'ENVOI RATE.
           Deux instances lisent les mêmes rendez-vous à la même minute: sans
           réservation gardée sur le drapeau, le client reçoit son rappel en
           double. `updateMany` avec le drapeau dans le `where` fait que la
           seconde instance ne compte aucune ligne et n'envoie rien.
           Et si l'envoi échoue, on rend la ligne: sans ça, une panne d'une
           minute effacerait les rappels de la journée — marqués envoyés,
           jamais partis. */
        if (booking.customerEmail && !booking.reminderSent) {
          const claimed = await prisma.clientBooking.updateMany({
            where: { id: booking.id, reminderSent: false },
            data: { reminderSent: true, reminderSentAt: new Date() },
          });
          if (claimed.count > 0) {
            try {
              await emailService.sendBookingReminderEmail({
                to: booking.customerEmail,
                customerName: booking.customerName,
                businessName: booking.client.businessName,
                bookingDate: booking.bookingDate,
                bookingTime: booking.bookingTime || '',
                serviceType: booking.serviceType || 'Appointment',
                specialRequests: booking.specialRequests || null,
                businessPhone: booking.client.contactPhone || booking.client.vapiPhoneNumber || '',
                lang: emailLocale(booking.client),
              });
            } catch (error) {
              await prisma.clientBooking
                .updateMany({ where: { id: booking.id }, data: { reminderSent: false, reminderSentAt: null } })
                .catch(() => {});
              throw error;
            }
          }
        }

        /* STOP respecté: le numéro qui s'est désinscrit de CE commerce ne
           reçoit plus de rappel. Le drapeau est posé quand même, sinon la
           ligne serait relue chaque heure jusqu'au rendez-vous. */
        const optedOut = booking.customerPhone
          ? await isOptedOut(booking.client.id, booking.customerPhone, booking.client.country).catch(() => false)
          : false;
        if (booking.customerPhone && !booking.smsReminderSent && optedOut) {
          await prisma.clientBooking.updateMany({ where: { id: booking.id, smsReminderSent: false }, data: { smsReminderSent: true } });
        } else if (booking.customerPhone && !booking.smsReminderSent) {
          const askReply = env.SMS_REMINDER_REPLIES;
          const claimed = await prisma.clientBooking.updateMany({
            where: { id: booking.id, smsReminderSent: false },
            data: { smsReminderSent: true, ...(askReply ? { reminderSmsSentAt: new Date() } : {}) },
          });
          if (claimed.count > 0) {
            let smsSent = false;
            try {
              smsSent = await smsService.sendBookingReminderSMS({
                customerPhone: booking.customerPhone,
                customerName: booking.customerName,
                businessName: booking.client.businessName,
                bookingDate: booking.bookingDate.toISOString(),
                bookingTime: booking.bookingTime || null,
                serviceType: booking.serviceType || null,
                clientId: booking.client.id,
                lang: await smsLangFor(booking.client, booking.customerPhone),
                askReply,
              });
            } catch (error) {
              logger.error(`[REMINDERS] SMS refusé pour ${booking.id}: ${(error as Error).message}`);
            }
            if (!smsSent) {
              await prisma.clientBooking
                .updateMany({ where: { id: booking.id }, data: { smsReminderSent: false, reminderSmsSentAt: null } })
                .catch(() => {});
            }
          }
        }

        sent++;
        logger.info(`Booking reminder sent: ${booking.customerName} at ${booking.client.businessName} for ${booking.bookingDate}`);
      } catch (error) {
        logger.error(`Failed to send booking reminder for ${booking.id}:`, error);
      }
    }

    if (sent > 0) {
      logger.info(`[REMINDERS] Sent ${sent} booking reminders`);
    }

    return sent;
  }

  // ═══════════════════════════════════════════════════════════
  // ABSENCE: c'est le COMMERCE qui la constate (décision du 13/12/2026)
  // ═══════════════════════════════════════════════════════════
  /**
   * « 1B »: par défaut, une personne qui avait rendez-vous est VENUE. Le
   * commerce clique « Absent » quand ce n'est pas le cas.
   *
   * Avant, une tâche horaire passait en `no_show` tout rendez-vous encore
   * « confirmé » deux heures après l'heure dite. Comme presque aucun commerce
   * ne clique « venu », presque tout le monde finissait « absent »: le taux
   * d'absence affiché était faux, les clients venus recevaient un message
   * « vous avez manqué votre rendez-vous », et aucune demande d'avis ne partait
   * après une visite. Le défaut est donc inversé; plus rien ne déclare une
   * absence tout seul.
   *
   * Ce qui ne change pas: la relance (courriel, sinon SMS) part au moment du
   * constat, une seule fois, et seulement dans les 24 h qui suivent l'heure
   * dite. Au-delà, proposer de « reprendre rendez-vous » n'a plus de sens. Le
   * statut est réservé AVANT l'envoi, et un envoi raté ne le défait pas:
   * l'absence est un fait constaté, le message n'est qu'une courtoisie.
   */
  async markNoShow(
    clientId: string,
    bookingId: string,
    now: Date = new Date(),
  ): Promise<'marked' | 'not_found' | 'not_yet' | 'already'> {
    const booking = await prisma.clientBooking.findFirst({
      where: { id: bookingId, clientId, status: { in: ['confirmed', 'completed', 'no_show'] } },
      include: {
        client: {
          select: {
            id: true, businessName: true, planType: true, contactPhone: true, vapiPhoneNumber: true,
            onboardingData: true, country: true, city: true, agentLanguage: true,
          },
        },
      },
    });
    if (!booking) return 'not_found';
    if (booking.status === 'no_show') return 'already';

    /* On ne constate pas l'absence d'un rendez-vous qui n'a pas eu lieu. Une
       heure illisible n'empêche pas le constat (le commerce sait ce qu'il a
       vu), elle empêche seulement la relance, faute de savoir quand. */
    const start = bookingInstant(booking, businessTimezone(booking.client));
    if (start && start.getTime() > now.getTime()) return 'not_yet';

    const claimed = await prisma.clientBooking.updateMany({
      where: { id: booking.id, clientId, status: { in: ['confirmed', 'completed'] } },
      data: { status: 'no_show' },
    });
    if (claimed.count === 0) return 'already';

    if (start && now.getTime() - start.getTime() <= NO_SHOW_WINDOW_MS) {
      await this.sendNoShowFollowUp(booking);
    }
    return 'marked';
  }

  private async sendNoShowFollowUp(booking: {
    id: string; bookingDate: Date; bookingTime: string | null; customerName: string;
    customerEmail: string | null; customerPhone: string | null; serviceType: string | null;
    client: { id: string; businessName: string; contactPhone: string | null; vapiPhoneNumber: string | null;
      agentLanguage: string | null; country: string | null };
  }): Promise<void> {
    if (booking.customerEmail) {
      try {
        await emailService.sendRescheduleEmail({
          to: booking.customerEmail,
          customerName: booking.customerName,
          businessName: booking.client.businessName,
          originalDate: booking.bookingDate,
          businessPhone: booking.client.contactPhone || booking.client.vapiPhoneNumber || '',
          lang: emailLocale(booking.client),
        });
      } catch (error) {
        logger.error(`[NO-SHOW] ${booking.id} marqué absent, mail de relance non parti: ${(error as Error).message}`);
      }
    } else if (booking.customerPhone) {
      /* Le seul point d'envoi SMS gère SMS_ENABLED, l'expéditeur, l'E.164,
         WhatsApp et le STOP porteur. */
      try {
        const sent = await smsService.sendNoShowRescheduleSMS({
          customerPhone: booking.customerPhone,
          customerName: booking.customerName,
          businessName: booking.client.businessName,
          bookingDate: booking.bookingDate.toISOString(),
          bookingTime: booking.bookingTime || null,
          serviceType: booking.serviceType || null,
          businessPhone: booking.client.contactPhone || booking.client.vapiPhoneNumber || null,
          lang: await smsLangFor(booking.client, booking.customerPhone),
          clientId: booking.client.id,
        });
        if (!sent) logger.error(`[NO-SHOW] ${booking.id} marqué absent, SMS de relance non parti (refusé en amont)`);
      } catch (error) {
        logger.error(`[NO-SHOW] ${booking.id} marqué absent, SMS de relance non parti: ${(error as Error).message}`);
      }
    }
  }
}

export const bookingReminderService = new BookingReminderService();
