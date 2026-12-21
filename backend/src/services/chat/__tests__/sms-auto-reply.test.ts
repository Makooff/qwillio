import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const h = vi.hoisted(() => ({
  line: vi.fn(), settings: vi.fn(), optUpsert: vi.fn(), optDelete: vi.fn(), optFind: vi.fn(),
  convUpdateMany: vi.fn(), convFind: vi.fn(), convCreate: vi.fn(), client: vi.fn(),
  respond: vi.fn(), send: vi.fn(), dispatch: vi.fn(),
}));

vi.mock('../../../config/database', () => ({
  prisma: {
    phoneNumberStock: { findFirst: h.line },
    chatChannelSettings: { findUnique: h.settings },
    smsOptOut: { upsert: h.optUpsert, deleteMany: h.optDelete, findUnique: h.optFind },
    chatConversation: { updateMany: h.convUpdateMany, findFirst: h.convFind, create: h.convCreate },
    client: { findUnique: h.client },
  },
}));
vi.mock('../../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../chat-engine.service', () => ({ respond: h.respond }));
vi.mock('../../sms.service', () => ({ smsService: { sendSMS: h.send } }));
vi.mock('../../notification-center.service', () => ({ notificationCenter: { dispatch: h.dispatch } }));

import { routeChatSms, MAX_SMS_PER_THREAD } from '../sms-auto-reply.service';

const LINE = '+32460207490';
let n = 0;
const caller = () => `+3247512${String(++n).padStart(4, '0')}`;

beforeEach(() => {
  vi.clearAllMocks();
  h.line.mockResolvedValue({ clientId: 'c1' });
  h.settings.mockResolvedValue({ smsAutoReplyEnabled: true });
  h.optFind.mockResolvedValue(null);
  h.convFind.mockResolvedValue(null);
  h.convCreate.mockResolvedValue({ id: 'conv1', messageCount: 0 });
  h.client.mockResolvedValue({ id: 'c1', userId: 'u1', agentLanguage: 'nl', country: 'BE', businessName: 'Bakkerij', contactEmail: null, contactPhone: null, vapiConfig: null, planType: 'starter' });
  h.respond.mockResolvedValue({ reply: 'Goedendag.', leadActivityId: null, bookingId: null, degraded: false });
  h.send.mockResolvedValue({ success: true });
  h.dispatch.mockResolvedValue({});
});

describe('routeChatSms', () => {
  it('leaves the message to the next step when the client did not opt in', async () => {
    h.settings.mockResolvedValue({ smsAutoReplyEnabled: false });
    expect((await routeChatSms({ from: caller(), to: LINE, body: 'Hallo' })).claimed).toBe(false);
    h.line.mockResolvedValue(null);
    expect((await routeChatSms({ from: caller(), to: LINE, body: 'Hallo' })).claimed).toBe(false);
    expect(h.respond).not.toHaveBeenCalled();
  });

  it('only looks at an assigned mobile line', async () => {
    await routeChatSms({ from: caller(), to: LINE, body: 'Hallo' });
    expect(h.line.mock.calls[0][0].where).toMatchObject({ status: 'assigned', numberType: 'mobile' });
  });

  it('records STOP for this client, closes the thread, tells the owner, and never replies', async () => {
    const from = caller();
    const r = await routeChatSms({ from, to: LINE, body: 'STOP' });
    expect(r).toMatchObject({ claimed: true, action: 'opt-out' });
    expect(h.optUpsert).toHaveBeenCalledWith(expect.objectContaining({ create: { clientId: 'c1', phone: from.slice(1), keyword: 'stop' } }));
    expect(h.convUpdateMany).toHaveBeenCalledWith({ where: { clientId: 'c1', channel: 'sms', phone: from }, data: { status: 'opted_out' } });
    await new Promise((res) => setImmediate(res));
    expect(h.dispatch).toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.respond).not.toHaveBeenCalled();
  });

  it('stays silent towards an opted-out number', async () => {
    h.optFind.mockResolvedValue({ id: 'o1' });
    const r = await routeChatSms({ from: caller(), to: LINE, body: 'Zijn jullie open?' });
    expect(r).toMatchObject({ claimed: true, action: 'opted-out' });
    expect(h.respond).not.toHaveBeenCalled();
  });

  it('START lifts the opposition', async () => {
    const r = await routeChatSms({ from: caller(), to: LINE, body: 'START' });
    expect(r.action).toBe('opt-in');
    expect(h.optDelete).toHaveBeenCalled();
  });

  it('replies in the client language, from the client line, after the webhook', async () => {
    const from = caller();
    const r = await routeChatSms({ from, to: LINE, body: 'Zijn jullie zaterdag open?' });
    expect(r.action).toBe('replying');
    await r.pending;
    expect(h.respond).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'c1', channel: 'sms', lang: 'nl', knownPhone: from }));
    expect(h.send).toHaveBeenCalledWith(from, 'Goedendag.', { clientId: 'c1', messageType: 'chat_reply' });
  });

  it('caps a thread and a sender', async () => {
    h.convFind.mockResolvedValue({ id: 'conv1', messageCount: MAX_SMS_PER_THREAD });
    expect((await routeChatSms({ from: caller(), to: LINE, body: 'x' })).action).toBe('thread-full');
    h.convFind.mockResolvedValue({ id: 'conv1', messageCount: 0 });
    const from = caller();
    const actions: string[] = [];
    for (let i = 0; i < 9; i++) actions.push(String((await routeChatSms({ from, to: LINE, body: `m${i}` })).action));
    expect(actions[8]).toBe('rate-limited');
  });

  it('ignores WhatsApp traffic (scaffold not wired)', async () => {
    expect((await routeChatSms({ from: 'whatsapp:+32475123456', to: 'whatsapp:+14155238886', body: 'hi' })).claimed).toBe(false);
  });
});

describe('inbound SMS webhook order', () => {
  it('keeps the Twilio signature and runs reminders, then the chat, then prospects', () => {
    const routes = fs.readFileSync(path.join(__dirname, '../../../routes/webhooks.routes.ts'), 'utf8');
    expect(routes).toMatch(/router\.post\('\/twilio\/sms', validateTwilioSignature,/);
    const ctrl = fs.readFileSync(path.join(__dirname, '../../../controllers/webhooks.controller.ts'), 'utf8');
    const body = ctrl.slice(ctrl.indexOf('async twilioInboundSMS'));
    const reminder = body.indexOf('routeReminderReply(');
    const chat = body.indexOf('routeChatSms(');
    const prospect = body.indexOf('prisma.prospect.findFirst');
    expect(reminder).toBeGreaterThan(0);
    expect(chat).toBeGreaterThan(reminder);
    expect(prospect).toBeGreaterThan(chat);
  });
});
