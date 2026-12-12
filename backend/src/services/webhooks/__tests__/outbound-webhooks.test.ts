import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const h = vi.hoisted(() => ({ fake: null as any, audit: vi.fn(), send: vi.fn() }));

vi.mock('../../../config/database', async () => {
  const { makeFakePrisma } = await import('./fake-prisma');
  h.fake = makeFakePrisma();
  return { prisma: h.fake.prisma };
});
vi.mock('../../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../audit-log.service', () => ({ auditLog: { record: h.audit } }));
vi.mock('../../email.service', () => ({ emailService: { send: h.send } }));
vi.mock('../../mfa.service', () => ({
  encryptSecret: (s: string) => `enc:${s}`,
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

import { OutboundWebhookService, WebhookInputError, type TransportResult } from '../outbound-webhook.service';
import { verifySignature, signatureHeader, computeSignature, parseSignatureHeader } from '../signature';
import { nextAttemptAt, MAX_ATTEMPTS, RETRY_DELAYS_MS, AUTO_DISABLE_AFTER_FAILURES, shouldAutoDisable } from '../retry';
import { assertSafeWebhookUrl, assertWebhookUrlShape, isBlockedAddress } from '../url-guard';

const flush = () => new Promise(r => setTimeout(r, 15));

function service(results: Array<Partial<TransportResult>> | ((n: number) => Partial<TransportResult>)) {
  const svc = new OutboundWebhookService();
  const calls: Array<{ url: string; body: string; headers: Record<string, string> }> = [];
  svc.validateUrl = async url => new URL(url);
  svc.transport = async (url, body, headers) => {
    calls.push({ url, body, headers });
    const r = typeof results === 'function' ? results(calls.length) : (results[calls.length - 1] ?? results[results.length - 1]);
    return { status: null, body: null, error: null, durationMs: 5, ...r };
  };
  return { svc, calls };
}

beforeEach(() => {
  h.fake.endpoints.length = 0;
  h.fake.deliveries.length = 0;
  h.audit.mockReset();
  h.send.mockReset();
});

describe('signature', () => {
  const secret = 'whsec_test';
  const body = '{"id":"evt_1","type":"ping"}';

  it('signe `${t}.${body}` en HMAC-SHA256 et la vérification accepte', () => {
    const header = signatureHeader(secret, body, 1_700_000_000);
    expect(header).toMatch(/^t=1700000000,v1=[0-9a-f]{64}$/);
    expect(verifySignature(secret, header, body, { nowSeconds: 1_700_000_010 })).toEqual({ ok: true });
  });

  it('refuse un corps modifié, un autre secret, un en-tête illisible', () => {
    const header = signatureHeader(secret, body, 100);
    expect(verifySignature(secret, header, body + ' ', { nowSeconds: 100 })).toEqual({ ok: false, reason: 'mismatch' });
    expect(verifySignature('whsec_other', header, body, { nowSeconds: 100 })).toEqual({ ok: false, reason: 'mismatch' });
    expect(verifySignature(secret, 'v1=abc', body, { nowSeconds: 100 })).toEqual({ ok: false, reason: 'malformed' });
  });

  it('refuse une signature hors de la fenêtre, dans les deux sens', () => {
    const header = signatureHeader(secret, body, 1000);
    expect(verifySignature(secret, header, body, { nowSeconds: 1000 + 301 })).toEqual({ ok: false, reason: 'expired' });
    expect(verifySignature(secret, header, body, { nowSeconds: 1000 - 301 })).toEqual({ ok: false, reason: 'expired' });
  });

  it('accepte plusieurs v1 (rotation) et compare le bon', () => {
    const good = computeSignature(secret, 5, body);
    const header = `t=5,v1=${'0'.repeat(64)},v1=${good}`;
    expect(parseSignatureHeader(header)?.signatures).toHaveLength(2);
    expect(verifySignature(secret, header, body, { nowSeconds: 5 })).toEqual({ ok: true });
  });
});

describe('garde SSRF', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1'])('bloque %s', ip => {
    expect(isBlockedAddress(ip)).toBe(true);
  });

  it.each(['93.184.216.34', '2606:4700::6810:85e5'])('laisse passer %s', ip => {
    expect(isBlockedAddress(ip)).toBe(false);
  });

  it('exige https en production, tolère http ailleurs', () => {
    expect(() => assertWebhookUrlShape('http://example.com/h', { production: true })).toThrow(/https/);
    expect(assertWebhookUrlShape('http://example.com/h', { production: false }).hostname).toBe('example.com');
  });

  it('refuse les identifiants, localhost, et les IP littérales privées', () => {
    expect(() => assertWebhookUrlShape('https://u:p@example.com', { production: true })).toThrow();
    expect(() => assertWebhookUrlShape('https://localhost/x', { production: true })).toThrow();
    expect(() => assertWebhookUrlShape('https://[::1]/x', { production: true })).toThrow();
    expect(() => assertWebhookUrlShape('https://169.254.169.254/latest', { production: true })).toThrow();
  });

  it('refuse un nom public qui RÉSOUT vers une adresse privée', async () => {
    const resolve = async () => [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.5', family: 4 }];
    await expect(assertSafeWebhookUrl('https://evil.example.com/h', { production: true, resolve })).rejects.toThrow(/privé/);
    const ok = async () => [{ address: '93.184.216.34', family: 4 }];
    await expect(assertSafeWebhookUrl('https://good.example.com/h', { production: true, resolve: ok })).resolves.toBeInstanceOf(URL);
  });

  it("l'envoi passe par la résolution gardée, sans suivre les redirections", () => {
    const src = readFileSync(join(__dirname, '..', 'outbound-webhook.service.ts'), 'utf8');
    expect(src).toMatch(/lookup:\s*safeLookup/);
    expect(src).not.toMatch(/fetch\(/);
  });
});

describe('calendrier des essais', () => {
  const t0 = new Date('2026-12-05T00:00:00Z');
  const noJitter = () => 0.5;

  it('six essais au plus, étalés sur moins de 24 h', () => {
    let at = t0;
    const offsets: number[] = [];
    for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt++) {
      const next = nextAttemptAt(attempt, at, noJitter)!;
      offsets.push(next.getTime() - at.getTime());
      at = next;
    }
    expect(offsets).toEqual([...RETRY_DELAYS_MS]);
    expect(nextAttemptAt(MAX_ATTEMPTS, at, noJitter)).toBeNull();
    const total = at.getTime() - t0.getTime();
    expect(total).toBeGreaterThan(20 * 3600_000);
    expect(total).toBeLessThan(24 * 3600_000);
  });

  it('la gigue reste dans ±10 %', () => {
    expect(nextAttemptAt(1, t0, () => 0)!.getTime() - t0.getTime()).toBe(54_000);
    expect(nextAttemptAt(1, t0, () => 1)!.getTime() - t0.getTime()).toBe(66_000);
  });
});

describe('livraison, reprises, désactivation', () => {
  async function endpoint(svc: OutboundWebhookService, clientId = 'c1', events = ['booking.created']) {
    const { endpoint, secret } = await svc.createEndpoint(clientId, { url: 'https://hooks.example.com/q', events });
    return { endpoint, secret };
  }

  it('crée avec un secret montré une fois, stocké chiffré, et refuse un événement inconnu', async () => {
    const { svc } = service([{ status: 200 }]);
    const { endpoint: ep, secret } = await endpoint(svc);
    expect(secret).toMatch(/^whsec_/);
    expect(h.fake.endpoints[0].secretEncrypted).toBe(`enc:${secret}`);
    expect(JSON.stringify(ep)).not.toContain(secret);
    await expect(svc.createEndpoint('c1', { url: 'https://x.example.com', events: ['call.exploded'] }))
      .rejects.toBeInstanceOf(WebhookInputError);
  });

  it('livre un POST signé que la vérification documentée accepte', async () => {
    const { svc, calls } = service([{ status: 200 }]);
    const { secret } = await endpoint(svc);
    await svc.emit('c1', 'booking.created', { id: 'b1' }, 'booking.created:b1');
    await flush(); await flush();
    expect(calls).toHaveLength(1);
    const { headers, body } = calls[0];
    expect(headers['Qwillio-Event']).toBe('booking.created');
    expect(headers['Qwillio-Delivery']).toBe(h.fake.deliveries[0].id);
    expect(verifySignature(secret, headers['Qwillio-Signature'], body).ok).toBe(true);
    expect(JSON.parse(body)).toMatchObject({ type: 'booking.created', data: { id: 'b1' } });
    expect(h.fake.deliveries[0].status).toBe('succeeded');
  });

  it('ne livre pas deux fois le même fait (clé de dédoublonnage)', async () => {
    const { svc, calls } = service([{ status: 200 }]);
    await endpoint(svc);
    await svc.emit('c1', 'booking.created', { id: 'b1' }, 'booking.created:b1');
    await svc.emit('c1', 'booking.created', { id: 'b1' }, 'booking.created:b1');
    await flush(); await flush();
    expect(h.fake.deliveries).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });

  it("n'envoie qu'aux points abonnés à l'événement", async () => {
    const { svc, calls } = service([{ status: 200 }]);
    await endpoint(svc, 'c1', ['call.completed']);
    await svc.emit('c1', 'booking.created', { id: 'b1' }, null);
    await flush();
    expect(calls).toHaveLength(0);
  });

  it("programme la reprise après un échec, puis s'arrête au sixième essai", async () => {
    const { svc } = service([{ status: 500 }]);
    await endpoint(svc);
    await svc.emit('c1', 'booking.created', { id: 'b1' }, null);
    await flush(); await flush();
    const d = h.fake.deliveries[0];
    expect(d.status).toBe('retrying');
    expect(d.attempts).toBe(1);
    expect(d.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 50_000);

    for (let i = 2; i <= MAX_ATTEMPTS; i++) {
      d.nextAttemptAt = new Date(Date.now() - 1000);
      await svc.processDue();
    }
    expect(d.attempts).toBe(MAX_ATTEMPTS);
    expect(d.status).toBe('failed');
    expect(d.nextAttemptAt).toBeNull();
    d.nextAttemptAt = new Date(Date.now() - 1000);
    expect(await svc.processDue()).toBe(0);
  });

  it('une livraison réclamée ne part pas deux fois', async () => {
    const { svc, calls } = service([{ status: 200 }]);
    await endpoint(svc);
    h.fake.deliveries.push({ id: 'd1', clientId: 'c1', endpointId: h.fake.endpoints[0].id, eventId: 'evt', eventType: 'booking.created',
      payload: { id: 'evt' }, status: 'pending', attempts: 0, nextAttemptAt: new Date(Date.now() - 1) });
    await Promise.all([svc.attempt('d1'), svc.attempt('d1')]);
    expect(calls).toHaveLength(1);
  });

  it('désactive après les échecs consécutifs, journalise et prévient une seule fois', async () => {
    const { svc } = service([{ status: 503 }]);
    await endpoint(svc);
    const ep = h.fake.endpoints[0];
    ep.consecutiveFailures = AUTO_DISABLE_AFTER_FAILURES - 1;
    h.fake.deliveries.push({ id: 'p2', clientId: 'c1', endpointId: ep.id, eventId: 'e2', eventType: 'booking.created',
      payload: {}, status: 'retrying', attempts: 1, nextAttemptAt: new Date(Date.now() + 3600_000) });
    await svc.emit('c1', 'booking.created', { id: 'b1' }, null);
    await vi.waitFor(() => expect(h.send).toHaveBeenCalled(), { timeout: 3000 });
    expect(ep.enabled).toBe(false);
    expect(ep.disabledReason).toMatch(/auto/);
    expect(h.audit).toHaveBeenCalledTimes(1);
    expect(h.audit.mock.calls[0][1]).toBe('webhook.endpoint_disabled');
    expect(h.audit.mock.calls[0][2]).toMatchObject({ clientId: 'c1', target: ep.id });
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.fake.deliveries.find((d: any) => d.id === 'p2').status).toBe('cancelled');
    expect(shouldAutoDisable(AUTO_DISABLE_AFTER_FAILURES - 1)).toBe(false);

    await svc.autoDisable('c1', ep.id, 99);
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it('un succès remet le compteur à zéro, un test raté ne compte pas', async () => {
    const { svc } = service(n => (n === 1 ? { status: 500 } : { status: 204 }));
    await endpoint(svc);
    const ep = h.fake.endpoints[0];
    ep.consecutiveFailures = 5;
    const test = await svc.sendTest('c1', ep.id);
    expect(test?.status).toBe('failed');
    expect(ep.consecutiveFailures).toBe(5);
    await svc.emit('c1', 'booking.created', { id: 'b2' }, null);
    await flush(); await flush();
    expect(ep.consecutiveFailures).toBe(0);
  });

  it("le renvoi garde l'id d'événement et crée une nouvelle livraison", async () => {
    const { svc } = service([{ status: 500 }, { status: 200 }]);
    await endpoint(svc);
    await svc.emit('c1', 'booking.created', { id: 'b1' }, 'booking.created:b1');
    await flush(); await flush();
    const first = h.fake.deliveries[0];
    const again = await svc.resend('c1', first.id);
    await flush(); await flush();
    const second = h.fake.deliveries.find((d: any) => d.id === again!.id);
    expect(second.eventId).toBe(first.eventId);
    expect(second.status).toBe('succeeded');
  });
});

describe('cloisonnement entre clients', () => {
  it("un client ne voit, ne modifie, ne teste, ne renvoie ni ne supprime ce qui appartient à un autre", async () => {
    const { svc, calls } = service([{ status: 200 }]);
    const { endpoint: theirs } = await svc.createEndpoint('other', { url: 'https://x.example.com', events: ['booking.created'] });
    await svc.emit('other', 'booking.created', { id: 'b' }, null);
    await flush(); await flush();
    const theirDelivery = h.fake.deliveries[0];
    calls.length = 0;

    expect(await svc.listEndpoints('me')).toEqual([]);
    expect(await svc.listDeliveries('me')).toEqual([]);
    expect(await svc.updateEndpoint('me', theirs.id, { enabled: false })).toBeNull();
    expect(await svc.rotateSecret('me', theirs.id)).toBeNull();
    expect(await svc.sendTest('me', theirs.id)).toBeNull();
    expect(await svc.resend('me', theirDelivery.id)).toBeNull();
    expect(await svc.deleteEndpoint('me', theirs.id)).toBe(false);
    await svc.emit('me', 'booking.created', { id: 'b' }, null);
    await flush();
    expect(calls).toHaveLength(0);
    expect(h.fake.endpoints[0].enabled).toBe(true);
  });

  it('les écritures du service portent toutes un clientId (lecture du source)', () => {
    const src = readFileSync(join(__dirname, '..', 'outbound-webhook.service.ts'), 'utf8');
    const re = /prisma\.(webhookEndpoint|webhookDelivery)\.(update|delete|updateMany|deleteMany)\(\{\s*where:\s*(\{[^}]*\})/g;
    const writes = [...src.matchAll(re)];
    expect(writes.length).toBeGreaterThan(5);
    expect(writes.filter(w => !w[3].includes('clientId')).map(w => w[0])).toEqual([]);
    expect(src).not.toMatch(/prisma\.webhook\w+\.(update|delete)\(/);
  });

  it("les routes prennent le clientId du jeton, jamais de la requête", () => {
    const src = readFileSync(join(__dirname, '..', '..', '..', 'routes', 'webhook-endpoints.routes.ts'), 'utf8');
    expect(src).not.toMatch(/req\.(body|query|params)\??\.clientId/);
    const mount = readFileSync(join(__dirname, '..', '..', '..', 'routes', 'my-dashboard.routes.ts'), 'utf8');
    const auth = mount.indexOf('router.use(clientMiddleware)');
    const hook = mount.indexOf("router.use('/webhook-endpoints'");
    expect(auth).toBeGreaterThan(0);
    expect(hook).toBeGreaterThan(auth);
  });
});
