import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * S'inscrire avec l'adresse d'autrui crée un compte non confirmé, avec un mot
 * de passe que l'attaquant connaît. Quand le titulaire arrive par Google, ce
 * mot de passe ne doit plus rien ouvrir.
 */
const { findFirst, findUnique, update, create, payload } = vi.hoisted(() => ({
  findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn(), create: vi.fn(),
  payload: { value: {} as Record<string, unknown> },
}));
vi.mock('../../config/database', () => ({
  prisma: {
    user: { findFirst, findUnique, update, create },
    client: { findUnique: vi.fn().mockResolvedValue(null) },
    clientMember: { findFirst: vi.fn().mockResolvedValue(null) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  },
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../services/email.service', () => ({ emailService: {} }));
vi.mock('google-auth-library', () => ({
  OAuth2Client: class { async verifyIdToken() { return { getPayload: () => payload.value }; } },
}));
import { authController } from '../auth.controller';

const run = async () => {
  const res: any = { statusCode: 200 };
  res.status = (c: number) => { res.statusCode = c; return res; };
  res.json = (b: any) => { res.body = b; return res; };
  await authController.googleAuth({ body: { credential: 'jeton' }, headers: {} } as any, res);
  return res;
};
const USER = {
  id: 'u1', email: 'a@x.com', name: 'A', role: 'client', passwordHash: 'hash-attaquant', googleId: null,
  emailConfirmed: false, onboardingCompleted: false, tokenVersion: 0, failedLoginCount: 0, lockedUntil: null, mfaEnabled: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  payload.value = { sub: 'g1', email: 'a@x.com', email_verified: true };
  update.mockImplementation(async ({ data }: any) => ({ ...USER, ...data, tokenVersion: 1 }));
});

describe('connexion Google sur un compte existant', () => {
  it('non confirmé: mot de passe, second facteur et sessions tombent', async () => {
    findFirst.mockResolvedValue({ ...USER });
    const res = await run();
    expect(res.statusCode).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(update.mock.calls[0][0].data).toMatchObject({
      googleId: 'g1', emailConfirmed: true, passwordHash: null, mfaEnabled: false, tokenVersion: { increment: 1 },
    });
  });

  it('confirmé: on rattache Google sans toucher au mot de passe', async () => {
    findFirst.mockResolvedValue({ ...USER, emailConfirmed: true, mfaEnabled: false });
    await run();
    expect(update.mock.calls[0][0].data).toEqual({ googleId: 'g1' });
  });

  it('adresse que Google dit non vérifiée: refus, aucune écriture', async () => {
    payload.value.email_verified = false;
    const res = await run();
    expect(res.statusCode).toBe(401);
    expect(update).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
});
