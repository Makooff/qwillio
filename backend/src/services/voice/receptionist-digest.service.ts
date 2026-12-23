import { emailLocale, type EmailLang } from '../../utils/client-locale';
import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { env } from '../../config/env';
import { emailService } from '../email.service';
import { smsService } from '../sms.service';
import { smsTemplates } from '../sms-templates';
import { brandWrap, brandTitle, brandText, brandList, brandButton, brandSmall } from '../email-template';
import type { Finding, LearningReport } from './receptionist-learning.service';

/**
 * The client-facing half of `receptionist-learning`.
 *
 * The learning service writes for whoever operates the platform: its findings
 * name env vars, latency stages and cache behaviour. Until now that was the
 * only outlet, so "chaque semaine, elle vous dit ce qui coince" was a promise
 * nothing in the code kept. This module keeps it: it drops everything the
 * client cannot act on, says the rest in their language, and sends it to the
 * two places a small business owner actually looks, their inbox and their
 * phone.
 *
 * Findings about our own plumbing (latency attribution, prompt cache, a tool
 * that is not the calendar) stay where they belong, in the logs and Discord.
 */

type Lang = EmailLang;

/** A finding rewritten for the person who owns the business. */
interface ClientLine {
  fr: string;
  nl: string;
  en: string;
}

export interface DigestClient {
  id: string;
  businessName: string;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  agentLanguage?: string | null;
  country?: string | null;
  vapiConfig?: unknown;
}

export interface DigestResult {
  /** Client-actionable findings kept out of the raw report. */
  items: number;
  email: boolean;
  sms: boolean;
  skipped?: 'no_items' | 'already_sent';
}

interface DigestState {
  /** ISO week the client was last told about, e.g. 2026-W32. */
  week: string;
  sentAt: string;
}

/** Tools whose failure the client, and only the client, can repair. */
const CALENDAR_TOOLS = ['checkAvailability', 'bookAppointment'];

/**
 * Only these codes reach the client. A finding absent here is not less
 * important, it is simply ours to fix rather than theirs.
 */
function clientLine(finding: Finding): ClientLine | null {
  switch (finding.code) {
    case 'verbose_agent':
      return {
        fr: 'Ses réponses sont trop longues : les appelants la coupent en pleine phrase.',
        nl: 'Haar antwoorden zijn te lang: bellers onderbreken haar midden in een zin.',
        en: 'Her answers run too long: callers cut in mid-sentence.',
      };
    case 'knowledge_gaps':
      return {
        fr: 'Des questions reviennent sans réponse dans sa base de connaissances.',
        nl: 'Er komen vragen terug waarop haar kennisbank geen antwoord heeft.',
        en: 'Questions keep coming back that her knowledge base cannot answer.',
      };
    case 'upset_callers':
      return {
        fr: 'Des appelants arrivent déjà agacés : ce qui coince se passe avant l\'appel (attente, ligne non répondue, relance restée sans suite).',
        nl: 'Sommige bellers zijn al geïrriteerd als ze bellen: het probleem zit vóór de oproep (wachttijd, een lijn die niet opneemt, een opvolging die niet kwam).',
        en: 'Callers arrive already annoyed: what goes wrong happens before the call (hold times, an unanswered line, a follow-up that never landed).',
      };
    case 'tool_failures':
      // A failing calendar is the one tool failure the client owns: the Google
      // token is theirs to reconnect. Any other failing tool is our bug and
      // telling them about it would only be noise.
      if (!finding.subject || !CALENDAR_TOOLS.includes(finding.subject)) return null;
      return {
        fr: 'Votre agenda ne répond plus : sur certains appels, elle n\'a pas pu proposer de créneau. Reconnectez Google Agenda.',
        nl: 'Uw agenda reageert niet meer: bij sommige oproepen kon ze geen tijdstip voorstellen. Koppel Google Agenda opnieuw.',
        en: 'Your calendar stopped responding: on some calls she could not offer a slot. Reconnect Google Calendar.',
      };
    default:
      return null;
  }
}

/** ISO-8601 week in UTC. The Sunday 2am run lands on the week that just ended. */
export function isoWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

class ReceptionistDigestService {
  /**
   * Tell one client what their receptionist did badly this week.
   *
   * Both channels are attempted independently: a bounced email must not cost
   * them the SMS, and vice versa.
   */
  async send(client: DigestClient, report: LearningReport, now: Date = new Date()): Promise<DigestResult> {
    const lang = emailLocale(client);
    const lines = report.findings
      .map(clientLine)
      .filter((l): l is ClientLine => l !== null)
      .map(l => l[lang]);

    if (!lines.length) return { items: 0, email: false, sms: false, skipped: 'no_items' };

    const week = isoWeekKey(now);
    const state = (client.vapiConfig as { weeklyDigest?: DigestState } | null | undefined)?.weeklyDigest;
    if (state?.week === week) {
      return { items: lines.length, email: false, sms: false, skipped: 'already_sent' };
    }

    const link = `${env.FRONTEND_URL?.split(',')[0] || 'https://qwillio.com'}/dashboard/receptionist`;
    const email = await this.sendEmail(client, lines, lang, link);
    const sms = await this.sendSms(client, lines.length, lang, link);

    // Only claim the week once something actually left the building. A Resend
    // or Twilio outage otherwise costs the client that week silently, and the
    // next run would consider it delivered.
    if (email || sms) await this.markSent(client.id, week, now);

    logger.info(
      `[ReceptionistDigest] ${client.businessName}: ${lines.length} item(s), email=${email}, sms=${sms}`
    );
    return { items: lines.length, email, sms };
  }

  private async sendEmail(client: DigestClient, lines: string[], lang: Lang, link: string): Promise<boolean> {
    if (!client.contactEmail) return false;

    const first = client.contactName?.split(' ')[0] || '';
    const t = {
      fr: {
        title: 'Le point de la semaine',
        pre: `Ce qui a coincé chez ${client.businessName} cette semaine.`,
        h: 'Ce qui coince cette semaine',
        intro: `Bonjour ${first || 'à vous'}, nous avons écouté les appels de <strong>${client.businessName}</strong> des sept derniers jours. Voici ce qui mérite une correction :`,
        outro: 'Chaque point se règle dans le chat de configuration, en une phrase. Elle ne se réécrit pas toute seule : vous décidez.',
        cta: 'Corriger dans le chat',
        sign: "L'équipe Qwillio",
        subject: `${client.businessName} : le point de la semaine sur votre réceptionniste`,
      },
      nl: {
        title: 'Het overzicht van de week',
        pre: `Wat er deze week misliep bij ${client.businessName}.`,
        h: 'Wat deze week beter kan',
        intro: `Dag${first ? ` ${first}` : ''}, we hebben de oproepen van <strong>${client.businessName}</strong> van de voorbije zeven dagen beluisterd. Dit verdient een aanpassing:`,
        outro: 'Elk punt regelt u in de instellingenchat, in één zin. Ze past zichzelf niet aan: u beslist.',
        cta: 'Aanpassen in de chat',
        sign: 'Het Qwillio-team',
        subject: `${client.businessName}: het overzicht van de week van uw receptionist`,
      },
      en: {
        title: 'This week on your receptionist',
        pre: `What went wrong at ${client.businessName} this week.`,
        h: 'What is off this week',
        intro: `Hi ${first || 'there'}, we went through the calls at <strong>${client.businessName}</strong> over the last seven days. Here is what deserves a fix:`,
        outro: 'Each one is fixed in the setup chat, in one sentence. She does not rewrite herself: you decide.',
        cta: 'Fix it in the chat',
        sign: 'The Qwillio team',
        subject: `${client.businessName}: this week on your receptionist`,
      },
    }[lang];
    const html = brandWrap({
      lang,
      title: t.title,
      preheader: t.pre,
      body: [
        brandTitle(t.h),
        brandText(t.intro),
        brandList(lines),
        brandText(t.outro),
        brandButton(t.cta, link),
        brandSmall(t.sign),
      ].join(''),
    });

    try {
      await emailService.send({
        to: client.contactEmail,
        subject: t.subject,
        html,
        tags: [{ name: 'campaign', value: 'receptionist_digest' }],
      });
      return true;
    } catch (error) {
      logger.error(`[ReceptionistDigest] email to ${client.contactEmail} failed:`, error);
      return false;
    }
  }

  private async sendSms(client: DigestClient, count: number, lang: Lang, link: string): Promise<boolean> {
    if (!client.contactPhone) return false;

    const body = smsTemplates.weeklyInsights({
      businessName: client.businessName,
      count,
      link,
      lang,
    });

    try {
      const result = await smsService.sendSMS(client.contactPhone, body, {
        messageType: 'receptionist_digest',
        clientId: client.id,
      });
      return result.success;
    } catch (error) {
      logger.error(`[ReceptionistDigest] SMS to ${client.contactPhone} failed:`, error);
      return false;
    }
  }

  /**
   * Remember the week inside vapiConfig rather than a new table: the report
   * itself is not worth persisting, only the fact that we already spoke.
   * Re-read immediately before writing so a concurrent update to the same JSON
   * column is not clobbered (same reason as quota-alert).
   */
  private async markSent(clientId: string, week: string, now: Date): Promise<void> {
    try {
      const fresh = await prisma.client.findUnique({ where: { id: clientId }, select: { vapiConfig: true } });
      const config = (fresh?.vapiConfig as Record<string, unknown> | null) || {};
      await prisma.client.update({
        where: { id: clientId },
        data: { vapiConfig: { ...config, weeklyDigest: { week, sentAt: now.toISOString() } } },
      });
    } catch (error) {
      logger.warn(`[ReceptionistDigest] could not record the digest week for ${clientId}:`, error);
    }
  }
}

export const receptionistDigestService = new ReceptionistDigestService();
