import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import ClientConversations from './ClientConversations';
import { widgetSnippet } from '../../components/client/ChatChannelsSection';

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

const settings = {
  publicKey: 'qw_abcdefghijklmnop', widgetEnabled: false, allowedDomains: ['cabinet.be'], brandColor: '#7A5FFF',
  smsAutoReplyEnabled: false, smsLine: null, smsReady: true, scriptUrl: 'https://api.test/widget.js',
};
const rows = [
  { id: 'c1', channel: 'web', phone: null, status: 'open', pageUrl: 'https://cabinet.be/tarifs', leadActivityId: 'l1', bookingId: null, messageCount: 4, lastMessageAt: '2026-12-12T10:00:00Z', lastMessage: { role: 'assistant', excerpt: 'C’est noté.' } },
  { id: 'c2', channel: 'sms', phone: '+32475123456', status: 'opted_out', pageUrl: null, leadActivityId: null, bookingId: 'b1', messageCount: 2, lastMessageAt: '2026-12-11T10:00:00Z', lastMessage: null },
];

function mockApi() {
  get.mockImplementation((url: string) => {
    if (url === '/my-dashboard/chat/settings') return Promise.resolve({ data: settings });
    if (url === '/my-dashboard/chat/conversations') return Promise.resolve({ data: { conversations: rows } });
    if (url === '/my-dashboard/chat/conversations/c1') {
      return Promise.resolve({ data: { conversation: { ...rows[0], messages: [
        { id: 'm1', role: 'visitor', content: 'Vous êtes ouverts samedi ?', createdAt: '2026-12-12T09:59:00Z' },
        { id: 'm2', role: 'assistant', content: 'Non, le samedi est fermé.', createdAt: '2026-12-12T10:00:00Z' },
      ] } } });
    }
    return Promise.reject(new Error(url));
  });
}

beforeEach(async () => {
  const { useLang } = await import('../../stores/langStore');
  useLang.setState({ lang: 'fr' });
  mockApi();
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const mount = () => render(<MemoryRouter><ClientConversations /></MemoryRouter>);

describe('ClientConversations', () => {
  it('lists web and SMS threads with their lead, booking and STOP marks', async () => {
    mount();
    expect(await screen.findByText('Visiteur du site')).toBeInTheDocument();
    expect(screen.getByText('+32475123456')).toBeInTheDocument();
    expect(screen.getAllByText('Lead créé').length).toBe(1);
    expect(screen.getAllByText('Rendez-vous pris').length).toBe(1);
    expect(screen.getByText('STOP')).toBeInTheDocument();
  });

  it('opens a thread and links to the lead', async () => {
    mount();
    fireEvent.click(await screen.findByText('Visiteur du site'));
    expect(await screen.findByText('Non, le samedi est fermé.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Lead créé/ })).toHaveAttribute('href', '/dashboard/leads');
  });

  it('filters by channel on the server', async () => {
    mount();
    await screen.findByText('Visiteur du site');
    fireEvent.click(screen.getByRole('tab', { name: 'SMS' }));
    await waitFor(() => expect(get).toHaveBeenCalledWith('/my-dashboard/chat/conversations', { params: { channel: 'sms' } }));
  });

  it('shows the snippet and keeps SMS off without a mobile line', async () => {
    get.mockImplementation((u: string) => u === '/my-dashboard/chat/settings'
      ? Promise.resolve({ data: { ...settings, widgetEnabled: true } })
      : Promise.resolve({ data: { conversations: [] } }));
    mount();
    expect(await screen.findByTestId('chat-snippet')).toHaveTextContent(widgetSnippet(settings));
    expect(screen.getByRole('switch', { name: 'Réponse automatique aux SMS' })).toBeDisabled();
    expect(screen.getByText(/Disponible dès qu’une ligne mobile/)).toBeInTheDocument();
  });

  it('saves the widget toggle and the normalised domains', async () => {
    put.mockResolvedValue({ data: { ...settings, widgetEnabled: true } });
    mount();
    fireEvent.click(await screen.findByRole('switch', { name: 'Chat sur votre site' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith('/my-dashboard/chat/settings', { widgetEnabled: true }));
    expect(await screen.findByText('Enregistré.')).toBeInTheDocument();
  });

  it('page de réservation: interrupteur fermé sans prise de rendez-vous, lien affiché une fois allumée', async () => {
    const url = 'https://qwillio.com/reserver/qw_abcdefghijklmnop';
    get.mockImplementation((u: string) => u === '/my-dashboard/chat/settings'
      ? Promise.resolve({ data: { ...settings, bookingPageEnabled: false, bookingPageUrl: url, bookingReady: false } })
      : Promise.resolve({ data: { conversations: [] } }));
    const first = mount();
    expect(await screen.findByRole('switch', { name: 'Page de réservation en ligne' })).toBeDisabled();
    first.unmount();

    get.mockImplementation((u: string) => u === '/my-dashboard/chat/settings'
      ? Promise.resolve({ data: { ...settings, bookingPageEnabled: false, bookingPageUrl: url, bookingReady: true } })
      : Promise.resolve({ data: { conversations: [] } }));
    put.mockResolvedValue({ data: { ...settings, bookingPageEnabled: true, bookingPageUrl: url, bookingReady: true } });
    mount();
    fireEvent.click(await screen.findByRole('switch', { name: 'Page de réservation en ligne' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith('/my-dashboard/chat/settings', { bookingPageEnabled: true }));
    expect(await screen.findByTestId('booking-page-url')).toHaveTextContent(url);
  });

  it('runs the preview through the engine in the portal language', async () => {
    const { useLang } = await import('../../stores/langStore');
    useLang.setState({ lang: 'nl' });
    post.mockResolvedValue({ data: { reply: 'Op zaterdag zijn we gesloten.' } });
    get.mockImplementation((u: string) => u === '/my-dashboard/chat/settings'
      ? Promise.resolve({ data: { ...settings, widgetEnabled: true } })
      : Promise.resolve({ data: { conversations: [] } }));
    mount();
    const input = await screen.findByPlaceholderText('Stel een vraag zoals een klant');
    fireEvent.change(input, { target: { value: 'Open op zaterdag?' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByText('Op zaterdag zijn we gesloten.')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/my-dashboard/chat/preview', { text: 'Open op zaterdag?', lang: 'nl', reset: true });
  });
});
