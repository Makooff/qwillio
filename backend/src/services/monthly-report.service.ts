import { planAllows } from '../config/plan-features';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { emailService } from './email.service';
import { notificationCenter, inboxUsers } from './notification-center.service';
import { emailLocale, type EmailLang } from '../utils/client-locale';
import { frontendBaseUrl } from '../utils/urls';
import { businessTimezone } from '../utils/zoned-time';
import { dayWindow, minutesOf, parseWeekHours, type WeekHours } from '../utils/opening-hours';
import { todayIso } from './voice/clock';
import { brandWrap, brandTitle, brandText, brandList, brandButton, brandSmall } from './email-template';
import { unsubscribeUrl } from './weekly-summary.service';

/**
 * LE BILAN DU MOIS : ce que la réceptionniste a rapporté, et ce que le
 * récapitulatif de la semaine ne dit pas.
 *
 * L'ancien « rapport mensuel » renvoyait le récapitulatif de la semaine le 1er
 * du mois, et il a été retiré pour ça. Celui-ci ne répète pas la semaine : il
 * compte ce qui ne se voit qu'à l'échelle du mois et qui fait la valeur du
 * service, rien d'estimé, rien converti en euros qu'on ne connaît pas :
 *  - les appels décrochés EN DEHORS des heures d'ouverture, ceux qu'une
 *    messagerie aurait pris ;
 *  - les rendez-vous pris par l'agent, les rappels confirmés par SMS ;
 *  - ce que les automatisations ont rattrapé (rappels de retour, créneaux
 *    libérés proposés, relances d'appel, avis ouverts) ;
 *  - l'évolution contre le mois d'avant.
 * Courriel seulement, il suit le choix « Résumé de la semaine » tant que le
 * membre n'a rien réglé pour lui.
 */

export interface MonthlyNumbers {
  calls: number;
  previousCalls: number;
  afterHoursCalls: number;
  bookings: number;
  leads: number;
  remindersConfirmed: number;
  recalls: number;
  slotOffers: number;
  followUps: number;
  reviewsClicked: number;
}

/** Le mois précédent `now`, en UTC : [début, fin[. */
export function previousMonth(now: Date): { start: Date; end: Date; prevStart: Date } {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 1, 1));
  const prevStart = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1));
  return { start, end, prevStart };
}

/** Un appel est-il tombé hors des heures d'ouverture du commerce (jour fermé compris) ? */
export function isAfterHours(at: Date, hours: WeekHours | null, timezone: string): boolean {
  const ymd = todayIso(timezone, at);
  const win = dayWindow(hours, ymd, timezone);
  if (!win.open) return true;
  const hhmm = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
  const m = minutesOf(hhmm);
  const from = minutesOf(win.from);
  const to = minutesOf(win.to);
  if (m === null || from === null || to === null) return false;
  return m < from || m >= to;
}

export async function monthlyNumbers(
  client: { id: string; onboardingData?: unknown; country?: string | null; city?: string | null },
  now: Date = new Date(),
): Promise<MonthlyNumbers> {
  const clientId = client.id;
  const { start, end, prevStart } = previousMonth(now);
  const inMonth = { gte: start, lt: end };
  const handled = { clientId, isSpam: false, status: { not: 'in-progress' } } as const;
  const sent = (kind: string) => prisma.automationSend.count({ where: { clientId, kind, status: 'sent', sentAt: inMonth } });

  const [callTimes, previousCalls, bookings, leads, remindersConfirmed, recalls, slotOffers, followUps, reviewsClicked] = await Promise.all([
    prisma.clientCall.findMany({ where: { ...handled, createdAt: inMonth }, select: { startedAt: true, createdAt: true }, take: 10_000 }),
    prisma.clientCall.count({ where: { ...handled, createdAt: { gte: prevStart, lt: start } } }),
    prisma.clientBooking.count({ where: { clientId, createdAt: inMonth } }),
    prisma.clientCall.count({ where: { clientId, isSpam: false, isLead: true, createdAt: inMonth } }),
    prisma.clientBooking.count({ where: { clientId, smsReplyAction: 'confirmed', smsConfirmedAt: inMonth } }),
    sent('recall'),
    sent('slot_offer'),
    sent('follow_up'),
    prisma.reviewRequest.count({ where: { clientId, clickedAt: inMonth } }),
  ]);

  const tz = businessTimezone(client);
  const hours = parseWeekHours((client.onboardingData as Record<string, unknown> | null)?.hours);
  const afterHoursCalls = callTimes.filter((c) => isAfterHours(c.startedAt ?? c.createdAt, hours, tz)).length;

  return {
    calls: callTimes.length, previousCalls, afterHoursCalls, bookings, leads,
    remindersConfirmed, recalls, slotOffers, followUps, reviewsClicked,
  };
}

function tr(l: EmailLang, fr: string, nl: string, en: string): string {
  return l === 'fr' ? fr : l === 'nl' ? nl : en;
}

const MONTH_LOCALE: Record<EmailLang, string> = { fr: 'fr-BE', nl: 'nl-BE', en: 'en-GB' };

export function monthLabel(start: Date, lang: EmailLang): string {
  return new Intl.DateTimeFormat(MONTH_LOCALE[lang], { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(start);
}

/** Le courriel, pur. Une ligne absente plutôt qu'un zéro qui ne dit rien (une automatisation éteinte). */
export function renderMonthlyReport(p: {
  lang: EmailLang;
  businessName: string;
  month: string;
  n: MonthlyNumbers;
  portalUrl: string;
  optOutUrl: string | null;
}): { subject: string; html: string } {
  const { lang: l, n } = p;
  const b = (x: number) => `<strong>${x}</strong>`;
  const trend = n.previousCalls > 0
    ? (() => {
      const pct = Math.round(((n.calls - n.previousCalls) / n.previousCalls) * 100);
      const sign = pct > 0 ? '+' : '';
      return tr(l, ` (${sign}${pct} % par rapport au mois précédent)`, ` (${sign}${pct}% tegenover de vorige maand)`, ` (${sign}${pct}% vs the previous month)`);
    })()
    : '';
  const items = [
    tr(l, `Appels décrochés : ${b(n.calls)}${trend}`, `Beantwoorde oproepen: ${b(n.calls)}${trend}`, `Calls answered: ${b(n.calls)}${trend}`),
    tr(l,
      `Dont en dehors de vos heures d'ouverture : ${b(n.afterHoursCalls)}, autant d'appels qu'une messagerie aurait pris`,
      `Waarvan buiten uw openingsuren: ${b(n.afterHoursCalls)}, oproepen die anders op de voicemail waren beland`,
      `Outside your opening hours: ${b(n.afterHoursCalls)}, calls a voicemail would otherwise have taken`),
    tr(l, `Rendez-vous pris : ${b(n.bookings)}`, `Afspraken gemaakt: ${b(n.bookings)}`, `Appointments booked: ${b(n.bookings)}`),
    tr(l, `Demandes à rappeler (leads) : ${b(n.leads)}`, `Terugbelverzoeken (leads): ${b(n.leads)}`, `Callback requests (leads): ${b(n.leads)}`),
  ];
  if (n.remindersConfirmed > 0) items.push(tr(l, `Rendez-vous confirmés par SMS : ${b(n.remindersConfirmed)}`, `Afspraken bevestigd per sms: ${b(n.remindersConfirmed)}`, `Appointments confirmed by SMS: ${b(n.remindersConfirmed)}`));
  if (n.recalls > 0) items.push(tr(l, `Clients relancés pour revenir : ${b(n.recalls)}`, `Klanten herinnerd om terug te komen: ${b(n.recalls)}`, `Customers reminded to come back: ${b(n.recalls)}`));
  if (n.slotOffers > 0) items.push(tr(l, `Créneaux libérés proposés : ${b(n.slotOffers)}`, `Vrijgekomen plaatsen aangeboden: ${b(n.slotOffers)}`, `Freed slots offered: ${b(n.slotOffers)}`));
  if (n.followUps > 0) items.push(tr(l, `Appels sans rendez-vous relancés : ${b(n.followUps)}`, `Oproepen zonder afspraak opgevolgd: ${b(n.followUps)}`, `Calls without a booking followed up: ${b(n.followUps)}`));
  if (n.reviewsClicked > 0) items.push(tr(l, `Demandes d'avis ouvertes : ${b(n.reviewsClicked)}`, `Reviewverzoeken geopend: ${b(n.reviewsClicked)}`, `Review requests opened: ${b(n.reviewsClicked)}`));

  const title = tr(l, `Votre mois de ${p.month}`, `Uw maand ${p.month}`, `Your month: ${p.month}`);
  const body = [
    brandTitle(title),
    brandText(tr(l,
      `Ce que votre réceptionniste a fait pour ${p.businessName} le mois dernier.`,
      `Wat uw receptionist vorige maand voor ${p.businessName} heeft gedaan.`,
      `What your receptionist did for ${p.businessName} last month.`)),
    brandList(items),
    brandButton(tr(l, 'Ouvrir le tableau de bord', 'Dashboard openen', 'Open the dashboard'), p.portalUrl),
    p.optOutUrl
      ? brandSmall(`<a href="${p.optOutUrl}" style="color:#504B45;">${tr(l, 'Ne plus recevoir les récapitulatifs', 'Deze overzichten niet meer ontvangen', 'Stop receiving these summaries')}</a>`)
      : '',
  ].join('');
  return {
    subject: tr(l,
      `${p.month} : ${n.calls} appels décrochés, ${n.bookings} rendez-vous`,
      `${p.month}: ${n.calls} oproepen beantwoord, ${n.bookings} afspraken`,
      `${p.month}: ${n.calls} calls answered, ${n.bookings} appointments`),
    html: brandWrap({ lang: l, title, body }),
  };
}

const DAY = 86_400_000;

export class MonthlyReportService {
  async sendAll(now = new Date()): Promise<{ clients: number; emails: number }> {
    const all = await prisma.client.findMany({ where: { subscriptionStatus: { in: ['active', 'trialing'] } }, select: { id: true, planType: true } });
    /* Le bilan du mois suit les analytiques avancées: à partir de Pro. */
    const clients = all.filter((c) => planAllows(c.planType, 'advancedAnalytics'));
    let emails = 0;
    for (const c of clients) {
      try {
        emails += await this.sendForClient(c.id, now);
      } catch (err) {
        logger.error(`[MonthlyReport] échec pour ${c.id}`, err);
      }
    }
    logger.info(`[MonthlyReport] ${clients.length} clients, ${emails} courriels`);
    return { clients: clients.length, emails };
  }

  /** Idempotent sur vingt jours : un rejeu du cron ne renvoie rien. */
  async sendForClient(clientId: string, now = new Date()): Promise<number> {
    const already = await prisma.portalNotification.findFirst({
      where: { clientId, type: 'monthlyReport', createdAt: { gte: new Date(now.getTime() - 20 * DAY) } },
      select: { id: true },
    });
    if (already) return 0;
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: {
        id: true, userId: true, contactEmail: true, contactPhone: true, vapiConfig: true, onboardingData: true,
        agentLanguage: true, country: true, city: true, businessName: true, createdAt: true,
      },
    });
    if (!client) return 0;
    const { start } = previousMonth(now);
    /* Un client inscrit après le début du mois n'a pas de mois complet à raconter. */
    if (client.createdAt.getTime() > start.getTime() + 7 * DAY) return 0;
    const n = await monthlyNumbers(client, now);
    if (n.calls === 0 && n.bookings === 0) return 0;

    const recipients = await notificationCenter.recipients(client);
    await notificationCenter.recordInbox(clientId, inboxUsers(recipients), 'monthlyReport', { ...n }, '/dashboard');
    const lang = emailLocale(client);
    const month = monthLabel(start, lang);
    const portalUrl = `${frontendBaseUrl()}/dashboard`;
    let sent = 0;
    for (const r of recipients) {
      if (!r.prefs.monthlyReport.email || !r.email) continue;
      const { subject, html } = renderMonthlyReport({
        lang, businessName: client.businessName, month, n, portalUrl,
        optOutUrl: r.userId ? unsubscribeUrl(clientId, r.userId) : null,
      });
      try {
        await emailService.send({ to: r.email, subject, html, lang, tags: [{ name: 'campaign', value: 'monthly_report' }] });
        sent++;
      } catch (err) {
        logger.warn(`[MonthlyReport] courriel non parti: ${(err as Error).message}`);
      }
    }
    return sent;
  }
}

export const monthlyReportService = new MonthlyReportService();
