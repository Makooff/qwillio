/**
 * Ce qu'un agenda de réservation tiers (Calendly, Cal.com) doit savoir faire
 * pour que le moteur vocal l'utilise SANS rien changer de son côté: le pont
 * `/api/voice-core/bookings/*` reste le seul à écrire, et il passe par
 * `calendar-provider.service.ts`, qui délègue ici.
 */
export type BookingBackendId = 'calendly' | 'calcom';

export const BOOKING_BACKENDS: readonly BookingBackendId[] = ['calendly', 'calcom'];

export function isBookingBackendId(value: unknown): value is BookingBackendId {
  return value === 'calendly' || value === 'calcom';
}

export interface AvailableInterval { start: Date; end: Date }

export interface BackendBookingInput {
  /** Début en UTC. */
  startIso: string;
  timeZone: string;
  name: string;
  /** L'adresse à laquelle le fournisseur enverra sa confirmation. */
  email: string;
  phone: string | null;
  notes: string;
  language: string;
}

export interface BackendEventType { id: string; name: string; durationMinutes: number }

/** Les erreurs que l'écran sait traduire. */
export class BookingBackendError extends Error {
  constructor(public readonly code: 'invalid_credentials' | 'no_event_type' | 'provider_error' | 'not_connected', message?: string) {
    super(message || code);
  }
}

export type HttpRequest = typeof fetch;
