/**
 * Relances de la closeuse: SMS et e-mails qu'elle programme a la main.
 * Plus aucune sequence n'est declenchee par un appel de prospection IA.
 *
 * Historique: Follow-Up Sequences Service — Part 6 of the prospecting spec
 * Handles:
 *   - Post-call SMS (score >= 5, immediately after call)
 *   - Post-voicemail SMS (2h after attempt 3)
 *   - Follow-up email sequence (score >= 5, day 0 / day 3 / day 7)
 *
 * Niche-specific send times:
 *   Plumber/HVAC: 8am | Dental: 9am | Salon: 10am | Restaurant: 2pm
 *   Law firm: 11am | Garage: 8am | Hotel: 2pm
 */
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { env } from '../config/env';
import { smsService } from './sms.service';
import { smsTemplates } from './sms-templates';
import { detectLanguage, getAgentName } from '../config/vapi-templates';
import { PLANS } from '../config/plans';

/* La duree d'essai vient de `PLANS`, jamais d'un nombre ecrit ici.
   Six endroits de ce fichier annonçaient « essai gratuit de 30 jours »,
   « free 30-day trial », « free month » ou « mois offert ». `PLANS` porte
   `trialDays: 7` aux quatre paliers. Ces textes partent en prospection AVANT
   l'inscription: c'est la promesse que le prospect verifiera en premier. */
const ESSAI_JOURS = PLANS.solo.trialDays;
import { emailService } from './email.service';
import { resend } from '../config/resend';
import { discordService } from './discord.service';
export class FollowUpSequencesService {
  /** Envoie les relances programmees a la main par la closeuse. */
  async processDue(): Promise<number> {
    const now = new Date();
    const due = await prisma.followUpSequence.findMany({
      where: {
        sentAt: null,
        scheduledAt: { lte: now },
      },
      include: {
        prospect: {
          select: {
            id: true,
            businessName: true,
            phone: true,
            email: true,
            contactName: true,
            niche: true,
            businessType: true,
            city: true,
            smsOptedOut: true,
            emailUnsubscribed: true,
          },
        },
      },
      take: 50,
    });

    let sent = 0;

    for (const item of due) {
      const p = item.prospect;
      const niche = p.niche ?? p.businessType ?? 'home_services';
      const lang = p.phone ? detectLanguage(p.phone) : 'en';
      const registrationLink = `${env.FRONTEND_URL?.split(',')[0]}/register`;
      const firstName = p.contactName?.split(' ')[0] ?? (lang === 'fr' ? 'à vous' : 'there');
      const agentName = getAgentName(lang);

      try {
        let success = false;

        if ((item.type === 'sms' || item.type === 'sms_voicemail') && p.phone && !p.smsOptedOut) {
          const body = item.type === 'sms_voicemail'
            ? smsTemplates.voicemail({ niche, registrationLink, lang })
            : smsTemplates.welcome({ firstName, agentName, registrationLink, lang });

          const result = await smsService.sendSMS(p.phone, body, {
            messageType: item.type,
            prospectId: p.id,
          });
          success = result.success;
        } else if (item.type === 'email' && p.email && !p.emailUnsubscribed) {
          // Determine which email step this is
          const emailSubject = item.type === 'email' ? this.buildEmailSubject(item.step, p.businessName, niche, lang) : '';
          const emailBody = this.buildEmailBody(item.step, p.businessName, niche, lang, registrationLink, firstName, agentName);

          try {
            await resend.emails.send({
              from: env.RESEND_FROM_EMAIL || 'Qwillio <noreply@qwillio.com>',
              to: p.email,
              subject: emailSubject,
              text: emailBody,
            });
            success = true;
          } catch {
            success = false;
          }
        }

        if (success) {
          await prisma.followUpSequence.update({
            where: { id: item.id },
            data: { sentAt: new Date() },
          });
          sent++;
        }
      } catch (err) {
        logger.error(`[FollowUp] Failed to send follow-up ${item.id}:`, err);
      }
    }

    if (sent > 0) {
      logger.info(`[FollowUp] Sent ${sent} legacy follow-up(s)`);
    }

    return sent;
  }

  private buildEmailSubject(step: number, businessName: string, niche: string, lang: 'en' | 'fr'): string {
    const subjects: Record<number, Record<'en' | 'fr', string>> = {
      1: { en: 'Your AI receptionist demo — Qwillio', fr: 'Votre démo réceptionniste IA — Qwillio' },
      2: { en: `How ${niche} businesses use Qwillio`, fr: `Comment les ${niche} utilisent Qwillio` },
      3: { en: `Last chance: ${ESSAI_JOURS}-day trial for ${businessName}`, fr: `Dernière chance : essai de ${ESSAI_JOURS} jours pour ${businessName}` },
    };
    return subjects[step]?.[lang] ?? subjects[1][lang];
  }

  private buildEmailBody(
    step: number,
    businessName: string,
    niche: string,
    lang: 'en' | 'fr',
    registrationLink: string,
    firstName: string,
    agentName: string,
  ): string {
    if (lang === 'fr') {
      if (step === 1) return `Bonjour ${firstName},\n\nComme promis, Qwillio peut gérer vos appels 24/7 pour les ${niche}.\n\nDémarrez votre essai gratuit de ${ESSAI_JOURS} jours : ${registrationLink}\n\nAucun engagement, annulez quand vous voulez.\n\n${agentName}, Qwillio`;
      if (step === 2) return `Bonjour ${firstName},\n\nVoici comment des ${niche} comme vous utilisent Qwillio pour ne plus jamais manquer un appel client.\n\nEssai gratuit : ${registrationLink}\n\n${agentName}, Qwillio`;
      return `Bonjour ${firstName},\n\nDernière chance d'activer votre mois gratuit pour ${businessName}.\n\nInscription : ${registrationLink}\n\n${agentName}, Qwillio`;
    }

    if (step === 1) return `Hi ${firstName},\n\nAs promised, Qwillio can handle your calls 24/7 for ${niche} businesses like yours.\n\nStart your free ${ESSAI_JOURS}-day trial: ${registrationLink}\n\nNo commitment, cancel anytime.\n\n${agentName}, Qwillio`;
    if (step === 2) return `Hi ${firstName},\n\nHere's how ${niche} businesses like yours are using Qwillio to never miss a customer call.\n\nStart your free trial: ${registrationLink}\n\n${agentName}, Qwillio`;
    return `Hi ${firstName},\n\nLast chance to activate your ${ESSAI_JOURS}-day trial for ${businessName}.\n\nSign up now: ${registrationLink}\n\n${agentName}, Qwillio`;
  }
}

export const followUpSequencesService = new FollowUpSequencesService();
