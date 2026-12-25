import type { Response } from 'express';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { smsReadiness } from '../services/sms-ready';
import { respond } from '../services/chat/chat-engine.service';
import { frontendBaseUrl } from '../utils/urls';
import { writtenBookingOpen } from '../services/chat/chat-booking.service';
import { realtimeContextService } from '../services/voice/realtime-context.service';
import { agentAvatarOf, brandColorOf, ensureSettings, normaliseDomains, pageLang, SlidingLimiter } from '../services/chat/chat-widget.service';
import { whatsappReady } from '../services/chat/whatsapp-line';
import { emailService } from '../services/email.service';
import { installInstructionsEmail, suggestedDomain, widgetSnippet } from '../services/chat/install-instructions';

/**
 * Le réceptionniste écrit, côté portail: réglages, conversations, aperçu.
 * Tout est lu et écrit sous le `clientId` du jeton, jamais sous un identifiant
 * envoyé par le navigateur.
 */

const previewLimiter = new SlidingLimiter(30, 10 * 60_000);
/** Un envoi au webmaster est un geste rare: au-delà, c'est une boucle ou un abus. */
const instructionsLimiter = new SlidingLimiter(5, 24 * 60 * 60_000);
const EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[a-z]{2,}$/i;

/** Le domaine à proposer quand le gérant n'en a déclaré aucun. Une suggestion, jamais écrite seule. */
async function domainSuggestionOf(clientId: string): Promise<string | null> {
  try {
    const c = await prisma.client.findUnique({
      where: { id: clientId },
      select: { contactEmail: true, user: { select: { website: true, email: true } } },
    });
    return suggestedDomain(c?.user?.website, c?.user?.email) ?? suggestedDomain(null, c?.contactEmail);
  } catch {
    return null;
  }
}
/** Le nom affiché en tête de l'aperçu: celui que voit le visiteur sur le vrai chat. */
async function identityOf(clientId: string): Promise<{ businessName: string; agentName: string | null; avatar: string | null }> {
  try {
    const c = await prisma.client.findUnique({ where: { id: clientId }, select: { businessName: true, businessType: true, vapiConfig: true } });
    const agent = (c?.vapiConfig as { agentName?: unknown } | null)?.agentName;
    return { businessName: c?.businessName ?? '', agentName: typeof agent === 'string' && agent.trim() ? agent.slice(0, 60) : null, avatar: agentAvatarOf(c) };
  } catch {
    return { businessName: '', agentName: null, avatar: null };
  }
}

const PREVIEW_VISITOR = 'portal-preview';
const HEX = /^#[0-9a-fA-F]{6}$/;

async function smsLineOf(clientId: string): Promise<string | null> {
  const line = await prisma.phoneNumberStock.findFirst({
    where: { clientId, status: 'assigned', numberType: 'mobile', twilioSid: { not: null } },
    select: { number: true },
  });
  return line?.number ?? null;
}

/** La page suit la prise de rendez-vous; sans agenda externe, l'agenda Qwillio sert. */
async function canBookOnline(clientId: string): Promise<boolean> {
  const profile = await realtimeContextService.getClientProfile(clientId).catch(() => null);
  return Boolean(profile && writtenBookingOpen(profile));
}

function scriptUrlOf(): string {
  return `${env.API_BASE_URL.replace(/\/+$/, '')}/widget.js`;
}

function view(s: Awaited<ReturnType<typeof ensureSettings>>, smsLine: string | null, bookingReady: boolean, waReady: boolean, suggestion: string | null = null) {
  return {
    /* Le chat sans aucun code: une page de Qwillio à partager telle quelle. */
    chatLinkUrl: `${frontendBaseUrl()}/chat/${s.publicKey}`,
    suggestedDomain: s.allowedDomains.length ? null : suggestion,
    bookingPageEnabled: s.bookingPageEnabled,
    bookingPageUrl: `${frontendBaseUrl()}/reserver/${s.publicKey}`,
    bookingReady,
    publicKey: s.publicKey,
    widgetEnabled: s.widgetEnabled,
    allowedDomains: s.allowedDomains,
    brandColor: brandColorOf(s.brandColor),
    smsAutoReplyEnabled: s.smsAutoReplyEnabled,
    whatsappAutoReplyEnabled: s.whatsappAutoReplyEnabled,
    whatsappReady: waReady,
    smsLine,
    smsReady: smsReadiness().ok,
    scriptUrl: scriptUrlOf(),
  };
}

export const chatPortalController = {
  async getSettings(req: any, res: Response) {
    try {
      const [settings, smsLine, bookingReady, suggestion, identity] = await Promise.all([
        ensureSettings(req.clientId), smsLineOf(req.clientId), canBookOnline(req.clientId), domainSuggestionOf(req.clientId),
        identityOf(req.clientId),
      ]);
      res.json({ ...view(settings, smsLine, bookingReady, await whatsappReady(smsLine), suggestion), ...identity });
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
      const waReady = await whatsappReady(smsLine);
      const data: Record<string, unknown> = {};
      if (typeof body.bookingPageEnabled === 'boolean') {
        /* Allumée sans prise de rendez-vous, la page refuserait tout visiteur: mieux vaut le
           dire au gérant ici que laisser un lien mort sur son Instagram. */
        if (body.bookingPageEnabled && !bookingReady) return res.status(409).json({ error: 'booking_off' });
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
      if (typeof body.whatsappAutoReplyEnabled === 'boolean') {
        if (body.whatsappAutoReplyEnabled && !waReady) return res.status(409).json({ error: 'no_whatsapp' });
        data.whatsappAutoReplyEnabled = body.whatsappAutoReplyEnabled;
      }
      const updated = await prisma.chatChannelSettings.update({ where: { clientId: req.clientId }, data });
      res.json(view(updated, smsLine, bookingReady, waReady));
    } catch (error) {
      logger.error('[chat-portal] réglages non enregistrés:', error);
      res.status(500).json({ error: 'chat_settings_failed' });
    }
  },

  /** « Envoyer à la personne qui gère mon site »: la ligne, où la coller, et le lien en repli. */
  async sendInstructions(req: any, res: Response) {
    try {
      const to = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      if (!EMAIL.test(to)) return res.status(400).json({ error: 'bad_email' });
      if (!instructionsLimiter.take(req.clientId)) return res.status(429).json({ error: 'rate_limited' });
      const [settings, client] = await Promise.all([
        ensureSettings(req.clientId),
        prisma.client.findUnique({ where: { id: req.clientId }, select: { businessName: true, contactEmail: true } }),
      ]);
      const mail = installInstructionsEmail({
        lang: pageLang(req.body?.lang),
        businessName: client?.businessName ?? '',
        snippet: widgetSnippet(scriptUrlOf(), settings.publicKey),
        chatLinkUrl: `${frontendBaseUrl()}/chat/${settings.publicKey}`,
        domains: settings.allowedDomains,
      });
      /* La réponse du webmaster revient au gérant, pas à Qwillio. */
      await emailService.send({ to, subject: mail.subject, html: mail.html, replyTo: client?.contactEmail || undefined, lang: pageLang(req.body?.lang) });
      res.json({ sent: true });
    } catch (error) {
      logger.error('[chat-portal] instructions non envoyées:', error);
      res.status(502).json({ error: 'email_send_failed' });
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
