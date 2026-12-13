import { Response } from 'express';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { getSettings, updateSettings, COOLDOWN_CHOICES } from '../services/sms-automation/settings';
import { automationStats } from '../services/sms-automation/review-request.service';
import { smsReadiness } from '../services/sms-ready';
import { bookingReminderService } from '../services/booking-reminder.service';
import { smsTemplates, type Lang } from '../services/sms-templates';
import { reviewLink } from '../services/sms-automation/review-request.service';

const SAMPLE_NAME: Record<Lang, string> = { fr: 'Marie', nl: 'An', en: 'Sarah' };

/** Les aperçus sortent des VRAIS gabarits, ceux que l'envoi utilise: l'écran ne peut pas mentir sur le texte. */
function previews(businessName: string, askReply: boolean) {
  const langs: Lang[] = ['fr', 'nl', 'en'];
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const out = { reminder: {} as Record<Lang, string>, review: {} as Record<Lang, string> };
  for (const lang of langs) {
    out.reminder[lang] = smsTemplates.bookingReminder({ firstName: SAMPLE_NAME[lang], businessName, time: '10:30', service: null, lang, date: tomorrow, askReply });
    out.review[lang] = smsTemplates.reviewRequest({ firstName: SAMPLE_NAME[lang], businessName, link: reviewLink('exemple'), lang });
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
        prisma.client.findUnique({ where: { id: req.clientId }, select: { businessName: true } }),
      ]);
      res.json({
        previews: previews(client?.businessName || 'Qwillio', env.SMS_REMINDER_REPLIES),
        settings,
        stats,
        cooldownChoices: COOLDOWN_CHOICES,
        smsReady: smsReadiness().ok,
        repliesEnabled: env.SMS_REMINDER_REPLIES,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  },

  async update(req: any, res: Response) {
    try {
      const result = await updateSettings(req.clientId, req.body ?? {});
      if (!result.ok) return res.status(400).json({ error: result.error });
      res.json({ settings: result.settings });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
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
      res.status(500).json({ error: error.message });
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
      res.status(500).json({ error: error.message });
    }
  },
};
