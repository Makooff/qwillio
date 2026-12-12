import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  ensure: vi.fn(), line: vi.fn(), update: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(),
  create: vi.fn(), deleteMany: vi.fn(), respond: vi.fn(),
}));
vi.mock('../../config/database', () => ({
  prisma: {
    phoneNumberStock: { findFirst: h.line },
    chatChannelSettings: { update: h.update },
    chatConversation: { findMany: h.findMany, findFirst: h.findFirst, create: h.create, deleteMany: h.deleteMany },
  },
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../config/env', () => ({ env: { API_BASE_URL: 'https://api.example.test/' } }));
vi.mock('../../services/sms-ready', () => ({ smsReadiness: () => ({ ok: true }) }));
vi.mock('../../services/chat/chat-engine.service', () => ({ respond: h.respond }));
vi.mock('../../services/chat/chat-widget.service', async (orig) => ({ ...(await orig<object>()), ensureSettings: h.ensure }));

import { chatPortalController } from '../chat-portal.controller';

const settings = { publicKey: 'qw_x', widgetEnabled: false, allowedDomains: [], brandColor: null, smsAutoReplyEnabled: false };
function res() {
  const r: any = { statusCode: 200, body: null };
  r.status = (c: number) => { r.statusCode = c; return r; };
  r.json = (b: unknown) => { r.body = b; return r; };
  return r;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.ensure.mockResolvedValue(settings);
  h.line.mockResolvedValue(null);
  h.update.mockImplementation(async ({ data }: any) => ({ ...settings, ...data }));
});

describe('chat portal', () => {
  it('returns the snippet source and the default brand color', async () => {
    const r = res();
    await chatPortalController.getSettings({ clientId: 'c1' }, r);
    expect(r.body).toMatchObject({ publicKey: 'qw_x', brandColor: '#7A5FFF', scriptUrl: 'https://api.example.test/widget.js', smsLine: null });
  });

  it('normalises domains and writes under the token client only', async () => {
    const r = res();
    await chatPortalController.updateSettings({ clientId: 'c1', body: { widgetEnabled: true, allowedDomains: 'https://www.exemple.be/, evil' } }, r);
    expect(h.update).toHaveBeenCalledWith({ where: { clientId: 'c1' }, data: { widgetEnabled: true, allowedDomains: ['www.exemple.be'] } });
  });

  it('refuses SMS auto-reply without a mobile line, and a bad color', async () => {
    const a = res();
    await chatPortalController.updateSettings({ clientId: 'c1', body: { smsAutoReplyEnabled: true } }, a);
    expect(a.statusCode).toBe(409);
    const b = res();
    await chatPortalController.updateSettings({ clientId: 'c1', body: { brandColor: 'red' } }, b);
    expect(b.statusCode).toBe(400);
    expect(h.update).not.toHaveBeenCalled();
  });

  it('lists conversations of the token client, never the portal preview', async () => {
    h.findMany.mockResolvedValue([]);
    await chatPortalController.listConversations({ clientId: 'c1', query: { channel: 'sms' } }, res());
    expect(h.findMany.mock.calls[0][0].where).toEqual({ clientId: 'c1', channel: 'sms', NOT: { visitorId: 'portal-preview' } });
  });

  it('runs the preview without writing bookings or leads', async () => {
    h.findFirst.mockResolvedValue({ id: 'p1' });
    h.respond.mockResolvedValue({ reply: 'ok', degraded: false });
    const r = res();
    await chatPortalController.preview({ clientId: 'c1', body: { text: 'Bonjour', lang: 'nl' } }, r);
    expect(h.respond).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'c1', conversationId: 'p1', preview: true, lang: 'nl' }));
    expect(r.body).toEqual({ reply: 'ok', degraded: false });
  });
});
