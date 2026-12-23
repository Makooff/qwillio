import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  ensure: vi.fn(), line: vi.fn(), update: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(),
  create: vi.fn(), deleteMany: vi.fn(), respond: vi.fn(), client: vi.fn(), send: vi.fn(),
}));
vi.mock('../../config/database', () => ({
  prisma: {
    phoneNumberStock: { findFirst: h.line },
    client: { findUnique: h.client },
    chatChannelSettings: { update: h.update },
    chatConversation: { findMany: h.findMany, findFirst: h.findFirst, create: h.create, deleteMany: h.deleteMany },
  },
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../config/env', () => ({ env: { API_BASE_URL: 'https://api.example.test/' } }));
vi.mock('../../services/email.service', () => ({ emailService: { send: h.send } }));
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
  h.client.mockResolvedValue({ businessName: 'Cabinet <Lenoir>', contactEmail: 'gerant@cabinet-lenoir.be', user: { website: null, email: 'gerant@gmail.com' } });
  h.send.mockResolvedValue({ ok: true });
  h.update.mockImplementation(async ({ data }: any) => ({ ...settings, ...data }));
});

describe('chat portal', () => {
  it('returns the snippet source and the default brand color', async () => {
    const r = res();
    await chatPortalController.getSettings({ clientId: 'c1' }, r);
    expect(r.body).toMatchObject({ publicKey: 'qw_x', brandColor: '#7A5FFF', scriptUrl: 'https://api.example.test/widget.js', smsLine: null });
  });

  it('gives the no-code chat link and suggests the domain of a pro email, never a webmail', async () => {
    const r = res();
    await chatPortalController.getSettings({ clientId: 'c1' }, r);
    expect(r.body.chatLinkUrl).toMatch(/\/chat\/qw_x$/);
    expect(r.body.suggestedDomain).toBe('cabinet-lenoir.be');
    h.client.mockResolvedValue({ businessName: 'X', contactEmail: 'x@gmail.com', user: { website: 'https://www.mon-salon.be/accueil', email: 'x@gmail.com' } });
    const b = res();
    await chatPortalController.getSettings({ clientId: 'c1' }, b);
    expect(b.body.suggestedDomain).toBe('mon-salon.be');
    h.client.mockResolvedValue({ businessName: 'X', contactEmail: 'x@hotmail.com', user: { website: null, email: 'x@gmail.com' } });
    const c = res();
    await chatPortalController.getSettings({ clientId: 'c1' }, c);
    expect(c.body.suggestedDomain).toBeNull();
  });

  it('emails the snippet and the link to the webmaster, escaped, replies to the owner', async () => {
    const r = res();
    await chatPortalController.sendInstructions({ clientId: 'c1', body: { email: 'web@agence.be', lang: 'fr' } }, r);
    expect(r.body).toEqual({ sent: true });
    const mail = h.send.mock.calls[0][0];
    expect(mail).toMatchObject({ to: 'web@agence.be', replyTo: 'gerant@cabinet-lenoir.be' });
    expect(mail.html).toContain('&lt;script src=&quot;https://api.example.test/widget.js&quot; data-key=&quot;qw_x&quot; async&gt;&lt;/script&gt;');
    expect(mail.html).toContain('/chat/qw_x');
    expect(mail.html).toContain('Wix');
    expect(mail.html).not.toContain('<Lenoir>');
  });

  it('refuses a bad address and stops after five sends a day', async () => {
    const bad = res();
    await chatPortalController.sendInstructions({ clientId: 'c2', body: { email: 'pas un mail' } }, bad);
    expect(bad.statusCode).toBe(400);
    for (let i = 0; i < 5; i++) await chatPortalController.sendInstructions({ clientId: 'c3', body: { email: 'a@b.be' } }, res());
    const sixth = res();
    await chatPortalController.sendInstructions({ clientId: 'c3', body: { email: 'a@b.be' } }, sixth);
    expect(sixth.statusCode).toBe(429);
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
