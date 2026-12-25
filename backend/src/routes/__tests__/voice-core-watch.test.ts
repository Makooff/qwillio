import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { liveTranscripts } from '../../services/voice/live-transcript.store';

const veille = vi.hoisted(() => ({ record: vi.fn() }));
vi.mock('../../services/voice/dead-call-watch.service', () => ({
  deadCallWatchService: { record: (...a: unknown[]) => veille.record(...a) },
  isSilentCall: (t: unknown) => !String(t ?? '').trim(),
}));
const pouls = vi.hoisted(() => ({ record: vi.fn() }));
vi.mock('../../services/voice/worker-heartbeat.service', () => ({
  workerHeartbeatService: { record: (...a: unknown[]) => pouls.record(...a) },
}));

/**
 * La veille du core : le canari de la ligne muette nourri par la fin d'appel
 * du pont, et le pouls du worker. Même montage que
 * voice-core-call-completion.test.ts (boîte durable en mémoire).
 *
 * Contexte d'origine du montage, recopié :
 *
 * Bug reproduit : un appel raccroché restait « en cours » sur le tableau de
 * bord tant que l'analyse GPT-4 (lente, pouvant échouer) n'avait pas créé la
 * fiche finale — et la fiche « en cours » pouvait même rester indéfiniment
 * quand le traitement mourait avant d'effacer le placeholder. La fermeture du
 * statut doit être DÉTERMINISTE : posée dès l'acceptation de la remontée de
 * fin, indépendamment de l'analyse.
 */

const magasin = vi.hoisted(() => ({
  getPendingCaptureForRoom: vi.fn(),
  linkCaptureToCall: vi.fn(),
  persistRoomCapture: vi.fn(),
  persistCapture: vi.fn(),
}));
vi.mock('../../services/voice/lead-capture-store.service', () => magasin);

const handleClientCallCompleted = vi.hoisted(() => vi.fn());
const resumeClientCallCompletion = vi.hoisted(() => vi.fn(async () => ({ rescuedLead: null })));
const remember = vi.hoisted(() => vi.fn());
vi.mock('../../services/client-call.service', () => ({
  clientCallService: { handleClientCallCompleted: (...a: unknown[]) => handleClientCallCompleted(...a), resumeClientCallCompletion },
}));
vi.mock('../../services/voice/caller-memory.service', () => ({
  callerMemoryService: { get: vi.fn(), remember: (...a: unknown[]) => remember(...a) },
}));

const prismaMock = vi.hoisted(() => ({
  clientCall: {
    findUnique: vi.fn(),
    deleteMany: vi.fn(),
    updateMany: vi.fn(),
    upsert: vi.fn(),
    count: vi.fn(),
  },
  callerMemory: { findUnique: vi.fn() },
  clientBooking: { findFirst: vi.fn() },
  agentCrmActivity: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
}));
vi.mock('../../config/database', () => ({ prisma: prismaMock }));
vi.mock('../../config/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../services/voice/realtime-context.service', () => ({
  realtimeContextService: { getClientProfile: vi.fn() },
  shouldRecord: vi.fn(() => false),
}));
vi.mock('../../services/voice/call-recording.service', () => ({
  callRecordingService: { urlFor: vi.fn(async () => undefined), store: vi.fn() }, isMp3: vi.fn(),
}));
vi.mock('../../services/voice/tool-runtime.service', () => ({
  toolRuntimeService: { syncBookingToCalendar: vi.fn(), sendBookingSms: vi.fn() },
}));
vi.mock('../../services/voice/live-transcript.store', () => ({
  liveTranscripts: { ouvrir: vi.fn(), ajouter: vi.fn(), terminer: vi.fn(), proprietaire: vi.fn(() => null) },
}));
vi.mock('../../config/knowledge-presets', () => ({ knowledgePreset: vi.fn(() => ({})) }));
vi.mock('../../services/voice/portal-knowledge.service', () => ({ entreesDepuisVapiConfig: vi.fn(() => []) }));
vi.mock('../../services/voice/voice-core-metadata', () => ({ persistCompletedVoiceMetadata: vi.fn() }));
vi.mock('../../services/voice/learning-runtime-scope', () => ({ signRuntimeScope: vi.fn(() => 'scope') }));
vi.mock('../../services/lead-identity', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../services/lead-identity')>();
  return { normalizeLeadPhone: mod.normalizeLeadPhone };
});
vi.mock('../../services/voice/worker-calendar.service', () => ({ workerCalendarService: { takenSlots: vi.fn() } }));

async function buildApp() {
  const { default: router } = await import('../voice-core.routes');
  const app = express();
  app.use(express.json());
  app.use('/api/voice-core', router);
  return app;
}

/* ── la boîte durable en mémoire, comme dans voice-core-leads.test.ts ────── */
let lignes: Array<{ id: string; clientId: string; type: string; dealId: string | null;
  status: string; performedAt: Date | null; provider?: string; createdAt: Date; content: any }>;

function correspond(ligne: any, where: any): boolean {
  return Object.entries(where).every(([cle, valeur]: [string, any]) => {
    if (cle === 'OR') return valeur.some((v: any) => correspond(ligne, v));
    if (cle === 'AND') return valeur.every((v: any) => correspond(ligne, v));
    const reel = ligne[cle];
    if (valeur === null || typeof valeur !== 'object') return reel === valeur;
    if ('equals' in valeur) return JSON.stringify(reel) === JSON.stringify(valeur.equals);
    if ('in' in valeur && !valeur.in.includes(reel)) return false;
    if ('lte' in valeur && (reel == null || reel > valeur.lte)) return false;
    if ('not' in valeur) return reel !== valeur.not;
    return true;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.VOICE_CORE_API_KEY = 'test-key';
  handleClientCallCompleted.mockResolvedValue({ rescuedLead: null });
  remember.mockResolvedValue(undefined);
  magasin.getPendingCaptureForRoom.mockResolvedValue(null);
  prismaMock.clientCall.findUnique.mockResolvedValue(null);
  prismaMock.clientCall.deleteMany.mockResolvedValue({ count: 1 });
  prismaMock.clientCall.updateMany.mockResolvedValue({ count: 1 });

  lignes = [];
  prismaMock.$queryRaw.mockResolvedValue([{ acquired: 1 }]);
  prismaMock.$transaction.mockImplementation(async (cb: any) => cb({
    agentCrmActivity: prismaMock.agentCrmActivity,
    $queryRaw: prismaMock.$queryRaw,
  }));
  prismaMock.agentCrmActivity.findFirst.mockImplementation(async ({ where }: any) =>
    structuredClone(lignes.find((l) => correspond(l, where)) ?? null));
  prismaMock.agentCrmActivity.findMany.mockImplementation(async ({ where, take }: any) =>
    structuredClone(lignes.filter((l) => correspond(l, where)).slice(0, take ?? lignes.length)));
  prismaMock.agentCrmActivity.create.mockImplementation(async ({ data }: any) => {
    const ligne = { id: `job-${lignes.length + 1}`, performedAt: null, createdAt: new Date(),
      ...structuredClone(data) };
    lignes.push(ligne);
    return structuredClone(ligne);
  });
  prismaMock.agentCrmActivity.updateMany.mockImplementation(async ({ where, data }: any) => {
    const sel = lignes.filter((l) => correspond(l, where));
    sel.forEach((l) => Object.assign(l, structuredClone(data)));
    return { count: sel.length };
  });
});

afterEach(() => { delete process.env.VOICE_CORE_API_KEY; });

describe('le canari de la ligne muette sur le core', () => {
  it('un appel terminé sans un mot compte comme muet, AVANT l\'analyse', async () => {
    const app = await buildApp();
    const res = await request(app).post('/api/voice-core/calls').set('x-api-key', 'test-key')
      .send({ room: 'room-muet', clientId: 'c1', transcript: '   ', durationSeconds: 30 });
    expect(res.status).toBe(202);
    expect(veille.record).toHaveBeenCalledTimes(1);
    expect(veille.record).toHaveBeenCalledWith({ silent: true, reason: null, clientLabel: 'c1' });
    await vi.waitFor(() => expect(handleClientCallCompleted).toHaveBeenCalled());
    expect(veille.record.mock.invocationCallOrder[0])
      .toBeLessThan(handleClientCallCompleted.mock.invocationCallOrder[0]);
  });

  it('un transcript absent est muet, un mot suffit à lever', async () => {
    const app = await buildApp();
    await request(app).post('/api/voice-core/calls').set('x-api-key', 'test-key')
      .send({ room: 'room-sans', clientId: 'c1', durationSeconds: 3 });
    await request(app).post('/api/voice-core/calls').set('x-api-key', 'test-key')
      .send({ room: 'room-parle', clientId: 'c1', transcript: 'APPELANT: allo', durationSeconds: 3 });
    expect(veille.record.mock.calls.map((c) => c[0].silent)).toEqual([true, false]);
  });

  it('une remontée REJOUÉE ne compte pas deux fois le même appel', async () => {
    const app = await buildApp();
    const corps = { room: 'room-rejeu', clientId: 'c1', transcript: '', durationSeconds: 3 };
    await request(app).post('/api/voice-core/calls').set('x-api-key', 'test-key').send(corps);
    await vi.waitFor(() => expect(lignes[0]?.status).toBe('completed'));
    const encore = await request(app).post('/api/voice-core/calls').set('x-api-key', 'test-key').send(corps);
    expect([200, 202]).toContain(encore.status);
    expect(veille.record).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/voice-core/heartbeat', () => {
  it('enregistre le pouls et répond 204', async () => {
    const app = await buildApp();
    const res = await request(app).post('/api/voice-core/heartbeat').set('x-api-key', 'test-key')
      .send({ workerId: 'w1', agentName: 'inbound-agent-eu', activeCalls: 2 });
    expect(res.status).toBe(204);
    expect(pouls.record).toHaveBeenCalledWith({ workerId: 'w1', agentName: 'inbound-agent-eu', activeCalls: 2 });
  });

  it('reste derrière la clé du pont', async () => {
    const app = await buildApp();
    const res = await request(app).post('/api/voice-core/heartbeat').send({});
    expect(res.status).toBe(401);
    expect(pouls.record).not.toHaveBeenCalled();
  });
});

describe('POST /api/voice-core/calls/transcript : la salle doit venir de /calls/start', () => {
  const store = liveTranscripts as unknown as { proprietaire: ReturnType<typeof vi.fn>; ajouter: ReturnType<typeof vi.fn> };

  it('une salle jamais ouverte : 204, rien retenu', async () => {
    store.proprietaire.mockReturnValue(null);
    const app = await buildApp();
    const res = await request(app).post('/api/voice-core/calls/transcript').set('x-api-key', 'test-key')
      .send({ room: 'inconnue', role: 'user', text: 'allo' });
    expect(res.status).toBe(204);
    expect(store.ajouter).not.toHaveBeenCalled();
  });

  it("un clientId qui n'est pas celui de la salle : 403", async () => {
    store.proprietaire.mockReturnValue('c1');
    const app = await buildApp();
    const res = await request(app).post('/api/voice-core/calls/transcript').set('x-api-key', 'test-key')
      .send({ room: 'r1', role: 'user', text: 'allo', clientId: 'c2' });
    expect(res.status).toBe(403);
    expect(store.ajouter).not.toHaveBeenCalled();
  });

  it('la salle ouverte retient la ligne', async () => {
    store.proprietaire.mockReturnValue('c1');
    const app = await buildApp();
    const res = await request(app).post('/api/voice-core/calls/transcript').set('x-api-key', 'test-key')
      .send({ room: 'r1', role: 'user', text: 'allo', clientId: 'c1' });
    expect(res.status).toBe(204);
    expect(store.ajouter).toHaveBeenCalledWith('r1', 'user', 'allo');
  });
});

describe("l'usage de fin d'appel", () => {
  it('est persisté dans metadata.usage avec son coût, tarif inconnu laissé à null', async () => {
    const { persistCompletedVoiceMetadata } = await import('../../services/voice/voice-core-metadata');
    const app = await buildApp();
    const res = await request(app).post('/api/voice-core/calls').set('x-api-key', 'test-key')
      .send({ room: 'room-usage', clientId: 'c1', transcript: 'APPELANT: allo', durationSeconds: 60,
        usage: { llmInputTokens: 1000, llmOutputTokens: 50, ttsChars: 300, bidon: 1,
          models: { llm: 'gpt-4.1-mini-2025-04-14', tts: 'sonic-2' } } });
    expect(res.status).toBe(202);
    await vi.waitFor(() => expect(persistCompletedVoiceMetadata).toHaveBeenCalled());
    const facts = (persistCompletedVoiceMetadata as any).mock.calls.at(-1)[4];
    expect(facts.usage).toMatchObject({ llmInputTokens: 1000, ttsChars: 300 });
    expect(facts.usage.bidon).toBeUndefined();
    expect(facts.usage.cost.totalUsd).toBeNull();
    expect(facts.usage.cost.unknown).toEqual(['tts:sonic-2']);
    expect(facts.usage.cost.llmUsd).toBeGreaterThan(0);
  });

  it("sans usage, aucune clé n'est écrite", async () => {
    const { persistCompletedVoiceMetadata } = await import('../../services/voice/voice-core-metadata');
    const app = await buildApp();
    await request(app).post('/api/voice-core/calls').set('x-api-key', 'test-key')
      .send({ room: 'room-sans-usage', clientId: 'c1', transcript: 'APPELANT: allo', durationSeconds: 5 });
    await vi.waitFor(() => expect(persistCompletedVoiceMetadata).toHaveBeenCalled());
    expect('usage' in (persistCompletedVoiceMetadata as any).mock.calls.at(-1)[4]).toBe(false);
  });
});
