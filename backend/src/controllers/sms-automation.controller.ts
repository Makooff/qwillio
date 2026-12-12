import { Response } from 'express';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { getSettings, updateSettings, COOLDOWN_CHOICES } from '../services/sms-automation/settings';
import { automationStats } from '../services/sms-automation/review-request.service';
import { smsReadiness } from '../services/sms-ready';

/** Rappels de rendez-vous et demandes d'avis: réglages et compteurs, sous le `clientId` du jeton. */
export const smsAutomationController = {
  async get(req: any, res: Response) {
    try {
      const [settings, stats] = await Promise.all([getSettings(req.clientId), automationStats(req.clientId)]);
      res.json({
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

  /** POST /bookings/:id/attended — le commerce dit « venu ». Seul fait qui ouvre une demande d'avis après un rendez-vous. */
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
