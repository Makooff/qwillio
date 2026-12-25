import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ upsert: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn(), createMany: vi.fn(), send: vi.fn() }));
vi.mock('../../config/database', () => ({ prisma: {
  pushSubscription: { upsert: h.upsert, deleteMany: h.deleteMany, findMany: h.findMany },
  portalNotification: { createMany: h.createMany },
} }));
vi.mock('web-push', async (original) => {
  const mod = await original<Record<string, unknown>>();
  const real = (mod.default ?? mod) as object;
  return { default: Object.assign(Object.create(real), { sendNotification: h.send }) };
});

import webpush from 'web-push';
import { deriveVapidKeys, isPushEndpoint, pushMessage, pushService } from '../push.service';
import { notificationCenter } from '../notification-center.service';

const row = (over = {}) => ({ id: 's1', endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: 'p', auth: 'a', lang: 'fr', ...over });

beforeEach(() => {
  vi.clearAllMocks();
  h.deleteMany.mockResolvedValue({ count: 1 });
  h.createMany.mockResolvedValue({ count: 1 });
  h.send.mockResolvedValue({});
  h.findMany.mockResolvedValue([row()]);
});

describe("l'adresse d'abonnement", () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://web.push.apple.com/Qx', 'https://wns2-par02p.notify.windows.com/w/?token=x',
  ])('accepte %s', url => expect(isPushEndpoint(url)).toBe(true));
  it.each([
    'http://fcm.googleapis.com/x', 'https://169.254.169.254/latest', 'https://localhost/x', 'https://fcm.googleapis.com.evil.com/x',
    'https://evilpush.apple.com/x', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', '', null,
  ])('refuse %s', url => expect(isPushEndpoint(url)).toBe(false));

  it("un abonnement refusé n'est pas écrit", async () => {
    await expect(pushService.subscribe('c1', 'u1', { endpoint: 'https://10.0.0.1/', keys: { p256dh: 'p', auth: 'a' } })).rejects.toMatchObject({ status: 400 });
    expect(h.upsert).not.toHaveBeenCalled();
  });
});

describe('les clés', () => {
  it('sont stables, et acceptées par la bibliothèque', () => {
    const k = deriveVapidKeys('un-secret');
    expect(deriveVapidKeys('un-secret')).toEqual(k);
    expect(deriveVapidKeys('autre')).not.toEqual(k);
    expect(() => webpush.setVapidDetails('https://qwillio.com', k.publicKey, k.privateKey)).not.toThrow();
  });
});

describe('l\'envoi', () => {
  it('suit la cloche, aux mêmes personnes', async () => {
    await notificationCenter.recordInbox('c1', ['u1', 'u2'], 'booking', { caller: 'Anne Dupont' }, '/dashboard/calls');
    await vi.waitFor(() => expect(h.send).toHaveBeenCalledOnce());
    expect(h.findMany.mock.calls[0][0].where).toEqual({ clientId: 'c1', userId: { in: ['u1', 'u2'] } });
    expect(JSON.parse(h.send.mock.calls[0][1])).toEqual({ title: 'Rendez-vous pris', body: 'Anne Dupont', url: '/dashboard/calls' });
  });
  it.each([404, 410, 403])('oublie un appareil parti (%i)', async (statusCode) => {
    h.send.mockRejectedValue(Object.assign(new Error('x'), { statusCode }));
    expect(await pushService.send('c1', ['u1'], 'lead', {}, null)).toBe(0);
    expect(h.deleteMany).toHaveBeenCalledWith({ where: { clientId: 'c1', id: 's1' } });
  });
  it('garde l\'appareil quand le service est en panne', async () => {
    h.send.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 503 }));
    await pushService.send('c1', ['u1'], 'lead', {}, null);
    expect(h.deleteMany).not.toHaveBeenCalled();
  });
  it('ne lève pas quand la base tombe', async () => {
    h.findMany.mockRejectedValue(new Error('db'));
    expect(await pushService.send('c1', ['u1'], 'lead', {}, null)).toBe(0);
  });
  it('annonce un message écrit, pas un STOP', () => {
    expect(pushMessage('lead', { channel: 'whatsapp', kind: 'thread', phone: '+32475', excerpt: 'Bonjour' }, 'fr')).toEqual({ title: 'Nouveau message (WhatsApp)', body: '+32475 : Bonjour' });
    expect(pushMessage('lead', { channel: 'sms', kind: 'stop', phone: '+32475' }, 'fr')).toBeNull();
  });
  it('parle trois langues', () => {
    expect(pushMessage('callbackPromise', { name: 'Jan', reason: 'offerte' }, 'nl')).toEqual({ title: 'Een beller wacht op uw oproep', body: 'Jan : offerte' });
    expect(pushMessage('quota100', { used: 510, quota: 500 }, 'en')?.body).toBe('510 / 500 min');
    expect(pushMessage('call', {}, 'fr')).toBeNull();
  });
});
