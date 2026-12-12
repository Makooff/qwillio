import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import request from "supertest";

/* Multi-sites: le décroché et la réservation lisent le SITE de la ligne appelée.
   Sans site, la charge du décroché est celle d avant (aucune clé ajoutée). */

const db = vi.hoisted(() => ({
  client: { findFirst: vi.fn() },
  clientPhoneNumber: { findFirst: vi.fn() },
  clientLocation: { findFirst: vi.fn() },
  clientCall: { findFirst: vi.fn(), upsert: vi.fn() },
  clientBooking: { create: vi.fn() },
}));
const profiles = vi.hoisted(() => ({ getClientProfile: vi.fn() }));

vi.mock('../../config/database', () => ({ prisma: db }));
vi.mock('../../config/env', () => ({ env: {} }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../services/voice/realtime-context.service', () => ({
  realtimeContextService: profiles,
  shouldRecord: () => false,
}));
vi.mock('../../services/voice/twilio-recording.service', () => ({ twilioRecordingService: {} }));
vi.mock('../../services/webhooks/outbound-webhook.service', () => ({ outboundWebhookService: { emitBooking: vi.fn() } }));
vi.mock('../../services/client-call.service', () => ({ clientCallService: {} }));
vi.mock('../../services/voice/tool-runtime.service', () => ({ toolRuntimeService: { syncBookingToCalendar: vi.fn(), sendBookingSms: vi.fn() } }));
vi.mock('../../services/voice/caller-memory.service', () => ({ callerMemoryService: {} }));
vi.mock('../../services/voice/live-transcript.store', () => ({ liveTranscripts: { ouvrir: vi.fn() } }));
vi.mock('../../config/knowledge-presets', () => ({ knowledgePreset: vi.fn(() => ({})) }));
vi.mock('../../services/voice/portal-knowledge.service', () => ({ entreesDepuisVapiConfig: vi.fn(() => []) }));
vi.mock('../../services/voice/voice-core-metadata', () => ({ persistCompletedVoiceMetadata: vi.fn() }));
vi.mock('../../services/voice/lead-capture-store.service', () => ({
  getPendingCaptureForRoom: vi.fn(),
  linkCaptureToCall: vi.fn(),
  persistCapture: vi.fn(),
  persistRoomCapture: vi.fn(),
}));
vi.mock('../../services/lead-identity', () => ({ normalizeLeadPhone: vi.fn((x: string) => x) }));
vi.mock('../../utils/spelled-name', () => ({ isPlaceholderName: vi.fn(() => false) }));
vi.mock('../../services/voice/worker-calendar.service', () => ({ workerCalendarService: { takenSlots: vi.fn() } }));
vi.mock('../../services/voice/voice-completion-inbox.service', () => ({ voiceCompletionInbox: {} }));
vi.mock('../../services/voice/learning-runtime-scope', () => ({
  signRuntimeScope: vi.fn(() => null),
}));

import router from '../voice-core.routes';

const CLIENT_ID = '11111111-1111-4111-8111-111111111111';
const SITE_ID = '22222222-2222-4222-8222-222222222222';
const KEY = 'cle-de-test-voice-core';
const PATH = '/api/voice-core/context/by-number/%2B32460258033';

const profil = {
  clientId: CLIENT_ID, businessName: 'Garage Martin', businessType: 'garage', agentName: 'Marc',
  language: 'fr', instructions: 'Consigne client.', inboundNumber: '+32460258033', inboundLines: [],
  transferNumber: '+32470000001', transferMode: 'always', forwardingType: 'all',
  weekHours: { monday: { open: true, from: '09:00', to: '18:00' } }, openingHours: 'lundi 09:00-18:00',
  timezone: 'Europe/Brussels', services: [], bookingEnabled: true, customVoice: null,
};
const site = {
  id: SITE_ID, name: 'Atelier Ixelles', address: 'Rue X 1', timezone: null,
  weekHours: { monday: { open: true, from: '08:00', to: '12:00' }, tuesday: { open: false, from: '09:00', to: '18:00' } },
  transferNumber: '+32470000002', forwardingType: 'busy', isActive: true,
};

function app() {
  const a = express();
  a.use(express.json());
  a.use('/api/voice-core', router);
  return a;
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.VOICE_CORE_API_KEY = KEY;
  db.client.findFirst.mockResolvedValue({ id: CLIENT_ID, businessType: 'garage', country: 'BE', agentLanguage: 'fr' });
  profiles.getClientProfile.mockResolvedValue(profil);
});
afterEach(() => { delete process.env.VOICE_CORE_API_KEY; });

describe('décroché sur la ligne d\'un site', () => {
  it('sans site: aucune clé location, horaires et transfert du client', async () => {
    db.clientPhoneNumber.findFirst.mockResolvedValue({ agentName: null, greeting: null, instructions: null, transferNumber: null, location: null });
    const res = await request(app()).get(PATH).set('x-api-key', KEY);
    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty('location');
    expect(res.body.transferNumber).toBe('+32470000001');
    expect(res.body.openingHours).toEqual(profil.weekHours);
    expect(res.body.notes).toBe('Consigne client.');
  });

  it('avec site actif: horaires, transfert, renvoi du site, et son nom dans les consignes', async () => {
    db.clientPhoneNumber.findFirst.mockResolvedValue({ agentName: null, greeting: null, instructions: null, transferNumber: null, location: site });
    const res = await request(app()).get(PATH).set('x-api-key', KEY);
    expect(res.status).toBe(200);
    expect(res.body.location).toEqual({ id: SITE_ID, name: 'Atelier Ixelles', address: 'Rue X 1' });
    expect(res.body.openingHours).toEqual(site.weekHours);
    expect(res.body.openingHoursSpoken).toBe('lundi 08:00-12:00, mardi fermé');
    expect(res.body.transferNumber).toBe('+32470000002');
    expect(res.body.forwardingType).toBe('busy');
    expect(res.body.business).toBe('Garage Martin');
    expect(res.body.notes).toContain('« Atelier Ixelles »');
  });

  it('un site désactivé ne surcharge rien', async () => {
    db.clientPhoneNumber.findFirst.mockResolvedValue({ agentName: null, greeting: null, instructions: null, transferNumber: null, location: { ...site, isActive: false } });
    const res = await request(app()).get(PATH).set('x-api-key', KEY);
    expect(res.body).not.toHaveProperty('location');
    expect(res.body.transferNumber).toBe('+32470000001');
  });
});

describe('réservation par le pont sur un site', () => {
  const corps = { clientId: CLIENT_ID, day: '2026-12-15', slot: '09:00', name: 'Jean Dupont', caller: '+32470123456' };

  it('le site de l\'appel en cours est fermé ce jour-là: 409, rien d\'écrit', async () => {
    db.clientCall.findFirst.mockResolvedValue({ locationId: SITE_ID });
    db.clientLocation.findFirst.mockResolvedValue(site);
    const res = await request(app()).post('/api/voice-core/bookings').set('x-api-key', KEY).send(corps);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'location_closed' });
    expect(db.clientBooking.create).not.toHaveBeenCalled();
    /* Borné au client: un site d'un autre commerce ne désigne rien. */
    expect(db.clientLocation.findFirst.mock.calls[0][0].where).toMatchObject({ id: SITE_ID, clientId: CLIENT_ID, isActive: true });
  });

  it('jour ouvert: la réservation porte le locationId du site', async () => {
    db.clientCall.findFirst.mockResolvedValue({ locationId: SITE_ID });
    db.clientLocation.findFirst.mockResolvedValue(site);
    db.clientBooking.create.mockResolvedValue({ id: 'b1', clientId: CLIENT_ID, bookingDate: new Date('2026-12-14T12:00:00Z'), bookingTime: '08:30', customerPhone: null, customerName: 'Jean Dupont', serviceType: null, status: 'confirmed' });
    const res = await request(app()).post('/api/voice-core/bookings').set('x-api-key', KEY).send({ ...corps, day: '2026-12-14', slot: '08:30' });
    expect(res.status).toBe(201);
    expect(db.clientBooking.create.mock.calls[0][0].data).toMatchObject({ clientId: CLIENT_ID, locationId: SITE_ID });
  });

  it('sans site: la réservation est celle d\'avant, sans locationId', async () => {
    db.clientCall.findFirst.mockResolvedValue(null);
    db.clientBooking.create.mockResolvedValue({ id: 'b2', clientId: CLIENT_ID, bookingDate: new Date('2026-12-15T12:00:00Z'), bookingTime: '09:00', customerPhone: null, customerName: 'Jean Dupont', serviceType: null, status: 'confirmed' });
    const res = await request(app()).post('/api/voice-core/bookings').set('x-api-key', KEY).send(corps);
    expect(res.status).toBe(201);
    expect(db.clientBooking.create.mock.calls[0][0].data).not.toHaveProperty('locationId');
  });
});
