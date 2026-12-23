import { describe, it, expect, vi, beforeEach } from 'vitest';

/* La double authentification: le mot de passe seul ne doit JAMAIS ouvrir de
   session quand le serveur demande un code. */
const post = vi.fn();
vi.mock('../services/api', () => ({
  default: { post: (...a: unknown[]) => post(...a), get: vi.fn() },
}));
vi.mock('./langStore', () => ({
  useLang: { getState: () => ({ lang: 'fr' }) },
}));

const { useAuthStore } = await import('./authStore');

describe('authStore et double authentification', () => {
  beforeEach(() => {
    post.mockReset();
    localStorage.clear();
    useAuthStore.setState({ user: null, token: null });
  });

  it('login rend le jeton d’étape sans stocker de session', async () => {
    post.mockResolvedValue({ data: { mfaRequired: true, mfaToken: 'step-token' } });
    const outcome = await useAuthStore.getState().login('a@b.c', 'motdepasse');
    expect(outcome).toEqual({ mfaRequired: true, mfaToken: 'step-token' });
    expect(localStorage.getItem('token')).toBeNull();
    expect(useAuthStore.getState().token).toBeNull();
  });

  it('login sans double authentification ouvre la session', async () => {
    post.mockResolvedValue({ data: { token: 'session', user: { id: 'u' } } });
    const outcome = await useAuthStore.getState().login('a@b.c', 'motdepasse');
    expect(outcome).toEqual({ mfaRequired: false });
    expect(localStorage.getItem('token')).toBe('session');
  });

  it('completeMfa envoie le jeton d’étape et le code, puis stocke la session', async () => {
    post.mockResolvedValue({ data: { token: 'session', user: { id: 'u' }, recoveryCodesLeft: 3 } });
    const res = await useAuthStore.getState().completeMfa('step-token', '123456');
    expect(post).toHaveBeenCalledWith('/auth/login/mfa', { mfaToken: 'step-token', code: '123456' });
    expect(res.recoveryCodesLeft).toBe(3);
    expect(useAuthStore.getState().token).toBe('session');
  });
});
