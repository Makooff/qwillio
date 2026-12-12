import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const apiMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ default: apiMock }));

import CopilotPanel from './CopilotPanel';

const draft = (status: 'draft' | 'sent') => ({
  kind: 'outreach', channel: 'email', templateId: 'libre', prospectId: 'p1', businessName: 'Cabinet Dupont',
  to: 'info@dupont.be', vars: { objet: 'Vos appels', message: 'Bonjour,' }, subject: 'Vos appels',
  excerpt: 'Bonjour, ...', from: 'Mathieu de Qwillio <hello@qwillio.com>', recipientProblem: null, consentRequired: false, status,
});

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  apiMock.get.mockResolvedValue({ data: { templates: [], senders: [], sms: { ok: true } } });
});
afterEach(cleanup);

describe('Agent admin', () => {
  it('envoie la demande avec l’historique et l’expéditeur, puis affiche ce qui est parti', async () => {
    apiMock.post.mockResolvedValue({ data: { reply: 'Envoyé au Cabinet Dupont.', drafts: [draft('sent')], activity: [{ tool: 'send_message', label: 'Mail envoyé à Cabinet Dupont', ok: true }] } });
    render(<CopilotPanel open onClose={() => {}} />);

    fireEvent.change(screen.getByLabelText('Votre demande'), { target: { value: 'Envoie un mail de présentation au cabinet Dupont' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la demande' }));

    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith('/admin/copilot', expect.objectContaining({
      messages: [{ role: 'user', content: 'Envoie un mail de présentation au cabinet Dupont' }],
      sender: expect.objectContaining({ prenom: expect.any(String) }),
    })));
    expect(await screen.findByText('Envoyé au Cabinet Dupont.')).toBeInTheDocument();
    expect(screen.getByText('Mail envoyé à Cabinet Dupont')).toBeInTheDocument();
    // Un mail parti ne se renvoie pas depuis la carte.
    expect(screen.queryByRole('button', { name: 'Relire et envoyer' })).toBeNull();
  });

  it('un brouillon s’ouvre dans la fiche d’envoi habituelle', async () => {
    apiMock.post.mockResolvedValue({ data: { reply: 'Prêt. J’envoie ?', drafts: [draft('draft')], activity: [] } });
    render(<CopilotPanel open onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Qui j’appelle aujourd’hui ?' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Relire et envoyer' }));
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/prospects/outreach/templates'));
  });

  it('dit la panne au lieu de rester muet', async () => {
    apiMock.post.mockRejectedValue(new Error('502'));
    render(<CopilotPanel open onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Où en est le pipeline ?' }));
    expect(await screen.findByText(/ne répond pas/)).toBeInTheDocument();
  });
});
