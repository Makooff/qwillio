import crypto from 'crypto';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { env } from '../config/env';
import { getPlan } from '../config/plans';
import { emailService } from './email.service';
import { notificationCenter, inboxUsers } from './notification-center.service';
import { emailLocale, type EmailLang } from '../utils/client-locale';
import { frontendBaseUrl } from '../utils/urls';
import { brandWrap, brandTitle, brandText, brandList, brandButton, brandSmall } from './email-template';

/**
 * Le récapitulatif de la semaine, avec des chiffres VRAIS seulement.
 *
 * Il remplace l'ancien « rapport ROI », qui inventait une « valeur de
 * pipeline » (leads × 300 €), sortait en français pour tout le monde, portait
 * un émoji dans l'objet et partait même à qui avait décoché « Résumé
 * hebdomadaire ». Ici: appels, leads, rendez-vous, questions restées sans
 * réponse, minutes du mois contre le forfait. Rien qui ne se compte pas.
 */

export interface WeeklyNumbers {
  calls: number;
  leads: number;
  bookings: number;
  unanswered: number;
  minutesUsed: number;
  minutesIncluded: number;
}

const DAY = 86_400_000;

export async function weeklyNumbers(clientId: string, planType: string, quota: number | null, now = new Date()): Promise<WeeklyNumbers> {
  const since = new Date(now.getTime() - 7 * DAY);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [calls, leads, bookings, unanswered, usage] = await Promise.all([
    prisma.clientCall.count({ where: { clientId, isSpam: false, createdAt: { gte: since }, status: { not: 'in-progress' } } }),
    prisma.clientCall.count({ where: { clientId, isSpam: false, isLead: true, createdAt: { gte: since } } }),
    prisma.clientBooking.count({ where: { clientId, createdAt: { gte: since }, status: 'confirmed' } }),
    prisma.knowledgeGap.count({ where: { clientId, status: 'open', lastAskedAt: { gte: since } } }),
    prisma.clientCall.aggregate({ where: { clientId, isSpam: false, startedAt: { gte: monthStart } }, _sum: { durationSeconds: true } }),
  ]);
  return {
    calls,
    leads,
    bookings,
    unanswered,
    minutesUsed: Math.round((usage._sum.durationSeconds ?? 0) / 60),
    minutesIncluded: quota ?? getPlan(planType).includedMinutes,
  };
}

/** Jeton de désinscription: lié au client ET au membre, sans expiration. */
export function unsubscribeToken(clientId: string, userId: string): string {
  return crypto.createHmac('sha256', env.JWT_SECRET).update(`weekly:${clientId}:${userId}`).digest('base64url');
}

export function verifyUnsubscribeToken(clientId: string, userId: string, token: string): boolean {
  const expected = Buffer.from(unsubscribeToken(clientId, userId));
  const got = Buffer.from(String(token || ''));
  return expected.length === got.length && crypto.timingSafeEqual(expected, got);
}

export function unsubscribeUrl(clientId: string, userId: string): string {
  const base = (env.API_BASE_URL || '').replace(/\/$/, '');
  const q = new URLSearchParams({ c: clientId, u: userId, t: unsubscribeToken(clientId, userId) });
  return `${base}/api/public/notifications/weekly-unsubscribe?${q.toString()}`;
}

function tr(l: EmailLang, fr: string, nl: string, en: string): string {
  return l === 'fr' ? fr : l === 'nl' ? nl : en;
}

/** Le courriel, pur: chaque langue se teste sans base ni envoi. */
export function renderWeeklySummary(p: {
  lang: EmailLang;
  businessName: string;
  n: WeeklyNumbers;
  portalUrl: string;
  optOutUrl: string | null;
}): { subject: string; html: string } {
  const { lang: l, businessName, n } = p;
  const pct = n.minutesIncluded > 0 ? Math.round((n.minutesUsed / n.minutesIncluded) * 100) : 0;
  const items = [
    tr(l, `Appels traités : <strong>${n.calls}</strong>`, `Behandelde oproepen: <strong>${n.calls}</strong>`, `Calls handled: <strong>${n.calls}</strong>`),
    tr(l, `Leads : <strong>${n.leads}</strong>`, `Leads: <strong>${n.leads}</strong>`, `Leads: <strong>${n.leads}</strong>`),
    tr(l, `Rendez-vous pris : <strong>${n.bookings}</strong>`, `Afspraken gemaakt: <strong>${n.bookings}</strong>`, `Appointments booked: <strong>${n.bookings}</strong>`),
    tr(l, `Questions restées sans réponse : <strong>${n.unanswered}</strong>`, `Vragen zonder antwoord: <strong>${n.unanswered}</strong>`, `Unanswered questions: <strong>${n.unanswered}</strong>`),
    tr(l,
      `Minutes ce mois-ci : <strong>${n.minutesUsed}</strong> sur ${n.minutesIncluded} (${pct} %)`,
      `Minuten deze maand: <strong>${n.minutesUsed}</strong> van ${n.minutesIncluded} (${pct}%)`,
      `Minutes this month: <strong>${n.minutesUsed}</strong> of ${n.minutesIncluded} (${pct}%)`),
  ];
  const body = [
    brandTitle(tr(l, 'Votre semaine', 'Uw week', 'Your week')),
    brandText(tr(l,
      `Ce que votre réceptionniste a fait pour ${businessName} ces sept derniers jours.`,
      `Wat uw receptionist de voorbije zeven dagen voor ${businessName} heeft gedaan.`,
      `What your receptionist did for ${businessName} over the last seven days.`)),
    brandList(items),
    n.unanswered > 0
      ? brandText(tr(l,
        'Répondez une fois aux questions sans réponse : votre réceptionniste saura y répondre au prochain appel.',
        'Beantwoord de open vragen één keer: uw receptionist kan ze bij de volgende oproep beantwoorden.',
        'Answer the open questions once: your receptionist will know the answer on the next call.'))
      : '',
    brandButton(tr(l, 'Ouvrir le tableau de bord', 'Dashboard openen', 'Open the dashboard'), p.portalUrl),
    p.optOutUrl
      ? brandSmall(`<a href="${p.optOutUrl}" style="color:#777169;">${tr(l, 'Ne plus recevoir ce récapitulatif', 'Dit overzicht niet meer ontvangen', 'Stop receiving this summary')}</a>`)
      : '',
  ].join('');
  return {
    subject: tr(l, `Votre semaine avec Qwillio : ${n.calls} appels, ${n.bookings} rendez-vous`,
      `Uw week met Qwillio: ${n.calls} oproepen, ${n.bookings} afspraken`,
      `Your week with Qwillio: ${n.calls} calls, ${n.bookings} appointments`),
    html: brandWrap({ lang: l, title: tr(l, 'Votre semaine', 'Uw week', 'Your week'), body }),
  };
}

export class WeeklySummaryService {
  async sendAll(now = new Date()): Promise<{ clients: number; emails: number }> {
    const clients = await prisma.client.findMany({
      where: { subscriptionStatus: { in: ['active', 'trialing'] } },
      select: { id: true },
    });
    let emails = 0;
    for (const c of clients) {
      try {
        emails += await this.sendForClient(c.id, now);
      } catch (err) {
        logger.error(`[WeeklySummary] échec pour ${c.id}`, err);
      }
    }
    logger.info(`[WeeklySummary] ${clients.length} clients, ${emails} courriels`);
    return { clients: clients.length, emails };
  }

  /** Idempotent sur six jours: un rejeu du cron ne renvoie rien. */
  async sendForClient(clientId: string, now = new Date()): Promise<number> {
    const already = await prisma.portalNotification.findFirst({
      where: { clientId, type: 'weeklySummary', createdAt: { gte: new Date(now.getTime() - 6 * DAY) } },
      select: { id: true },
    });
    if (already) return 0;
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: {
        id: true, userId: true, contactEmail: true, contactPhone: true, vapiConfig: true,
        agentLanguage: true, country: true, businessName: true, planType: true, monthlyMinutesQuota: true,
      },
    });
    if (!client) return 0;
    const n = await weeklyNumbers(clientId, client.planType, client.monthlyMinutesQuota, now);
    const recipients = await notificationCenter.recipients(client);
    await notificationCenter.recordInbox(clientId, inboxUsers(recipients), 'weeklySummary', { ...n }, '/dashboard');
    const lang = emailLocale(client);
    const portalUrl = `${frontendBaseUrl()}/dashboard`;
    let sent = 0;
    for (const r of recipients) {
      if (!r.prefs.weeklySummary.email || !r.email) continue;
      const { subject, html } = renderWeeklySummary({
        lang, businessName: client.businessName, n, portalUrl,
        optOutUrl: r.userId ? unsubscribeUrl(clientId, r.userId) : null,
      });
      try {
        await emailService.send({ to: r.email, subject, html, lang, tags: [{ name: 'campaign', value: 'weekly_summary' }] });
        sent++;
      } catch (err) {
        logger.warn(`[WeeklySummary] courriel non parti: ${(err as Error).message}`);
      }
    }
    return sent;
  }

  /** Coupe les récapitulatifs (semaine ET bilan du mois) pour CE membre, depuis le lien du courriel. */
  async unsubscribe(clientId: string, userId: string): Promise<boolean> {
    const member = await prisma.client.findFirst({
      where: { id: clientId, OR: [{ userId }, { members: { some: { userId } } }] },
      select: { id: true },
    });
    if (!member) return false;
    await notificationCenter.updatePrefs(clientId, userId, { prefs: { weeklySummary: { email: false }, monthlyReport: { email: false } } });
    return true;
  }
}

export const weeklySummaryService = new WeeklySummaryService();
