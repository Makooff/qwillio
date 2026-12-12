import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { openJson, sealJson } from '../../utils/integration-secret';
import { CalcomClient, type CalcomCredentials } from './calcom.client';
import {
  CalendlyClient, refreshCalendlyToken, type CalendlyCredentials, type CalendlyOAuthConfig,
} from './calendly.client';
import {
  AvailableInterval, BackendBookingInput, BookingBackendError, BookingBackendId, HttpRequest, isBookingBackendId,
} from './types';

/**
 * ── CALENDLY ET CAL.COM, DERRIÈRE LA MÊME PORTE QUE GOOGLE ET OUTLOOK ──────
 *
 * Le moteur vocal ne sait rien d'eux: il lit les créneaux par
 * `GET /api/voice-core/bookings/day` et réserve par `POST /bookings`, et ces
 * routes passent par `worker-calendar.service.ts` et `calendar-provider.service.ts`.
 * C'est là, et seulement là, que ce fichier est branché.
 *
 * La règle qui décide: `calendarProvider` vaut `calendly` ou `calcom`, ET les
 * identifiants chiffrés sont présents. Dans ce cas Google et Outlook ne sont
 * PLUS écrits (`resolveCalendar` rend null): Calendly et Cal.com écrivent
 * eux-mêmes dans l'agenda que le client y a branché, et écrire aussi chez
 * Google poserait le rendez-vous deux fois.
 *
 * La réservation EN BASE reste la vérité: si le fournisseur refuse, la ligne
 * existe, l'appelant a sa confirmation, et le job de réconciliation retente
 * (`calendarSyncAttempts`), exactement comme pour Google.
 */

export interface ClientBackendFields {
  id?: string;
  calendarProvider?: string | null;
  calcomCredentials?: string | null;
  calendlyCredentials?: string | null;
  contactEmail?: string | null;
  agentLanguage?: string | null;
}

const CALCOM_TAG = 'calcom:';
const CALENDLY_TAG = 'calendly:';

export function storeBackendRef(id: string, backend: BookingBackendId): string {
  return `${backend === 'calcom' ? CALCOM_TAG : CALENDLY_TAG}${id}`;
}

export function parseBackendRef(stored: string | null | undefined): { backend: BookingBackendId; id: string } | null {
  if (!stored) return null;
  if (stored.startsWith(CALCOM_TAG)) return { backend: 'calcom', id: stored.slice(CALCOM_TAG.length) };
  if (stored.startsWith(CALENDLY_TAG)) return { backend: 'calendly', id: stored.slice(CALENDLY_TAG.length) };
  return null;
}

/** Le fournisseur choisi par le client, qu'il soit ou non lisible. */
export function storedBackend(client: ClientBackendFields | null | undefined): BookingBackendId | null {
  const stored = (client?.calendarProvider || '').trim().toLowerCase();
  return isBookingBackendId(stored) ? stored : null;
}

/** Le fournisseur ACTIF: choisi, et ses identifiants se relisent. */
export function activeBookingBackend(client: ClientBackendFields | null | undefined): BookingBackendId | null {
  const backend = storedBackend(client);
  if (backend === 'calcom' && openJson<CalcomCredentials>(client?.calcomCredentials)?.apiKey) return 'calcom';
  if (backend === 'calendly' && openJson<CalendlyCredentials>(client?.calendlyCredentials)?.refreshToken) return 'calendly';
  return null;
}

/** `null` quand l'application Calendly n'est pas déclarée: le bouton dit alors pourquoi. */
export function calendlyOAuthConfig(): CalendlyOAuthConfig | null {
  const clientId = (process.env.CALENDLY_CLIENT_ID || '').trim();
  const clientSecret = (process.env.CALENDLY_CLIENT_SECRET || '').trim();
  const redirectUri = (process.env.CALENDLY_REDIRECT_URI || '').trim();
  return clientId && clientSecret && redirectUri ? { clientId, clientSecret, redirectUri } : null;
}

export class BookingBackendService {
  constructor(private readonly request: HttpRequest = (...a) => fetch(...a)) {}

  calcom(client: ClientBackendFields): CalcomClient {
    const creds = openJson<CalcomCredentials>(client.calcomCredentials);
    if (!creds?.apiKey) throw new BookingBackendError('not_connected');
    return new CalcomClient(creds, this.request);
  }

  /**
   * Un jeton d'accès Calendly frais, et ses identifiants.
   *
   * Calendly renouvelle le jeton de rafraîchissement à chaque échange: le
   * nouveau est réécrit AVANT d'être utilisé, sinon l'intégration meurt au
   * renouvellement suivant (même piège que Microsoft, voir outlook).
   */
  async calendly(client: ClientBackendFields, now = Date.now()): Promise<{ api: CalendlyClient; creds: CalendlyCredentials }> {
    const creds = openJson<CalendlyCredentials>(client.calendlyCredentials);
    if (!creds?.refreshToken) throw new BookingBackendError('not_connected');
    if (creds.accessToken && creds.expiresAt - 60_000 > now) {
      return { api: new CalendlyClient(creds.accessToken, this.request), creds };
    }
    const cfg = calendlyOAuthConfig();
    if (!cfg) throw new BookingBackendError('not_connected', 'Calendly OAuth app not configured');
    const token = await refreshCalendlyToken(cfg, creds.refreshToken, this.request);
    const next: CalendlyCredentials = {
      ...creds,
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      expiresAt: now + Math.max(60, Number(token.expires_in) || 3600) * 1000,
    };
    if (client.id) {
      await prisma.client.update({ where: { id: client.id }, data: { calendlyCredentials: sealJson(next) } });
    }
    return { api: new CalendlyClient(next.accessToken, this.request), creds: next };
  }

  /** Les créneaux libres d'une journée locale `[localStart, localEnd)`. */
  async availableIntervals(
    client: ClientBackendFields, backend: BookingBackendId,
    day: string, nextDay: string, localStart: Date, localEnd: Date, timeZone: string,
  ): Promise<AvailableInterval[]> {
    if (backend === 'calcom') {
      // Cal.com lit des jours civils dans le fuseau donné: le lendemain est
      // demandé aussi, puis tout est rogné à la journée locale.
      const slots = await this.calcom(client).availableIntervals(day, nextDay, timeZone);
      return slots.filter(s => s.start < localEnd && s.end > localStart);
    }
    const { api, creds } = await this.calendly(client);
    if (!creds.eventTypeUri) throw new BookingBackendError('no_event_type');
    return api.availableIntervals(creds.eventTypeUri, localStart, localEnd, creds.eventDurationMinutes || 30);
  }

  /** Pose la réservation chez le fournisseur et rend la référence ÉTIQUETÉE. */
  async create(client: ClientBackendFields, backend: BookingBackendId, input: BackendBookingInput): Promise<string> {
    if (backend === 'calcom') return storeBackendRef(await this.calcom(client).createBooking(input), 'calcom');
    const { api, creds } = await this.calendly(client);
    if (!creds.eventTypeUri) throw new BookingBackendError('no_event_type');
    return storeBackendRef(await api.createInvitee(creds.eventTypeUri, input), 'calendly');
  }

  /**
   * Annule chez le fournisseur qui a posé la réservation, pas chez l'actif:
   * un client qui a basculé de Cal.com vers Google doit voir l'ancienne
   * réservation disparaître de Cal.com.
   */
  async cancel(client: ClientBackendFields, stored: string, reason = 'Annulé par téléphone'): Promise<'removed' | 'already-gone' | 'unreachable'> {
    const ref = parseBackendRef(stored);
    if (!ref) return 'unreachable';
    try {
      if (ref.backend === 'calcom') {
        if (!openJson<CalcomCredentials>(client.calcomCredentials)?.apiKey) return 'unreachable';
        return (await this.calcom(client).cancelBooking(ref.id, reason)) ? 'removed' : 'already-gone';
      }
      if (!openJson<CalendlyCredentials>(client.calendlyCredentials)?.refreshToken) return 'unreachable';
      const { api } = await this.calendly(client);
      return (await api.cancelEvent(ref.id, reason)) ? 'removed' : 'already-gone';
    } catch (error) {
      if (error instanceof BookingBackendError && error.code === 'not_connected') return 'unreachable';
      throw error;
    }
  }
}

export const bookingBackendService = new BookingBackendService();

/**
 * Le rendez-vous en base vers le fournisseur actif. Idempotent: une ligne qui
 * porte déjà une référence n'est jamais reposée, sinon un retry du job de
 * réconciliation créerait un doublon chez Calendly.
 */
export async function syncBookingToBackend(
  client: ClientBackendFields & { id: string },
  backend: BookingBackendId,
  bookingId: string,
  build: (booking: any) => BackendBookingInput,
  service: BookingBackendService = bookingBackendService,
): Promise<void> {
  const booking = await prisma.clientBooking.findFirst({ where: { id: bookingId, clientId: client.id } });
  if (!booking) throw new Error('booking not found');
  if (booking.googleEventId) return;
  const ref = await service.create(client, backend, build(booking));
  const written = await prisma.clientBooking.updateMany({
    where: { id: bookingId, clientId: client.id, googleEventId: null },
    data: { googleEventId: ref },
  });
  if (written.count !== 1) {
    logger.warn(`[BookingBackend] ${backend} ref not stored for ${bookingId}: row changed meanwhile, cancelling the new one`);
    await service.cancel(client, ref, 'Doublon évité').catch(() => undefined);
  }
}
