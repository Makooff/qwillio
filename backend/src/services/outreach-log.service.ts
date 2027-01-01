import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { env } from '../config/env';
import { discordService } from './discord.service';
import { refreshHeat } from './prospecting/heat.service';

/**
 * Le fil des échanges de prospection, tel que le tableau de bord admin le lit.
 *
 * Avant cette table, un mail envoyé depuis la fiche d'un lead partait chez
 * Resend et ne laissait RIEN dans l'app : ni l'envoi, ni sa délivrance, ni la
 * réponse. Trois sources l'alimentent :
 *
 *   1. `recordOutbound`, appelé par `outreachService.send` (mail et SMS) ;
 *   2. `applyDeliveryEvent`, les événements Resend (délivré, ouvert, rejeté),
 *      retrouvés par l'identifiant que Resend a rendu à l'envoi ;
 *   3. `recordInbound`, l'événement `email.received` : une réponse arrivée sur
 *      une adresse dont Resend assure la réception.
 *
 * Rien ici ne doit faire échouer un envoi : un journal qui lève ferait annoncer
 * « non parti » un mail qui est bel et bien parti.
 */

export type OutreachStatus =
  | 'sent' | 'delivered' | 'opened' | 'clicked' | 'bounced' | 'complained' | 'failed' | 'received';

/** Le rang d'un statut d'envoi. Un événement en retard ne fait jamais reculer
 *  un statut : Resend ne garantit pas l'ordre, et « délivré » arrivé après
 *  « ouvert » ne doit pas effacer l'ouverture. Rejeté et plainte sont finaux. */
const RANK: Record<string, number> = { sent: 0, delivered: 1, opened: 2, clicked: 3 };
const TERMINAL = new Set(['bounced', 'complained', 'failed']);

const EVENT_STATUS: Record<string, OutreachStatus> = {
  'email.delivered': 'delivered',
  'email.opened': 'opened',
  'email.clicked': 'clicked',
  'email.bounced': 'bounced',
  'email.complained': 'complained',
  'email.failed': 'failed',
};

export function statusForEvent(eventType: string): OutreachStatus | null {
  return EVENT_STATUS[eventType] ?? null;
}

export function nextStatus(current: string, incoming: OutreachStatus): string {
  if (TERMINAL.has(current)) return current;
  if (TERMINAL.has(incoming)) return incoming;
  return (RANK[incoming] ?? -1) > (RANK[current] ?? -1) ? incoming : current;
}

/** « Matthieu <hello@qwillio.com> » → « hello@qwillio.com ». */
export function bareAddress(value: string | null | undefined): string {
  const raw = String(value ?? '').trim();
  const m = raw.match(/<([^>]+)>/);
  return (m ? m[1] : raw).trim().toLowerCase();
}

const EXCERPT_MAX = 4000;

/** Le texte d'une réponse, sans la citation du message d'origine. Gardé en
 *  TEXTE : il est affiché comme du texte, jamais injecté en HTML. */
export function replyExcerpt(text: string | null | undefined, html: string | null | undefined): string {
  let body = text ?? '';
  if (!body && html) {
    body = html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  }
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const kept: string[] = [];
  for (const line of lines) {
    // La citation commence à « Le … a écrit : » / « On … wrote: » ou aux lignes « > ».
    if (/^\s*(le|on|op)\s.+(a écrit|wrote|schreef)\s*:\s*$/i.test(line)) break;
    if (/^\s*-{2,}\s*(original message|message d'origine)/i.test(line)) break;
    if (/^\s*>/.test(line)) continue;
    kept.push(line);
  }
  const clean = kept.join('\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return clean.length > EXCERPT_MAX ? `${clean.slice(0, EXCERPT_MAX)}…` : clean;
}

class OutreachLogService {
  async recordOutbound(input: {
    prospectId: string | null;
    channel: 'email' | 'sms';
    to: string;
    from: string;
    subject?: string | null;
    templateId?: string | null;
    providerId?: string | null;
    excerpt?: string | null;
    status?: OutreachStatus;
    error?: string | null;
  }): Promise<void> {
    try {
      await prisma.outreachMessage.create({
        data: {
          prospectId: input.prospectId,
          channel: input.channel,
          direction: 'out',
          toAddress: input.to.slice(0, 255),
          fromAddress: input.from.slice(0, 255),
          subject: input.subject?.slice(0, 500) ?? null,
          templateId: input.templateId?.slice(0, 60) ?? null,
          providerId: input.providerId ?? null,
          status: input.status ?? 'sent',
          excerpt: input.excerpt ? input.excerpt.slice(0, EXCERPT_MAX) : null,
          error: input.error?.slice(0, 500) ?? null,
        },
      });
    } catch (error) {
      logger.warn(`[OutreachLog] envoi non consigné (${input.to}): ${(error as Error).message}`);
    }
  }

  /** Rend vrai quand l'événement désignait un envoi du fil. */
  async applyDeliveryEvent(eventType: string, emailId: string | null | undefined, at: Date = new Date()): Promise<boolean> {
    const incoming = statusForEvent(eventType);
    if (!incoming || !emailId) return false;
    try {
      const row = await prisma.outreachMessage.findUnique({
        where: { providerId: emailId },
        select: { id: true, status: true, deliveredAt: true, openedAt: true },
      });
      if (!row) return false;
      const status = nextStatus(row.status, incoming);
      await prisma.outreachMessage.update({
        where: { id: row.id },
        data: {
          status,
          ...(incoming === 'delivered' && !row.deliveredAt ? { deliveredAt: at } : {}),
          ...((incoming === 'opened' || incoming === 'clicked') && !row.openedAt ? { openedAt: at } : {}),
        },
      });
      return true;
    } catch (error) {
      logger.warn(`[OutreachLog] événement ${eventType} non appliqué: ${(error as Error).message}`);
      return false;
    }
  }

  /** Le corps d'un mail reçu : le webhook n'en porte que les métadonnées. */
  private async fetchReceived(emailId: string): Promise<{ text: string | null; html: string | null } | null> {
    if (!env.RESEND_API_KEY) return null;
    try {
      const res = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`, {
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        logger.warn(`[OutreachLog] corps du mail reçu illisible (HTTP ${res.status})`);
        return null;
      }
      const body = await res.json() as { text?: string | null; html?: string | null };
      return { text: body.text ?? null, html: body.html ?? null };
    } catch (error) {
      logger.warn(`[OutreachLog] corps du mail reçu illisible: ${(error as Error).message}`);
      return null;
    }
  }

  async recordInbound(data: {
    email_id?: string;
    from?: string;
    to?: string[];
    subject?: string;
  }): Promise<void> {
    const from = bareAddress(data.from);
    if (!data.email_id || !from) return;
    try {
      const existing = await prisma.outreachMessage.findUnique({ where: { providerId: data.email_id }, select: { id: true } });
      if (existing) return;

      const prospect = await prisma.prospect.findFirst({
        where: { email: { equals: from, mode: 'insensitive' } },
        orderBy: { updatedAt: 'desc' },
        select: { id: true, businessName: true },
      });
      const content = await this.fetchReceived(data.email_id);
      const excerpt = content ? replyExcerpt(content.text, content.html) : null;

      await prisma.outreachMessage.create({
        data: {
          prospectId: prospect?.id ?? null,
          channel: 'email',
          direction: 'in',
          toAddress: bareAddress(data.to?.[0]).slice(0, 255) || 'inconnu',
          fromAddress: from.slice(0, 255),
          subject: data.subject?.slice(0, 500) ?? null,
          providerId: data.email_id,
          status: 'received',
          excerpt,
        },
      });

      /* Le statut du lead ne bouge PAS : une réponse peut être un refus, et
         la passer en « chaud » mentirait sur la fiche. La date, si. */
      if (prospect) {
        await prisma.prospect.update({ where: { id: prospect.id }, data: { lastContactDate: new Date() } })
          .catch(() => undefined);
        await refreshHeat(prospect.id);
      }

      await discordService.notify(
        `📩 RÉPONSE REÇUE\n\nDe: ${prospect?.businessName ?? from}\nObjet: ${data.subject ?? '(sans objet)'}\n${(excerpt ?? '').slice(0, 300)}`,
      ).catch(() => undefined);
    } catch (error) {
      logger.warn(`[OutreachLog] réponse non consignée (${from}): ${(error as Error).message}`);
    }
  }

  async list(opts: { prospectId?: string | null; direction?: 'in' | 'out' | null; limit?: number }) {
    const take = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    return prisma.outreachMessage.findMany({
      where: {
        ...(opts.prospectId ? { prospectId: opts.prospectId } : {}),
        ...(opts.direction ? { direction: opts.direction } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
      include: { prospect: { select: { id: true, businessName: true, city: true } } },
    });
  }
}

export const outreachLogService = new OutreachLogService();
