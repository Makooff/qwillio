import http from 'http';
import https from 'https';
import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { decryptSecret, encryptSecret } from '../mfa.service';
import { auditLog } from '../audit-log.service';
import {
  BOOKING_SELECT, CALL_SELECT, PING_EVENT, WEBHOOK_EVENTS, bookingPayload, callPayload, envelope,
  isWebhookEvent, leadPayload, type WebhookEnvelope, type WebhookEventType,
} from './events';
import { DELIVERY_HEADER, EVENT_HEADER, SIGNATURE_HEADER, generateWebhookSecret, secretHint, signatureHeader } from './signature';
import { MAX_ATTEMPTS, isSuccessStatus, nextAttemptAt, shouldAutoDisable } from './retry';
import { assertSafeWebhookUrl, safeLookup, UnsafeWebhookUrlError } from './url-guard';

/**
 * Webhooks sortants: le client choisit une URL et des événements, nous lui
 * envoyons un POST signé à chaque fait.
 *
 * Trois règles portent tout le reste:
 *  - l'émission ne LÈVE JAMAIS et n'est jamais attendue par le chemin qui
 *    l'appelle. Un appel en cours, une réservation prise par l'agent, une fin
 *    d'appel: aucun ne doit ralentir ni échouer parce qu'un serveur tiers
 *    répond lentement. La livraison vit dans sa propre table, avec ses essais;
 *  - chaque fait porte une clé de dédoublonnage (`call.completed:<id>`), et
 *    l'index unique (endpoint, clé) est le seul juge: une fin d'appel rejouée
 *    par la reprise ou un outil rappelé par le modèle ne livre pas deux fois;
 *  - toute lecture et toute écriture porte le `clientId`.
 */

export const DELIVERY_TIMEOUT_MS = 10_000;
/** Une livraison réclamée par un processus est invisible aux autres pendant ce temps. */
export const CLAIM_LEASE_MS = 2 * 60_000;
export const MAX_ENDPOINTS_PER_CLIENT = 10;
const RESPONSE_BODY_LIMIT = 1000;

export interface TransportResult {
  status: number | null;
  body: string | null;
  error: string | null;
  durationMs: number;
}

export type Transport = (url: string, body: string, headers: Record<string, string>) => Promise<TransportResult>;

/** POST sans suivre les redirections, avec la résolution DNS gardée. */
export const httpTransport: Transport = (url, body, headers) =>
  new Promise(resolve => {
    const started = Date.now();
    let target: URL;
    try { target = new URL(url); } catch {
      resolve({ status: null, body: null, error: 'invalid_url', durationMs: 0 });
      return;
    }
    const lib = target.protocol === 'https:' ? https : http;
    const req = lib.request(target, {
      method: 'POST',
      headers: { ...headers, 'Content-Length': Buffer.byteLength(body).toString() },
      lookup: safeLookup as any,
      timeout: DELIVERY_TIMEOUT_MS,
    }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        if (text.length < RESPONSE_BODY_LIMIT) text += chunk;
      });
      res.on('end', () => resolve({
        status: res.statusCode ?? null,
        body: text.slice(0, RESPONSE_BODY_LIMIT),
        error: null,
        durationMs: Date.now() - started,
      }));
      res.on('error', err => resolve({ status: res.statusCode ?? null, body: null, error: err.message, durationMs: Date.now() - started }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (err: NodeJS.ErrnoException) => resolve({
      status: null,
      body: null,
      error: err.code === 'EBLOCKEDADDR' ? 'blocked_private_address' : (err.message || 'network_error').slice(0, 200),
      durationMs: Date.now() - started,
    }));
    req.end(body);
  });

export interface EndpointView {
  id: string;
  url: string;
  description: string | null;
  events: string[];
  secretHint: string;
  enabled: boolean;
  disabledReason: string | null;
  disabledAt: Date | null;
  consecutiveFailures: number;
  lastSuccessAt: Date | null;
  lastFailureAt: Date | null;
  createdAt: Date;
}

const ENDPOINT_VIEW = {
  id: true, url: true, description: true, events: true, secretHint: true, enabled: true,
  disabledReason: true, disabledAt: true, consecutiveFailures: true, lastSuccessAt: true,
  lastFailureAt: true, createdAt: true,
} as const;

const DELIVERY_VIEW = {
  id: true, endpointId: true, eventId: true, eventType: true, status: true, attempts: true,
  nextAttemptAt: true, lastAttemptAt: true, responseStatus: true, responseBody: true, error: true,
  durationMs: true, createdAt: true,
} as const;

export class WebhookInputError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'WebhookInputError';
  }
}

function cleanEvents(raw: unknown): WebhookEventType[] {
  if (!Array.isArray(raw)) throw new WebhookInputError('invalid_events', 'Choisissez au moins un événement.');
  const events = [...new Set(raw.filter(isWebhookEvent))];
  if (events.length === 0 || events.length !== new Set(raw).size) {
    throw new WebhookInputError('invalid_events', `Événements acceptés: ${WEBHOOK_EVENTS.join(', ')}.`);
  }
  return events;
}

function cleanDescription(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.trim().slice(0, 200);
  return t || null;
}

export class OutboundWebhookService {
  transport: Transport = httpTransport;
  validateUrl: (url: string) => Promise<URL> = url => assertSafeWebhookUrl(url);

  // ── Configuration ─────────────────────────────────────────────────────────

  async listEndpoints(clientId: string): Promise<EndpointView[]> {
    return prisma.webhookEndpoint.findMany({ where: { clientId }, orderBy: { createdAt: 'asc' }, select: ENDPOINT_VIEW });
  }

  private async checkedUrl(raw: unknown): Promise<string> {
    if (typeof raw !== 'string' || !raw.trim()) throw new WebhookInputError('invalid_url', "Indiquez l'adresse du point de terminaison.");
    try {
      return (await this.validateUrl(raw.trim())).toString();
    } catch (err) {
      if (err instanceof UnsafeWebhookUrlError) throw new WebhookInputError(err.code, err.message);
      throw err;
    }
  }

  /** Crée le point de terminaison. Le secret en clair n'est rendu QU'ICI. */
  async createEndpoint(clientId: string, input: { url?: unknown; events?: unknown; description?: unknown }) {
    const count = await prisma.webhookEndpoint.count({ where: { clientId } });
    if (count >= MAX_ENDPOINTS_PER_CLIENT) {
      throw new WebhookInputError('too_many_endpoints', `${MAX_ENDPOINTS_PER_CLIENT} points de terminaison au plus par compte.`);
    }
    const url = await this.checkedUrl(input.url);
    const events = cleanEvents(input.events);
    const secret = generateWebhookSecret();
    const endpoint = await prisma.webhookEndpoint.create({
      data: {
        clientId, url, events, description: cleanDescription(input.description),
        secretEncrypted: encryptSecret(secret), secretHint: secretHint(secret),
      },
      select: ENDPOINT_VIEW,
    });
    return { endpoint, secret };
  }

  async updateEndpoint(clientId: string, id: string, input: { url?: unknown; events?: unknown; description?: unknown; enabled?: unknown }) {
    const data: Record<string, unknown> = {};
    if (input.url !== undefined) data.url = await this.checkedUrl(input.url);
    if (input.events !== undefined) data.events = cleanEvents(input.events);
    if (input.description !== undefined) data.description = cleanDescription(input.description);
    if (typeof input.enabled === 'boolean') {
      data.enabled = input.enabled;
      /* Réactiver efface la raison et le compteur: sinon le premier échec
         suivant recouperait aussitôt un point que le client vient de réparer. */
      if (input.enabled) Object.assign(data, { disabledReason: null, disabledAt: null, consecutiveFailures: 0 });
      else Object.assign(data, { disabledReason: 'manual', disabledAt: new Date() });
    }
    const res = await prisma.webhookEndpoint.updateMany({ where: { id, clientId }, data });
    if (res.count === 0) return null;
    if (data.enabled === false) await this.cancelPending(clientId, id);
    return prisma.webhookEndpoint.findFirst({ where: { id, clientId }, select: ENDPOINT_VIEW });
  }

  async rotateSecret(clientId: string, id: string): Promise<string | null> {
    const secret = generateWebhookSecret();
    const res = await prisma.webhookEndpoint.updateMany({
      where: { id, clientId },
      data: { secretEncrypted: encryptSecret(secret), secretHint: secretHint(secret) },
    });
    return res.count ? secret : null;
  }

  async deleteEndpoint(clientId: string, id: string): Promise<boolean> {
    const res = await prisma.webhookEndpoint.deleteMany({ where: { id, clientId } });
    return res.count > 0;
  }

  async listDeliveries(clientId: string, opts: { endpointId?: string; limit?: unknown } = {}) {
    const limit = Math.min(100, Math.max(1, Math.floor(Number(opts.limit) || 25)));
    return prisma.webhookDelivery.findMany({
      where: { clientId, ...(opts.endpointId ? { endpointId: opts.endpointId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: DELIVERY_VIEW,
    });
  }

  /**
   * Renvoie la même charge (même `id` d'événement, pour que le destinataire
   * puisse dédoublonner) dans une NOUVELLE livraison, avec ses propres essais.
   */
  async resend(clientId: string, deliveryId: string) {
    const original = await prisma.webhookDelivery.findFirst({
      where: { id: deliveryId, clientId },
      select: { endpointId: true, eventId: true, eventType: true, payload: true, endpoint: { select: { enabled: true } } },
    });
    if (!original) return null;
    if (!original.endpoint.enabled) throw new WebhookInputError('endpoint_disabled', 'Réactivez le point de terminaison avant de renvoyer.');
    const created = await prisma.webhookDelivery.create({
      data: {
        clientId, endpointId: original.endpointId, eventId: original.eventId, eventType: original.eventType,
        payload: original.payload as any, status: 'pending', nextAttemptAt: new Date(),
      },
      select: { id: true },
    });
    void this.attempt(created.id).catch(err => logger.warn(`[webhooks] renvoi ${created.id}: ${err?.message ?? err}`));
    return created;
  }

  /** Un `ping` vers UN point de terminaison, un seul essai, attendu: le portail montre le résultat. */
  async sendTest(clientId: string, endpointId: string) {
    const endpoint = await prisma.webhookEndpoint.findFirst({ where: { id: endpointId, clientId }, select: { id: true } });
    if (!endpoint) return null;
    const event = envelope(PING_EVENT, { message: 'Ceci est un test envoyé depuis votre portail Qwillio.' });
    const created = await prisma.webhookDelivery.create({
      data: {
        clientId, endpointId, eventId: event.id, eventType: PING_EVENT,
        payload: event as any, status: 'pending', nextAttemptAt: new Date(),
      },
      select: { id: true },
    });
    await this.attempt(created.id, { force: true });
    return prisma.webhookDelivery.findFirst({ where: { id: created.id, clientId }, select: DELIVERY_VIEW });
  }

  // ── Émission ──────────────────────────────────────────────────────────────

  /**
   * Fait naître une livraison par point de terminaison abonné, puis tente la
   * première tout de suite. Ne lève jamais.
   */
  async emit(clientId: string, type: WebhookEventType, data: Record<string, unknown>, dedupeKey: string | null): Promise<void> {
    try {
      const endpoints = await prisma.webhookEndpoint.findMany({
        where: { clientId, enabled: true, events: { has: type } },
        select: { id: true },
      });
      if (endpoints.length === 0) return;
      const event = envelope(type, data);
      const now = new Date();
      await prisma.webhookDelivery.createMany({
        data: endpoints.map(e => ({
          clientId, endpointId: e.id, eventId: event.id, eventType: type, dedupeKey,
          payload: event as any, status: 'pending', nextAttemptAt: now,
        })),
        skipDuplicates: true,
      });
      const fresh = await prisma.webhookDelivery.findMany({
        where: { clientId, eventId: event.id },
        select: { id: true },
      });
      for (const d of fresh) {
        void this.attempt(d.id).catch(err => logger.warn(`[webhooks] livraison ${d.id}: ${err?.message ?? err}`));
      }
    } catch (err) {
      logger.warn(`[webhooks] émission ${type} pour ${clientId} impossible: ${(err as Error)?.message ?? err}`);
    }
  }

  /** `call.completed`, et `lead.created` si l'appel est un lead. Le spam ne sort pas. */
  async emitCallCompleted(clientId: string, callId: string): Promise<void> {
    try {
      const call = await prisma.clientCall.findFirst({ where: { id: callId, clientId }, select: CALL_SELECT });
      if (!call || call.isSpam) return;
      await this.emit(clientId, 'call.completed', callPayload(call), `call.completed:${call.id}`);
      if (call.isLead) await this.emit(clientId, 'lead.created', leadPayload(call), `lead.created:${call.id}`);
    } catch (err) {
      logger.warn(`[webhooks] call.completed ${callId}: ${(err as Error)?.message ?? err}`);
    }
  }

  async emitBooking(
    clientId: string,
    type: 'booking.created' | 'booking.rescheduled' | 'booking.cancelled',
    bookingId: string,
    previous?: { bookingDate: Date | string | null; bookingTime: string | null },
  ): Promise<void> {
    try {
      const booking = await prisma.clientBooking.findFirst({ where: { id: bookingId, clientId }, select: BOOKING_SELECT });
      if (!booking) return;
      const extra: Record<string, unknown> = {};
      if (previous) {
        const d = previous.bookingDate instanceof Date ? previous.bookingDate.toISOString().slice(0, 10) : previous.bookingDate;
        extra.previous = { bookingDate: d ?? null, bookingTime: previous.bookingTime ?? null };
      }
      const key = type === 'booking.rescheduled'
        ? `${type}:${booking.id}:${booking.bookingDate.toISOString().slice(0, 10)}:${booking.bookingTime ?? ''}`
        : `${type}:${booking.id}`;
      await this.emit(clientId, type, bookingPayload(booking, extra), key);
    } catch (err) {
      logger.warn(`[webhooks] ${type} ${bookingId}: ${(err as Error)?.message ?? err}`);
    }
  }

  // ── Livraison ─────────────────────────────────────────────────────────────

  /**
   * Un essai. La livraison est d'abord RÉCLAMÉE (bail de deux minutes) par
   * une écriture conditionnelle: deux instances qui tombent sur la même
   * ligne n'envoient qu'une fois.
   */
  async attempt(deliveryId: string, opts: { force?: boolean } = {}): Promise<void> {
    const now = new Date();
    const row = await prisma.webhookDelivery.findUnique({
      where: { id: deliveryId },
      select: {
        id: true, clientId: true, endpointId: true, eventType: true, payload: true, attempts: true, status: true,
        nextAttemptAt: true,
        endpoint: { select: { url: true, secretEncrypted: true, enabled: true } },
      },
    });
    if (!row || (row.status !== 'pending' && row.status !== 'retrying')) return;
    const clientId = row.clientId;

    const claim = await prisma.webhookDelivery.updateMany({
      where: {
        id: row.id, clientId, status: row.status,
        ...(opts.force ? {} : { OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] }),
      },
      data: { nextAttemptAt: new Date(now.getTime() + CLAIM_LEASE_MS) },
    });
    if (claim.count === 0) return;

    if (!row.endpoint.enabled && !opts.force) {
      await prisma.webhookDelivery.updateMany({
        where: { id: row.id, clientId },
        data: { status: 'cancelled', nextAttemptAt: null, error: 'endpoint_disabled' },
      });
      return;
    }

    const body = JSON.stringify(row.payload as unknown as WebhookEnvelope);
    let secret: string;
    try {
      secret = decryptSecret(row.endpoint.secretEncrypted);
    } catch {
      await this.recordResult(row, { status: null, body: null, error: 'secret_unreadable', durationMs: 0 });
      return;
    }
    const headers = {
      'Content-Type': 'application/json',
      'User-Agent': 'Qwillio-Webhooks/1.0',
      [SIGNATURE_HEADER]: signatureHeader(secret, body),
      [EVENT_HEADER]: row.eventType,
      [DELIVERY_HEADER]: row.id,
    };
    let result: TransportResult;
    try {
      result = await this.transport(row.endpoint.url, body, headers);
    } catch (err) {
      result = { status: null, body: null, error: (err as Error)?.message ?? 'transport_failed', durationMs: 0 };
    }
    await this.recordResult(row, result);
  }

  private async recordResult(
    row: { id: string; clientId: string; endpointId: string; eventType: string; attempts: number },
    result: TransportResult,
  ): Promise<void> {
    const clientId = row.clientId;
    const attempts = row.attempts + 1;
    const now = new Date();
    const ok = isSuccessStatus(result.status);
    const isPing = row.eventType === PING_EVENT;
    const next = ok || isPing ? null : nextAttemptAt(attempts, now);
    const common = {
      attempts,
      lastAttemptAt: now,
      responseStatus: result.status,
      responseBody: result.body ? result.body.slice(0, RESPONSE_BODY_LIMIT) : null,
      error: ok ? null : (result.error ?? `http_${result.status}`).slice(0, 500),
      durationMs: result.durationMs,
    };

    if (ok) {
      await prisma.webhookDelivery.updateMany({
        where: { id: row.id, clientId },
        data: { ...common, status: 'succeeded', nextAttemptAt: null },
      });
      await prisma.webhookEndpoint.updateMany({
        where: { id: row.endpointId, clientId },
        data: { consecutiveFailures: 0, lastSuccessAt: now },
      });
      return;
    }

    await prisma.webhookDelivery.updateMany({
      where: { id: row.id, clientId },
      data: { ...common, status: next ? 'retrying' : 'failed', nextAttemptAt: next },
    });
    /* Un test raté ne compte pas: le client teste justement parce qu'il n'est
       pas encore prêt, le couper pour ça serait absurde. */
    if (isPing) return;

    await prisma.webhookEndpoint.updateMany({
      where: { id: row.endpointId, clientId },
      data: { consecutiveFailures: { increment: 1 }, lastFailureAt: now },
    });
    const endpoint = await prisma.webhookEndpoint.findFirst({
      where: { id: row.endpointId, clientId },
      select: { consecutiveFailures: true, enabled: true },
    });
    if (endpoint?.enabled && shouldAutoDisable(endpoint.consecutiveFailures)) {
      await this.autoDisable(clientId, row.endpointId, endpoint.consecutiveFailures);
    }
  }

  /** Coupe un point de terminaison qui échoue sans arrêt, et le dit au client. */
  async autoDisable(clientId: string, endpointId: string, failures: number): Promise<void> {
    const reason = `auto: ${failures} échecs consécutifs`;
    const res = await prisma.webhookEndpoint.updateMany({
      where: { id: endpointId, clientId, enabled: true },
      data: { enabled: false, disabledReason: reason, disabledAt: new Date() },
    });
    /* Seul le processus qui a basculé la ligne prévient: deux instances
       concurrentes n'envoient pas deux courriels. */
    if (res.count === 0) return;
    await this.cancelPending(clientId, endpointId);

    const endpoint = await prisma.webhookEndpoint.findFirst({ where: { id: endpointId, clientId }, select: { url: true } });
    let host = '';
    try { host = endpoint ? new URL(endpoint.url).host : ''; } catch { /* ignoré */ }
    await auditLog.record(undefined, 'webhook.endpoint_disabled', {
      clientId, target: endpointId, metadata: { host, failures },
    });
    logger.warn(`[webhooks] point ${endpointId} (${host}) désactivé après ${failures} échecs`);
    await this.notifyDisabled(clientId, host, failures);
  }

  private async notifyDisabled(clientId: string, host: string, failures: number): Promise<void> {
    try {
      const client = await prisma.client.findUnique({ where: { id: clientId }, select: { contactEmail: true, businessName: true } });
      if (!client?.contactEmail) return;
      const { emailService } = await import('../email.service');
      const { brandWrap, brandTitle, brandText, brandButton } = await import('../email-template');
      const { frontendBaseUrl } = await import('../../utils/urls');
      const url = `${frontendBaseUrl()}/dashboard/integrations#webhooks`;
      await emailService.send({
        to: client.contactEmail,
        subject: 'Un webhook Qwillio a été désactivé',
        html: brandWrap({
          lang: 'fr',
          title: 'Webhook désactivé',
          body: [
            brandTitle('Un webhook a été désactivé'),
            brandText(`Votre point de terminaison <strong>${host || 'webhook'}</strong> a refusé ou n'a pas répondu à ${failures} envois consécutifs. Nous l'avons désactivé pour ne plus l'appeler en vain.`),
            brandText('Les événements de cette période restent consultables dans votre portail. Une fois le problème corrigé, réactivez-le et renvoyez ce qui vous manque.'),
            brandButton('Voir mes webhooks', url),
          ].join(''),
        }),
      });
    } catch (err) {
      logger.warn(`[webhooks] courriel de désactivation non envoyé: ${(err as Error)?.message ?? err}`);
    }
  }

  private async cancelPending(clientId: string, endpointId: string): Promise<void> {
    await prisma.webhookDelivery.updateMany({
      where: { endpointId, clientId, status: { in: ['pending', 'retrying'] } },
      data: { status: 'cancelled', nextAttemptAt: null, error: 'endpoint_disabled' },
    });
  }

  /** Le battement du cron: les livraisons échues, dans l'ordre. */
  async processDue(limit = 50): Promise<number> {
    const due = await prisma.webhookDelivery.findMany({
      where: { status: { in: ['pending', 'retrying'] }, nextAttemptAt: { lte: new Date() }, attempts: { lt: MAX_ATTEMPTS } },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
      select: { id: true },
    });
    for (const d of due) {
      try {
        await this.attempt(d.id);
      } catch (err) {
        logger.warn(`[webhooks] essai ${d.id}: ${(err as Error)?.message ?? err}`);
      }
    }
    return due.length;
  }
}

export const outboundWebhookService = new OutboundWebhookService();
