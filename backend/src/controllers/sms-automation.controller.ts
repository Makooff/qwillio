import { Response } from 'express';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { getSettings, updateSettings, COOLDOWN_CHOICES, RECALL_WEEK_CHOICES, RECALL_WEEKS_BY_NICHE } from '../services/sms-automation/settings';
import { resolveNiche } from '../config/niches';
import { automationStats } from '../services/sms-automation/review-request.service';
import { smsReadiness } from '../services/sms-ready';
import { bookingReminderService } from '../services/booking-reminder.service';
import { smsTemplates, type Lang } from '../services/sms-templates';
import { reviewLink } from '../services/sms-automation/review-request.service';
import { publicErrorMessage } from '../utils/public-error';

const SAMPLE_NAME: Record<Lang, string> = { fr: 'Marie', nl: 'An', en: 'Sarah' };

/** Les aperçus sortent des VRAIS gabarits, ceux que l'envoi utilise: l'écran ne peut pas mentir sur le texte. */
function previews(businessName: string, askReply: boolean, businessPhone: string) {
  const langs: Lang[] = ['fr', 'nl', 'en'];
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const out = {
    reminder: {} as Record<Lang, string>,
    review: {} as Record<Lang, string>,
    recall: {} as Record<Lang, string>,
    slotOffer: {} as Record<Lang, string>,
    followUp: {} as Record<Lang, string>,
  };
  for (const lang of langs) {
    const firstName = SAMPLE_NAME[lang];
    out.reminder[lang] = smsTemplates.bookingReminder({ firstName, businessName, time: '10:30', service: null, lang, date: tomorrow, askReply });
    out.review[lang] = smsTemplates.reviewRequest({ firstName, businessName, link: reviewLink('exemple'), lang });
    out.recall[lang] = smsTemplates.recall({ firstName, businessName, businessPhone, lang });
    out.slotOffer[lang] = smsTemplates.slotOffer({ firstName, businessName, businessPhone, date: tomorrow, time: '10:30', lang });
    out.followUp[lang] = smsTemplates.callFollowUp({ firstName, businessName, businessPhone, lang });
  }
  return out;
}

/** Rappels de rendez-vous et demandes d'avis: réglages et compteurs, sous le `clientId` du jeton. */
export const smsAutomationController = {
  async get(req: any, res: Response) {
    try {
      const [settings, stats, client] = await Promise.all([
        getSettings(req.clientId),
        automationStats(req.clientId),
        prisma.client.findUnique({
          where: { id: req.clientId },
          select: { businessName: true, businessType: true, contactPhone: true, vapiPhoneNumber: true },
        }),
      ]);
      const businessPhone = client?.contactPhone || client?.vapiPhoneNumber || '';
      res.json({
        previews: previews(client?.businessName || 'Qwillio', env.SMS_REMINDER_REPLIES, businessPhone || '…'),
        settings,
        stats,
        cooldownChoices: COOLDOWN_CHOICES,
        recallWeekChoices: RECALL_WEEK_CHOICES,
        /* Null : le métier n'a pas de rythme de retour connu, le commerce doit en choisir un. */
        recallDefaultWeeks: RECALL_WEEKS_BY_NICHE[resolveNiche(client?.businessType)],
        /* Sans ligne à rappeler, les trois SMS qui disent « appelez le … » ne partent pas. */
        hasBusinessPhone: !!businessPhone,
        smsReady: smsReadiness().ok,
        repliesEnabled: env.SMS_REMINDER_REPLIES,
      });
    } catch (error: any) {
      res.status(500).json({ error: publicErrorMessage(error) });
    }
  },

  async update(req: any, res: Response) {
    try {
      const result = await updateSettings(req.clientId, req.body ?? {});
      if (!result.ok) return res.status(400).json({ error: result.error });
      res.json({ settings: result.settings });
    } catch (error: any) {
      res.status(500).json({ error: publicErrorMessage(error) });
    }
  },

  /**
   * POST /bookings/:id/no-show — le commerce dit « absent ». Depuis le
   * 13/12/2026, c'est le SEUL chemin vers `no_show`: par défaut la personne est
   * venue. Ferme la demande d'avis et part la relance « reprendre rendez-vous ».
   */
  async markNoShow(req: any, res: Response) {
    try {
      const out = await bookingReminderService.markNoShow(req.clientId, String(req.params.id));
      if (out === 'not_found') return res.status(404).json({ error: 'Réservation introuvable' });
      if (out === 'not_yet') return res.status(409).json({ error: 'Ce rendez-vous n\'a pas encore eu lieu' });
      res.json({ ok: true, status: 'no_show' });
    } catch (error: any) {
      res.status(500).json({ error: publicErrorMessage(error) });
    }
  },

  /** POST /bookings/:id/attended — le commerce dit « venu » (le défaut; utile pour défaire un « absent »). */
  async markAttended(req: any, res: Response) {
    try {
      const updated = await prisma.clientBooking.updateMany({
        where: { id: String(req.params.id), clientId: req.clientId, status: { in: ['confirmed', 'no_show', 'completed'] } },
        data: { status: 'completed' },
      });
      if (updated.count === 0) return res.status(404).json({ error: 'Réservation introuvable' });
      res.json({ ok: true, status: 'completed' });
    } catch (error: any) {
      res.status(500).json({ error: publicErrorMessage(error) });
    }
  },
};
