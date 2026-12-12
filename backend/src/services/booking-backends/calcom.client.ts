import {
  AvailableInterval, BackendBookingInput, BackendEventType, BookingBackendError, HttpRequest,
} from './types';

/**
 * Cal.com, API v2, par clé d'API personnelle (`cal_live_…`).
 *
 * Chaque route exige SA version dans l'en-tête `cal-api-version`, et une
 * version absente ou fausse fait répondre une ancienne forme sans erreur. Les
 * valeurs viennent de la référence v2 (cal.com/docs/api-reference/v2), relevées
 * le 12/12/2026: elles se changent ici, jamais à l'appel.
 */
export const CALCOM_API = 'https://api.cal.com/v2';
export const CALCOM_VERSIONS = {
  slots: '2024-09-04',
  bookings: '2024-08-13',
  eventTypes: '2024-06-14',
} as const;

const TIMEOUT_MS = 10_000;

export interface CalcomCredentials {
  apiKey: string;
  eventTypeId: number | null;
  eventLengthMinutes: number | null;
  eventTitle: string | null;
}

export class CalcomClient {
  constructor(private readonly creds: CalcomCredentials, private readonly request: HttpRequest = (...a) => fetch(...a)) {}

  private async call(path: string, version: string, init: { method?: string; body?: unknown } = {}): Promise<any> {
    const res = await this.request(`${CALCOM_API}${path}`, {
      method: init.method || 'GET',
      headers: {
        Authorization: `Bearer ${this.creds.apiKey}`,
        'cal-api-version': version,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 401 || res.status === 403) throw new BookingBackendError('invalid_credentials', `Cal.com ${res.status}`);
    const data: any = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new BookingBackendError('provider_error', `Cal.com ${res.status}: ${JSON.stringify(data?.error ?? data).slice(0, 300)}`);
      (err as any).status = res.status;
      throw err;
    }
    return data;
  }

  async listEventTypes(): Promise<BackendEventType[]> {
    const data = await this.call('/event-types', CALCOM_VERSIONS.eventTypes);
    const rows = Array.isArray(data?.data) ? data.data : [];
    return rows
      .filter((r: any) => Number.isInteger(r?.id) && !r?.hidden)
      .map((r: any) => ({ id: String(r.id), name: String(r.title || r.slug || r.id), durationMinutes: Number(r.lengthInMinutes) || 30 }));
  }

  private eventTypeId(): number {
    if (!this.creds.eventTypeId) throw new BookingBackendError('no_event_type');
    return this.creds.eventTypeId;
  }

  /** Les créneaux libres entre deux jours civils (`YYYY-MM-DD`), bornes incluses. */
  async availableIntervals(fromDay: string, toDay: string, timeZone: string): Promise<AvailableInterval[]> {
    const qs = new URLSearchParams({ eventTypeId: String(this.eventTypeId()), start: fromDay, end: toDay, timeZone });
    const data = await this.call(`/slots?${qs}`, CALCOM_VERSIONS.slots);
    const byDay = data?.data && typeof data.data === 'object' ? data.data as Record<string, Array<{ start?: string; end?: string }>> : {};
    const length = (this.creds.eventLengthMinutes || 30) * 60_000;
    const out: AvailableInterval[] = [];
    for (const slots of Object.values(byDay)) {
      if (!Array.isArray(slots)) continue;
      for (const slot of slots) {
        const start = new Date(String(slot?.start));
        if (!Number.isFinite(start.getTime())) continue;
        const end = slot?.end ? new Date(slot.end) : new Date(start.getTime() + length);
        out.push({ start, end: Number.isFinite(end.getTime()) ? end : new Date(start.getTime() + length) });
      }
    }
    return out;
  }

  async createBooking(input: BackendBookingInput): Promise<string> {
    const data = await this.call('/bookings', CALCOM_VERSIONS.bookings, {
      method: 'POST',
      body: {
        start: input.startIso,
        eventTypeId: this.eventTypeId(),
        attendee: {
          name: input.name,
          email: input.email,
          timeZone: input.timeZone,
          language: input.language,
          ...(input.phone ? { phoneNumber: input.phone } : {}),
        },
        metadata: { source: 'qwillio' },
        ...(input.notes ? { bookingFieldsResponses: { notes: input.notes } } : {}),
      },
    });
    const uid = data?.data?.uid;
    if (typeof uid !== 'string' || !uid) throw new BookingBackendError('provider_error', 'Cal.com: booking without uid');
    return uid;
  }

  /** `false` quand la réservation n'existe plus chez Cal.com. */
  async cancelBooking(uid: string, reason: string): Promise<boolean> {
    try {
      await this.call(`/bookings/${encodeURIComponent(uid)}/cancel`, CALCOM_VERSIONS.bookings, {
        method: 'POST', body: { cancellationReason: reason },
      });
      return true;
    } catch (error) {
      if ((error as any)?.status === 404 || (error as any)?.status === 410) return false;
      throw error;
    }
  }
}
