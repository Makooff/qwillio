import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const apiMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ default: apiMock }));

import BookingPage, { groupSlots, inkOn, pickLang } from './BookingPage';

const config = {
  businessName: 'Salon Marie',
  color: '#7A5FFF',
  timezone: 'Europe/Brussels',
  services: ['Coupe', 'Couleur'],
  days: [
    { day: '2026-12-14', open: false },
    { day: '2026-12-15', open: true },
    { day: '2026-12-16', open: true },
  ],
};

function mount(path = '/reserver/qw_abcdefghijklmnop?lang=fr') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/reserver/:key" element={<BookingPage />} /></Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.get.mockImplementation((url: string) =>
    url.endsWith('/slots')
      ? Promise.resolve({ data: { ok: true, free: ['09:30', '10:00'] } })
      : Promise.resolve({ data: config }));
  apiMock.post.mockResolvedValue({ data: { ok: true } });
});
afterEach(cleanup);

describe('page publique de réservation', () => {
  it('ouvre sur le premier jour ouvert et réserve avec les coordonnées', async () => {
    mount();
    expect(await screen.findByRole('heading', { name: 'Salon Marie' })).toBeInTheDocument();
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith(
      '/public/booking-page/qw_abcdefghijklmnop/slots', { params: { day: '2026-12-15' } }));

    fireEvent.click(await screen.findByRole('option', { name: '10:00' }));
    fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: 'Jean' } });
    fireEvent.change(screen.getByLabelText('Nom de famille'), { target: { value: 'Dupont' } });
    fireEvent.change(screen.getByLabelText(/Téléphone/), { target: { value: '0475123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le rendez-vous' }));

    expect(await screen.findByText('C’est réservé.')).toBeInTheDocument();
    expect(apiMock.post).toHaveBeenCalledWith('/public/booking-page/qw_abcdefghijklmnop/bookings', expect.objectContaining({
      day: '2026-12-15', slot: '10:00', firstName: 'Jean', lastName: 'Dupont', phone: '0475123456', website: '',
    }));
  });

  it('un jour fermé ne se choisit pas', async () => {
    mount();
    await screen.findByRole('heading', { name: 'Salon Marie' });
    const disabled = screen.getAllByRole('option').filter((o) => (o as HTMLButtonElement).disabled);
    expect(disabled).toHaveLength(1);
  });

  it('retire un créneau pris entre-temps et le dit', async () => {
    apiMock.post.mockRejectedValue({ response: { status: 409, data: { error: 'slot_taken' } } });
    mount();
    fireEvent.click(await screen.findByRole('option', { name: '10:00' }));
    fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: 'Jean' } });
    fireEvent.change(screen.getByLabelText('Nom de famille'), { target: { value: 'Dupont' } });
    fireEvent.change(screen.getByLabelText(/Téléphone/), { target: { value: '0475123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le rendez-vous' }));
    await waitFor(() => expect(screen.queryByRole('option', { name: '10:00' })).not.toBeInTheDocument());
    expect(screen.getByRole('option', { name: '09:30' })).toBeInTheDocument();
  });

  it('agenda injoignable: propose d’appeler le commerce et de réessayer', async () => {
    apiMock.get.mockImplementation((url: string) =>
      url.endsWith('/slots')
        ? Promise.reject({ response: { status: 503, data: { error: 'calendar_unavailable' } } })
        : Promise.resolve({ data: { ...config, phone: '+32 460 20 74 90' } }));
    mount();
    expect(await screen.findByText('Les disponibilités ne peuvent pas être lues pour le moment.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Appelez-nous/ })).toHaveAttribute('href', 'tel:+32460207490');
    apiMock.get.mockImplementation((url: string) =>
      url.endsWith('/slots') ? Promise.resolve({ data: { ok: true, free: ['14:00'] } }) : Promise.resolve({ data: config }));
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('option', { name: '14:00' })).toBeInTheDocument();
  });

  it('dit que la page est indisponible sur un 404', async () => {
    apiMock.get.mockRejectedValue({ response: { status: 404 } });
    mount();
    expect(await screen.findByText('Cette page de réservation n’est pas disponible.')).toBeInTheDocument();
  });

  it('parle la langue demandée', async () => {
    mount('/reserver/qw_abcdefghijklmnop?lang=nl');
    expect(await screen.findByText('Een afspraak maken')).toBeInTheDocument();
  });
});

describe('helpers', () => {
  it('groupSlots: matin, après-midi, soir, dans l’ordre, sans groupe vide', () => {
    expect(groupSlots(['09:00', '11:30', '12:00', '16:30', '17:00'])).toEqual([
      { part: 'morning', slots: ['09:00', '11:30'] },
      { part: 'afternoon', slots: ['12:00', '16:30'] },
      { part: 'evening', slots: ['17:00'] },
    ]);
    expect(groupSlots(['14:00'])).toEqual([{ part: 'afternoon', slots: ['14:00'] }]);
  });
  it('pickLang: paramètre, puis navigateur, puis français', () => {
    expect(pickLang('en', 'nl-BE')).toBe('en');
    expect(pickLang(null, 'nl-BE')).toBe('nl');
    expect(pickLang(null, 'de-DE')).toBe('fr');
  });
  it('inkOn: texte sombre sur une couleur claire, blanc sur une foncée', () => {
    expect(inkOn('#FFE066')).toBe('#1D1D1F');
    expect(inkOn('#1E3A8A')).toBe('#ffffff');
    expect(inkOn('pas une couleur')).toBe('#ffffff');
  });
});
