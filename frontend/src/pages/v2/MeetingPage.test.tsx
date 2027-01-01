import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const apiMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ default: apiMock }));
vi.mock('../../components/v2/PublicShell', () => ({ default: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));

import { useLang } from '../../stores/langStore';
import MeetingPage from './MeetingPage';

const calendar = { open: true, hostName: null, minutes: 20, modes: ['phone', 'visit'], days: [{ day: '2027-03-01', open: false }, { day: '2027-03-02', open: true }] };
const mount = (path: string) => render(
  <MemoryRouter initialEntries={[path]}><Routes><Route path="/rdv" element={<MeetingPage />} /><Route path="/rdv/:token" element={<MeetingPage />} /></Routes></MemoryRouter>,
);

beforeEach(() => {
  vi.clearAllMocks();
  useLang.setState({ lang: 'fr' });
  apiMock.get.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith('/slots') ? { slots: ['10:00', '14:30'] } : calendar }));
  apiMock.post.mockResolvedValue({ data: { ok: true, token: 'jeton-du-rendez-vous' } });
});
afterEach(cleanup);

const fill = () => {
  fireEvent.change(screen.getByLabelText('Prénom et nom'), { target: { value: 'Karim' } });
  fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '0470998877' } });
};

describe('/rdv', () => {
  it('réserve : une heure, un nom, un téléphone', async () => {
    mount('/rdv');
    fireEvent.click(await screen.findByRole('option', { name: '14:30' }));
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le rendez-vous' }));
    expect(await screen.findByText('C’est réservé.')).toBeInTheDocument();
    expect(apiMock.post).toHaveBeenCalledWith('/public/meeting', expect.objectContaining({ day: '2027-03-02', slot: '14:30', mode: 'phone', name: 'Karim', phone: '0470998877', website: '' }));
    expect(screen.getByRole('link', { name: 'Déplacer ou annuler' })).toHaveAttribute('href', '/rdv/jeton-du-rendez-vous');
  });

  it('sans prénom réglé, aucune phrase ne dit « null »', async () => {
    const { container } = mount('/rdv');
    await screen.findByRole('option', { name: '10:00' });
    expect(container.textContent).not.toMatch(/null|undefined/);
  });

  it('demande l’adresse seulement quand on se déplace', async () => {
    mount('/rdv');
    fireEvent.click(await screen.findByRole('option', { name: '10:00' }));
    expect(screen.queryByLabelText('Adresse du rendez-vous')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Chez vous' }));
    expect(screen.getByLabelText('Adresse du rendez-vous')).toBeInTheDocument();
  });

  it('une heure prise entre-temps : le dit, et relit les heures libres', async () => {
    apiMock.post.mockRejectedValueOnce({ response: { status: 409, data: { error: 'slot_taken' } } });
    mount('/rdv');
    fireEvent.click(await screen.findByRole('option', { name: '10:00' }));
    fill();
    const reads = () => apiMock.get.mock.calls.filter(([u]) => String(u).endsWith('/slots')).length;
    const before = reads();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le rendez-vous' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('vient d’être prise');
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
  });

  it('agenda fermé : propose d’écrire, jamais un calendrier vide', async () => {
    apiMock.get.mockResolvedValue({ data: { open: false, hostName: null } });
    mount('/rdv');
    expect(await screen.findByText('Aucune heure n’est libre pour le moment.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nous écrire' })).toBeInTheDocument();
  });
});

describe('/rdv/:token', () => {
  const booked = { startsAt: '2027-03-02T13:30:00.000Z', minutes: 20, mode: 'phone', status: 'booked', name: 'Karim', address: null, lang: 'fr', editable: true, calendar };
  it('annule après une confirmation', async () => {
    apiMock.get.mockResolvedValueOnce({ data: booked }).mockResolvedValue({ data: { ...booked, status: 'cancelled', editable: false } });
    mount('/rdv/jeton-du-rendez-vous');
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }));
    expect(apiMock.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Oui, annuler' }));
    expect(await screen.findByText('Rendez-vous annulé.')).toBeInTheDocument();
    expect(apiMock.post).toHaveBeenCalledWith('/public/meeting/jeton-du-rendez-vous/cancel');
  });

  it('un lien coupé le dit', async () => {
    apiMock.get.mockRejectedValue({ response: { status: 404 } });
    mount('/rdv/coupe');
    expect(await screen.findByText('Ce lien ne mène à aucun rendez-vous.')).toBeInTheDocument();
  });
});
