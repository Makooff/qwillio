import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  convFind: vi.fn(),
  convUpdate: vi.fn(),
  msgFind: vi.fn(),
  msgCreate: vi.fn(),
  profile: vi.fn(),
  persist: vi.fn(),
  notify: vi.fn(),
  slots: vi.fn(),
  book: vi.fn(),
}));

vi.mock('../../../config/database', () => ({
  prisma: {
    chatConversation: { findFirst: h.convFind, update: h.convUpdate },
    chatMessage: { findMany: h.msgFind, create: h.msgCreate },
  },
}));
vi.mock('../../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../../config/env', () => ({ env: { OPENAI_API_KEY: '', VAPI_MODEL: 'test-model' } }));
vi.mock('../../voice/realtime-context.service', () => ({ realtimeContextService: { getClientProfile: h.profile } }));
vi.mock('../../voice/business-memory.service', () => ({
  businessMemoryService: { all: vi.fn().mockResolvedValue([]), promptBlock: () => 'FAQ: parking derrière le cabinet.' },
}));
vi.mock('../../voice/lead-capture-store.service', () => ({ persistCapture: h.persist }));
vi.mock('../../voice/lead-alert.service', () => ({ leadAlertService: { notify: h.notify } }));
vi.mock('../chat-booking.service', () => ({ availableSlots: h.slots, createWrittenBooking: h.book, writtenBookingOpen: (p: { bookingEnabled: boolean }) => p.bookingEnabled }));
vi.mock('../../voice/system-prompt', () => ({
  buildSystemPrompt: (p: { language: string; calendarConnected: boolean; knowledgeFields: string }, _c: unknown, kb: string) => `PROMPT(${p.language})${p.calendarConnected ? '[RDV]' : ''}\n${kb}`,
}));

import { respond, writtenChannelBlock, shapeReply, chatToolDefinitions, type ChatLlm } from '../chat-engine.service';

const profile = {
  clientId: 'c1', businessName: 'Cabinet Lenoir', agentName: 'Marc', language: 'fr', timezone: 'Europe/Brussels',
  country: 'BE', bookingEnabled: true, calendarConnected: true, hasKnowledgeBase: true,
  knowledgeFields: 'Mutuelles acceptées: toutes.', weekHours: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  h.convFind.mockResolvedValue({ id: 'conv1', leadActivityId: null, bookingId: null });
  h.msgFind.mockResolvedValue([]);
  h.msgCreate.mockResolvedValue({});
  h.convUpdate.mockResolvedValue({});
  h.profile.mockResolvedValue(profile);
  h.persist.mockResolvedValue({ id: 'lead1', updated: false });
  h.notify.mockResolvedValue({ sent: true });
});

describe('chat engine', () => {
  it('passes the knowledge fields BEFORE the FAQ and the written-channel block last', async () => {
    let seen = '';
    const llm: ChatLlm = async ({ messages }) => { seen = String(messages[0].content); return { content: 'Bonjour, oui.', toolCalls: [] }; };
    const out = await respond({ clientId: 'c1', conversationId: 'conv1', channel: 'web', lang: 'nl', text: 'Hallo', llm });
    expect(out.reply).toBe('Bonjour, oui.');
    expect(seen.startsWith('PROMPT(nl)')).toBe(true);
    expect(seen.indexOf('Mutuelles')).toBeLessThan(seen.indexOf('FAQ'));
    expect(seen.lastIndexOf('SCHRIFTELIJK KANAAL')).toBeGreaterThan(seen.indexOf('FAQ'));
  });

  it('runs a tool round and records the lead on the conversation', async () => {
    const calls: number[] = [];
    const llm: ChatLlm = async ({ messages }) => {
      calls.push(messages.length);
      if (calls.length === 1) {
        return { content: null, toolCalls: [{ id: 't1', name: 'captureLead', arguments: JSON.stringify({ name: 'Jean Dupont', phone: '0475 12 34 56', reason: 'Rappel pour un devis' }) }] };
      }
      const tool = messages.find((m) => m.role === 'tool');
      expect(tool?.content).toMatch(/^NOTE/);
      return { content: 'C\'est noté, l\'équipe vous rappelle.', toolCalls: [] };
    };
    const out = await respond({ clientId: 'c1', conversationId: 'conv1', channel: 'web', lang: 'fr', text: 'Rappelez-moi', llm });
    expect(out.leadActivityId).toBe('lead1');
    expect(h.persist).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'c1' }));
    expect(h.persist.mock.calls[0][0].content.source).toBe('chat-web');
    expect(h.notify).toHaveBeenCalledWith(expect.objectContaining({ vapiCallId: 'chat:conv1' }));
    expect(h.convUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'conv1', clientId: 'c1' },
      data: expect.objectContaining({ leadActivityId: 'lead1' }),
    }));
  });

  it('refuses a lead without any way to call back', async () => {
    let toolResult = '';
    const llm: ChatLlm = async ({ messages }) => {
      const tool = messages.find((m) => m.role === 'tool');
      if (tool) { toolResult = String(tool.content); return { content: 'Votre numéro ?', toolCalls: [] }; }
      return { content: null, toolCalls: [{ id: 't1', name: 'captureLead', arguments: '{"reason":"x"}' }] };
    };
    await respond({ clientId: 'c1', conversationId: 'conv1', channel: 'web', lang: 'fr', text: 'x', llm });
    expect(toolResult).toMatch(/^RIEN N'EST NOTE/);
    expect(h.persist).not.toHaveBeenCalled();
  });

  it('books through the shared write service, never with a placeholder name', async () => {
    h.book.mockResolvedValue({ ok: true, id: 'b1' });
    const results: string[] = [];
    let n = 0;
    const llm: ChatLlm = async ({ messages }) => {
      n++;
      const last = messages[messages.length - 1];
      if (last.role === 'tool') results.push(String(last.content));
      if (n === 1) return { content: null, toolCalls: [{ id: 'a', name: 'bookAppointment', arguments: JSON.stringify({ date: '2026-12-15', time: '10:00', name: 'client', phone: '0475123456' }) }] };
      if (n === 2) return { content: null, toolCalls: [{ id: 'b', name: 'bookAppointment', arguments: JSON.stringify({ date: '2026-12-15', time: '10:00', name: 'Jean Dupont', phone: '0475123456' }) }] };
      return { content: 'Réservé.', toolCalls: [] };
    };
    const out = await respond({ clientId: 'c1', conversationId: 'conv1', channel: 'web', lang: 'fr', text: 'mardi 10h', llm });
    expect(results[0]).toMatch(/^RIEN N'EST RESERVE/);
    expect(results[1]).toMatch(/^RESERVE/);
    expect(h.book).toHaveBeenCalledTimes(1);
    expect(out.bookingId).toBe('b1');
  });

  it('books in the Qwillio calendar when no external one is connected', async () => {
    h.profile.mockResolvedValue({ ...profile, calendarConnected: false });
    let names: string[] = [];
    let system = '';
    const llm: ChatLlm = async ({ tools, messages }) => {
      names = (tools as Array<{ function: { name: string } }>).map((t) => t.function.name);
      system = String((messages[0] as { content: unknown }).content);
      return { content: 'ok', toolCalls: [] };
    };
    await respond({ clientId: 'c1', conversationId: 'conv1', channel: 'web', lang: 'fr', text: 'x', llm });
    expect(names).toContain('bookAppointment');
    expect(system).toContain('[RDV]');
  });

  it('does not expose booking tools when booking is turned off', async () => {
    h.profile.mockResolvedValue({ ...profile, bookingEnabled: false });
    let names: string[] = [];
    const llm: ChatLlm = async ({ tools }) => {
      names = (tools as Array<{ function: { name: string } }>).map((t) => t.function.name);
      return { content: 'ok', toolCalls: [{ id: 'x', name: 'bookAppointment', arguments: '{}' }] };
    };
    await respond({ clientId: 'c1', conversationId: 'conv1', channel: 'web', lang: 'fr', text: 'x', llm });
    expect(names).toEqual(['captureLead']);
    expect(h.book).not.toHaveBeenCalled();
  });

  it('answers honestly when the model fails', async () => {
    const llm: ChatLlm = async () => { throw new Error('boom'); };
    const out = await respond({ clientId: 'c1', conversationId: 'conv1', channel: 'sms', lang: 'nl', text: 'x', llm });
    expect(out.degraded).toBe(true);
    expect(out.reply).toMatch(/team neemt contact/);
  });

  it('rejects a conversation of another tenant', async () => {
    h.convFind.mockResolvedValue(null);
    await expect(respond({ clientId: 'c2', conversationId: 'conv1', channel: 'web', lang: 'fr', text: 'x', llm: async () => ({ content: 'x', toolCalls: [] }) }))
      .rejects.toThrow();
    expect(h.convFind).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'conv1', clientId: 'c2' } }));
  });
});

describe('written channel helpers', () => {
  it('names only the tools that exist, in three languages', () => {
    expect(writtenChannelBlock('fr', 'web', false)).toContain('captureLead');
    expect(writtenChannelBlock('fr', 'web', false)).not.toContain('bookAppointment');
    expect(writtenChannelBlock('nl', 'sms', true)).toContain('bookAppointment');
    expect(writtenChannelBlock('en', 'web', true)).toMatch(/not a phone call/);
    for (const l of ['fr', 'nl', 'en'] as const) expect(writtenChannelBlock(l, 'web', true)).not.toContain('—');
    expect(chatToolDefinitions(true)).toHaveLength(3);
  });

  it('keeps an SMS within one message size and strips markdown', () => {
    const long = 'Bonjour. ' + 'a'.repeat(400) + '.';
    expect(shapeReply(long, 'sms').length).toBeLessThanOrEqual(320);
    expect(shapeReply('**Oui**', 'web')).toBe('Oui');
  });
});

describe('portal preview', () => {
  it('reads nothing into the agenda and writes no lead', async () => {
    let result = '';
    let n = 0;
    const llm: ChatLlm = async ({ messages }) => {
      n++;
      const last = messages[messages.length - 1];
      if (last.role === 'tool') { result = String(last.content); return { content: 'ok', toolCalls: [] }; }
      return { content: null, toolCalls: [{ id: 'a', name: 'captureLead', arguments: JSON.stringify({ name: 'Jean Dupont', phone: '0475123456', reason: 'x' }) }] };
    };
    await respond({ clientId: 'c1', conversationId: 'conv1', channel: 'web', lang: 'fr', text: 'x', llm, preview: true });
    expect(n).toBe(2);
    expect(result).toMatch(/^APERCU/);
    expect(h.persist).not.toHaveBeenCalled();
  });
});
