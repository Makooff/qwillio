import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';

vi.mock('../../services/api', () => ({ default: {}, apiBaseUrl: 'https://api.test/api' }));
import ChatPage from './ChatPage';

const fetchMock = vi.fn();
const json = (status: number, body: unknown) => Promise.resolve({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', fetchMock);
  Element.prototype.scrollTo = () => {};
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); fetchMock.mockReset(); });

const mount = () => render(
  <MemoryRouter initialEntries={['/chat/qw_abcdefghijklmnop?lang=fr']}>
    <Routes><Route path="/chat/:key" element={<ChatPage />} /></Routes>
  </MemoryRouter>,
);

describe('ChatPage, the no-code chat link', () => {
  it('greets, sends through the widget routes without any auth header, and keeps the conversation', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/config?lang=fr')) return json(200, { enabled: true, color: '#112233', businessName: 'Cabinet Lenoir', agentName: 'Marc', greeting: null });
      if (url.endsWith('/messages')) {
        expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
        return json(200, { conversationId: '11111111-1111-1111-1111-111111111111', reply: 'Nous sommes ouverts jusqu’à 18 h.' });
      }
      return json(404, {});
    });
    mount();
    expect(await screen.findByText('Bonjour, comment puis-je vous aider ?')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cabinet Lenoir' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Votre message'), { target: { value: 'Vous fermez à quelle heure ?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(await screen.findByText('Nous sommes ouverts jusqu’à 18 h.')).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.test/api/chat-widget/qw_abcdefghijklmnop/config?lang=fr');
    expect(localStorage.getItem('qwc_c_qw_abcdefghijklmnop')).toBe('11111111-1111-1111-1111-111111111111');
  });

  it('says the chat is unavailable when the owner has not turned it on', async () => {
    fetchMock.mockImplementation(() => json(403, { error: 'widget_unavailable' }));
    mount();
    expect(await screen.findByText('Ce chat n\'est pas disponible pour le moment.')).toBeInTheDocument();
  });

  it('says so when a message fails, and stops at a full conversation', async () => {
    let n = 0;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes('/config')) return json(200, { enabled: true, color: '#7A5FFF', businessName: 'X', agentName: null, greeting: 'Salut' });
      n += 1;
      return n === 1 ? json(500, { error: 'chat_failed' }) : json(429, { error: 'conversation_full' });
    });
    mount();
    await screen.findByText('Salut');
    const input = screen.getByLabelText('Votre message');
    fireEvent.change(input, { target: { value: 'a' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(await screen.findByText('Le message n\'est pas parti. Réessayez dans un instant.')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'b' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    await waitFor(() => expect(screen.getByText('Cette conversation est terminée. Appelez-nous pour la suite.')).toBeInTheDocument());
    expect(input).toBeDisabled();
  });
});
