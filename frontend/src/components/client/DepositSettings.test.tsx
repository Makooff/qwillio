import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import DepositSettings from './DepositSettings';
import { useLang } from '../../stores/langStore';

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ default: api }));
const base = { enabled: false, amountCents: 2000, state: 'ready', minCents: 100, maxCents: 50000 };

beforeEach(() => { vi.clearAllMocks(); useLang.setState({ lang: 'fr' }); api.put.mockImplementation(async (_u: string, p: object) => ({ data: { ...base, ...p } })); });
afterEach(cleanup);

describe('DepositSettings', () => {
  it('sans compte Stripe prêt, propose de le connecter et rien à allumer', async () => {
    api.get.mockResolvedValue({ data: { ...base, state: 'not_connected' } });
    api.post.mockRejectedValue({ response: { status: 403 } });
    render(<DepositSettings />);
    const button = await screen.findByRole('button', { name: 'Connecter Stripe' });
    expect(screen.queryByRole('switch')).toBeNull();
    fireEvent.click(button);
    expect(await screen.findByText('Seul le propriétaire du compte peut connecter Stripe.')).toBeInTheDocument();
  });
  it('enregistre le montant en centimes et refuse un montant hors bornes', async () => {
    api.get.mockResolvedValue({ data: base });
    render(<DepositSettings />);
    const field = await screen.findByLabelText('Montant (€)');
    fireEvent.change(field, { target: { value: '0' } });
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    fireEvent.change(field, { target: { value: '12,50' } });
    fireEvent.submit(field.closest('form')!);
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/my-dashboard/deposit', { amountCents: 1250 }));
  });
  it('ne montre rien à un membre sans accès', async () => {
    api.get.mockRejectedValue({ response: { status: 403 } });
    const { container } = render(<DepositSettings />);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
