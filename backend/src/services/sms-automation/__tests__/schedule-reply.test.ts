import { describe, it, expect } from 'vitest';
import { reminderSendAt, reminderDue, previousDay, clampHour } from '../schedule';
import { parseReminderReply, parseOptKeyword } from '../reply';
import { storedPhoneForms } from '../phone';
import { validateReviewUrl } from '../settings';
import { smsTemplates } from '../../sms-templates';

const day = (ymd: string) => new Date(`${ymd}T12:00:00Z`);

describe('reminderSendAt — la veille, heure murale du commerce, à travers les changements d\'heure', () => {
  it('passe le premier du mois et le premier de l\'an', () => {
    expect(previousDay('2026-03-01')).toBe('2026-02-28');
    expect(previousDay('2027-01-01')).toBe('2026-12-31');
  });

  it('veille du passage à l\'heure d\'hiver (25/10/2026): 18 h CEST = 16:00 UTC', () => {
    expect(reminderSendAt(day('2026-10-25'), 'Europe/Brussels', 18).toISOString()).toBe('2026-10-24T16:00:00.000Z');
  });

  it('le jour même du passage (rendez-vous le 26): 18 h CET = 17:00 UTC', () => {
    expect(reminderSendAt(day('2026-10-26'), 'Europe/Brussels', 18).toISOString()).toBe('2026-10-25T17:00:00.000Z');
  });

  it('heure d\'été (28/03/2027): la veille à 18 h CET, le rendez-vous du 29 à 18 h CEST', () => {
    expect(reminderSendAt(day('2027-03-28'), 'Europe/Brussels', 18).toISOString()).toBe('2027-03-27T17:00:00.000Z');
    expect(reminderSendAt(day('2027-03-29'), 'Europe/Brussels', 18).toISOString()).toBe('2027-03-28T16:00:00.000Z');
  });

  it('heure invalide: le défaut, jamais une heure inventée', () => {
    expect(clampHour(25)).toBe(18);
    expect(clampHour('9')).toBe(9);
    expect(clampHour(-1)).toBe(18);
  });
});

describe('reminderDue', () => {
  const sendAt = new Date('2026-10-24T16:00:00Z');
  const start = new Date('2026-10-25T09:00:00Z');
  const createdAt = new Date('2026-10-10T09:00:00Z');
  it('pas avant l\'heure', () => {
    expect(reminderDue({ start, sendAt, createdAt, now: new Date('2026-10-24T15:59:00Z') })).toBe(false);
  });
  it('à l\'heure, et en rattrapage le lendemain matin', () => {
    expect(reminderDue({ start, sendAt, createdAt, now: sendAt })).toBe(true);
    expect(reminderDue({ start, sendAt, createdAt, now: new Date('2026-10-25T06:00:00Z') })).toBe(true);
  });
  it('plus à moins de deux heures, ni passé', () => {
    expect(reminderDue({ start, sendAt, createdAt, now: new Date('2026-10-25T07:30:00Z') })).toBe(false);
    expect(reminderDue({ start, sendAt, createdAt, now: new Date('2026-10-25T10:00:00Z') })).toBe(false);
  });
  it('pas pour un rendez-vous pris après l\'heure du rappel', () => {
    expect(reminderDue({ start, sendAt, createdAt: new Date('2026-10-24T20:00:00Z'), now: new Date('2026-10-24T21:00:00Z') })).toBe(false);
  });
});

describe('parseReminderReply — FR / NL / EN, un seul mot', () => {
  it.each([
    ['1', 'confirm'], ['OUI', 'confirm'], ['oui !', 'confirm'], ['Ja', 'confirm'], ['yes.', 'confirm'], [' 1 ', 'confirm'],
    ['2', 'cancel'], ['NON', 'cancel'], ['nee', 'cancel'], ['No', 'cancel'], ['Annuler', 'cancel'], ['annuleren', 'cancel'],
  ])('« %s » → %s', (body, want) => {
    expect(parseReminderReply(body)).toBe(want);
  });

  it.each(['oui mais je serai en retard', 'non merci, une question', '12', '', 'bonjour', '1 2'])('ne réclame pas « %s »', (body) => {
    expect(parseReminderReply(body)).toBeNull();
  });

  it('STOP et START, en trois langues', () => {
    expect(parseOptKeyword('STOP')).toBe('stop');
    expect(parseOptKeyword('Arrêt')).toBe('stop');
    expect(parseOptKeyword('stoppen')).toBe('stop');
    expect(parseOptKeyword('START')).toBe('start');
    expect(parseOptKeyword('stop please')).toBeNull();
  });
});

describe('storedPhoneForms', () => {
  it('retrouve la forme nationale belge stockée sur une réservation', () => {
    expect(storedPhoneForms('+32470111222')).toEqual(expect.arrayContaining(['32470111222', '+32470111222', '0470111222']));
  });
});

describe('validateReviewUrl', () => {
  it('accepte un lien https, y compris les liens courts de Google', () => {
    expect(validateReviewUrl('https://g.page/r/abc/review')).toEqual({ ok: true, url: 'https://g.page/r/abc/review' });
  });
  it.each(['http://g.page/r/abc', 'javascript:alert(1)', 'https://user:pw@g.page/x', 'g.page/r/abc', '', null])('refuse %s', (raw) => {
    expect(validateReviewUrl(raw).ok).toBe(false);
  });
});

describe('gabarits', () => {
  it('le rappel dit le jour et la question 1/2 en trois langues', () => {
    const base = { firstName: 'Jan', businessName: 'Garage X', time: '14:30', service: null, date: '2026-10-25T12:00:00Z', askReply: true };
    expect(smsTemplates.bookingReminder({ ...base, lang: 'fr' })).toContain('Répondez 1 pour confirmer, 2 pour annuler.');
    expect(smsTemplates.bookingReminder({ ...base, lang: 'nl' })).toContain('Antwoord 1 om te bevestigen, 2 om te annuleren.');
    expect(smsTemplates.bookingReminder({ ...base, lang: 'en' })).toContain('Reply 1 to confirm, 2 to cancel.');
  });
  it('la demande d\'avis porte la ligne STOP et aucun tiret cadratin', () => {
    for (const lang of ['fr', 'nl', 'en'] as const) {
      const body = smsTemplates.reviewRequest({ firstName: 'Ann', businessName: 'Salon Y', link: 'https://x.be/r/t', lang });
      expect(body).toMatch(/STOP/);
      expect(body).not.toContain('—');
    }
  });
});
