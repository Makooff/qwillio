import crypto from 'crypto';

/**
 * Le catalogue des événements sortants et la forme de leurs charges.
 *
 * Une seule table: la route de création la lit pour refuser un événement
 * inconnu, le portail la reçoit pour afficher les cases, et la spécification
 * OpenAPI la reprend. Trois copies divergeraient au premier ajout.
 */

export const WEBHOOK_EVENTS = [
  'call.completed',
  'lead.created',
  'booking.created',
  'booking.rescheduled',
  'booking.cancelled',
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number];

/** L'événement de test du bouton « Envoyer un test ». Jamais abonnable. */
export const PING_EVENT = 'ping';

export const WEBHOOK_API_VERSION = '2026-12-01';

export function isWebhookEvent(v: unknown): v is WebhookEventType {
  return typeof v === 'string' && (WEBHOOK_EVENTS as readonly string[]).includes(v);
}

export function newEventId(): string {
  return 'evt_' + crypto.randomBytes(12).toString('hex');
}

export interface WebhookEnvelope {
  id: string;
  type: string;
  apiVersion: string;
  createdAt: string;
  data: Record<string, unknown>;
}

export function envelope(type: string, data: Record<string, unknown>, now: Date = new Date()): WebhookEnvelope {
  return { id: newEventId(), type, apiVersion: WEBHOOK_API_VERSION, createdAt: now.toISOString(), data };
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/** La transcription reste dans la charge, bornée: un appel d'une heure ne doit pas faire 1 Mo. */
export const MAX_TRANSCRIPT_CHARS = 50_000;

export interface CallRow {
  id: string;
  callerNumber: string | null;
  callerName: string | null;
  direction: string | null;
  startedAt: Date | null;
  endedAt: Date | null;
  durationSeconds: number | null;
  status: string | null;
  summary: string | null;
  sentiment: string | null;
  outcome: string | null;
  transcript: string | null;
  emailCollected: string | null;
  bookingRequested: boolean | null;
  isLead: boolean | null;
  leadScore: number | null;
  tags: string[] | null;
}

export function callPayload(c: CallRow): Record<string, unknown> {
  return {
    id: c.id,
    callerNumber: c.callerNumber,
    callerName: c.callerName,
    direction: c.direction,
    startedAt: iso(c.startedAt),
    endedAt: iso(c.endedAt),
    durationSeconds: c.durationSeconds,
    status: c.status,
    summary: c.summary,
    sentiment: c.sentiment,
    outcome: c.outcome,
    transcript: c.transcript ? c.transcript.slice(0, MAX_TRANSCRIPT_CHARS) : null,
    bookingRequested: !!c.bookingRequested,
    isLead: !!c.isLead,
    leadScore: c.leadScore,
    tags: c.tags ?? [],
  };
}

export function leadPayload(c: CallRow): Record<string, unknown> {
  return {
    callId: c.id,
    callerName: c.callerName,
    callerNumber: c.callerNumber,
    email: c.emailCollected,
    leadScore: c.leadScore,
    summary: c.summary,
    outcome: c.outcome,
    tags: c.tags ?? [],
    startedAt: iso(c.startedAt),
  };
}

export interface BookingRow {
  id: string;
  clientCallId: string | null;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  bookingDate: Date;
  bookingTime: string | null;
  serviceType: string | null;
  partySize: number | null;
  specialRequests: string | null;
  status: string;
  createdAt: Date;
}

export function bookingPayload(b: BookingRow, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: b.id,
    callId: b.clientCallId,
    customerName: b.customerName,
    customerPhone: b.customerPhone,
    customerEmail: b.customerEmail,
    bookingDate: ymd(b.bookingDate),
    bookingTime: b.bookingTime,
    serviceType: b.serviceType,
    partySize: b.partySize,
    specialRequests: b.specialRequests,
    status: b.status,
    createdAt: iso(b.createdAt),
    ...extra,
  };
}

export const CALL_SELECT = {
  id: true, callerNumber: true, callerName: true, direction: true, startedAt: true, endedAt: true,
  durationSeconds: true, status: true, summary: true, sentiment: true, outcome: true, transcript: true,
  emailCollected: true, bookingRequested: true, isLead: true, leadScore: true, tags: true, isSpam: true,
} as const;

export const BOOKING_SELECT = {
  id: true, clientCallId: true, customerName: true, customerPhone: true, customerEmail: true,
  bookingDate: true, bookingTime: true, serviceType: true, partySize: true, specialRequests: true,
  status: true, createdAt: true,
} as const;
