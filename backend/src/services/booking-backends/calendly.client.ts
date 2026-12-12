import crypto from 'crypto';
import {
  AvailableInterval, BackendBookingInput, BackendEventType, BookingBackendError, HttpRequest,
} from './types';

/**
 * Calendly, API v2, par OAuth avec PKCE (obligatoire pour toute application
 * Calendly). Lecture: `GET /event_type_available_times` (fenêtre courte, début
 * dans le futur; on ne demande jamais plus d'un jour). Écriture: `POST /invitees` (Scheduling API, qui
 * demande un compte Calendly payant chez le client). Annulation:
 * `POST /scheduled_events/{uuid}/cancellation`. Il n'y a PAS de déplacement
 * dans l'API: un déplacement est une annulation suivie d'une création, ce que
 * `moveBookingEvent` fait déjà pour tous les agendas.
 */
export const CALENDLY_API = 'https://api.calendly.com';
export const CALENDLY_AUTH = 'https://auth.calendly.com';
const TIMEOUT_MS = 10_000;

export interface CalendlyCredentials {
  accessToken: string;
  refreshToken: string;
  /** Epoch ms. */
  expiresAt: number;
  userUri: string;
  eventTypeUri: string | null;
  eventDurationMinutes: number | null;
  eventName: string | null;
}

export interface CalendlyOAuthConfig { clientId: string; clientSecret: string; redirectUri: string }

export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export function calendlyAuthorizeUrl(cfg: CalendlyOAuthConfig, state: string, challenge: string): string {
  const qs = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: 'code',
    redirect_uri: cfg.redirectUri,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
  });
  return `${CALENDLY_AUTH}/oauth/authorize?${qs}`;
}

interface TokenResponse { access_token: string; refresh_token: string; expires_in: number; owner?: string }

async function tokenCall(cfg: CalendlyOAuthConfig, params: Record<string, string>, request: HttpRequest): Promise<TokenResponse> {
  const res = await request(`${CALENDLY_AUTH}/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64')}`,
    },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await res.json().catch(() => null) as TokenResponse | null;
  if (res.status === 400 || res.status === 401) throw new BookingBackendError('invalid_credentials', `Calendly token ${res.status}`);
  if (!res.ok || !data?.access_token || !data?.refresh_token) throw new BookingBackendError('provider_error', `Calendly token ${res.status}`);
  return data;
}

export async function exchangeCalendlyCode(
  cfg: CalendlyOAuthConfig, code: string, verifier: string, request: HttpRequest = (...a) => fetch(...a),
): Promise<TokenResponse> {
  return tokenCall(cfg, { grant_type: 'authorization_code', code, redirect_uri: cfg.redirectUri, code_verifier: verifier }, request);
}

export async function refreshCalendlyToken(
  cfg: CalendlyOAuthConfig, refreshToken: string, request: HttpRequest = (...a) => fetch(...a),
): Promise<TokenResponse> {
  return tokenCall(cfg, { grant_type: 'refresh_token', refresh_token: refreshToken }, request);
}

export class CalendlyClient {
  constructor(private readonly accessToken: string, private readonly request: HttpRequest = (...a) => fetch(...a)) {}

  private async call(pathOrUrl: string, init: { method?: string; body?: unknown } = {}): Promise<any> {
    const url = pathOrUrl.startsWith('https://') ? pathOrUrl : `${CALENDLY_API}${pathOrUrl}`;
    const res = await this.request(url, {
      method: init.method || 'GET',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 401) throw new BookingBackendError('invalid_credentials', 'Calendly 401');
    const data: any = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new BookingBackendError('provider_error', `Calendly ${res.status}: ${String(data?.message ?? data?.title ?? '').slice(0, 300)}`);
      (err as any).status = res.status;
      throw err;
    }
    return data;
  }

  async currentUserUri(): Promise<string> {
    const data = await this.call('/users/me');
    const uri = data?.resource?.uri;
    if (typeof uri !== 'string') throw new BookingBackendError('provider_error', 'Calendly: no user uri');
    return uri;
  }

  async listEventTypes(userUri: string): Promise<BackendEventType[]> {
    const qs = new URLSearchParams({ user: userUri, active: 'true', count: '100' });
    const data = await this.call(`/event_types?${qs}`);
    const rows = Array.isArray(data?.collection) ? data.collection : [];
    return rows
      .filter((r: any) => typeof r?.uri === 'string' && r?.active !== false)
      .map((r: any) => ({ id: r.uri, name: String(r.name || r.slug || 'Calendly'), durationMinutes: Number(r.duration) || 30 }));
  }

  /** Calendly refuse une fenêtre qui commence dans le passé: on la rogne à maintenant. */
  async availableIntervals(eventTypeUri: string, from: Date, to: Date, durationMinutes: number, now = new Date()): Promise<AvailableInterval[]> {
    const start = from.getTime() < now.getTime() + 60_000 ? new Date(now.getTime() + 60_000) : from;
    if (start >= to) return [];
    const qs = new URLSearchParams({ event_type: eventTypeUri, start_time: start.toISOString(), end_time: to.toISOString() });
    const data = await this.call(`/event_type_available_times?${qs}`);
    const rows = Array.isArray(data?.collection) ? data.collection : [];
    const length = Math.max(1, durationMinutes) * 60_000;
    return rows
      .filter((r: any) => r?.status === 'available' && typeof r?.start_time === 'string')
      .map((r: any) => new Date(r.start_time))
      .filter((d: Date) => Number.isFinite(d.getTime()))
      .map((d: Date) => ({ start: d, end: new Date(d.getTime() + length) }));
  }

  /** Rend l'uuid de l'évènement planifié, qui sert à l'annuler. */
  async createInvitee(eventTypeUri: string, input: BackendBookingInput): Promise<string> {
    const data = await this.call('/invitees', {
      method: 'POST',
      body: {
        event_type: eventTypeUri,
        start_time: input.startIso,
        invitee: {
          name: input.name,
          email: input.email,
          timezone: input.timeZone,
          ...(input.phone ? { text_reminder_number: input.phone } : {}),
        },
      },
    });
    const eventUri = data?.resource?.event;
    const uuid = typeof eventUri === 'string' ? eventUri.split('/').filter(Boolean).pop() : null;
    if (!uuid) throw new BookingBackendError('provider_error', 'Calendly: invitee without event');
    return uuid;
  }

  async cancelEvent(uuid: string, reason: string): Promise<boolean> {
    try {
      await this.call(`/scheduled_events/${encodeURIComponent(uuid)}/cancellation`, { method: 'POST', body: { reason } });
      return true;
    } catch (error) {
      if ((error as any)?.status === 404 || (error as any)?.status === 410) return false;
      throw error;
    }
  }
}
