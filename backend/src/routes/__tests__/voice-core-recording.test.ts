import { beforeEach, describe, expect, it, vi } from 'vitest';

/** L'audio d'un appel : remis par l'agent, gardé chez nous, jamais contre l'avis du client. */
const h = vi.hoisted(() => ({
  getClientProfile: vi.fn(), upsertCall: vi.fn(), updateMany: vi.fn(), upsertAudio: vi.fn(),
  findFirst: vi.fn(), deleteMany: vi.fn(), twilio: vi.fn(),
}));
vi.mock('../../config/database', () => ({ prisma: {
  clientCall: { upsert: h.upsertCall, updateMany: h.updateMany },
  callRecording: { upsert: h.upsertAudio, findFirst: h.findFirst, deleteMany: h.deleteMany },
} }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../config/twilio-trunk', () => ({ twilioTrunkClient: h.twilio, twilioTrunkConnection: h.twilio, twilioApiLocation: vi.fn() }));
vi.mock('../../services/voice/realtime-context.service', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/voice/realtime-context.service')>(),
  realtimeContextService: { getClientProfile: h.getClientProfile },
}));
vi.mock('../../services/client-call.service', () => ({ clientCallService: {} }));
vi.mock('../../services/voice/tool-runtime.service', () => ({ toolRuntimeService: {} }));
vi.mock('../../services/voice/caller-memory.service', () => ({ callerMemoryService: {} }));
vi.mock('../../services/voice/live-transcript.store', () => ({ liveTranscripts: { ouvrir: vi.fn() } }));

import router from '../voice-core.routes';
import { callRecordingService, isMp3, ownRecordingId } from '../../services/voice/call-recording.service';

const ID = '11111111-1111-4111-8111-111111111111';
const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2000, 7)]);
const run = async (path: string, body: unknown) => {
  const handle = (router as any).stack.find((l: any) => l.route?.path === path).route.stack.at(-1).handle;
  const res: any = { status: vi.fn(() => res), json: vi.fn(() => res) };
  await handle({ body }, res);
  return res;
};

beforeEach(() => {
  vi.clearAllMocks();
  h.upsertCall.mockResolvedValue({ id: 'call' });
  h.upsertAudio.mockResolvedValue({ id: ID });
  h.updateMany.mockResolvedValue({ count: 1 });
  h.getClientProfile.mockResolvedValue({ recordCalls: true });
});

describe('POST /calls/recording', () => {
  const body = { room: 'salle', clientId: 'tenant', audio: MP3.toString('base64') };

  it('garde l’audio et le relie à la fiche du bon client, sans remplacer', async () => {
    expect((await run('/calls/recording', body)).status).toHaveBeenCalledWith(201);
    expect(Buffer.from(h.upsertAudio.mock.calls[0][0].create.data).equals(MP3)).toBe(true);
    expect(h.updateMany).toHaveBeenCalledWith({
      where: { clientId: 'tenant', vapiCallId: 'salle', recordingUrl: null },
      data: { recordingUrl: `qwillio-recording:${ID}` },
    });
  });

  it.each([[{ recordCalls: false }], [null]])('n’écrit rien si le client n’enregistre pas (%o)', async profil => {
    h.getClientProfile.mockResolvedValue(profil);
    expect((await run('/calls/recording', body)).json).toHaveBeenCalledWith({ stored: false });
    expect(h.upsertAudio).not.toHaveBeenCalled();
  });

  it('refuse ce qui n’est pas un MP3 ou n’a pas de salle', async () => {
    expect((await run('/calls/recording', { ...body, audio: 'bonjour' })).status).toHaveBeenCalledWith(400);
    expect((await run('/calls/recording', { ...body, room: ' ' })).status).toHaveBeenCalledWith(400);
    expect(h.upsertAudio).not.toHaveBeenCalled();
  });
});

it('le décroché ne demande plus à Twilio d’enregistrer : un appel de trunk n’y existe pas encore', async () => {
  const res = await run('/calls/start', { clientId: 'tenant', room: 'salle', caller: '+32475123456', twilioCallSid: 'CA' + 'a'.repeat(32) });
  expect(res.status).toHaveBeenCalledWith(201);
  expect(h.twilio).not.toHaveBeenCalled();
});

it('lit et efface toujours sous le client, et ne reconnaît que ses adresses', async () => {
  h.findFirst.mockResolvedValue(null);
  await callRecordingService.read('tenant', ID);
  await callRecordingService.remove('tenant', ID);
  expect(h.findFirst.mock.calls[0][0].where).toEqual({ id: ID, clientId: 'tenant' });
  expect(h.deleteMany.mock.calls[0][0].where).toEqual({ id: ID, clientId: 'tenant' });
  expect(ownRecordingId(`qwillio-recording:${ID}`)).toBe(ID);
  expect(ownRecordingId('qwillio-recording:../x')).toBeNull();
  expect(ownRecordingId('https://api.twilio.com/x')).toBeNull();
  expect(isMp3(Buffer.concat([Buffer.from([0xff, 0xf3]), Buffer.alloc(1500)]))).toBe(true);
});
