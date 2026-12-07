import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { emailService } from './email.service';
import { smsService } from './sms.service';
import { emailLocale, type EmailLang } from '../utils/client-locale';
import {
  resolvePrefs,
  mergePrefsPatch,
  type NotificationPrefs,
  type NotifyEvent,
  type LegacyToggles,
} from './notification-prefs';

/**
 * Qui prévenir, par où, et la trace dans la cloche du portail.
 *
 * Avant ce fichier, chaque expéditeur (fin d'appel, quota, récapitulatif)
 * écrivait à l'adresse de contact de la fiche client, et à elle seule. Les
 * collègues invités dans l'équipe ne recevaient rien, et le propriétaire ne
 * pouvait régler que deux interrupteurs pour tout à la fois.
 *
 * Ce service rend la liste des destinataires d'un client, chacun avec SES
 * préférences, et écrit la ligne de la cloche. Les expéditeurs gardent leurs
 * propres gabarits: ils savent ce qu'ils disent, ce service sait à qui.
 */

export interface NotifyRecipient {
  /** Null: une fiche sans compte propriétaire, jointe à son contact seulement (pas de cloche). */
  userId: string | null;
  isOwner: boolean;
  email: string | null;
  phone: string | null;
  prefs: NotificationPrefs;
}

export interface NotifyClientFacts {
  id: string;
  userId: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  vapiConfig?: unknown;
}

function legacyOf(vapiConfig: unknown): LegacyToggles | null {
  const raw = (vapiConfig as { notifications?: LegacyToggles } | null | undefined)?.notifications;
  return raw && typeof raw === 'object' ? raw : null;
}

/** Les cloches qui méritent une ligne. « Autres appels » n'en a pas: vingt appels de renseignement noieraient les leads. */
const INBOX_EVENTS: ReadonlySet<NotifyEvent> = new Set([
  'lead', 'booking', 'cancellation', 'callbackPromise', 'quota80', 'quota100', 'weeklySummary',
]);

export function inboxUsers(recipients: NotifyRecipient[]): string[] {
  return recipients.map(r => r.userId).filter((id): id is string => !!id);
}

export class NotificationCenterService {
  /**
   * Le propriétaire puis les membres de l'équipe, avec leurs préférences
   * résolues. Le propriétaire est joint à l'adresse et au numéro de contact de
   * la fiche (c'est là que tout partait jusqu'ici), sauf s'il a donné un gsm
   * dans ses préférences.
   */
  async recipients(client: NotifyClientFacts): Promise<NotifyRecipient[]> {
    const [members, stored] = await Promise.all([
      prisma.clientMember.findMany({
        where: { clientId: client.id },
        select: { userId: true, user: { select: { email: true } } },
      }),
      prisma.memberNotificationPref.findMany({
        where: { clientId: client.id },
        select: { userId: true, prefs: true, smsPhone: true },
      }),
    ]);
    const byUser = new Map(stored.map(s => [s.userId, s]));
    const legacy = legacyOf(client.vapiConfig);
    const out: NotifyRecipient[] = [];

    const own = client.userId ? byUser.get(client.userId) : undefined;
    out.push({
      userId: client.userId ?? null,
      isOwner: true,
      email: client.contactEmail || null,
      phone: own?.smsPhone || client.contactPhone || null,
      prefs: resolvePrefs(own?.prefs, true, legacy),
    });
    for (const m of members) {
      if (m.userId === client.userId) continue;
      const own = byUser.get(m.userId);
      out.push({
        userId: m.userId,
        isOwner: false,
        email: m.user?.email || null,
        phone: own?.smsPhone || null,
        prefs: resolvePrefs(own?.prefs, false, null),
      });
    }
    return out;
  }

  /** Écrit une ligne dans la cloche de chaque destinataire. Ne lève jamais. */
  async recordInbox(
    clientId: string,
    userIds: string[],
    type: NotifyEvent,
    data: Record<string, unknown>,
    link: string | null,
  ): Promise<number> {
    if (!INBOX_EVENTS.has(type) || userIds.length === 0) return 0;
    try {
      const r = await prisma.portalNotification.createMany({
        data: userIds.map(userId => ({ clientId, userId, type, data: data as object, link })),
      });
      return r.count;
    } catch (err) {
      logger.warn(`[Notify] cloche non écrite (${type}): ${(err as Error).message}`);
      return 0;
    }
  }

  /**
   * L'envoi complet d'un événement: la cloche pour tous, puis le courriel et
   * le SMS de ceux qui les veulent. Les gabarits viennent de l'appelant, dans
   * la langue du client. Jamais attendu sur un chemin d'appel: tout échec est
   * absorbé et compté.
   */
  async dispatch(
    client: NotifyClientFacts & { agentLanguage?: string | null; country?: string | null },
    event: NotifyEvent,
    opts: {
      data: Record<string, unknown>;
      link: string | null;
      email?: (lang: EmailLang) => { subject: string; html: string };
      sms?: (lang: EmailLang) => string;
      /** Canaux déjà servis ailleurs pour ce destinataire (ex. un ancien expéditeur). */
      skipChannels?: (r: NotifyRecipient) => { email?: boolean; sms?: boolean };
    },
  ): Promise<{ inbox: number; emails: number; sms: number }> {
    const recipients = await this.recipients(client);
    const inbox = await this.recordInbox(client.id, inboxUsers(recipients), event, opts.data, opts.link);
    const lang = emailLocale(client);
    let emails = 0;
    let sms = 0;
    for (const r of recipients) {
      const skip = opts.skipChannels?.(r) ?? {};
      const choice = r.prefs[event];
      if (choice.email && !skip.email && r.email && opts.email) {
        try {
          const { subject, html } = opts.email(lang);
          await emailService.send({ to: r.email, subject, html, lang, tags: [{ name: 'campaign', value: `notify_${event}` }] });
          emails++;
        } catch (err) {
          logger.warn(`[Notify] courriel ${event} non parti: ${(err as Error).message}`);
        }
      }
      if (choice.sms && !skip.sms && r.phone && opts.sms) {
        try {
          const res = await smsService.sendSMS(r.phone, opts.sms(lang), { messageType: `notify_${event}`, clientId: client.id });
          if (res.success) sms++;
        } catch (err) {
          logger.warn(`[Notify] SMS ${event} non parti: ${(err as Error).message}`);
        }
      }
    }
    return { inbox, emails, sms };
  }

  // ── Préférences du membre connecté ─────────────────────────────────────

  async getPrefs(clientId: string, userId: string): Promise<{ prefs: NotificationPrefs; smsPhone: string | null; isOwner: boolean; defaultPhone: string | null }> {
    const [client, row] = await Promise.all([
      prisma.client.findUnique({ where: { id: clientId }, select: { userId: true, contactPhone: true, vapiConfig: true } }),
      prisma.memberNotificationPref.findUnique({ where: { clientId_userId: { clientId, userId } }, select: { prefs: true, smsPhone: true } }),
    ]);
    const isOwner = !!client && client.userId === userId;
    return {
      prefs: resolvePrefs(row?.prefs, isOwner, isOwner ? legacyOf(client?.vapiConfig) : null),
      smsPhone: row?.smsPhone ?? null,
      isOwner,
      defaultPhone: isOwner ? client?.contactPhone ?? null : null,
    };
  }

  async updatePrefs(clientId: string, userId: string, body: { prefs?: unknown; smsPhone?: unknown }) {
    const row = await prisma.memberNotificationPref.findUnique({
      where: { clientId_userId: { clientId, userId } },
      select: { prefs: true, smsPhone: true },
    });
    const client = await prisma.client.findUnique({ where: { id: clientId }, select: { userId: true, vapiConfig: true } });
    const isOwner = !!client && client.userId === userId;
    /* Première écriture: on part des défauts RÉSOLUS (anciens interrupteurs
       compris), sinon cocher une seule case remettrait les autres à faux. */
    const base = row?.prefs ?? resolvePrefs(null, isOwner, isOwner ? legacyOf(client?.vapiConfig) : null);
    const prefs = mergePrefsPatch(base, body.prefs);
    let smsPhone = row?.smsPhone ?? null;
    if (body.smsPhone !== undefined) {
      const cleaned = String(body.smsPhone ?? '').replace(/[^\d+]/g, '');
      if (cleaned && !/^\+?\d{8,15}$/.test(cleaned)) {
        throw Object.assign(new Error('invalid_phone'), { status: 400 });
      }
      smsPhone = cleaned || null;
    }
    await prisma.memberNotificationPref.upsert({
      where: { clientId_userId: { clientId, userId } },
      create: { clientId, userId, prefs: prefs as object, smsPhone },
      update: { prefs: prefs as object, smsPhone },
    });
    return this.getPrefs(clientId, userId);
  }

  // ── La cloche ──────────────────────────────────────────────────────────

  async inbox(clientId: string, userId: string, limit = 30) {
    const take = Math.min(100, Math.max(1, limit));
    const [items, unread] = await Promise.all([
      prisma.portalNotification.findMany({
        where: { clientId, userId },
        orderBy: { createdAt: 'desc' },
        take,
        select: { id: true, type: true, data: true, link: true, readAt: true, createdAt: true },
      }),
      prisma.portalNotification.count({ where: { clientId, userId, readAt: null } }),
    ]);
    return { items, unread };
  }

  async markRead(clientId: string, userId: string, id: string): Promise<boolean> {
    const r = await prisma.portalNotification.updateMany({
      where: { id, clientId, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return r.count > 0;
  }

  async markAllRead(clientId: string, userId: string): Promise<number> {
    const r = await prisma.portalNotification.updateMany({
      where: { clientId, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return r.count;
  }
}

export const notificationCenter = new NotificationCenterService();
