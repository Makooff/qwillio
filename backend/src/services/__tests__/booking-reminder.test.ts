import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  findMany: vi.fn(),
  findFirst: vi.fn(),
  updateMany: vi.fn(),
  sendEmail: vi.fn(),
  sendSms: vi.fn(),
  sendReschedule: vi.fn(),
  sendNoShowSms: vi.fn(),
  settings: vi.fn(),
  optOut: vi.fn(),
  callerMem: vi.fn(),
  env: { SMS_REMINDER_REPLIES: false } as Record<string, unknown>,
}));

vi.mock('../../config/database', () => ({
  prisma: {
    clientBooking: { findMany: h.findMany, findFirst: h.findFirst, updateMany: h.updateMany, update: vi.fn() },
    smsAutomationSettings: { findMany: h.settings },
    smsOptOut: { findUnique: h.optOut },
    callerMemory: { findFirst: h.callerMem },
  },
}));
vi.mock('../../config/env', () => ({ env: h.env }));
vi.mock('../../config/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../email.service', () => ({ emailService: { sendBookingReminderEmail: h.sendEmail, sendRescheduleEmail: h.sendReschedule } }));
vi.mock('../discord.service', () => ({ discordService: { notify: vi.fn() } }));
vi.mock('../sms.service', () => ({ smsService: { sendBookingReminderSMS: h.sendSms, sendNoShowRescheduleSMS: h.sendNoShowSms } }));

import { bookingReminderService, bookingInstant, smsLangFor } from '../booking-reminder.service';

/** Un jour tel que la plateforme le stocke: MIDI UTC, jamais minuit. */
const day = (ymd: string) => new Date(`${ymd}T12:00:00Z`);

const client = {
  id: 'c1',
  businessName: 'Garage Leblanc', businessType: 'garage', contactPhone: '+322****0011',
  vapiPhoneNumber: null, planType: 'pro',
  onboardingData: { timezone: 'Europe/Brussels' }, country: 'BE', city: 'Bruxelles', agentLanguage: 'fr',
};

const booking = (over: Record<string, unknown> = {}) => ({
  id: 'b1', bookingDate: day('2026-07-02'), bookingTime: '14:30',
  customerName: 'Jean Dupont', customerEmail: 'jean@x.be', customerPhone: '+32470111222',
  serviceType: 'vidange', specialRequests: null,
  reminderSent: false, smsReminderSent: false,
  createdAt: new Date('2026-06-20T09:00:00Z'),
  client, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.updateMany.mockResolvedValue({ count: 1 });
  h.sendEmail.mockResolvedValue(undefined);
  h.sendSms.mockResolvedValue(true);
  h.sendReschedule.mockResolvedValue(undefined);
  h.sendNoShowSms.mockResolvedValue(true);
  h.settings.mockResolvedValue([]);
  h.optOut.mockResolvedValue(null);
  h.callerMem.mockResolvedValue(null);
  h.env.SMS_REMINDER_REPLIES = false;
});

/**
 * La fenêtre de rappel comparait `bookingDate` — le JOUR, posé à MIDI UTC —
 * à l'heure qu'il est. Un rendez-vous aujourd'hui à 20 h portait donc une
 * date déjà passée dès 13 h et ne recevait JAMAIS de rappel. Le décalage
 * allait jusqu'à douze heures dans les deux sens, et rien ne le disait: un
 * rappel qui manque ne fait aucun bruit.
 */
describe('bookingInstant — le jour est à midi, l’heure est murale', () => {
  it('compose l’instant dans le fuseau du commerce', () => {
    // 14:30 à Bruxelles en juillet (UTC+2) = 12:30 UTC.
    expect(bookingInstant({ bookingDate: day('2026-07-02'), bookingTime: '14:30' }, 'Europe/Brussels')
      ?.toISOString()).toBe('2026-07-02T12:30:00.000Z');
  });

  it('suit le changement d’heure au lieu d’un décalage figé', () => {
    expect(bookingInstant({ bookingDate: day('2026-01-15'), bookingTime: '14:30' }, 'Europe/Brussels')
      ?.toISOString()).toBe('2026-01-15T13:30:00.000Z');
  });

  it('accepte l’heure sans zéro initial et la forme parlée', () => {
    expect(bookingInstant({ bookingDate: day('2026-07-02'), bookingTime: '9:05' }, 'Europe/Brussels')
      ?.toISOString()).toBe('2026-07-02T07:05:00.000Z');
    expect(bookingInstant({ bookingDate: day('2026-07-02'), bookingTime: '14h30' }, 'Europe/Brussels')
      ?.toISOString()).toBe('2026-07-02T12:30:00.000Z');
  });

  it('rend null sur une heure illisible au lieu d’en inventer une', () => {
    for (const t of [null, '', 'après-midi', '25:00', '14:70']) {
      expect(bookingInstant({ bookingDate: day('2026-07-02'), bookingTime: t }, 'Europe/Brussels')).toBeNull();
    }
  });
});

describe('processBookingReminders — la fenêtre', () => {
  it('rappelle un rendez-vous de DEMAIN après-midi', async () => {
    h.findMany.mockResolvedValue([booking()]);
    // 12:30 UTC le 02 moins 20 h → 16:30 UTC le 01.
    const sent = await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    expect(sent).toBe(1);
    expect(h.sendEmail).toHaveBeenCalledOnce();
    expect(h.sendSms).toHaveBeenCalledOnce();
  });

  it("rappelle un rendez-vous D'AUJOURD'HUI en soirée — le cas qui ne partait jamais", async () => {
    /* Le rendez-vous est à 20 h, il est 13 h. L'ancienne fenêtre comparait
       midi UTC à 13 h et l'excluait: ce client n'a jamais été rappelé. */
    h.findMany.mockResolvedValue([booking({ bookingTime: '20:00' })]);
    const sent = await bookingReminderService.processBookingReminders(new Date('2026-07-02T11:00:00Z'));
    expect(sent).toBe(1);
  });

  it('ne rappelle pas trop tôt', async () => {
    h.findMany.mockResolvedValue([booking()]);
    const sent = await bookingReminderService.processBookingReminders(new Date('2026-06-30T12:00:00Z'));
    expect(sent).toBe(0);
    expect(h.sendEmail).not.toHaveBeenCalled();
  });

  it('ne rappelle pas un rendez-vous imminent: la confirmation vient de partir', async () => {
    h.findMany.mockResolvedValue([booking()]);
    // Une heure avant: sous le plancher de deux heures.
    const sent = await bookingReminderService.processBookingReminders(new Date('2026-07-02T11:30:00Z'));
    expect(sent).toBe(0);
  });

  it('ne rappelle jamais un rendez-vous passé', async () => {
    h.findMany.mockResolvedValue([booking()]);
    const sent = await bookingReminderService.processBookingReminders(new Date('2026-07-02T15:00:00Z'));
    expect(sent).toBe(0);
  });

  it('passe une heure illisible au lieu de rappeler à midi', async () => {
    h.findMany.mockResolvedValue([booking({ bookingTime: 'après-midi' })]);
    const sent = await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    expect(sent).toBe(0);
    expect(h.updateMany).not.toHaveBeenCalled();
  });
});

describe('processBookingReminders — ce que la base est priée de filtrer', () => {
  it('ne filtre plus sur le forfait: le rappel est dans le socle', async () => {
    /* Il était réservé à Pro et Enterprise par un tableau écrit en dur dans
       le service — donc absent des deux tables de `plan-features.ts`, vendu
       nulle part, et refusé à des clients qui ignoraient qu'il existait. Ce
       test épingle la décision du 29/09/2026: le rappel appartient au socle,
       et toute restriction future devra passer par `PLAN_CAPABILITIES`. */
    h.findMany.mockResolvedValue([]);
    await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    const where = h.findMany.mock.calls[0][0].where;
    expect(where.client).toBeUndefined();
    expect(where.status).toBe('confirmed');
  });

  it('rappelle un client Solo exactement comme un client Pro', async () => {
    h.findMany.mockResolvedValue([booking({ client: { ...client, planType: 'solo' } })]);
    const sent = await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    expect(sent).toBe(1);
    expect(h.sendEmail).toHaveBeenCalledOnce();
    expect(h.sendSms).toHaveBeenCalledOnce();
  });

  it('sélectionne l’id du client (pas seulement son nom) pour l’envoi du rappel', async () => {
    /* AUDIT: la présélection ne lisait que businessName/etc. Sans l'id, le
       point d'envoi perdait le pays (conversion d'un numéro national), la
       ligne mobile du client comme expéditeur et le rattachement dans
       `sms_log`. L'id du client DOIT figurer dans le select ET être passé
       au SMS. */
    h.findMany.mockResolvedValue([]);
    await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    const select = h.findMany.mock.calls[0][0].include.client.select;
    expect(select.id).toBe(true);
  });

  it('passe le clientId au SMS de rappel: attribution et routage tenant', async () => {
    h.findMany.mockResolvedValue([booking({ customerEmail: null })]);
    await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    expect(h.sendSms).toHaveBeenCalledOnce();
    expect(h.sendSms.mock.calls[0][0]).toMatchObject({ clientId: 'c1' });
  });

  it('ratisse large sur le jour, parce que le fuseau se décide en mémoire', async () => {
    h.findMany.mockResolvedValue([]);
    const now = new Date('2026-07-01T16:30:00Z');
    await bookingReminderService.processBookingReminders(now);
    const { gte, lte } = h.findMany.mock.calls[0][0].where.bookingDate;
    expect(now.getTime() - gte.getTime()).toBe(36 * 3600e3);
    expect(lte.getTime() - now.getTime()).toBe(60 * 3600e3);
  });
});

describe('processBookingReminders — deux instances, un seul rappel', () => {
  it('réserve la ligne AVANT d’envoyer', async () => {
    h.findMany.mockResolvedValue([booking()]);
    await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));

    const claim = h.updateMany.mock.calls[0][0];
    expect(claim.where).toMatchObject({ id: 'b1', reminderSent: false });
    expect(h.updateMany.mock.invocationCallOrder[0])
      .toBeLessThan(h.sendEmail.mock.invocationCallOrder[0]);
  });

  it('n’envoie rien quand une autre instance a déjà pris la ligne', async () => {
    h.findMany.mockResolvedValue([booking()]);
    h.updateMany.mockResolvedValue({ count: 0 });
    await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(h.sendSms).not.toHaveBeenCalled();
  });

  it('REND la ligne quand le SMS échoue, pour la reprendre au passage suivant', async () => {
    // Sans cette libération, une panne Twilio d'une minute effacerait les
    // rappels de la journée: marqués envoyés, jamais partis.
    h.findMany.mockResolvedValue([booking({ customerEmail: null })]);
    h.sendSms.mockResolvedValue(false);
    await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    expect(h.updateMany.mock.calls.at(-1)![0].data).toMatchObject({ smsReminderSent: false });
  });

  it("rend aussi la ligne quand l'envoi du SMS LÈVE", async () => {
    h.findMany.mockResolvedValue([booking({ customerEmail: null })]);
    h.sendSms.mockRejectedValue(new Error('twilio down'));
    await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    expect(h.updateMany.mock.calls.at(-1)![0].data).toMatchObject({ smsReminderSent: false });
  });

  it("rend la ligne quand l'email LÈVE", async () => {
    h.findMany.mockResolvedValue([booking({ customerPhone: null })]);
    h.sendEmail.mockRejectedValue(new Error('resend down'));
    await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    expect(h.updateMany.mock.calls.at(-1)![0].data).toMatchObject({ reminderSent: false, reminderSentAt: null });
  });
});

/**
 * La relance d'absence lisait `bookingDate` — le JOUR posé à midi UTC — pour
 * décider qu'un rendez-vous était passé « depuis plus de deux heures ». Un
 * rendez-vous AUJOURD'HUI à 20 h basculait donc en `no_show` dès 14 h, et son
 * client recevait un mail lui proposant de reprendre un rendez-vous qu'il
 * n'avait pas encore manqué. Le commerce, lui, voyait son créneau libéré.
 */
/**
 * « 1B » (13/12/2026): plus AUCUN constat d'absence automatique. Par défaut la
 * personne est venue; le commerce clique « Absent », et la relance part à ce
 * moment-là, une seule fois, et seulement dans les 24 h qui suivent l'heure
 * dite.
 */
describe('markNoShow — c’est le commerce qui constate l’absence', () => {
  const at = new Date('2026-07-02T15:30:00Z'); // 14:30 Bruxelles = 12:30Z, +3 h

  it('il n’existe plus de tâche qui déclare absent tout seul', () => {
    expect((bookingReminderService as unknown as Record<string, unknown>).processNoShowFollowUps).toBeUndefined();
  });

  it('marque absent, borné au commerce, et relance par courriel', async () => {
    h.findFirst.mockResolvedValue({ ...booking(), status: 'confirmed' });
    expect(await bookingReminderService.markNoShow('c1', 'b1', at)).toBe('marked');
    expect(h.findFirst.mock.calls[0][0].where).toMatchObject({ id: 'b1', clientId: 'c1' });
    expect(h.updateMany.mock.calls[0][0]).toEqual({
      where: { id: 'b1', clientId: 'c1', status: { in: ['confirmed', 'completed'] } },
      data: { status: 'no_show' },
    });
    expect(h.sendReschedule).toHaveBeenCalledOnce();
    expect(h.sendNoShowSms).not.toHaveBeenCalled();
  });

  it('défait un « venu » donné par erreur', async () => {
    h.findFirst.mockResolvedValue({ ...booking(), status: 'completed' });
    expect(await bookingReminderService.markNoShow('c1', 'b1', at)).toBe('marked');
  });

  it('refuse un rendez-vous qui n’a pas encore eu lieu', async () => {
    h.findFirst.mockResolvedValue({ ...booking({ bookingTime: '20:00' }), status: 'confirmed' });
    expect(await bookingReminderService.markNoShow('c1', 'b1', at)).toBe('not_yet');
    expect(h.updateMany).not.toHaveBeenCalled();
  });

  it('introuvable chez CE commerce', async () => {
    h.findFirst.mockResolvedValue(null);
    expect(await bookingReminderService.markNoShow('c2', 'b1', at)).toBe('not_found');
  });

  it('déjà absent: rien de plus, aucune seconde relance', async () => {
    h.findFirst.mockResolvedValue({ ...booking(), status: 'no_show' });
    expect(await bookingReminderService.markNoShow('c1', 'b1', at)).toBe('already');
    expect(h.updateMany).not.toHaveBeenCalled();
    expect(h.sendReschedule).not.toHaveBeenCalled();
  });

  it('deux clics simultanés: une seule relance', async () => {
    h.findFirst.mockResolvedValue({ ...booking(), status: 'confirmed' });
    h.updateMany.mockResolvedValue({ count: 0 });
    expect(await bookingReminderService.markNoShow('c1', 'b1', at)).toBe('already');
    expect(h.sendReschedule).not.toHaveBeenCalled();
  });

  it('relance par SMS quand il n’y a que le téléphone, avec le clientId', async () => {
    h.findFirst.mockResolvedValue({ ...booking({ customerEmail: null }), status: 'confirmed' });
    await bookingReminderService.markNoShow('c1', 'b1', at);
    expect(h.sendNoShowSms).toHaveBeenCalledOnce();
    expect(h.sendNoShowSms.mock.calls[0][0]).toMatchObject({
      customerPhone: '+32470111222', businessName: 'Garage Leblanc', clientId: 'c1',
    });
  });

  it('GARDE l’absence quand la relance échoue', async () => {
    h.findFirst.mockResolvedValue({ ...booking({ customerEmail: null }), status: 'confirmed' });
    h.sendNoShowSms.mockRejectedValue(new Error('SMS send failed: STOP [Twilio 21610]'));
    expect(await bookingReminderService.markNoShow('c1', 'b1', at)).toBe('marked');
    expect(h.updateMany).toHaveBeenCalledOnce();
  });

  it('au-delà de 24 h: marqué, mais aucune relance', async () => {
    h.findFirst.mockResolvedValue({ ...booking(), status: 'confirmed' });
    expect(await bookingReminderService.markNoShow('c1', 'b1', new Date('2026-07-04T12:00:00Z'))).toBe('marked');
    expect(h.sendReschedule).not.toHaveBeenCalled();
  });

  it('heure illisible: le constat est permis, la relance non', async () => {
    h.findFirst.mockResolvedValue({ ...booking({ bookingTime: 'après-midi' }), status: 'confirmed' });
    expect(await bookingReminderService.markNoShow('c1', 'b1', at)).toBe('marked');
    expect(h.sendReschedule).not.toHaveBeenCalled();
  });
});

describe('processBookingReminders — la veille, à l\u2019heure du commerce', () => {
  it('attend 18 h la veille (défaut), heure de Bruxelles', async () => {
    h.findMany.mockResolvedValue([booking()]);
    // 01/07 17:59 à Bruxelles = 15:59 UTC: pas encore.
    expect(await bookingReminderService.processBookingReminders(new Date('2026-07-01T15:59:00Z'))).toBe(0);
    expect(await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:00:00Z'))).toBe(1);
  });

  it('suit l\u2019heure réglée par le commerce', async () => {
    h.settings.mockResolvedValue([{ clientId: 'c1', remindersEnabled: true, reminderHour: 10, reviewsEnabled: false, reviewUrl: null, reviewCooldownDays: 90 }]);
    h.findMany.mockResolvedValue([booking()]);
    // 10 h à Bruxelles le 01/07 = 08:00 UTC.
    expect(await bookingReminderService.processBookingReminders(new Date('2026-07-01T07:30:00Z'))).toBe(0);
    expect(await bookingReminderService.processBookingReminders(new Date('2026-07-01T08:30:00Z'))).toBe(1);
  });

  it('n\u2019envoie rien quand le commerce a coupé les rappels', async () => {
    h.settings.mockResolvedValue([{ clientId: 'c1', remindersEnabled: false, reminderHour: 18, reviewsEnabled: false, reviewUrl: null, reviewCooldownDays: 90 }]);
    h.findMany.mockResolvedValue([booking()]);
    expect(await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'))).toBe(0);
    expect(h.sendSms).not.toHaveBeenCalled();
  });

  it('ne rappelle pas un rendez-vous pris après l\u2019heure du rappel: la confirmation suffit', async () => {
    h.findMany.mockResolvedValue([booking({ createdAt: new Date('2026-07-01T19:00:00Z') })]);
    expect(await bookingReminderService.processBookingReminders(new Date('2026-07-01T19:30:00Z'))).toBe(0);
  });

  it('respecte STOP: aucun SMS, la ligne est marquée pour ne pas être relue', async () => {
    h.optOut.mockResolvedValue({ id: 'o1' });
    h.findMany.mockResolvedValue([booking({ customerEmail: null })]);
    await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    expect(h.sendSms).not.toHaveBeenCalled();
    expect(h.updateMany.mock.calls[0][0].data).toEqual({ smsReminderSent: true });
  });

  it('demande 1/2 et date l\u2019envoi seulement quand les réponses nous arrivent', async () => {
    h.findMany.mockResolvedValue([booking({ customerEmail: null })]);
    await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    expect(h.sendSms.mock.calls[0][0].askReply).toBe(false);
    expect(h.updateMany.mock.calls[0][0].data.reminderSmsSentAt).toBeUndefined();

    vi.clearAllMocks();
    h.updateMany.mockResolvedValue({ count: 1 });
    h.sendSms.mockResolvedValue(true);
    h.settings.mockResolvedValue([]);
    h.optOut.mockResolvedValue(null);
    h.env.SMS_REMINDER_REPLIES = true;
    h.findMany.mockResolvedValue([booking({ customerEmail: null })]);
    await bookingReminderService.processBookingReminders(new Date('2026-07-01T16:30:00Z'));
    expect(h.sendSms.mock.calls[0][0].askReply).toBe(true);
    expect(h.updateMany.mock.calls[0][0].data.reminderSmsSentAt).toBeInstanceOf(Date);
  });
});


/**
 * Le moteur vocal écrit la langue de l'appel dans la mémoire d'appelant. Un
 * client néerlandophone d'un commerce francophone doit recevoir son rappel en
 * néerlandais, et une lecture ratée ne doit jamais bloquer le rappel.
 */
describe('smsLangFor — la langue de l’appelant prime', () => {
  it('rend la langue mémorisée de l’appelant', async () => {
    h.callerMem.mockResolvedValueOnce({ language: 'nl' });
    expect(await smsLangFor(client, '+32470111222')).toBe('nl');
    const where = h.callerMem.mock.calls[0][0].where;
    expect(where.clientId).toBe('c1');
    expect(where.callerNumber.in).toContain('32470111222');
  });

  it('retombe sur la langue du commerce sans mémoire', async () => {
    expect(await smsLangFor(client, '+32470111222')).toBe('fr');
  });

  it('retombe sur la langue du commerce si la lecture échoue', async () => {
    h.callerMem.mockRejectedValueOnce(new Error('db down'));
    expect(await smsLangFor(client, '+32470111222')).toBe('fr');
  });

  it('ignore une valeur inconnue', async () => {
    h.callerMem.mockResolvedValueOnce({ language: 'de' });
    expect(await smsLangFor(client, '+32470111222')).toBe('fr');
  });

  it('sans numéro, ne lit rien', async () => {
    expect(await smsLangFor(client, null)).toBe('fr');
    expect(h.callerMem).not.toHaveBeenCalled();
  });
});
