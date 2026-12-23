import express, { Router, type Request, type Response, type NextFunction } from 'express';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { env } from '../config/env';
import { narrowToTenant, tenantContextMiddleware } from '../config/tenant-rls';
import { respond, MAX_VISITOR_CHARS } from '../services/chat/chat-engine.service';
import {
  SlidingLimiter, agentAvatarOf, brandColorOf, originAllowed, pageLang, settingsByPublicKey, type WidgetSettings,
} from '../services/chat/chat-widget.service';
import { widgetScript } from '../services/chat/widget-script';
import { planAllows } from '../config/plan-features';

/**
 * Le widget de chat PUBLIC. Monté AVANT `helmet` et `cors` dans `server.ts`:
 * la politique CORS globale ne connaît que les origines de Qwillio, alors
 * qu'ici l'origine est le site du client, vérifiée contre SES domaines.
 */

/** Par IP et par widget: une conversation humaine ne dépasse pas ça. */
const perVisitor = new SlidingLimiter(20, 10 * 60_000);
/** Par widget, toutes IP confondues: plafond de coût si la clé est abusée. */
const perWidget = new SlidingLimiter(400, 60 * 60_000);
/** Au-delà, la conversation ne répond plus: une vraie demande tient en bien moins. */
export const MAX_MESSAGES_PER_CONVERSATION = 60;

export const chatWidgetLimiters = { perVisitor, perWidget };

interface WidgetReq extends Request { widget?: WidgetSettings; boost?: boolean }

/** Une photo jointe: JPEG, PNG ou WebP en data URL, réduite côté navigateur. */
const IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
export const MAX_IMAGE_CHARS = 2_500_000;

const router = Router();
router.use(tenantContextMiddleware());
/* 8 ko pour un message, davantage seulement là où une photo peut voyager. */
const smallJson = express.json({ limit: '8kb' });
const photoJson = express.json({ limit: '3mb' });
router.use((req, res, next) => (req.method === 'POST' && /\/messages$/.test(req.path) ? photoJson : smallJson)(req, res, next));

/**
 * Les hôtes de Qwillio lui-même: c'est de là que sert le lien de chat hébergé
 * (`/chat/:key`), celui qu'un commerce sans site, ou sans personne pour coller
 * un script, partage tel quel. Lus sur `FRONTEND_URL` (la liste CORS), plus le
 * domaine canonique. Le widget doit toujours être ALLUMÉ: le lien ne contourne
 * que la liste des domaines du client, pas son choix d'ouvrir le chat.
 */
export function ownSiteHosts(): string[] {
  const hosts = new Set<string>(['qwillio.com']);
  for (const raw of String(env.FRONTEND_URL || '').split(',')) {
    try {
      const u = new URL(raw.trim());
      if (u.protocol === 'https:' || u.hostname === 'localhost') hosts.add(u.hostname.toLowerCase());
    } catch { /* entrée illisible: ignorée */ }
  }
  return Array.from(hosts);
}

async function resolveWidget(req: WidgetReq, res: Response, next: NextFunction) {
  res.setHeader('Vary', 'Origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const settings = await settingsByPublicKey(String(req.params.key || ''));
    const origin = req.headers.origin;
    if (!settings || !settings.widgetEnabled || !originAllowed(origin, [...settings.allowedDomains, ...ownSiteHosts()])) {
      return res.status(403).json({ error: 'widget_unavailable' });
    }
    narrowToTenant(settings.clientId);
    /* Le chat écrit est vendu à partir de Starter: en dessous, il reste fermé
       comme s'il était éteint, sans dire pourquoi à un inconnu. */
    const plan = await prisma.client.findUnique({ where: { id: settings.clientId }, select: { planType: true } });
    if (!planAllows(plan?.planType, 'chat')) return res.status(403).json({ error: 'widget_unavailable' });
    req.boost = planAllows(plan?.planType, 'chatBoost');
    res.setHeader('Access-Control-Allow-Origin', String(origin));
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
    req.widget = settings;
    if (req.method === 'OPTIONS') return res.status(204).end();
    return next();
  } catch (error) {
    logger.error('[chat-widget] résolution impossible:', error);
    return res.status(500).json({ error: 'widget_failed' });
  }
}

router.options('/:key/*', resolveWidget);

router.get('/:key/config', resolveWidget, async (req: WidgetReq, res) => {
  const w = req.widget!;
  const client = await prisma.client.findUnique({
    where: { id: w.clientId },
    select: { businessName: true, businessType: true, vapiConfig: true },
  });
  const agentName = (client?.vapiConfig as { agentName?: unknown } | null)?.agentName;
  res.json({
    enabled: true,
    color: brandColorOf(w.brandColor),
    businessName: client?.businessName ?? '',
    agentName: typeof agentName === 'string' ? agentName.slice(0, 60) : null,
    avatar: agentAvatarOf(client),
    greeting: null,
    boost: Boolean(req.boost),
    lang: pageLang(req.query.lang),
  });
});

router.post('/:key/messages', resolveWidget, async (req: WidgetReq, res) => {
  const w = req.widget!;
  const body = req.body || {};
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const visitorId = typeof body.visitorId === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(body.visitorId) ? body.visitorId : null;
  let image: string | undefined;
  if (body.image !== undefined && body.image !== null) {
    /* Une photo n'est acceptée que du chat boosté, et seulement sous forme sûre. */
    if (!w || !req.boost) return res.status(403).json({ error: 'plan_required', capability: 'chatBoost' });
    if (typeof body.image !== 'string' || body.image.length > MAX_IMAGE_CHARS || !IMAGE.test(body.image)) {
      return res.status(400).json({ error: 'bad_image' });
    }
    image = body.image;
  }
  if ((!text && !image) || text.length > MAX_VISITOR_CHARS || !visitorId) return res.status(400).json({ error: 'bad_message' });

  const ip = req.ip || 'unknown';
  if (!perWidget.take(w.clientId) || !perVisitor.take(`${w.clientId}:${ip}`)) {
    return res.status(429).json({ error: 'rate_limited' });
  }

  try {
    const lang = pageLang(body.lang);
    let conversation = typeof body.conversationId === 'string' && /^[0-9a-f-]{36}$/i.test(body.conversationId)
      ? await prisma.chatConversation.findFirst({
          where: { id: body.conversationId, clientId: w.clientId, channel: 'web', visitorId },
          select: { id: true, messageCount: true },
        })
      : null;
    if (!conversation) {
      conversation = await prisma.chatConversation.create({
        data: {
          clientId: w.clientId,
          channel: 'web',
          visitorId,
          language: lang,
          pageUrl: typeof body.pageUrl === 'string' ? body.pageUrl.slice(0, 500) : null,
        },
        select: { id: true, messageCount: true },
      });
    }
    if (conversation.messageCount >= MAX_MESSAGES_PER_CONVERSATION) {
      return res.status(429).json({ error: 'conversation_full' });
    }
    const out = await respond({ clientId: w.clientId, conversationId: conversation.id, channel: 'web', lang, text, image });
    return res.json({ conversationId: conversation.id, reply: out.reply });
  } catch (error) {
    logger.error('[chat-widget] message refusé:', error);
    return res.status(500).json({ error: 'chat_failed' });
  }
});

export default router;

/** `GET /widget.js`. L'adresse de l'API vient de la configuration, jamais de l'en-tête Host. */
export function serveWidgetScript(_req: Request, res: Response) {
  const base = env.API_BASE_URL;
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(widgetScript(base));
}
