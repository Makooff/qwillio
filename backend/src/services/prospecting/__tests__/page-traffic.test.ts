import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  prospect: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  prospectVisit: { findFirst: vi.fn(), create: vi.fn() },
  prospectingSettings: { findUnique: vi.fn() },
  $executeRaw: vi.fn(),
}));
const discord = vi.hoisted(() => ({ notifyLeads: vi.fn(async () => undefined) }));
const email = vi.hoisted(() => ({ send: vi.fn(async () => ({ ok: true })) }));
vi.mock('../../../config/database', () => ({ prisma: db }));
vi.mock('../../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../discord.service', () => ({ discordService: discord }));
vi.mock('../../email.service', () => ({ emailService: email }));
vi.mock('../heat.service', () => ({ refreshHeat: vi.fn() }));

import { isRobot, optOut, recordEvent } from '../page.service';
import { pageOf, recordView, sourceOf } from '../traffic.service';

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
const NOW = new Date('2027-01-05T10:00:00Z');
const prospect = { id: 'p1', businessName: 'Chauffage Martin', city: 'Wavre', phone: '+32470998877', status: 'contacted', callOptedOut: false, pageVisits: 0, lastVisitAlertAt: null };
const tick = () => new Promise(r => setTimeout(r, 0));

beforeEach(() => {
  vi.clearAllMocks();
  db.prospect.findUnique.mockResolvedValue(prospect);
  db.prospect.update.mockResolvedValue({});
  db.prospectVisit.findFirst.mockResolvedValue(null);
  db.prospectingSettings.findUnique.mockResolvedValue(null);
});

describe('une visite de la page personnelle', () => {
  it('est comptée, et le fondateur est prévenu', async () => {
    expect(await recordEvent('abcDEF2345', 'open', 'mail', UA, NOW)).toBe(true);
    await tick(); await tick();
    expect(db.prospectVisit.create).toHaveBeenCalledWith({ data: { prospectId: 'p1', kind: 'open', source: 'mail' } });
    expect(discord.notifyLeads).toHaveBeenCalledTimes(1);
    expect(email.send).toHaveBeenCalledTimes(1);
  });
  it('ne compte ni un robot de messagerie, ni deux ouvertures dans la demi-heure', async () => {
    expect(await recordEvent('abcDEF2345', 'open', 'mail', 'Mozilla/5.0 (compatible; Barracuda scanner)', NOW)).toBe(false);
    db.prospectVisit.findFirst.mockResolvedValue({ id: 'v1' });
    expect(await recordEvent('abcDEF2345', 'open', 'mail', UA, NOW)).toBe(false);
    expect(db.prospectVisit.create).not.toHaveBeenCalled();
  });
  it('se tait après une alerte récente, sauf s’il parle à la réceptionniste', async () => {
    db.prospect.findUnique.mockResolvedValue({ ...prospect, lastVisitAlertAt: new Date(NOW.getTime() - 3600_000) });
    await recordEvent('abcDEF2345', 'open', null, UA, NOW); await tick();
    expect(discord.notifyLeads).not.toHaveBeenCalled();
    await recordEvent('abcDEF2345', 'call', null, UA, NOW); await tick(); await tick();
    expect(discord.notifyLeads).toHaveBeenCalledTimes(1);
  });
  it('refuse un code mal formé sans toucher la base', async () => {
    expect(await recordEvent("x' OR 1=1", 'open', null, UA, NOW)).toBe(false);
    expect(db.prospect.findUnique).not.toHaveBeenCalled();
  });
});

it('« ne plus être contacté » ferme les trois canaux et ne défait pas un client', async () => {
  expect(await optOut('abcDEF2345', NOW)).toBe(true);
  expect(db.prospect.update.mock.calls[0][0].data).toMatchObject({
    callOptedOut: true, callOptOutSource: 'page', smsOptedOut: true, emailUnsubscribed: true, callListAt: null, status: 'rejected',
  });
  db.prospect.findUnique.mockResolvedValue({ ...prospect, status: 'converted' });
  await optOut('abcDEF2345', NOW);
  expect(db.prospect.update.mock.calls[1][0].data).not.toHaveProperty('status');
});

describe('le compteur de vues', () => {
  it('range les pages sans langue, sans code personnel, sans les écrans privés', () => {
    expect(pageOf('/en/pricing/')).toBe('/pricing');
    expect(pageOf('/nl')).toBe('/');
    expect(pageOf('/p/abcDEF2345')).toBe('/p');
    expect(pageOf('/rdv/un-code')).toBe('/rdv');
    expect(pageOf('/admin/prospection')).toBeNull();
    expect(pageOf('/dashboard')).toBeNull();
    expect(pageOf('https://ailleurs.be')).toBeNull();
    expect(pageOf('/<script>')).toBeNull();
  });
  it('nomme la provenance', () => {
    expect(sourceOf('https://www.google.be/search?q=x', null)).toBe('Google');
    expect(sourceOf('https://l.facebook.com/l.php', null)).toBe('Facebook');
    expect(sourceOf('https://chatgpt.com/', null)).toBe('Assistant IA');
    expect(sourceOf('https://qwillio.com/pricing', null)).toBe('Direct');
    expect(sourceOf('', null)).toBe('Direct');
    expect(sourceOf('https://www.exemple.be/x', null)).toBe('exemple.be');
    expect(sourceOf('https://www.google.be', 'flyer')).toBe('flyer');
  });
  it('n’écrit rien pour un robot', async () => {
    expect(await recordView('/', '', null, 'Googlebot/2.1 (+http://www.google.com/bot.html)')).toBe(false);
    expect(await recordView('/', '', null, UA)).toBe(true);
    expect(db.$executeRaw).toHaveBeenCalledTimes(1);
  });
  it('un iPhone n’est pas un robot', () => expect(isRobot(UA)).toBe(false));
});
