import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const logCreate = vi.hoisted(() => vi.fn().mockResolvedValue({}));
vi.mock('../../../config/env', () => ({ env: { TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't', API_BASE_URL: 'https://api.test' } }));
vi.mock('../../../config/database', () => ({ prisma: { smsLog: { create: logCreate } } }));
vi.mock('../../../config/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
import { forgetWhatsappSenders, readTwilioMedia, sendWhatsappReply, whatsappReady } from '../whatsapp-line';

const net = vi.fn();
beforeEach(() => { forgetWhatsappSenders(); net.mockReset(); vi.stubGlobal('fetch', net); });
afterEach(() => vi.unstubAllGlobals());
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('whatsappReady', () => {
  it('se lit chez Twilio : inscrit ET en ligne', async () => {
    net.mockResolvedValue(json({ senders: [
      { sid: 'XE1', status: 'ONLINE', sender_id: 'whatsapp:+32460000001' },
      { sid: 'XE2', status: 'OFFLINE', sender_id: 'whatsapp:+32460000002' },
    ] }));
    expect(await whatsappReady('+32460000001')).toBe(true);
    expect(await whatsappReady('+32460000002')).toBe(false);
    expect(await whatsappReady('+32460000003')).toBe(false);
    expect(await whatsappReady(null)).toBe(false);
    expect(net).toHaveBeenCalledOnce();
  });
  it('dit non quand Twilio ne répond pas', async () => {
    net.mockResolvedValue(json({}, 500));
    expect(await whatsappReady('+32460000001')).toBe(false);
  });
});

describe('readTwilioMedia', () => {
  it("n'envoie nos identifiants qu'à Twilio", async () => {
    net.mockResolvedValueOnce(new Response(null, { status: 307, headers: { location: 'https://media.example/x' } }))
      .mockResolvedValueOnce(new Response('abc'));
    expect((await readTwilioMedia({ url: 'https://api.twilio.com/2010-04-01/x', type: 'image/png' }))?.toString()).toBe('abc');
    expect(net.mock.calls[0][1].headers.Authorization).toBeTruthy();
    expect(net.mock.calls[1][1].headers).toBeUndefined();
  });
  it.each(['https://evil.test/x', 'http://api.twilio.com/x', 'pas une adresse'])('refuse %s', async (url) => {
    expect(await readTwilioMedia({ url, type: 'image/png' })).toBeNull();
    expect(net).not.toHaveBeenCalled();
  });
});

it('un refus de Twilio est rendu, avec son code', async () => {
  net.mockResolvedValue(json({ code: 63016, message: 'Outside window' }, 400));
  expect(await sendWhatsappReply({ from: '+32460000001', to: '+32475000000', body: 'x', clientId: 'c1' })).toEqual({ success: false, error: 'Outside window [Twilio 63016]' });
  expect(logCreate).not.toHaveBeenCalled();
});
