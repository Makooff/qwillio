import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ChatChannelsSection from './ChatChannelsSection';

const get = vi.fn();
const put = vi.fn();
const post = vi.fn();
vi.mock('../../services/api', () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    put: (...a: unknown[]) => put(...a),
    post: (...a: unknown[]) => post(...a),
  },
}));

const base = {
  publicKey: 'qw_abcdefghijklmnop', widgetEnabled: false, allowedDomains: [] as string[], brandColor: '#7A5FFF',
  smsAutoReplyEnabled: false, smsLine: null, smsReady: true, scriptUrl: 'https://api.test/widget.js',
  chatLinkUrl: 'https://qwillio.com/chat/qw_abcdefghijklmnop', suggestedDomain: 'cabinet-lenoir.be',
};

beforeEach(async () => {
  get.mockReset();
  const { useLang } = await import('../../stores/langStore');
  useLang.setState({ lang: 'fr' });
  get.mockResolvedValue({ data: base });
  put.mockImplementation(async (_u: string, patch: object) => ({ data: { ...base, ...patch, suggestedDomain: null } }));
  post.mockResolvedValue({ data: { sent: true } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('ChatChannelsSection, the simple setup', () => {
  it('pre-fills the suggested domain and saves it with the switch, then shows the no-code link', async () => {
    render(<ChatChannelsSection />);
    /* Éteint: rien sous l'interrupteur, ni lien, ni domaines, ni aperçu. */
    const sw = await screen.findByRole('switch', { name: 'Chat sur votre site' });
    expect(screen.queryByDisplayValue('cabinet-lenoir.be')).toBeNull();
    expect(screen.queryByTestId('chat-link-url')).toBeNull();
    expect(screen.queryByTestId('chatbot-view')).toBeNull();
    fireEvent.click(sw);
    await waitFor(() => expect(put).toHaveBeenCalledWith('/my-dashboard/chat/settings', { widgetEnabled: true, allowedDomains: ['cabinet-lenoir.be'] }));
    expect(await screen.findByTestId('chat-link-url')).toHaveTextContent('https://qwillio.com/chat/qw_abcdefghijklmnop');
    expect(screen.getByRole('link', { name: 'Ouvrir' })).toHaveAttribute('href', base.chatLinkUrl);
    expect(screen.getByDisplayValue('cabinet-lenoir.be')).toBeInTheDocument();
    expect(screen.getByTestId('chatbot-view')).toBeInTheDocument();
  });

  it('shows the steps for the picked platform', async () => {
    get.mockResolvedValue({ data: { ...base, widgetEnabled: true } });
    render(<ChatChannelsSection />);
    fireEvent.click(await screen.findByRole('button', { name: 'Wix' }));
    expect(screen.getByTestId('chat-guide-steps')).toHaveTextContent('Code personnalisé');
    fireEvent.click(screen.getByRole('button', { name: 'WordPress' }));
    expect(screen.getByTestId('chat-guide-steps')).toHaveTextContent('WPCode');
  });

  it('sends the instructions to the webmaster and says when the address is refused', async () => {
    get.mockResolvedValue({ data: { ...base, widgetEnabled: true } });
    render(<ChatChannelsSection />);
    const field = await screen.findByLabelText('Envoyer à la personne qui gère mon site');
    fireEvent.change(field, { target: { value: 'web@agence.be' } });
    fireEvent.submit(field.closest('form')!);
    await waitFor(() => expect(post).toHaveBeenCalledWith('/my-dashboard/chat/send-instructions', { email: 'web@agence.be', lang: 'fr' }));
    expect(await screen.findByText('Envoyé à web@agence.be.')).toBeInTheDocument();
    post.mockRejectedValueOnce({ response: { status: 400, data: { error: 'bad_email' } } });
    fireEvent.change(field, { target: { value: 'x@y' } });
    fireEvent.submit(field.closest('form')!);
    expect(await screen.findByText('Cette adresse n’est pas valide.')).toBeInTheDocument();
  });

  it('opens WhatsApp only once the number is registered', async () => {
    get.mockResolvedValue({ data: { ...base, smsLine: '+32460000001', whatsappReady: false } });
    render(<ChatChannelsSection />);
    expect(await screen.findByRole('switch', { name: 'Réponse sur WhatsApp' })).toBeDisabled();
    cleanup();
    get.mockResolvedValue({ data: { ...base, smsLine: '+32460000001', whatsappReady: true } });
    render(<ChatChannelsSection />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Réponse sur WhatsApp' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith('/my-dashboard/chat/settings', { whatsappAutoReplyEnabled: true }));
  });
});
