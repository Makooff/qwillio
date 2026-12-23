import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const live = vi.hoisted(() => ({ fetchLive: vi.fn(), invalidateLive: vi.fn() }));
vi.mock('../../services/liveData', () => live);
const apiMock = vi.hoisted(() => ({ put: vi.fn() }));
vi.mock('../../services/api', () => ({ default: apiMock }));
/* Le chat lui-même a ses propres tests: ici on vérifie le panneau autour. */
const chatProps = vi.hoisted(() => ({ last: null as any }));
vi.mock('./AssistantChat', () => ({
  default: (props: any) => { chatProps.last = props; return <button onClick={props.onClose}>fermer</button>; },
}));

import ClientAssistantPanel from './ClientAssistantPanel';
import { RECEPTIONIST_CHANGED } from './assistant-events';

beforeEach(() => {
  vi.clearAllMocks();
  live.fetchLive.mockImplementation((url: string) => Promise.resolve(
    url.endsWith('/overview') ? { client: { businessName: 'Salon Marie', planType: 'pro', vapiPhoneNumber: '+32460206690' }, minutes: { used: 12, quota: 3500 } }
      : url.endsWith('/settings') ? { businessName: 'Salon Marie', businessType: 'salon', hours: {}, agentLanguage: 'fr', characterId: 'marie', items: [{ category: 'service', name: 'Coupe', price: '30' }] }
        : { characters: [{ id: 'marie', avatar: '/marie.png' }] }));
  apiMock.put.mockResolvedValue({ data: {} });
});
afterEach(cleanup);

describe('chat global du portail', () => {
  it('ne rend rien fermé, puis remplit l’entête depuis le cache des pages', async () => {
    const { rerender } = render(<ClientAssistantPanel open={false} onClose={() => {}} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    rerender(<ClientAssistantPanel open onClose={() => {}} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(chatProps.last.businessName).toBe('Salon Marie'));
    expect(chatProps.last).toMatchObject({ variant: 'panel', planLabel: 'Pro', phone: '+32460206690', avatarUrl: '/marie.png', quota: { used: 12, total: 3500 } });
  });

  it('se ferme à Échap et par la croix du chat', () => {
    const onClose = vi.fn();
    render(<ClientAssistantPanel open onClose={onClose} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByText('fermer'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('ajoute les lignes de tarif par la seule clé items, et prévient la page ouverte derrière', async () => {
    const heard = vi.fn();
    window.addEventListener(RECEPTIONIST_CHANGED, heard);
    render(<ClientAssistantPanel open onClose={() => {}} />);
    await waitFor(() => expect(chatProps.last.businessName).toBe('Salon Marie'));
    chatProps.last.onItemsExtracted([{ category: 'service', name: 'Couleur', price: '60' }]);
    await waitFor(() => expect(apiMock.put).toHaveBeenCalledWith('/my-dashboard/settings', {
      items: [{ category: 'service', name: 'Coupe', price: '30' }, { category: 'service', name: 'Couleur', price: '60' }],
    }));
    await waitFor(() => expect(heard).toHaveBeenCalled());
    expect(live.invalidateLive).toHaveBeenCalledWith('/my-dashboard/');
    window.removeEventListener(RECEPTIONIST_CHANGED, heard);
  });
});
