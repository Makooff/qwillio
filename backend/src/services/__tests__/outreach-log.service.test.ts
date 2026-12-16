import { describe, it, expect, vi, beforeEach } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  outreachMessage: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn(), findMany: vi.fn() },
  prospect: { findFirst: vi.fn(), update: vi.fn() },
}));
const discordMock = vi.hoisted(() => ({ notify: vi.fn() }));

vi.mock('../../config/database', () => ({ prisma: prismaMock }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../config/env', () => ({ env: { RESEND_API_KEY: 're_test' } }));
vi.mock('../discord.service', () => ({ discordService: discordMock }));

import { outreachLogService, nextStatus, replyExcerpt, bareAddress } from '../outreach-log.service';

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  prismaMock.outreachMessage.update.mockResolvedValue({});
  prismaMock.outreachMessage.create.mockResolvedValue({});
  prismaMock.prospect.update.mockResolvedValue({});
  discordMock.notify.mockResolvedValue(undefined);
});

describe('nextStatus', () => {
  it('avance, ne recule jamais sur un événement en retard', () => {
    expect(nextStatus('sent', 'delivered')).toBe('delivered');
    expect(nextStatus('opened', 'delivered')).toBe('opened');
    expect(nextStatus('delivered', 'clicked')).toBe('clicked');
  });
  it('un rejet est final', () => {
    expect(nextStatus('delivered', 'bounced')).toBe('bounced');
    expect(nextStatus('bounced', 'opened')).toBe('bounced');
  });
});

describe('replyExcerpt', () => {
  it('coupe la citation du message d\'origine', () => {
    const text = 'Oui, rappelez-moi demain.\n\nLe mar. 15 déc. 2026, Matthieu a écrit :\n> Bonjour';
    expect(replyExcerpt(text, null)).toBe('Oui, rappelez-moi demain.');
  });
  it('rend du texte depuis le HTML, sans balise', () => {
    expect(replyExcerpt(null, '<p>Bonjour<br>ça m&#39;intéresse</p><script>x()</script>')).toBe("Bonjour\nça m'intéresse");
  });
});

it('bareAddress lit l\'adresse dans un en-tête nommé', () => {
  expect(bareAddress('Matthieu <Hello@Qwillio.com>')).toBe('hello@qwillio.com');
});

describe('applyDeliveryEvent', () => {
  it('retrouve l\'envoi par l\'identifiant Resend et date la délivrance', async () => {
    prismaMock.outreachMessage.findUnique.mockResolvedValue({ id: 'm1', status: 'sent', deliveredAt: null, openedAt: null });
    const at = new Date('2026-12-16T10:00:00Z');
    expect(await outreachLogService.applyDeliveryEvent('email.delivered', 'res_1', at)).toBe(true);
    expect(prismaMock.outreachMessage.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { providerId: 'res_1' } }));
    expect(prismaMock.outreachMessage.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { status: 'delivered', deliveredAt: at } });
  });
  it('ignore un mail qui n\'est pas un envoi du fil (transactionnel)', async () => {
    prismaMock.outreachMessage.findUnique.mockResolvedValue(null);
    expect(await outreachLogService.applyDeliveryEvent('email.delivered', 'res_x')).toBe(false);
    expect(prismaMock.outreachMessage.update).not.toHaveBeenCalled();
  });
  it('ignore un événement sans statut (envoyé, programmé)', async () => {
    expect(await outreachLogService.applyDeliveryEvent('email.sent', 'res_1')).toBe(false);
    expect(prismaMock.outreachMessage.findUnique).not.toHaveBeenCalled();
  });
});

describe('recordInbound', () => {
  it('relie la réponse au prospect par l\'expéditeur et garde le texte sans citation', async () => {
    prismaMock.outreachMessage.findUnique.mockResolvedValue(null);
    prismaMock.prospect.findFirst.mockResolvedValue({ id: 'p1', businessName: 'Plomberie Dupont' });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ text: 'Intéressé !\n> cité', html: null }) });
    vi.stubGlobal('fetch', fetchMock);

    await outreachLogService.recordInbound({ email_id: 'in_1', from: 'Info@Plomberie.be', to: ['hello@qwillio.com'], subject: 'Re: Appel manqué' });

    expect(fetchMock.mock.calls[0][0]).toBe('https://api.resend.com/emails/receiving/in_1');
    expect(prismaMock.prospect.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { email: { equals: 'info@plomberie.be', mode: 'insensitive' } },
    }));
    expect(prismaMock.outreachMessage.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      prospectId: 'p1', direction: 'in', status: 'received', fromAddress: 'info@plomberie.be',
      toAddress: 'hello@qwillio.com', providerId: 'in_1', excerpt: 'Intéressé !',
    }) });
    // Le statut du lead ne bouge pas : une réponse peut être un refus.
    expect(prismaMock.prospect.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { lastContactDate: expect.any(Date) } });
    expect(discordMock.notify).toHaveBeenCalled();
  });

  it('garde une réponse d\'un inconnu, sans prospect, plutôt que de la perdre', async () => {
    prismaMock.outreachMessage.findUnique.mockResolvedValue(null);
    prismaMock.prospect.findFirst.mockResolvedValue(null);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    await outreachLogService.recordInbound({ email_id: 'in_2', from: 'x@y.be', to: ['hello@qwillio.com'] });
    expect(prismaMock.outreachMessage.create).toHaveBeenCalledWith({ data: expect.objectContaining({ prospectId: null, excerpt: null }) });
  });

  it('ne consigne pas deux fois la même réponse (webhook rejoué)', async () => {
    prismaMock.outreachMessage.findUnique.mockResolvedValue({ id: 'm9' });
    await outreachLogService.recordInbound({ email_id: 'in_1', from: 'x@y.be' });
    expect(prismaMock.outreachMessage.create).not.toHaveBeenCalled();
  });
});
