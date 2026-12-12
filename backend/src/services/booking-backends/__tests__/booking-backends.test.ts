import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  clientFind: vi.fn(), clientUpdate: vi.fn(), bookings: vi.fn(), bookingFindFirst: vi.fn(), bookingUpdateMany: vi.fn(),
}));
vi.mock('../../../config/database', () => ({ prisma: {
  client: { findUnique: db.clientFind, update: db.clientUpdate },
  clientBooking: { findMany: db.bookings, findFirst: db.bookingFindFirst, updateMany: db.bookingUpdateMany },
} }));

import { sealJson, openJson } from '../../../utils/integration-secret';
import { BookingBackendService, activeBookingBackend, parseBackendRef, syncBookingToBackend } from '../booking-backend.service';
import { CALCOM_API, CALCOM_VERSIONS, CalcomClient } from '../calcom.client';
import { CALENDLY_API } from '../calendly.client';
import { WorkerCalendarService } from '../../voice/worker-calendar.service';
import { resolveCalendar, hasCalendar, deleteBookingEvent, backendBookingInput } from '../../calendar-provider.service';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const request = vi.fn<typeof fetch>();
const calcom = sealJson({ apiKey: 'cal_test_fixture', eventTypeId: 42, eventLengthMinutes: 30, eventTitle: 'Consultation' });
const calendly = (expiresAt = Date.now() + 3_600_000) => sealJson({
  accessToken: 'acc', refreshToken: 'ref', expiresAt, userUri: 'https://api.calendly.com/users/U1',
  eventTypeUri: 'https://api.calendly.com/event_types/ET1', eventDurationMinutes: 30, eventName: 'Rdv',
});

beforeEach(() => {
  vi.resetAllMocks();
  db.bookings.mockResolvedValue([]);
  process.env.CALENDLY_CLIENT_ID = 'cid';
  process.env.CALENDLY_CLIENT_SECRET = 'csecret';
  process.env.CALENDLY_REDIRECT_URI = 'https://api.example.test/api/public/integrations/calendly/callback';
});
afterEach(() => { vi.restoreAllMocks(); });

describe('chiffrement des identifiants', () => {
  it('ne stocke jamais la clé en clair et la relit', () => {
    expect(calcom).not.toContain('cal_test_fixture');
    expect(openJson<{ apiKey: string }>(calcom)?.apiKey).toBe('cal_test_fixture');
  });
  it('rend null pour une valeur illisible au lieu de lever', () => {
    expect(openJson('v1.abc.def.ghi')).toBeNull();
    expect(openJson(null)).toBeNull();
  });
});

describe('sélection du fournisseur', () => {
  it('Cal.com choisi remplace Google: resolveCalendar rend null, hasCalendar reste vrai', () => {
    const client = { calendarProvider: 'calcom', calcomCredentials: calcom, googleCalendarRefreshToken: 'g' };
    expect(resolveCalendar(client)).toBeNull();
    expect(activeBookingBackend(client)).toBe('calcom');
    expect(hasCalendar(client)).toBe(true);
  });
  it('un fournisseur choisi sans identifiants lisibles ne compte pas comme agenda', () => {
    expect(hasCalendar({ calendarProvider: 'calendly', calendlyCredentials: 'broken' })).toBe(false);
  });
  it('Google reste le défaut quand aucun fournisseur tiers n est choisi', () => {
    expect(resolveCalendar({ googleCalendarRefreshToken: 'g', calcomCredentials: calcom })?.provider).toBe('google');
  });
});

describe('Cal.com, HTTP simulé', () => {
  it('lit les créneaux avec la bonne version d API et réserve', async () => {
    request.mockResolvedValueOnce(json({ status: 'success', data: { '2026-12-15': [{ start: '2026-12-15T09:00:00.000+01:00' }] } }));
    const api = new CalcomClient({ apiKey: 'k', eventTypeId: 42, eventLengthMinutes: 30, eventTitle: null }, request);
    const slots = await api.availableIntervals('2026-12-15', '2026-12-16', 'Europe/Brussels');
    expect(slots[0].start.toISOString()).toBe('2026-12-15T08:00:00.000Z');
    const [url, init] = request.mock.calls[0];
    expect(String(url)).toContain(`${CALCOM_API}/slots?eventTypeId=42&start=2026-12-15&end=2026-12-16`);
    expect((init!.headers as Record<string, string>)['cal-api-version']).toBe(CALCOM_VERSIONS.slots);

    request.mockResolvedValueOnce(json({ status: 'success', data: { uid: 'bk_1' } }));
    const uid = await api.createBooking({
      startIso: '2026-12-15T08:00:00.000Z', timeZone: 'Europe/Brussels', name: 'Jean Dupont',
      email: 'contact@commerce.test', phone: '+32470000000', notes: 'n', language: 'fr',
    });
    expect(uid).toBe('bk_1');
    const body = JSON.parse(String(request.mock.calls[1][1]!.body));
    expect(body).toMatchObject({ start: '2026-12-15T08:00:00.000Z', eventTypeId: 42, attendee: { name: 'Jean Dupont', email: 'contact@commerce.test', phoneNumber: '+32470000000' } });
  });

  it('une clé refusée devient invalid_credentials', async () => {
    request.mockResolvedValueOnce(json({ error: 'nope' }, 401));
    await expect(new CalcomClient({ apiKey: 'k', eventTypeId: 1, eventLengthMinutes: 30, eventTitle: null }, request).listEventTypes())
      .rejects.toMatchObject({ code: 'invalid_credentials' });
  });
});

describe('grille du moteur vocal (pont /bookings/day)', () => {
  it('seuls les départs proposés par Cal.com sont libres, le reste est pris', async () => {
    db.clientFind.mockResolvedValue({
      calendarProvider: 'calcom', calcomCredentials: calcom, onboardingData: { timezone: 'Europe/Brussels' }, country: 'BE',
    });
    request.mockResolvedValueOnce(json({ status: 'success', data: { '2026-12-15': [
      { start: '2026-12-15T09:00:00.000+01:00' }, { start: '2026-12-15T10:30:00.000+01:00' },
    ] } }));
    const service = new WorkerCalendarService(request, new BookingBackendService(request));
    const taken = await service.takenSlots('tenant', '2026-12-15');
    expect(taken).toHaveLength(46);
    expect(taken).not.toContain('09:00');
    expect(taken).not.toContain('10:30');
    expect(taken).toContain('09:30');
  });
});

describe('Calendly, HTTP simulé', () => {
  it('renouvelle un jeton expiré, réécrit le nouveau CHIFFRÉ, puis réserve', async () => {
    request
      .mockResolvedValueOnce(json({ access_token: 'acc2', refresh_token: 'ref2', expires_in: 7200 }))
      .mockResolvedValueOnce(json({ resource: { event: `${CALENDLY_API}/scheduled_events/EV9`, uri: 'x' } }));
    const service = new BookingBackendService(request);
    const ref = await service.create({ id: 'c1', calendlyCredentials: calendly(Date.now() - 1000) }, 'calendly', {
      startIso: '2026-12-15T08:00:00.000Z', timeZone: 'Europe/Brussels', name: 'A B', email: 'a@b.test', phone: null, notes: '', language: 'fr',
    });
    expect(ref).toBe('calendly:EV9');
    expect(String(request.mock.calls[0][0])).toBe('https://auth.calendly.com/oauth/token');
    const stored = db.clientUpdate.mock.calls[0][0].data.calendlyCredentials as string;
    expect(stored).not.toContain('ref2');
    expect(openJson<{ refreshToken: string }>(stored)?.refreshToken).toBe('ref2');
    const body = JSON.parse(String(request.mock.calls[1][1]!.body));
    expect(body).toMatchObject({ event_type: 'https://api.calendly.com/event_types/ET1', start_time: '2026-12-15T08:00:00.000Z', invitee: { email: 'a@b.test' } });
  });

  it('l annulation part chez le fournisseur qui a posé, et un 404 vaut déjà retiré', async () => {
    vi.stubGlobal('fetch', request);
    request.mockResolvedValueOnce(json({ message: 'not found' }, 404));
    const outcome = await deleteBookingEvent(
      { calendarProvider: 'google', googleCalendarRefreshToken: 'g', calendlyCredentials: calendly() } as any,
      'calendly:EV9',
    );
    vi.unstubAllGlobals();
    expect(outcome).toBe('already-gone');
    expect(request).toHaveBeenCalledTimes(1);
    expect(String(request.mock.calls[0][0])).toBe(`${CALENDLY_API}/scheduled_events/EV9/cancellation`);
    expect(parseBackendRef('calcom:bk_1')).toEqual({ backend: 'calcom', id: 'bk_1' });
    expect(parseBackendRef('google:x')).toBeNull();
  });

  it('une référence Cal.com sans identifiants reste en place (unreachable), rien n est appelé', async () => {
    expect(await deleteBookingEvent({ googleCalendarRefreshToken: 'g' } as any, 'calcom:bk_1')).toBe('unreachable');
    expect(request).not.toHaveBeenCalled();
  });
});

describe('ce qui part chez le fournisseur', () => {
  it('sans courriel de l appelant, c est l adresse du commerce, jamais une adresse inventée', () => {
    const input = backendBookingInput(
      { bookingDate: '2026-12-15', bookingTime: '09:00', customerName: 'Jean', customerPhone: '32470000000' },
      { contactEmail: 'gerant@commerce.test', country: 'BE', onboardingData: { timezone: 'Europe/Brussels' } },
    );
    expect(input.email).toBe('gerant@commerce.test');
    expect(input.startIso).toBe('2026-12-15T08:00:00.000Z');
    expect(input.phone).toBe('+32470000000');
  });
  it('sans aucune adresse, la synchronisation échoue au lieu d en fabriquer une', () => {
    expect(() => backendBookingInput({ bookingDate: '2026-12-15', bookingTime: '09:00' }, {})).toThrow();
  });
});

describe('synchronisation idempotente', () => {
  it('une ligne qui porte déjà une référence n est pas reposée', async () => {
    db.bookingFindFirst.mockResolvedValue({ id: 'b1', googleEventId: 'calcom:bk_1' });
    const service = new BookingBackendService(request);
    await syncBookingToBackend({ id: 'c1', calcomCredentials: calcom }, 'calcom', 'b1', () => { throw new Error('should not build'); }, service);
    expect(request).not.toHaveBeenCalled();
  });
  it('range la référence étiquetée sous le clientId', async () => {
    db.bookingFindFirst.mockResolvedValue({ id: 'b1', googleEventId: null });
    db.bookingUpdateMany.mockResolvedValue({ count: 1 });
    request.mockResolvedValueOnce(json({ status: 'success', data: { uid: 'bk_2' } }));
    await syncBookingToBackend({ id: 'c1', calcomCredentials: calcom }, 'calcom', 'b1', () => ({
      startIso: '2026-12-15T08:00:00.000Z', timeZone: 'Europe/Brussels', name: 'A', email: 'a@b.test', phone: null, notes: '', language: 'fr',
    }), new BookingBackendService(request));
    expect(db.bookingFindFirst.mock.calls[0][0].where).toEqual({ id: 'b1', clientId: 'c1' });
    expect(db.bookingUpdateMany.mock.calls[0][0]).toMatchObject({ where: { id: 'b1', clientId: 'c1', googleEventId: null }, data: { googleEventId: 'calcom:bk_2' } });
  });
});
