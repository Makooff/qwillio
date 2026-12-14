import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const apiMock = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('../../services/api', () => ({ default: apiMock }));

import AddProspectSheet from './AddProspectSheet';

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('Ajouter un prospect', () => {
  it('envoie les champs remplis, sans les vides, et demande les recherches par défaut', async () => {
    apiMock.post.mockResolvedValue({ data: { ok: true, prospectId: 'p1', businessName: 'Cabinet Dupont' } });
    const onAdded = vi.fn();
    const onClose = vi.fn();
    render(<AddProspectSheet open onClose={onClose} onAdded={onAdded} />);

    fireEvent.change(screen.getByLabelText(/Commerce/), { target: { value: '  Cabinet Dupont ' } });
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'info@dupont.be' } });
    fireEvent.click(screen.getByRole('button', { name: /Ajouter/ }));

    await waitFor(() => expect(apiMock.post).toHaveBeenCalled());
    const [url, payload] = apiMock.post.mock.calls[0];
    expect(url).toBe('/prospects');
    expect(payload).toMatchObject({ businessName: 'Cabinet Dupont', email: 'info@dupont.be', research: true });
    expect(payload).not.toHaveProperty('phone');
    expect(onAdded).toHaveBeenCalledWith(expect.objectContaining({ prospectId: 'p1' }), true);
    expect(onClose).toHaveBeenCalled();
  });

  it('refuse sans nom de commerce, sans appeler le serveur', async () => {
    render(<AddProspectSheet open onClose={() => {}} onAdded={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Ajouter/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Le nom du commerce est obligatoire.');
    expect(apiMock.post).not.toHaveBeenCalled();
  });

  it('affiche le refus du serveur', async () => {
    apiMock.post.mockRejectedValue({ response: { data: { error: 'Adresse invalide.' } } });
    render(<AddProspectSheet open onClose={() => {}} onAdded={() => {}} />);
    fireEvent.change(screen.getByLabelText(/Commerce/), { target: { value: 'Cabinet Dupont' } });
    fireEvent.click(screen.getByRole('button', { name: /Ajouter/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Adresse invalide.');
  });
});
