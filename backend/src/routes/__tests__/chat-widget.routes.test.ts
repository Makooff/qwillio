import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const h = vi.hoisted(() => ({ settings: vi.fn(), convFind: vi.fn(), convCreate: vi.fn(), client: vi.fn(), respond: vi.fn() }));

vi.mock('../../config/database', () => ({
  prisma: {
    chatChannelSettings: { findUnique: h.settings },
    chatConversation: { findFirst: h.convFind, create: h.convCreate },
    client: { findUnique: h.client },
  },
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../config/env', () => ({ env: { API_BASE_URL: 'https://api.example.test', FRONTEND_URL: 'https://qwillio.com,https://qwillio-v2.vercel.app' } }));
vi.mock('../../services/chat/chat-engine.service', () => ({ respond: h.respond, MAX_VISITOR_CHARS: 1000 }));

import router, { serveWidgetScript, MAX_MESSAGES_PER_CONVERSATION } from '../chat-widget.routes';
import { originAllowed, normaliseDomains, SlidingLimiter } from '../../services/chat/chat-widget.service';

const KEY = 'qw_abcdefghijklmnop';
const app = express();
app.set('trust proxy', 1);
app.get('/widget.js', serveWidgetScript);
app.use('/api/chat-widget', router);

let ipSeq = 0;
const nextIp = () => `10.0.0.${++ipSeq}`;

beforeEach(() => {
  vi.clearAllMocks();
  h.settings.mockResolvedValue({ clientId: 'c1', widgetEnabled: true, allowedDomains: ['cabinet-lenoir.be'], brandColor: '#112233' });
  h.client.mockResolvedValue({ businessName: 'Cabinet Lenoir', vapiConfig: { agentName: 'Marc' }, planType: 'pro' });
  h.convFind.mockResolvedValue(null);
  h.convCreate.mockResolvedValue({ id: '11111111-1111-1111-1111-111111111111', messageCount: 0 });
  h.respond.mockResolvedValue({ reply: 'Bonjour.', leadActivityId: null, bookingId: null, degraded: false });
});

describe('domain check', () => {
  it('accepts the declared domain and its subdomains only', () => {
    const d = ['cabinet-lenoir.be'];
    expect(originAllowed('https://cabinet-lenoir.be', d)).toBe(true);
    expect(originAllowed('https://www.cabinet-lenoir.be', d)).toBe(true);
    expect(originAllowed('https://cabinet-lenoir.be.evil.com', d)).toBe(false);
    expect(originAllowed('https://notcabinet-lenoir.be', d)).toBe(false);
    expect(originAllowed('http://cabinet-lenoir.be', d)).toBe(false);
    expect(originAllowed(undefined, d)).toBe(false);
    expect(originAllowed('https://cabinet-lenoir.be', [])).toBe(false);
  });

  it('normalises what the owner pastes', () => {
    expect(normaliseDomains('https://www.Exemple.be/contact, *.autre.be  pas un domaine')).toEqual(['www.exemple.be', 'autre.be']);
  });
});

describe('public widget routes', () => {
  it('serves the config with CORS for an allowed origin', async () => {
    const r = await request(app).get(`/api/chat-widget/${KEY}/config?lang=nl`).set('Origin', 'https://www.cabinet-lenoir.be');
    expect(r.status).toBe(200);
    expect(r.headers['access-control-allow-origin']).toBe('https://www.cabinet-lenoir.be');
    expect(r.body).toMatchObject({ enabled: true, color: '#112233', businessName: 'Cabinet Lenoir', agentName: 'Marc', lang: 'nl' });
  });

  it('refuses another origin, a missing origin and a disabled widget', async () => {
    expect((await request(app).get(`/api/chat-widget/${KEY}/config`).set('Origin', 'https://evil.com')).status).toBe(403);
    expect((await request(app).get(`/api/chat-widget/${KEY}/config`)).status).toBe(403);
    h.settings.mockResolvedValue({ clientId: 'c1', widgetEnabled: false, allowedDomains: ['cabinet-lenoir.be'], brandColor: null });
    const r = await request(app).post(`/api/chat-widget/${KEY}/messages`).set('Origin', 'https://cabinet-lenoir.be')
      .send({ visitorId: 'visitor1', text: 'Bonjour' });
    expect(r.status).toBe(403);
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
    expect(h.respond).not.toHaveBeenCalled();
  });

  it('stays closed below Starter, and only Pro and up get photos', async () => {
    const O = 'https://cabinet-lenoir.be';
    const IMG = 'data:image/jpeg;base64,AAAA';
    h.client.mockResolvedValue({ businessName: 'Cabinet Lenoir', vapiConfig: null, planType: 'solo' });
    expect((await request(app).get(`/api/chat-widget/${KEY}/config`).set('Origin', O)).status).toBe(403);

    h.client.mockResolvedValue({ businessName: 'Cabinet Lenoir', vapiConfig: null, planType: 'starter' });
    expect((await request(app).get(`/api/chat-widget/${KEY}/config`).set('Origin', O)).body.boost).toBe(false);
    const refused = await request(app).post(`/api/chat-widget/${KEY}/messages`).set('Origin', O).set('X-Forwarded-For', nextIp())
      .send({ visitorId: 'visitor1', text: 'Voici', image: IMG });
    expect(refused.status).toBe(403);

    h.client.mockResolvedValue({ businessName: 'Cabinet Lenoir', vapiConfig: null, planType: 'pro' });
    expect((await request(app).get(`/api/chat-widget/${KEY}/config`).set('Origin', O)).body.boost).toBe(true);
    const bad = await request(app).post(`/api/chat-widget/${KEY}/messages`).set('Origin', O).set('X-Forwarded-For', nextIp())
      .send({ visitorId: 'visitor1', text: 'x', image: 'data:image/svg+xml;base64,AAAA' });
    expect(bad.status).toBe(400);
    const ok = await request(app).post(`/api/chat-widget/${KEY}/messages`).set('Origin', O).set('X-Forwarded-For', nextIp())
      .send({ visitorId: 'visitor1', text: '', image: IMG });
    expect(ok.status).toBe(200);
    expect(h.respond).toHaveBeenCalledWith(expect.objectContaining({ image: IMG }));
  });

  it('serves the hosted chat link from Qwillio itself, never without the widget on', async () => {
    h.settings.mockResolvedValue({ clientId: 'c1', widgetEnabled: true, allowedDomains: [], brandColor: null });
    const own = await request(app).get(`/api/chat-widget/${KEY}/config`).set('Origin', 'https://qwillio.com');
    expect(own.status).toBe(200);
    expect(own.headers['access-control-allow-origin']).toBe('https://qwillio.com');
    expect((await request(app).get(`/api/chat-widget/${KEY}/config`).set('Origin', 'https://qwillio-v2.vercel.app')).status).toBe(200);
    expect((await request(app).get(`/api/chat-widget/${KEY}/config`).set('Origin', 'https://evil.vercel.app')).status).toBe(403);
    expect((await request(app).get(`/api/chat-widget/${KEY}/config`).set('Origin', 'https://qwillio.com.evil.io')).status).toBe(403);
    h.settings.mockResolvedValue({ clientId: 'c1', widgetEnabled: false, allowedDomains: [], brandColor: null });
    expect((await request(app).get(`/api/chat-widget/${KEY}/config`).set('Origin', 'https://qwillio.com')).status).toBe(403);
  });

  it('answers a preflight', async () => {
    const r = await request(app).options(`/api/chat-widget/${KEY}/messages`).set('Origin', 'https://cabinet-lenoir.be');
    expect(r.status).toBe(204);
    expect(r.headers['access-control-allow-methods']).toContain('POST');
  });

  it('creates a web conversation and replies through the engine', async () => {
    const r = await request(app).post(`/api/chat-widget/${KEY}/messages`).set('Origin', 'https://cabinet-lenoir.be')
      .set('X-Forwarded-For', nextIp()).send({ visitorId: 'visitor1', text: 'Vous êtes ouverts samedi ?', lang: 'fr' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ conversationId: '11111111-1111-1111-1111-111111111111', reply: 'Bonjour.' });
    expect(h.convCreate.mock.calls[0][0].data).toMatchObject({ clientId: 'c1', channel: 'web', visitorId: 'visitor1' });
    expect(h.respond).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'c1', channel: 'web', lang: 'fr' }));
  });

  it('only resumes a conversation of the same tenant and visitor', async () => {
    await request(app).post(`/api/chat-widget/${KEY}/messages`).set('Origin', 'https://cabinet-lenoir.be')
      .set('X-Forwarded-For', nextIp()).send({ visitorId: 'visitor1', conversationId: '22222222-2222-2222-2222-222222222222', text: 'x' });
    expect(h.convFind).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: '22222222-2222-2222-2222-222222222222', clientId: 'c1', channel: 'web', visitorId: 'visitor1' },
    }));
  });

  it('rejects oversized messages and full conversations', async () => {
    const big = await request(app).post(`/api/chat-widget/${KEY}/messages`).set('Origin', 'https://cabinet-lenoir.be')
      .set('X-Forwarded-For', nextIp()).send({ visitorId: 'visitor1', text: 'a'.repeat(1001) });
    expect(big.status).toBe(400);
    h.convCreate.mockResolvedValue({ id: '11111111-1111-1111-1111-111111111111', messageCount: MAX_MESSAGES_PER_CONVERSATION });
    const full = await request(app).post(`/api/chat-widget/${KEY}/messages`).set('Origin', 'https://cabinet-lenoir.be')
      .set('X-Forwarded-For', nextIp()).send({ visitorId: 'visitor1', text: 'x' });
    expect(full.status).toBe(429);
  });

  it('rate limits one visitor', async () => {
    const ip = nextIp();
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) {
      const r = await request(app).post(`/api/chat-widget/${KEY}/messages`).set('Origin', 'https://cabinet-lenoir.be')
        .set('X-Forwarded-For', ip).send({ visitorId: 'visitor1', text: `m${i}` });
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(statuses[20]).toBe(429);
  });

  it('serves a script that points at the configured API', async () => {
    const r = await request(app).get('/widget.js');
    expect(r.headers['content-type']).toContain('javascript');
    expect(r.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(r.text).toContain('"https://api.example.test"+"/api/chat-widget/"');
    expect(r.text).toContain('attachShadow');
    expect(Buffer.byteLength(r.text)).toBeLessThan(8000);
    expect(r.text).not.toContain('—');
  });
});

describe('SlidingLimiter', () => {
  it('frees the window after it slides', () => {
    const l = new SlidingLimiter(2, 1000);
    expect(l.take('k', 0)).toBe(true);
    expect(l.take('k', 10)).toBe(true);
    expect(l.take('k', 20)).toBe(false);
    expect(l.take('k', 1001)).toBe(true);
  });
});
