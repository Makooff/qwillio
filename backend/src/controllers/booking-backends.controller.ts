import { Request, Response } from 'express';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { openJson, sealJson } from '../utils/integration-secret';
import { frontendBaseUrl } from '../utils/urls';
import { CalcomClient, type CalcomCredentials } from '../services/booking-backends/calcom.client';
import {
  CalendlyClient, calendlyAuthorizeUrl, exchangeCalendlyCode, pkcePair, type CalendlyCredentials,
} from '../services/booking-backends/calendly.client';
import { bookingBackendService, calendlyOAuthConfig } from '../services/booking-backends/booking-backend.service';
import { BookingBackendError, type BackendEventType, type BookingBackendId } from '../services/booking-backends/types';
import { resyncAfterIntegrationChange } from './client-dashboard.controller';

/**
 * Brancher, choisir le type de rendez-vous, débrancher: Calendly (OAuth + PKCE)
 * et Cal.com (clé d'API). Tout se lit sous le `clientId` du jeton, jamais d'un
 * identifiant envoyé par le navigateur.
 */

const STATE_TTL_MS = 15 * 60_000;

function errorStatus(error: unknown): { status: number; body: { error: string } } {
  if (error instanceof BookingBackendError) {
    if (error.code === 'invalid_credentials') return { status: 400, body: { error: 'invalid_credentials' } };
    if (error.code === 'not_connected') return { status: 409, body: { error: 'not_connected' } };
    if (error.code === 'no_event_type') return { status: 409, body: { error: 'no_event_type' } };
  }
  return { status: 502, body: { error: 'provider_error' } };
}

/** Le provider stocké quand on débranche: l'autre agenda encore branché, sinon rien. */
function fallbackProvider(client: { googleCalendarRefreshToken: string | null; outlookRefreshToken: string | null }): string | null {
  if (client.googleCalendarRefreshToken) return 'google';
  if (client.outlookRefreshToken) return 'outlook';
  return null;
}

async function loadClient(clientId: string) {
  return prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true, calendarProvider: true, calcomCredentials: true, calendlyCredentials: true,
      googleCalendarRefreshToken: true, outlookRefreshToken: true,
    },
  });
}

async function eventTypesFor(client: NonNullable<Awaited<ReturnType<typeof loadClient>>>, backend: BookingBackendId)
  : Promise<{ eventTypes: BackendEventType[]; selected: string | null }> {
  if (backend === 'calcom') {
    const creds = openJson<CalcomCredentials>(client.calcomCredentials);
    if (!creds?.apiKey) throw new BookingBackendError('not_connected');
    const eventTypes = await new CalcomClient(creds).listEventTypes();
    return { eventTypes, selected: creds.eventTypeId ? String(creds.eventTypeId) : null };
  }
  const { api, creds } = await bookingBackendService.calendly(client);
  return { eventTypes: await api.listEventTypes(creds.userUri), selected: creds.eventTypeUri };
}

function parseBackend(raw: string): BookingBackendId | null {
  if (raw === 'cal-com' || raw === 'calcom') return 'calcom';
  if (raw === 'calendly') return 'calendly';
  return null;
}

export const bookingBackendsController = {
  /** POST /my-dashboard/integrations/cal-com/connect { apiKey } */
  async connectCalcom(req: Request, res: Response) {
    const clientId = (req as any).clientId as string;
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    if (apiKey.length < 10 || apiKey.length > 300 || /\s/.test(apiKey)) {
      return res.status(400).json({ error: 'invalid_credentials' });
    }
    try {
      // Lister les types de rendez-vous VÉRIFIE la clé: une clé refusée n'est jamais enregistrée.
      const eventTypes = await new CalcomClient({ apiKey, eventTypeId: null, eventLengthMinutes: null, eventTitle: null }).listEventTypes();
      if (eventTypes.length === 0) return res.status(409).json({ error: 'no_event_type' });
      const chosen = eventTypes[0];
      const creds: CalcomCredentials = {
        apiKey, eventTypeId: Number(chosen.id), eventLengthMinutes: chosen.durationMinutes, eventTitle: chosen.name,
      };
      await prisma.client.update({
        where: { id: clientId },
        data: { calcomCredentials: sealJson(creds), calendarProvider: 'calcom' },
      });
      const agentUpdated = await resyncAfterIntegrationChange(clientId);
      res.json({ connected: true, eventTypes, selected: chosen.id, agentUpdated });
    } catch (error) {
      logger.warn(`[BookingBackend] Cal.com connect failed for ${clientId}: ${(error as Error).message}`);
      const { status, body } = errorStatus(error);
      res.status(status).json(body);
    }
  },

  /** GET /my-dashboard/integrations/calendly/auth-url */
  async calendlyAuthUrl(req: Request, res: Response) {
    const cfg = calendlyOAuthConfig();
    if (!cfg) return res.status(503).json({ error: 'calendly_not_configured' });
    const { verifier, challenge } = pkcePair();
    /* Le vérificateur PKCE voyage dans l'état, CHIFFRÉ: lisible par nous
       seuls, il ne sert à rien à qui intercepte le retour. */
    const state = sealJson({ c: (req as any).clientId, v: verifier, e: Date.now() + STATE_TTL_MS });
    res.json({ url: calendlyAuthorizeUrl(cfg, state, challenge), redirectUri: cfg.redirectUri });
  },

  /** GET /api/public/integrations/calendly/callback?code&state — sans session: l'état chiffré authentifie. */
  async calendlyCallback(req: Request, res: Response) {
    const back = (outcome: 'connected' | 'failed') =>
      res.redirect(302, `${frontendBaseUrl()}/dashboard/integrations?calendly=${outcome}`);
    const cfg = calendlyOAuthConfig();
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = openJson<{ c: string; v: string; e: number }>(typeof req.query.state === 'string' ? req.query.state : null);
    if (!cfg || !code || !state?.c || !state.v || !(state.e > Date.now())) return back('failed');
    try {
      const token = await exchangeCalendlyCode(cfg, code, state.v);
      const api = new CalendlyClient(token.access_token);
      const userUri = typeof token.owner === 'string' && token.owner.startsWith('https://') ? token.owner : await api.currentUserUri();
      const eventTypes = await api.listEventTypes(userUri);
      const chosen = eventTypes[0] ?? null;
      const creds: CalendlyCredentials = {
        accessToken: token.access_token,
        refreshToken: token.refresh_token,
        expiresAt: Date.now() + Math.max(60, Number(token.expires_in) || 3600) * 1000,
        userUri,
        eventTypeUri: chosen?.id ?? null,
        eventDurationMinutes: chosen?.durationMinutes ?? null,
        eventName: chosen?.name ?? null,
      };
      const written = await prisma.client.updateMany({
        where: { id: state.c },
        data: { calendlyCredentials: sealJson(creds), calendarProvider: 'calendly' },
      });
      if (written.count !== 1) return back('failed');
      await resyncAfterIntegrationChange(state.c);
      return back('connected');
    } catch (error) {
      logger.warn(`[BookingBackend] Calendly callback failed: ${(error as Error).message}`);
      return back('failed');
    }
  },

  /** GET /my-dashboard/integrations/:provider/event-types */
  async listEventTypes(req: Request, res: Response) {
    const backend = parseBackend(String(req.params.provider));
    if (!backend) return res.status(404).json({ error: 'unknown_provider' });
    try {
      const client = await loadClient((req as any).clientId);
      if (!client) return res.status(404).json({ error: 'not_found' });
      res.json(await eventTypesFor(client, backend));
    } catch (error) {
      const { status, body } = errorStatus(error);
      res.status(status).json(body);
    }
  },

  /** PUT /my-dashboard/integrations/:provider/event-type { eventTypeId } */
  async setEventType(req: Request, res: Response) {
    const backend = parseBackend(String(req.params.provider));
    if (!backend) return res.status(404).json({ error: 'unknown_provider' });
    const wanted = typeof req.body?.eventTypeId === 'string' || typeof req.body?.eventTypeId === 'number'
      ? String(req.body.eventTypeId) : '';
    try {
      const client = await loadClient((req as any).clientId);
      if (!client) return res.status(404).json({ error: 'not_found' });
      const { eventTypes } = await eventTypesFor(client, backend);
      // Seul un type que le fournisseur vient de lister est accepté.
      const chosen = eventTypes.find(e => e.id === wanted);
      if (!chosen) return res.status(400).json({ error: 'unknown_event_type' });
      if (backend === 'calcom') {
        const creds = openJson<CalcomCredentials>(client.calcomCredentials)!;
        await prisma.client.update({ where: { id: client.id }, data: { calcomCredentials: sealJson({
          ...creds, eventTypeId: Number(chosen.id), eventLengthMinutes: chosen.durationMinutes, eventTitle: chosen.name,
        }) } });
      } else {
        // Relu APRÈS `eventTypesFor`, qui a pu renouveler et réécrire le jeton.
        const fresh = await loadClient(client.id);
        const creds = openJson<CalendlyCredentials>(fresh?.calendlyCredentials)!;
        await prisma.client.update({ where: { id: client.id }, data: { calendlyCredentials: sealJson({
          ...creds, eventTypeUri: chosen.id, eventDurationMinutes: chosen.durationMinutes, eventName: chosen.name,
        }) } });
      }
      res.json({ selected: chosen.id });
    } catch (error) {
      const { status, body } = errorStatus(error);
      res.status(status).json(body);
    }
  },

  /** DELETE /my-dashboard/integrations/:provider */
  async disconnect(req: Request, res: Response) {
    const backend = parseBackend(String(req.params.provider));
    if (!backend) return res.status(404).json({ error: 'unknown_provider' });
    const client = await loadClient((req as any).clientId);
    if (!client) return res.status(404).json({ error: 'not_found' });
    const stillActive = (client.calendarProvider || '').toLowerCase() === backend;
    await prisma.client.update({
      where: { id: client.id },
      data: {
        ...(backend === 'calcom' ? { calcomCredentials: null } : { calendlyCredentials: null }),
        ...(stillActive ? { calendarProvider: fallbackProvider(client) } : {}),
      },
    });
    const agentUpdated = await resyncAfterIntegrationChange(client.id);
    res.json({ disconnected: true, agentUpdated });
  },
};
