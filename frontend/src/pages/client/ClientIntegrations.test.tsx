import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const get = vi.fn();
vi.mock('../../services/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), delete: vi.fn() } }));
vi.mock('../../components/client/ApiKeysSection', () => ({ default: () => null }));
vi.mock('../../components/client/WebhooksSection', () => ({ default: () => null }));

import ClientIntegrations from './ClientIntegrations';

const gcal = {
  id: 'google-calendar', name: 'Google Agenda', verbs: ['read_live'], transport: 'native',
  setup: 'oauth', benefit: 'Lit vos créneaux.', connected: true,
};

describe('Intégrations, agenda refusé', () => {
  beforeEach(() => { get.mockReset(); localStorage.setItem('qwillio-lang', 'fr'); });

  it('dit « À reconnecter » et offre le bouton, sans proposer de test', async () => {
    get.mockResolvedValue({ data: { integrations: [{ ...gcal, needsReconnect: true }] } });
    render(<ClientIntegrations />);
    expect(await screen.findByText('À reconnecter')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reconnecter Google Agenda' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Débrancher' })).toBeTruthy();
    expect(screen.queryByText('Connecté')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tester' })).toBeNull();
  });

  it('reste « Connecté » quand l\'agenda répond', async () => {
    get.mockResolvedValue({ data: { integrations: [gcal] } });
    render(<ClientIntegrations />);
    expect(await screen.findByText('Connecté')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tester' })).toBeTruthy();
    expect(screen.queryByText('À reconnecter')).toBeNull();
  });
});
