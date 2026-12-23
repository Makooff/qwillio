import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';

const { get, post, patch, del } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), del: vi.fn() }));
vi.mock('../../services/api', () => ({ default: { get, post, patch, delete: del } }));

import WebhooksSection from './WebhooksSection';
import { WEBHOOKS_COPY, WEBHOOK_EVENT_TYPES } from './webhooks-copy';
import { useLang } from '../../stores/langStore';

const EP = {
  id: 'w1', url: 'https://crm.example.be/hook', description: 'CRM', events: ['booking.created'],
  secretHint: 'whsec_…ab12', enabled: true, disabledReason: null, lastSuccessAt: null, createdAt: '2026-12-01T10:00:00Z',
};
const DELIVERY = {
  id: 'd1', endpointId: 'w1', eventId: 'evt_1', eventType: 'booking.created', status: 'failed', attempts: 6,
  nextAttemptAt: null, responseStatus: 500, error: 'http_500', createdAt: '2026-12-02T10:00:00Z',
};

function mockLists(endpoints: unknown[], deliveries: unknown[] = []) {
  get.mockImplementation((url: string) =>
    Promise.resolve({ data: url.endsWith('/deliveries') ? { deliveries } : { endpoints } }));
}

const ui = () => render(<MemoryRouter><WebhooksSection /></MemoryRouter>);

beforeEach(() => { useLang.setState({ lang: 'fr' }); get.mockReset(); post.mockReset(); patch.mockReset(); del.mockReset(); });
afterEach(cleanup);

describe('la section Webhooks du portail', () => {
  it('liste les points de terminaison et les envois récents', async () => {
    mockLists([EP], [DELIVERY]);
    ui();
    expect(await screen.findByText(EP.url)).toBeInTheDocument();
    expect(screen.getByText('whsec_…ab12')).toBeInTheDocument();
    expect(screen.getByTestId('webhook-delivery')).toHaveTextContent('Échec');
  });

  it('parle néerlandais quand le portail est en nl', async () => {
    useLang.setState({ lang: 'nl' });
    mockLists([EP], [DELIVERY]);
    ui();
    expect(await screen.findByText(EP.url)).toBeInTheDocument();
    expect(screen.getByTestId('webhook-delivery')).toHaveTextContent('Mislukt');
    expect(screen.getByRole('button', { name: /Webhook toevoegen/ })).toBeInTheDocument();
  });

  it('les trois langues ont les mêmes événements, sans tiret cadratin', () => {
    for (const l of ['fr', 'nl', 'en'] as const) {
      for (const ev of WEBHOOK_EVENT_TYPES) expect(WEBHOOKS_COPY[l].events[ev]).toBeTruthy();
      expect(JSON.stringify(WEBHOOKS_COPY[l])).not.toContain('—');
    }
  });

  it('dit le forfait requis sur un 403', async () => {
    get.mockRejectedValue({ response: { status: 403, data: { error: 'plan_required' } } });
    ui();
    expect(await screen.findByText(WEBHOOKS_COPY.fr.lockedFallback)).toBeInTheDocument();
  });

  it('crée un point de terminaison et montre le secret UNE fois', async () => {
    mockLists([]);
    post.mockResolvedValue({ data: { endpoint: EP, secret: 'whsec_supersecret' } });
    ui();
    fireEvent.click(await screen.findByRole('button', { name: /Ajouter un webhook/ }));
    fireEvent.change(screen.getByLabelText(/Adresse de votre point de terminaison/), { target: { value: EP.url } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByTestId('webhook-secret')).toHaveTextContent('whsec_supersecret');
    expect(post).toHaveBeenCalledWith('/my-dashboard/webhook-endpoints', expect.objectContaining({ url: EP.url }));
    fireEvent.click(screen.getByRole('button', { name: "J'ai copié le secret" }));
    expect(screen.queryByTestId('webhook-secret')).toBeNull();
  });

  it("affiche l'erreur du serveur pour une adresse refusée", async () => {
    mockLists([]);
    post.mockRejectedValue({ response: { status: 400, data: { message: 'Cette adresse vise un réseau privé ou interne.' } } });
    ui();
    fireEvent.click(await screen.findByRole('button', { name: /Ajouter un webhook/ }));
    fireEvent.change(screen.getByLabelText(/Adresse de votre point de terminaison/), { target: { value: 'https://10.0.0.1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('réseau privé');
  });

  it('envoie un test et dit le résultat', async () => {
    mockLists([EP]);
    post.mockResolvedValue({ data: { delivery: { ...DELIVERY, eventType: 'ping', status: 'succeeded', responseStatus: 204 } } });
    ui();
    fireEvent.click(await screen.findByRole('button', { name: /Envoyer un test/ }));
    expect(await screen.findByText('Test reçu (HTTP 204).')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/my-dashboard/webhook-endpoints/w1/test');
  });

  it('renvoie une livraison échouée', async () => {
    mockLists([EP], [DELIVERY]);
    post.mockResolvedValue({ data: { id: 'd2' } });
    ui();
    fireEvent.click(await screen.findByRole('button', { name: 'Renvoyer' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/my-dashboard/webhook-endpoints/deliveries/d1/resend'));
  });

  it('demande confirmation avant de supprimer', async () => {
    mockLists([EP]);
    del.mockResolvedValue({ data: { ok: true } });
    ui();
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer' }));
    expect(del).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement' }));
    await waitFor(() => expect(del).toHaveBeenCalledWith('/my-dashboard/webhook-endpoints/w1'));
  });

  it('a un libellé pour chaque événement, et aucun tiret long', () => {
    for (const ev of WEBHOOK_EVENT_TYPES) expect(WEBHOOKS_COPY.fr.events[ev]).toBeTruthy();
    expect(JSON.stringify(WEBHOOKS_COPY.fr)).not.toContain('\u2014');
  });
});
