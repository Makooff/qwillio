import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Cinq échecs ferment la connexion quinze minutes; un succès remet à zéro;
 * le refus ne dit jamais si le compte existe ni s'il est verrouillé.
 */
const { userFindUnique, userUpdate, clientFindUnique, memberFindFirst, compare } = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  clientFindUnique: vi.fn(),
  memberFindFirst: vi.fn(),
  compare: vi.fn(),
}));

vi.mock('../../config/database', () => ({
  prisma: {
    user: { findUnique: userFindUnique, update: userUpdate },
    client: { findUnique: clientFindUnique },
    clientMember: { findFirst: memberFindFirst },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  },
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../services/email.service', () => ({ emailService: {} }));
vi.mock('google-auth-library', () => ({ OAuth2Client: class {} }));
vi.mock('bcryptjs', () => ({ default: { hash: vi.fn().mockResolvedValue('h'), compare } }));

import { authController } from '../auth.controller';
import { GENERIC_LOGIN_ERROR, MAX_FAILED_LOGINS } from '../../services/login-lockout';
import { registerSchema, resetPasswordSchema, loginSchema } from '../../utils/validators';

function mockRes() {
  const res: any = {};
  res.statusCode = 200;
  res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
  res.json = vi.fn((b: any) => { res.body = b; return res; });
  return res;
}

const USER = {
  id: 'u1', email: 'a@x.com', name: 'A', role: 'client', passwordHash: 'hash',
  emailConfirmed: true, onboardingCompleted: true, tokenVersion: 0,
  failedLoginCount: 0, lockedUntil: null as Date | null, mfaEnabled: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  clientFindUnique.mockResolvedValue({ id: 'c1' });
  memberFindFirst.mockResolvedValue(null);
});

describe('compte Google sans mot de passe', () => {
  it('ne se distingue pas d’une adresse inconnue', async () => {
    userFindUnique.mockResolvedValue({ ...USER, passwordHash: null });
    compare.mockResolvedValue(false);
    const res = mockRes();
    await authController.login({ body: { email: 'a@x.com', password: 'x' }, headers: {} } as any, res);
    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe(GENERIC_LOGIN_ERROR);
    expect(compare).toHaveBeenCalled();
  });
});

describe('verrouillage', () => {
  it("compte un échec et rend le message générique", async () => {
    userFindUnique.mockResolvedValue({ ...USER });
    compare.mockResolvedValue(false);
    userUpdate.mockResolvedValue({ failedLoginCount: 1 });
    const res = mockRes();
    await authController.login({ body: { email: 'a@x.com', password: 'wrong' }, headers: {} } as any, res);
    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe(GENERIC_LOGIN_ERROR);
    expect(userUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { failedLoginCount: { increment: 1 } } }));
  });

  it(`verrouille au ${MAX_FAILED_LOGINS}e échec`, async () => {
    userFindUnique.mockResolvedValue({ ...USER, failedLoginCount: 4 });
    compare.mockResolvedValue(false);
    userUpdate.mockResolvedValueOnce({ failedLoginCount: 5 }).mockResolvedValue({});
    await authController.login({ body: { email: 'a@x.com', password: 'wrong' }, headers: {} } as any, mockRes());
    const lockCall = userUpdate.mock.calls.find((c) => c[0].data.lockedUntil);
    expect(lockCall).toBeTruthy();
    const until = lockCall![0].data.lockedUntil as Date;
    expect(until.getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
    expect(until.getTime() - Date.now()).toBeLessThanOrEqual(15 * 60_000);
  });

  it("refuse un compte verrouillé SANS comparer le mot de passe, avec le même message", async () => {
    userFindUnique.mockResolvedValue({ ...USER, lockedUntil: new Date(Date.now() + 60_000) });
    compare.mockResolvedValue(true);
    const res = mockRes();
    await authController.login({ body: { email: 'a@x.com', password: 'right' }, headers: {} } as any, res);
    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe(GENERIC_LOGIN_ERROR);
    expect(compare).not.toHaveBeenCalled();
  });

  it("rouvre après le délai, et un succès remet le compteur à zéro", async () => {
    userFindUnique.mockResolvedValue({ ...USER, failedLoginCount: 3, lockedUntil: new Date(Date.now() - 1000) });
    compare.mockResolvedValue(true);
    userUpdate.mockResolvedValue({});
    const res = mockRes();
    await authController.login({ body: { email: 'a@x.com', password: 'right' }, headers: {} } as any, res);
    expect(res.body.token).toBeTruthy();
    expect(userUpdate).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { failedLoginCount: 0, lockedUntil: null } });
  });

  it("un compte inconnu reçoit exactement le même refus", async () => {
    userFindUnique.mockResolvedValue(null);
    compare.mockResolvedValue(false);
    const res = mockRes();
    await authController.login({ body: { email: 'nobody@x.com', password: 'whatever' }, headers: {} } as any, res);
    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe(GENERIC_LOGIN_ERROR);
  });
});

describe('politique de mot de passe', () => {
  it('exige 10 caractères pour un mot de passe neuf', () => {
    expect(registerSchema.safeParse({ email: 'a@x.com', password: '123456789', name: 'Ab' }).success).toBe(false);
    expect(registerSchema.safeParse({ email: 'a@x.com', password: '1234567890', name: 'Ab' }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ token: 'x'.repeat(20), password: '12345678' }).success).toBe(false);
  });

  it('la connexion accepte encore les anciens mots de passe courts', () => {
    expect(loginSchema.safeParse({ email: 'a@x.com', password: '123456' }).success).toBe(true);
  });
});

describe('connexion en deux étapes', () => {
  it("le mot de passe seul rend un jeton d'étape, pas de session, et ne remet pas le compteur à zéro", async () => {
    userFindUnique.mockResolvedValue({ ...USER, mfaEnabled: true, failedLoginCount: 2 });
    compare.mockResolvedValue(true);
    const res = mockRes();
    await authController.login({ body: { email: 'a@x.com', password: 'right' }, headers: {} } as any, res);
    expect(res.body.mfaRequired).toBe(true);
    expect(res.body.mfaToken).toBeTruthy();
    expect(res.body.token).toBeUndefined();
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it("l'étape 2 ouvre la session avec un code juste, et compte l'échec sinon", async () => {
    const { encryptSecret, generateSecret, totp, base32Decode } = await import('../../services/mfa.service');
    const { signMfaToken } = await import('../../utils/auth-tokens');
    const secret = generateSecret();
    const mfaUser = { ...USER, mfaEnabled: true, mfaSecret: encryptSecret(secret), mfaRecoveryCodes: [], mfaLastUsedStep: null };
    userFindUnique.mockResolvedValue(mfaUser);
    userUpdate.mockResolvedValue({ failedLoginCount: 1 });

    const bad = mockRes();
    await authController.loginMfa({ body: { mfaToken: signMfaToken(mfaUser), code: 'ABCDE-FGHJK' } } as any, bad);
    expect(bad.statusCode).toBe(401);
    expect(userUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { failedLoginCount: { increment: 1 } } }));

    const ok = mockRes();
    await authController.loginMfa({ body: { mfaToken: signMfaToken(mfaUser), code: totp(base32Decode(secret)) } } as any, ok);
    expect(ok.body.token).toBeTruthy();
    expect(ok.body.user.clientId).toBe('c1');
  });

  it("refuse un jeton d'étape émis avant une révocation", async () => {
    const { signMfaToken } = await import('../../utils/auth-tokens');
    userFindUnique.mockResolvedValue({ ...USER, mfaEnabled: true, tokenVersion: 1 });
    const res = mockRes();
    await authController.loginMfa({ body: { mfaToken: signMfaToken({ id: 'u1', tokenVersion: 0 }), code: '123456' } } as any, res);
    expect(res.statusCode).toBe(401);
    expect(res.body.reason).toBe('mfa_token_invalid');
  });
});
