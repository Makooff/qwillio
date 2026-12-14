import type { Response } from 'express';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { smsReadiness } from '../services/sms-ready';
import { respond } from '../services/chat/chat-engine.service';
import { frontendBaseUrl } from '../utils/urls';
import { realtimeContextService } from '../services/voice/realtime-context.service';
import { brandColorOf, ensureSettings, normaliseDomains, pageLang, SlidingLimiter } from '../services/chat/chat-widget.service';

/**
 * Le réceptionniste écrit, côté portail: réglages, conversations, aperçu.
 * Tout est lu et écrit sous le `clientId` du jeton, jamais sous un identifiant
 * envoyé par le navigateur.
 */

const previewLimiter = new SlidingLimiter(30, 10 * 60_000);
const PREVIEW_VISITOR = 'portal-preview';
const HEX = /^#[0-9a-fA-F]{6}$/;

async function smsLineOf(clientId: string): Promise<string | null> {
  const line = await prisma.phoneNumberStock.findFirst({
    where: { clientId, status: 'assigned', numberType: 'mobile', twilioSid: { not: null } },
    select: { number: true },
  });
  return line?.number ?? null;
}

/** La page de réservation n'a de sens qu'avec un agenda où écrire. */
async function canBookOnline(clientId: string): Promise<boolean> {
  const profile = await realtimeContextService.getClientProfile(clientId).catch(() => null);
  return Boolean(profile?.bookingEnabled && profile?.calendarConnected);
}

function view(s: Awaited<ReturnType<typeof ensureSettings>>, smsLine: string | null, bookingReady: boolean) {
  return {
    bookingPageEnabled: s.bookingPageEnabled,
    bookingPageUrl: `${frontendBaseUrl()}/reserver/${s.publicKey}`,
    bookingReady,
    publicKey: s.publicKey,
    widgetEnabled: s.widgetEnabled,
    allowedDomains: s.allowedDomains,
    brandColor: brandColorOf(s.brandColor),
    smsAutoReplyEnabled: s.smsAutoReplyEnabled,
    smsLine,
    smsReady: smsReadiness().ok,
    scriptUrl: `${env.API_BASE_URL.replace(/\/+$/, '')}/widget.js`,
  };
}

export const chatPortalController = {
  async getSettings(req: any, res: Response) {
    try {
      const [settings, smsLine, bookingReady] = await Promise.all([
        ensureSettings(req.clientId), smsLineOf(req.clientId), canBookOnline(req.clientId),
      ]);
      res.json(view(settings, smsLine, bookingReady));
    } catch (error) {
      logger.error('[chat-portal] réglages illisibles:', error);
      res.status(500).json({ error: 'chat_settings_failed' });
    }
  },

  async updateSettings(req: any, res: Response) {
    try {
      const body = req.body ?? {};
      await ensureSettings(req.clientId);
      const [smsLine, bookingReady] = await Promise.all([smsLineOf(req.clientId), canBookOnline(req.clientId)]);
      const data: Record<string, unknown> = {};
      if (typeof body.bookingPageEnabled === 'boolean') {
        /* Allumée sans agenda, la page refuserait tout visiteur: mieux vaut le
           dire au gérant ici que laisser un lien mort sur son Instagram. */
        if (body.bookingPageEnabled && !bookingReady) return res.status(409).json({ error: 'no_calendar' });
        data.bookingPageEnabled = body.bookingPageEnabled;
      }
      if (typeof body.widgetEnabled === 'boolean') data.widgetEnabled = body.widgetEnabled;
      if (body.allowedDomains !== undefined) data.allowedDomains = normaliseDomains(body.allowedDomains);
      if (body.brandColor !== undefined) {
        if (body.brandColor !== null && !(typeof body.brandColor === 'string' && HEX.test(body.brandColor))) {
          return res.status(400).json({ error: 'bad_color' });
        }
        data.brandColor = body.brandColor;
      }
      if (typeof body.smsAutoReplyEnabled === 'boolean') {
        if (body.smsAutoReplyEnabled && !smsLine) return res.status(409).json({ error: 'no_sms_line' });
        data.smsAutoReplyEnabled = body.smsAutoReplyEnabled;
      }
      const updated = await prisma.chatChannelSettings.update({ where: { clientId: req.clientId }, data });
      res.json(view(updated, smsLine, bookingReady));
    } catch (error) {
      logger.error('[chat-portal] réglages non enregistrés:', error);
      res.status(500).json({ error: 'chat_settings_failed' });
    }
  },

  async listConversations(req: any, res: Response) {
    try {
      const channel = ['web', 'sms', 'whatsapp'].includes(String(req.query.channel)) ? String(req.query.channel) : undefined;
      const take = Math.min(50, Math.max(1, Number(req.query.limit) || 30));
      const rows = await prisma.chatConversation.findMany({
        where: { clientId: req.clientId, ...(channel ? { channel } : {}), NOT: { visitorId: PREVIEW_VISITOR } },
        orderBy: { lastMessageAt: 'desc' },
        take,
        select: {
          id: true, channel: true, phone: true, status: true, language: true, pageUrl: true,
          leadActivityId: true, bookingId: true, messageCount: true, lastMessageAt: true, createdAt: true,
          messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { role: true, content: true } },
        },
      });
      res.json({
        conversations: rows.map(({ messages, ...c }) => ({
          ...c,
          lastMessage: messages[0] ? { role: messages[0].role, excerpt: messages[0].content.slice(0, 140) } : null,
        })),
      });
    } catch (error) {
      logger.error('[chat-portal] conversations illisibles:', error);
      res.status(500).json({ error: 'chat_list_failed' });
    }
  },

  async getConversation(req: any, res: Response) {
    try {
      const conversation = await prisma.chatConversation.findFirst({
        where: { id: String(req.params.id), clientId: req.clientId },
        select: {
          id: true, channel: true, phone: true, status: true, language: true, pageUrl: true,
          leadActivityId: true, bookingId: true, lastMessageAt: true, createdAt: true,
          messages: { orderBy: { createdAt: 'asc' }, take: 200, select: { id: true, role: true, content: true, createdAt: true } },
        },
      });
      if (!conversation) return res.status(404).json({ error: 'not_found' });
      res.json({ conversation });
    } catch (error) {
      logger.error('[chat-portal] conversation illisible:', error);
      res.status(500).json({ error: 'chat_get_failed' });
    }
  },

  /** L'aperçu du portail: le même moteur, sur une conversation à part, jamais listée. */
  async preview(req: any, res: Response) {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 1000) : '';
      if (!text) return res.status(400).json({ error: 'bad_message' });
      if (!previewLimiter.take(req.clientId)) return res.status(429).json({ error: 'rate_limited' });
      const lang = pageLang(req.body?.lang);
      const reset = req.body?.reset === true;
      let conv = reset ? null : await prisma.chatConversation.findFirst({
        where: { clientId: req.clientId, channel: 'web', visitorId: PREVIEW_VISITOR },
        orderBy: { lastMessageAt: 'desc' },
        select: { id: true },
      });
      if (!conv) {
        await prisma.chatConversation.deleteMany({ where: { clientId: req.clientId, channel: 'web', visitorId: PREVIEW_VISITOR } });
        conv = await prisma.chatConversation.create({
          data: { clientId: req.clientId, channel: 'web', visitorId: PREVIEW_VISITOR, language: lang },
          select: { id: true },
        });
      }
      const out = await respond({ clientId: req.clientId, conversationId: conv.id, channel: 'web', lang, text, preview: true });
      res.json({ reply: out.reply, degraded: out.degraded });
    } catch (error) {
      logger.error('[chat-portal] aperçu impossible:', error);
      res.status(500).json({ error: 'chat_preview_failed' });
    }
  },
};
