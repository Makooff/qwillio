import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import PasswordChange from './PasswordChange';
import AlertSettings from './AlertSettings';

const { put, fetchLive, invalidateLive } = vi.hoisted(() => ({ put: vi.fn(), fetchLive: vi.fn(), invalidateLive: vi.fn() }));
vi.mock('../../../services/api', () => ({ default: { put } }));
vi.mock('../../../services/liveData', () => ({ fetchLive, invalidateLive }));

beforeEach(async () => {
  const { useLang } = await import('../../../stores/langStore');
  useLang.setState({ lang: 'fr' });
  put.mockResolvedValue({ data: { success: true } });
  fetchLive.mockResolvedValue({ leadAlert: 'all', notificationChannel: 'sms', whatsappAvailable: false });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('PasswordChange, sur la page Sécurité', () => {
  it('refuses a mismatch and sends a matching change', async () => {
    render(<PasswordChange />);
    fireEvent.change(screen.getByLabelText('Mot de passe actuel'), { target: { value: 'ancien-mdp' } });
    fireEvent.change(screen.getByLabelText('Nouveau'), { target: { value: 'nouveau-mdp-123' } });
    fireEvent.change(screen.getByLabelText('Confirmer'), { target: { value: 'autre' } });
    fireEvent.click(screen.getByRole('button', { name: 'Changer le mot de passe' }));
    expect(put).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Confirmer'), { target: { value: 'nouveau-mdp-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Changer le mot de passe' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith('/my-dashboard/password', { currentPassword: 'ancien-mdp', newPassword: 'nouveau-mdp-123' }));
  });
});

describe('AlertSettings, sur la page Notifications', () => {
  it('reads the business alert level and saves a change', async () => {
    render(<AlertSettings canManage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tous les contacts' })).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByRole('button', { name: 'WhatsApp' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Urgents seulement' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith('/my-dashboard/settings', { leadAlert: 'urgent' }));
  });

  it('is read-only for a plain member', async () => {
    render(<AlertSettings canManage={false} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'SMS' })).toBeDisabled());
  });
});
