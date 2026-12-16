import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const apiMock = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../services/api', () => ({ default: apiMock }));

import OutreachThread, { statusPill } from './OutreachThread';

const now = new Date().toISOString();
const sent = {
  id: 'm1', prospectId: 'p1', channel: 'email', direction: 'out', toAddress: 'info@plomberie.be',
  fromAddress: 'hello@qwillio.com', subject: 'Appel manqué à 9 h', templateId: 'appel_manque', status: 'opened',
  excerpt: 'Bonjour', error: null, deliveredAt: now, openedAt: now, createdAt: now,
  prospect: { id: 'p1', businessName: 'Plomberie Dubois', city: 'Liège' },
};
const reply = {
  ...sent, id: 'm2', direction: 'in', status: 'received', fromAddress: 'info@plomberie.be', toAddress: 'hello@qwillio.com',
  subject: 'Re: Appel manqué', excerpt: '<b>Oui</b>, rappelez-moi.', openedAt: null,
};

beforeEach(() => { vi.clearAllMocks(); });
afterEach(cleanup);

describe('OutreachThread', () => {
  it('lit le fil d\'un lead et montre le statut Resend', async () => {
    apiMock.get.mockResolvedValue({ data: [sent] });
    render(<OutreachThread prospectId="p1" />);
    expect(await screen.findByText('Ouvert')).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledWith('/prospects/outreach/messages', { params: { limit: 50, prospectId: 'p1' } });
  });

  it('affiche une réponse comme du TEXTE, jamais en HTML', async () => {
    apiMock.get.mockResolvedValue({ data: [reply] });
    const { container } = render(<OutreachThread showProspect />);
    fireEvent.click(await screen.findByText('Plomberie Dubois'));
    expect(screen.getByText('<b>Oui</b>, rappelez-moi.')).toBeInTheDocument();
    expect(container.querySelector('b')).toBeNull();
  });

  it('dit qu\'il n\'y a rien plutôt que de rester vide', async () => {
    apiMock.get.mockResolvedValue({ data: [] });
    render(<OutreachThread direction="in" />);
    expect(await screen.findByText('Aucune réponse reçue pour le moment.')).toBeInTheDocument();
  });

  it('dit quand le chargement échoue', async () => {
    apiMock.get.mockRejectedValue(new Error('500'));
    render(<OutreachThread />);
    await waitFor(() => expect(screen.getByText("Les échanges n'ont pas pu être chargés.")).toBeInTheDocument());
  });
});

it('statusPill nomme un rejet et une réponse', () => {
  expect(statusPill({ direction: 'out', status: 'bounced', channel: 'email' }).label).toBe('Rejeté');
  expect(statusPill({ direction: 'in', status: 'received', channel: 'email' }).label).toBe('Réponse');
});
