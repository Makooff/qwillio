import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';

const apiMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() }));
vi.mock('../../services/api', () => ({ default: apiMock }));

import Prospection from './Prospection';
import { facts } from '../../components/admin/prospecting/ProspectSheet';

const day = { open: false, from: '09:00', to: '17:00' };
const config = {
  bookingOpen: false, weekHours: { monday: day, tuesday: day, wednesday: day, thursday: day, friday: day, saturday: day, sunday: day }, slotMinutes: 30, bufferMinutes: 30,
  minNoticeHours: 12, horizonDays: 21, modes: ['phone', 'visit'], blockedDays: [], hostName: null, hostPhone: null, visitAlerts: true,
};
const soon = new Date(Date.now() + 86_400_000).toISOString();
const hub = {
  config,
  todo: [
    { kind: 'visitor', key: 'v1', prospectId: 'p1', name: 'Plomberie Dubois', phone: '+32470998877', at: new Date().toISOString(), detail: null },
    { kind: 'close', key: 'a0', prospectId: 'p2', appointmentId: 'a0', name: 'Garage Peeters', phone: null, at: new Date(Date.now() - 3600_000).toISOString(), detail: null },
  ],
  appointments: [{ id: 'a1', prospectId: 'p3', token: 't', startsAt: soon, durationMinutes: 30, mode: 'visit', status: 'booked', source: 'page', name: 'Karim', businessName: 'Salon K', phone: '+32470112233', email: null, address: 'Rue Haute 1, Bruxelles', note: null, notify: true }],
  funnel: { added: 120, tested: 40, missed: 18, contacted: 30, visited: 9, booked: 3, clients: 1 },
  traffic: { total: 240, previous: 200, byDay: [{ day: '2027-01-01', views: 12 }], byPath: [{ key: '/pricing', views: 90 }], bySource: [{ key: 'google', views: 100 }] },
  stock: { callable: 120, unread: 7, ranking: false },
  setup: { googleMaps: true, googlePlaces: true, sms: true, discord: true },
};
const row = {
  id: 'p1', businessName: 'Plomberie Dubois', niche: 'home_services', businessType: 'plombier', city: 'Ixelles', phone: '+32470998877', email: null, website: null,
  googleRating: 4.6, googleReviewsCount: 80, status: 'new', heat: 72, heatReasons: ['N’a pas répondu au test', 'Paie de la publicité'],
  callTestResult: null, callTestAt: null, lastVisitAt: null, pageVisits: 0, lastContactDate: null, callAttempts: 0, callListAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.get.mockImplementation((url: string) => Promise.resolve({ data: url === '/prospection/hub' ? hub : url === '/prospection/next' ? { rows: [row], total: 41 } : url === '/prospection/slots' ? { slots: ['10:00'] } : { data: [] } }));
  apiMock.post.mockResolvedValue({ data: { url: 'https://qwillio.com/p/abc' } });
  apiMock.patch.mockResolvedValue({ data: {} });
  apiMock.put.mockImplementation((_u: string, body: unknown) => Promise.resolve({ data: body }));
});
afterEach(cleanup);
const mount = () => render(<MemoryRouter><Prospection /></MemoryRouter>);

describe('écran Prospection', () => {
  it('montre quoi faire, qui appeler et pourquoi, les rendez-vous et l’entonnoir', async () => {
    mount();
    expect(await screen.findByText('N’a pas répondu au test, Paie de la publicité')).toBeInTheDocument();
    expect(screen.getByText('Karim, Salon K')).toBeInTheDocument();
    expect(screen.getByText('18 ont raté l’appel', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('9 · 30 %')).toBeInTheDocument(); // 9 ouvertures sur 30 contactés
    expect(screen.getByText(/\+20 %/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Appeler Plomberie Dubois' })[0]).toHaveAttribute('href', 'tel:+32470998877');
  });

  it('tant que les heures sont fermées, il le dit et mène au réglage', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Choisir mes heures' }));
    const sheet = await screen.findByRole('dialog');
    fireEvent.click(within(sheet).getByRole('switch', { name: /Prise de rendez-vous ouverte/ }));
    fireEvent.click(within(sheet).getByRole('checkbox', { name: 'Lundi' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(apiMock.put).toHaveBeenCalledWith('/prospection/settings', expect.objectContaining({ bookingOpen: true, weekHours: expect.objectContaining({ monday: { ...day, open: true } }) })));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Choisir mes heures' })).toBeNull());
  });

  it('un test d’appel se note d’un geste, et la ligne s’en va', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'À tester' }));
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/prospection/next', { params: { filter: 'to_test', page: 1 } }));
    fireEvent.click(await screen.findByRole('button', { name: 'Pas répondu' }));
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith('/prospection/prospects/p1/test', { result: 'missed' }));
  });

  it('un rendez-vous passé se clôt : venu ou absent', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Absent' }));
    await waitFor(() => expect(apiMock.patch).toHaveBeenCalledWith('/prospection/appointments/a0', { status: 'no_show' }));
  });

  it('annuler un rendez-vous demande confirmation, parce que le prospect est prévenu', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }));
    expect(apiMock.patch).not.toHaveBeenCalled();
    expect(screen.getByText('Annuler et le prévenir ?')).toBeInTheDocument();
    fireEvent.click(within(screen.getByText('Annuler et le prévenir ?').parentElement!).getByRole('button', { name: 'Oui' }));
    await waitFor(() => expect(apiMock.patch).toHaveBeenCalledWith('/prospection/appointments/a1', { status: 'cancelled' }));
  });

  it('une panne se dit, avec de quoi réessayer', async () => {
    apiMock.get.mockRejectedValue(new Error('réseau'));
    mount();
    expect(await screen.findByText('La prospection n’a pas pu être chargée.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });
});

describe('ce qu’on sait d’un prospect', () => {
  it('ne montre que les faits trouvés : « pas trouvé » n’est pas « non »', () => {
    expect(facts({ googleRating: null, googleReviewsCount: null, research: null })).toEqual([]);
    const signaux = { formeJuridique: 'SRL', numeroEntreprise: '0123.456.789', depannage24h: false, recrute: true, publicite: ['Google Ads'], mobileAffiche: false, formulaire: false, depuis: 1998, outil: null };
    expect(facts({ googleRating: '4.6', googleReviewsCount: 80, research: { site: { url: 'https://x.be', signaux } } })).toEqual([
      ['Google', '4,6 sur 5, 80 avis'], ['Société', 'SRL, 0123.456.789, depuis 1998'], ['Publicité', 'Google Ads'], ['Équipe', 'recrute en ce moment'],
    ]);
  });
});
