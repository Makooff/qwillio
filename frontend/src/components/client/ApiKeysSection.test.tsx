import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const { get, post, del } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), del: vi.fn() }));
vi.mock('../../services/api', () => ({ default: { get, post, delete: del } }));

import ApiKeysSection, { MASKED_KEY } from './ApiKeysSection';

const KEY = { id: 'k1', name: 'Tableau interne', createdAt: '2026-11-01T10:00:00Z', lastUsedAt: null };

beforeEach(() => { get.mockReset(); post.mockReset(); del.mockReset(); });
afterEach(cleanup);

describe('les clés d’API du portail', () => {
  it('liste les clés masquées, jamais en clair', async () => {
    get.mockResolvedValue({ data: { keys: [KEY] } });
    render(<ApiKeysSection />);
    expect(await screen.findByText('Tableau interne')).toBeInTheDocument();
    expect(screen.getByText(MASKED_KEY)).toBeInTheDocument();
  });

  it('dit que l’API est réservée à un forfait quand le serveur répond 403', async () => {
    get.mockRejectedValue({ response: { status: 403, data: { error: 'plan_required', message: "L'API est incluse au forfait Enterprise." } } });
    render(<ApiKeysSection />);
    expect(await screen.findByText("L'API est incluse au forfait Enterprise.")).toBeInTheDocument();
  });

  it('montre la clé complète UNE fois après création', async () => {
    get.mockResolvedValueOnce({ data: { keys: [] } }).mockResolvedValue({ data: { keys: [KEY] } });
    post.mockResolvedValue({ data: { id: 'k1', name: 'Tableau interne', key: 'qw_secret123', createdAt: KEY.createdAt } });
    render(<ApiKeysSection />);
    await screen.findByText('Aucune clé pour le moment.');
    fireEvent.change(screen.getByLabelText('Nom de la nouvelle clé'), { target: { value: 'Tableau interne' } });
    fireEvent.click(screen.getByRole('button', { name: /Créer une clé/ }));
    expect(await screen.findByTestId('api-key-secret')).toHaveTextContent('qw_secret123');
    expect(post).toHaveBeenCalledWith('/my-dashboard/api-keys', { name: 'Tableau interne' });
    fireEvent.click(screen.getByRole('button', { name: "J'ai copié la clé" }));
    expect(screen.queryByTestId('api-key-secret')).toBeNull();
  });

  it('ne révoque qu’après confirmation', async () => {
    get.mockResolvedValueOnce({ data: { keys: [KEY] } }).mockResolvedValue({ data: { keys: [] } });
    del.mockResolvedValue({ data: { revoked: true } });
    render(<ApiKeysSection />);
    fireEvent.click(await screen.findByRole('button', { name: 'Révoquer' }));
    expect(del).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Révoquer définitivement' }));
    await waitFor(() => expect(del).toHaveBeenCalledWith('/my-dashboard/api-keys/k1'));
    expect(await screen.findByText('Aucune clé pour le moment.')).toBeInTheDocument();
  });
});

describe('les clés d’API, en néerlandais', () => {
  it('rend la section et le refus de forfait dans la langue du portail', async () => {
    const { useLang } = await import('../../stores/langStore');
    useLang.setState({ lang: 'nl' });
    get.mockRejectedValue({ response: { status: 403, data: { error: 'plan_required', message: "L'API est incluse au forfait Enterprise." } } });
    render(<ApiKeysSection />);
    expect(await screen.findByText('De API is inbegrepen in het Enterprise-abonnement.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ontwikkelaars' })).toBeInTheDocument();
  });
});
