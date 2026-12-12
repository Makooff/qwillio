import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { useLang } from '../../stores/langStore';
import NotificationBell, { inboxTitle } from './NotificationBell';
import { portalI18n } from '../../locales/portal';

const get = vi.fn();
const post = vi.fn();
vi.mock('../../services/api', () => ({
  default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) },
}));

beforeEach(() => {
  useLang.setState({ lang: 'fr' });
  get.mockReset();
  post.mockReset().mockResolvedValue({ data: {} });
});
afterEach(cleanup);

const item = (over: Record<string, unknown> = {}) => ({
  id: 'n1', type: 'lead', data: { caller: 'Jean Dupont' }, link: '/dashboard/leads',
  readAt: null, createdAt: '2026-12-10T09:00:00Z', ...over,
});

describe('NotificationBell', () => {
  it('shows the unread count from the server and clears it on mark-all-read', async () => {
    get.mockResolvedValue({ data: { items: [item()], unread: 3 } });
    await act(async () => { render(<MemoryRouter><NotificationBell /></MemoryRouter>); });
    expect(screen.getByTestId('bell-count')).toHaveTextContent('3');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /ouvrir les notifications/i })); });
    expect(screen.getByText('Nouveau lead: Jean Dupont')).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /tout marquer comme lu/i })); });
    expect(post).toHaveBeenCalledWith('/my-dashboard/inbox/read-all');
    expect(screen.queryByTestId('bell-count')).toBeNull();
  });

  it('renders every event type in the three languages without leaking a key', () => {
    const types: [string, Record<string, unknown>][] = [
      ['lead', { caller: 'A' }], ['booking', { caller: 'A' }], ['callbackPromise', { name: 'A' }],
      ['cancellation', { customerName: 'A', date: '2026-12-20', time: '10:00' }],
      ['quota80', { used: 400, quota: 500 }], ['quota100', { used: 500, quota: 500 }],
      ['weeklySummary', { calls: 4, leads: 2, bookings: 1 }],
    ];
    for (const lang of ['fr', 'nl', 'en'] as const) {
      const i18n = portalI18n(lang);
      for (const [type, data] of types) {
        const s = inboxTitle(item({ type, data }) as any, i18n.t, i18n.date);
        expect(s).not.toMatch(/inbox\.|\{/);
      }
    }
  });
});
