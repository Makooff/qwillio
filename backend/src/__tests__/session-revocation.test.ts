import { describe, it, expect, vi, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';

/**
 * Une session se révoque. Avant, la déconnexion ne faisait rien côté serveur,
 * et le jeton de rafraîchissement (sept jours, même secret) passait le
 * contrôle d'accès comme un jeton d'accès.
 */
const { userFindUnique, userUpdate } = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
}));

vi.mock('../config/database', () => ({
  prisma: { user: { findUnique: userFindUnique, update: userUpdate } },
}));
vi.mock('../config/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { env } from '../config/env';
import { authMiddleware } from '../middleware/auth.middleware';
import { signAccessToken, signRefreshToken, signMfaToken, decodeRefreshToken } from '../utils/auth-tokens';
import { bumpTokenVersion, clearTokenVersionCache } from '../services/session-version';

function run(token: string) {
  const req: any = { headers: { authorization: `Bearer ${token}` } };
  const res: any = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  const next = vi.fn();
  return authMiddleware(req, res, next).then(() => ({ req, res, next }));
}

beforeEach(() => {
  vi.clearAllMocks();
  clearTokenVersionCache();
});

describe('version de session', () => {
  it('laisse passer un jeton de la version courante', async () => {
    userFindUnique.mockResolvedValue({ tokenVersion: 2 });
    const { next, req } = await run(signAccessToken({ id: 'u1', role: 'client', tokenVersion: 2 }));
    expect(next).toHaveBeenCalled();
    expect(req.userId).toBe('u1');
  });

  it('refuse un jeton signé avant un incrément', async () => {
    userFindUnique.mockResolvedValue({ tokenVersion: 3 });
    const { next, res } = await run(signAccessToken({ id: 'u1', role: 'client', tokenVersion: 2 }));
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it("garde valides les jetons d'avant la règle (sans `tv`) tant que rien n'a été révoqué", async () => {
    userFindUnique.mockResolvedValue({ tokenVersion: 0 });
    const legacy = jwt.sign({ id: 'u1', role: 'client' }, env.JWT_SECRET, { expiresIn: '1h' });
    const { next } = await run(legacy);
    expect(next).toHaveBeenCalled();
  });

  it("refuse un compte supprimé", async () => {
    userFindUnique.mockResolvedValue(null);
    const { next, res } = await run(signAccessToken({ id: 'u1', role: 'client' }));
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it("répond 503, pas 401, quand la base ne répond pas: le jeton n'est pas en cause", async () => {
    userFindUnique.mockRejectedValue(new Error('db down'));
    const { res } = await run(signAccessToken({ id: 'u1', role: 'client' }));
    expect(res.status).toHaveBeenCalledWith(503);
  });

  it("l'incrément sur cette instance prend effet tout de suite, malgré le cache", async () => {
    userFindUnique.mockResolvedValue({ tokenVersion: 0 });
    const token = signAccessToken({ id: 'u1', role: 'client', tokenVersion: 0 });
    expect((await run(token)).next).toHaveBeenCalled();
    userUpdate.mockResolvedValue({ tokenVersion: 1 });
    userFindUnique.mockResolvedValue({ tokenVersion: 1 });
    await bumpTokenVersion('u1');
    expect((await run(token)).next).not.toHaveBeenCalled();
  });
});

describe('les autres familles de jetons', () => {
  it("un jeton d'étape 2FA n'ouvre aucune route", async () => {
    userFindUnique.mockResolvedValue({ tokenVersion: 0 });
    const { next } = await run(signMfaToken({ id: 'u1' }));
    expect(next).not.toHaveBeenCalled();
  });

  it("un jeton de rafraîchissement n'ouvre aucune route, même avec le secret de repli", async () => {
    userFindUnique.mockResolvedValue({ tokenVersion: 0 });
    const { next } = await run(signRefreshToken({ id: 'u1' }));
    expect(next).not.toHaveBeenCalled();
  });

  it("un ancien jeton de rafraîchissement (sans rôle) n'ouvre aucune route", async () => {
    userFindUnique.mockResolvedValue({ tokenVersion: 0 });
    const old = jwt.sign({ id: 'u1' }, env.JWT_SECRET, { expiresIn: '7d' });
    const { next } = await run(old);
    expect(next).not.toHaveBeenCalled();
  });

  it('le jeton de rafraîchissement se relit avec sa version', () => {
    const decoded = decodeRefreshToken(signRefreshToken({ id: 'u1', tokenVersion: 4 }));
    expect(decoded).toEqual({ id: 'u1', tv: 4 });
    expect(decodeRefreshToken(signAccessToken({ id: 'u1', role: 'client' }))).toBeNull();
  });
});
