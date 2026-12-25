import { env } from '../../config/env';
import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { inboundSmsUrl } from '../../config/twilio-sms-webhook';

/**
 * La ligne mobile d'un client, en WhatsApp.
 *
 * Le même numéro sert aux appels, aux SMS et à WhatsApp. Il doit d'abord être
 * inscrit comme expéditeur WhatsApp chez Twilio (docs/WHATSAPP.md), et c'est
 * Twilio qui dit s'il l'est : l'interrupteur du portail se lit là, jamais sur
 * une case cochée à la main.
 *
 * On ne fait que RÉPONDRE : WhatsApp accepte un texte libre pendant 24 h après
 * le message du client, et une réponse part toujours dans la minute.
 */

const SENDERS_URL = 'https://messaging.twilio.com/v2/Channels/Senders';
const TTL_MS = 5 * 60_000;

export interface WhatsappSender {
  sid: string;
  status: string;
  sender_id: string;
  webhook?: { callback_url?: string | null; callback_method?: string | null } | null;
}

const auth = () => `Basic ${Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64')}`;
const configured = () => !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN);

export async function listWhatsappSenders(): Promise<WhatsappSender[]> {
  const res = await fetch(`${SENDERS_URL}?Channel=whatsapp&PageSize=200`, {
    headers: { Authorization: auth() },
    signal: AbortSignal.timeout(6_000),
  });
  if (!res.ok) throw new Error(`Twilio ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
  const data = await res.json() as { senders?: WhatsappSender[] };
  return data.senders ?? [];
}

export async function setSenderWebhook(sid: string): Promise<void> {
  const res = await fetch(`${SENDERS_URL}/${encodeURIComponent(sid)}`, {
    method: 'POST',
    headers: { Authorization: auth(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ webhook: { callback_url: inboundSmsUrl(), callback_method: 'POST' } }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Twilio ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
}

let cache: { at: number; online: Set<string> } | null = null;
export const forgetWhatsappSenders = () => { cache = null; };

/** Vrai quand Twilio dit ce numéro en ligne sur WhatsApp. Twilio muet : faux. */
export async function whatsappReady(line: string | null, now = Date.now()): Promise<boolean> {
  if (!line || !configured()) return false;
  if (!cache || now - cache.at > TTL_MS) {
    try {
      const senders = await listWhatsappSenders();
      cache = { at: now, online: new Set(senders.filter(s => /^ONLINE\b/.test(s.status)).map(s => s.sender_id)) };
    } catch (error) {
      logger.warn(`[whatsapp] expéditeurs illisibles: ${(error as Error).message}`);
      return false;
    }
  }
  return cache.online.has(`whatsapp:${line}`);
}

export async function sendWhatsappReply(opts: { from: string; to: string; body: string; clientId: string }): Promise<{ success: boolean; error?: string }> {
  if (!configured()) return { success: false, error: 'twilio_not_configured' };
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: auth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ From: `whatsapp:${opts.from}`, To: `whatsapp:${opts.to}`, Body: opts.body }).toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => ({})) as { sid?: string; code?: number; message?: string };
  if (!res.ok) return { success: false, error: `${data.message ?? res.status} [Twilio ${data.code ?? res.status}]` };
  await prisma.smsLog.create({
    data: { to: opts.to, body: opts.body.slice(0, 1600), messageType: 'wa_chat_reply', status: 'sent', twilioSid: data.sid ?? null, clientId: opts.clientId },
  }).catch(() => undefined);
  return { success: true };
}

export interface InboundMedia { url: string; type: string }
const MAX_MEDIA_BYTES = 5 * 1024 * 1024;

/**
 * La photo ou le message vocal joint. L'adresse est lue chez Twilio seulement :
 * nos identifiants partent avec la demande.
 */
export async function readTwilioMedia(media: InboundMedia): Promise<Buffer | null> {
  try {
    const url = new URL(media.url);
    if (url.protocol !== 'https:' || url.hostname !== 'api.twilio.com') return null;
    /* La redirection vers le stockage est suivie à la main : l'en-tête qui porte
       nos identifiants ne doit jamais atteindre un autre hôte. */
    let res = await fetch(url, { headers: { Authorization: auth() }, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    const next = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && next) {
      const target = new URL(next, url);
      if (target.protocol !== 'https:') return null;
      res = await fetch(target, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
    }
    if (!res.ok || Number(res.headers.get('content-length') ?? 0) > MAX_MEDIA_BYTES) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    return bytes.length > 0 && bytes.length <= MAX_MEDIA_BYTES ? bytes : null;
  } catch (error) {
    logger.warn(`[whatsapp] pièce jointe illisible: ${(error as Error).message}`);
    return null;
  }
}
