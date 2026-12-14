import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const apiMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../services/api', () => ({ default: apiMock }));

import Clients from './Clients';

const rows = [
  { id: 'c1', businessName: 'Cabinet Lenoir', subscriptionStatus: 'active', monthlyFee: 599, calls30d: 40, createdAt: '2026-10-01' },
  { id: 'c2', businessName: 'Fiduciaire Dupont', subscriptionStatus: 'past_due', monthlyFee: 99, calls30d: 2, createdAt: '2026-09-01' },
];
const overview = {
  client: { id: 'c2', businessName: 'Fiduciaire Dupont', subscriptionStatus: 'past_due', monthlyFee: 99, setupFee: 0, createdAt: '2026-09-01', hasLogin: true, stripeCustomerId: 'cus_1', notes: null },
  usage: { calls30d: 2, leads30d: 0, minutesThisMonth: 4, minutesQuota: null },
  recentCalls: [], upcomingBookings: [], payments: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.get.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith('/overview') ? overview : rows }));
});
afterEach(cleanup);

describe('Clients admin', () => {
  it('filtre « À traiter » sur les impayés', async () => {
    render(<Clients />);
    expect(await screen.findByText('Cabinet Lenoir')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /À traiter/ }));
    expect(screen.queryByText('Cabinet Lenoir')).toBeNull();
    expect(screen.getByText('Fiduciaire Dupont')).toBeInTheDocument();
  });

  it('ouvre la fiche, relance un paiement et ajoute une note', async () => {
    apiMock.post.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith('/notes') ? { ok: true, notes: '[2026-12-14] Rappeler lundi' } : { ok: true } }));
    render(<Clients />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir la fiche de Fiduciaire Dupont' }));
    fireEvent.click(await screen.findByRole('button', { name: /Relancer le paiement/ }));
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith('/clients/c2/retry-payment'));

    fireEvent.change(screen.getByLabelText('Ajouter une note'), { target: { value: 'Rappeler lundi' } });
    fireEvent.click(screen.getByRole('button', { name: /^Ajouter$/ }));
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith('/admin/clients/c2/notes', { note: 'Rappeler lundi' }));
    expect(await screen.findByText('[2026-12-14] Rappeler lundi')).toBeInTheDocument();
  });

  it('cherche côté serveur', async () => {
    render(<Clients />);
    await screen.findByText('Cabinet Lenoir');
    fireEvent.change(screen.getByLabelText('Rechercher un client'), { target: { value: '0470' } });
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/admin/clients', { params: { search: '0470' } }));
  });
});
