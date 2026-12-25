import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import PushSettings from './PushSettings';
import { needsHomeScreen } from '../../../lib/push';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../services/api', () => ({ default: { get, post } }));

const KEY = 'AQID';
const subscription = (key = [1, 2, 3]) => ({
  endpoint: 'https://fcm.googleapis.com/fcm/send/x',
  options: { applicationServerKey: new Uint8Array(key).buffer },
  toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'p', auth: 'a' } }),
  unsubscribe: vi.fn().mockResolvedValue(true),
});
let existing: ReturnType<typeof subscription> | null;
const subscribe = vi.fn();

function browser(permission: string, answer = permission) {
  const reg = { pushManager: { getSubscription: async () => existing, subscribe } };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => reg, register: vi.fn().mockResolvedValue(reg), ready: Promise.resolve(reg) } });
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { permission, requestPermission: vi.fn().mockResolvedValue(answer) });
}

beforeEach(async () => {
  const { useLang } = await import('../../../stores/langStore');
  useLang.setState({ lang: 'fr' });
  existing = null;
  get.mockResolvedValue({ data: { publicKey: KEY } });
  post.mockResolvedValue({ data: { sent: 1 } });
  subscribe.mockResolvedValue(subscription());
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks(); });

describe('PushSettings', () => {
  it('abonne cet appareil, puis envoie un essai', async () => {
    browser('default', 'granted');
    render(<PushSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Activer' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Essayer' }));
    expect(post).toHaveBeenCalledWith('/my-dashboard/push/subscribe', expect.objectContaining({ endpoint: expect.any(String), lang: 'fr' }));
    expect(await screen.findByText(/Envoyée/)).toBeInTheDocument();
  });

  it('refait un abonnement signé par une ancienne clé', async () => {
    browser('granted');
    existing = subscription([9, 9, 9]);
    render(<PushSettings />);
    await screen.findByRole('button', { name: 'Désactiver' });
    expect(existing.unsubscribe).toHaveBeenCalled();
    expect(subscribe).toHaveBeenCalled();
  });

  it('dit quoi faire quand le navigateur bloque', async () => {
    browser('denied');
    render(<PushSettings />);
    expect(await screen.findByText(/bloque les notifications/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sur iPhone, demande d’abord l’écran d’accueil', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    expect(needsHomeScreen()).toBe(true);
    render(<PushSettings />);
    expect(await screen.findByText(/Sur l’écran d’accueil/)).toBeInTheDocument();
  });
});
