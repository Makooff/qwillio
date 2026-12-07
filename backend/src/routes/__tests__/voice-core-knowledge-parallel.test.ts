import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';

/**
 * GET /api/voice-core/knowledge est attendu par le worker PENDANT un tour de
 * parole. Ses deux lectures (la table `business_knowledge` et la fiche client
 * qui porte les champs nommés du portail) sont indépendantes : elles partent
 * ensemble, pas l'une après l'autre.
 */

const db = vi.hoisted(() => ({
  client: { findFirst: vi.fn(), findUnique: vi.fn() },
  clientPhoneNumber: { findFirst: vi.fn() },
  businessKnowledge: { findMany: vi.fn() },
}));

vi.mock('../../config/database', () => ({ prisma: db }));
vi.mock('../../config/env', () => ({ env: {} }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../services/voice/realtime-context.service', () => ({
  realtimeContextService: { getClientProfile: vi.fn() },
  shouldRecord: () => false,
}));
vi.mock('../../services/voice/twilio-recording.service', () => ({ twilioRecordingService: {} }));
vi.mock('../../services/client-call.service', () => ({ clientCallService: {} }));
vi.mock('../../services/voice/tool-runtime.service', () => ({ toolRuntimeService: {} }));
vi.mock('../../services/voice/caller-memory.service', () => ({ callerMemoryService: {} }));
vi.mock('../../services/voice/live-transcript.store', () => ({ liveTranscripts: {} }));
vi.mock('../../services/voice/portal-knowledge.service', () => ({ entreesDepuisVapiConfig: vi.fn(() => []) }));
vi.mock('../../services/voice/voice-core-metadata', () => ({ persistCompletedVoiceMetadata: vi.fn() }));
vi.mock('../../services/voice/worker-calendar.service', () => ({ workerCalendarService: { takenSlots: vi.fn() } }));
vi.mock('../../services/voice/voice-completion-inbox.service', () => ({ voiceCompletionInbox: {} }));

import router from '../voice-core.routes';

const CLIENT_ID = '11111111-1111-4111-8111-111111111111';
const CLE_FLEET = 'cle-de-test-voice-core';

function app() {
  const a = express();
  a.use(express.json());
  a.use('/api/voice-core', router);
  return a;
}

describe('GET /api/voice-core/knowledge', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.VOICE_CORE_API_KEY = CLE_FLEET;
  });
  afterEach(() => { delete process.env.VOICE_CORE_API_KEY; });

  it('lance les deux lectures avant que la première ne réponde', async () => {
    let libererTable: (v: unknown) => void = () => {};
    db.businessKnowledge.findMany.mockImplementation(() => new Promise((r) => { libererTable = r; }));
    db.client.findUnique.mockResolvedValue({ vapiConfig: {}, businessType: 'restaurant' });

    const done = request(app())
      .get(`/api/voice-core/knowledge?clientId=${CLIENT_ID}`)
      .set('x-api-key', CLE_FLEET)
      .then((r) => r);
    /* La table n'a pas encore répondu : la fiche doit déjà être demandée. */
    await vi.waitFor(() => expect(db.client.findUnique).toHaveBeenCalledTimes(1));
    expect(db.businessKnowledge.findMany).toHaveBeenCalledTimes(1);
    libererTable([{ id: 'k1', kind: 'faq', title: 'Parking', content: 'Rue X', keywords: ['parking'], priority: 1 }]);
    const res = await done;
    expect(res.status).toBe(200);
    expect(res.body.entries[0]).toMatchObject({ id: 'k1', genre: 'faq', titre: 'Parking' });
  });
});
