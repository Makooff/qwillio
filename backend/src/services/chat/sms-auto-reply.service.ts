import { planAllows } from '../../config/plan-features';
import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { toE164 } from '../../utils/sms-e164';
import { emailLocale } from '../../utils/client-locale';
import { parseOptKeyword } from '../sms-automation/reply';
import { phoneKey, storedPhoneForms } from '../sms-automation/phone';
import { smsService } from '../sms.service';
import { notificationCenter } from '../notification-center.service';
import { respond, type ChatLang, type RespondResult } from './chat-engine.service';
import { SlidingLimiter } from './chat-widget.service';

/**
 * Les SMS reçus sur la ligne MOBILE d'un client, quand il a activé la réponse
 * automatique (éteinte par défaut).
 *
 * Étape SUIVANTE de `twilioInboundSMS`, après `routeReminderReply`: une
 * réponse « 1 / 2 » à un rappel n'arrive jamais ici. STOP et START sont
 * enregistrés dans `sms_opt_outs`, la même liste que les rappels et les
 * demandes d'avis, et un numéro opposé ne reçoit plus rien, réponse
 * automatique comprise.
 *
 * La réponse part APRÈS l'accusé à Twilio, par `smsService` (expéditeur: la
 * ligne mobile du client, `senderFor`): un modèle qui appelle l'agenda peut
 * dépasser le délai du webhook, et Twilio rejouerait alors le message.
 */

export const SMS_THREAD_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_SMS_PER_THREAD = 40;

const perSender = new SlidingLimiter(8, 10 * 60_000);
const perClient = new SlidingLimiter(200, 60 * 60_000);
export const smsAutoReplyLimiters = { perSender, perClient };

export interface InboundChatSms { from: string; to?: string | null; body: string }

export interface SmsRouteResult {
  claimed: boolean;
  action?: 'opt-out' | 'opt-in' | 'opted-out' | 'rate-limited' | 'thread-full' | 'replying';
  /** La réponse en cours, à attendre dans les tests. */
  pending?: Promise<RespondResult | null>;
}

const NOT_CLAIMED: SmsRouteResult = { claimed: false };

/** Le client dont la ligne mobile a reçu ce SMS, s'il a activé la réponse automatique. */
async function clientForLine(to: string) {
  const line = await prisma.phoneNumberStock.findFirst({
    where: { number: { in: storedPhoneForms(to) }, status: 'assigned', numberType: 'mobile', clientId: { not: null } },
    select: { clientId: true },
  });
  if (!line?.clientId) return null;
  const settings = await prisma.chatChannelSettings.findUnique({
    where: { clientId: line.clientId },
    select: { smsAutoReplyEnabled: true },
  });
  if (!settings?.smsAutoReplyEnabled) return null;
  /* Réponse écrite: vendue à partir de Starter. Un forfait inférieur laisse le
     SMS au circuit normal (le gérant est prévenu), sans réponse de l'IA. */
  const client = await prisma.client.findUnique({ where: { id: line.clientId }, select: { planType: true } });
  return planAllows(client?.planType, 'chat') ? line.clientId : null;
}

async function ownerFacts(clientId: string) {
  return prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true, userId: true, contactEmail: true, contactPhone: true, vapiConfig: true,
      agentLanguage: true, country: true, businessName: true,
    },
  });
}

/** Cloche seulement: prévenir par SMS qu'un SMS a été reçu doublerait chaque message. */
async function notifyOwner(clientId: string, kind: 'thread' | 'stop', from: string, excerpt: string) {
  try {
    const client = await ownerFacts(clientId);
    if (!client) return;
    await notificationCenter.dispatch(client, 'lead', {
      data: { channel: 'sms', kind, phone: from, excerpt: excerpt.slice(0, 160) },
      link: '/dashboard/conversations',
      skipChannels: () => ({ email: true, sms: true }),
    });
  } catch (error) {
    logger.warn(`[chat-sms] gérant non prévenu: ${(error as Error).message}`);
  }
}

export async function routeChatSms(sms: InboundChatSms, now: Date = new Date()): Promise<SmsRouteResult> {
  if (!sms.to || /^whatsapp:/i.test(sms.from) || /^whatsapp:/i.test(sms.to)) return NOT_CLAIMED;
  const from = toE164(sms.from);
  const to = toE164(sms.to);
  if (!from || !to) return NOT_CLAIMED;

  const clientId = await clientForLine(to);
  if (!clientId) return NOT_CLAIMED;
  const phone = phoneKey(from);

  const opt = parseOptKeyword(sms.body);
  if (opt === 'stop') {
    await prisma.smsOptOut.upsert({
      where: { clientId_phone: { clientId, phone } },
      update: {},
      create: { clientId, phone, keyword: 'stop' },
    });
    await prisma.chatConversation.updateMany({
      where: { clientId, channel: 'sms', phone: from },
      data: { status: 'opted_out' },
    });
    void notifyOwner(clientId, 'stop', from, sms.body);
    return { claimed: true, action: 'opt-out' };
  }
  if (opt === 'start') {
    await prisma.smsOptOut.deleteMany({ where: { clientId, phone } });
    await prisma.chatConversation.updateMany({
      where: { clientId, channel: 'sms', phone: from, status: 'opted_out' },
      data: { status: 'open' },
    });
    return { claimed: true, action: 'opt-in' };
  }

  const opposed = await prisma.smsOptOut.findUnique({ where: { clientId_phone: { clientId, phone } }, select: { id: true } });
  if (opposed) return { claimed: true, action: 'opted-out' };

  if (!perClient.take(clientId, now.getTime()) || !perSender.take(`${clientId}:${phone}`, now.getTime())) {
    return { claimed: true, action: 'rate-limited' };
  }

  const owner = await ownerFacts(clientId);
  const lang: ChatLang = owner ? emailLocale(owner) : 'fr';
  let conversation = await prisma.chatConversation.findFirst({
    where: { clientId, channel: 'sms', phone: from, lastMessageAt: { gte: new Date(now.getTime() - SMS_THREAD_WINDOW_MS) } },
    orderBy: { lastMessageAt: 'desc' },
    select: { id: true, messageCount: true },
  });
  const isNew = !conversation;
  if (!conversation) {
    conversation = await prisma.chatConversation.create({
      data: { clientId, channel: 'sms', phone: from, language: lang },
      select: { id: true, messageCount: true },
    });
  }
  if (conversation.messageCount >= MAX_SMS_PER_THREAD) return { claimed: true, action: 'thread-full' };
  if (isNew) void notifyOwner(clientId, 'thread', from, sms.body);

  const conversationId = conversation.id;
  const pending = (async () => {
    try {
      const out = await respond({ clientId, conversationId, channel: 'sms', lang, text: sms.body, knownPhone: from });
      const sent = await smsService.sendSMS(from, out.reply, { clientId, messageType: 'chat_reply' });
      if (!sent.success) logger.warn(`[chat-sms] réponse non partie (${clientId}): ${sent.error}`);
      return out;
    } catch (error) {
      logger.error(`[chat-sms] réponse impossible (${clientId}): ${(error as Error).message}`);
      return null;
    }
  })();
  return { claimed: true, action: 'replying', pending };
}

