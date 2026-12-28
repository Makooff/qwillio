import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Le jeton est remis dès l'inscription, AVANT la confirmation de l'adresse.
 * S'inscrire avec l'adresse d'un client créé par l'admin donnait donc accès à
 * son portail: appels, contacts, agenda.
 */
const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  client: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  clientMember: { findFirst: vi.fn() },
}));
vi.mock('../../config/database', () => ({ prisma: db }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
import { clientMiddleware, requireAdmin } from '../auth.middleware';
import { env } from '../../config/env';

const run = async (mw: any, req: any) => {
  const res: any = { statusCode: 200 };
  res.status = (c: number) => { res.statusCode = c; return res; };
  res.json = (b: any) => { res.body = b; return res; };
  const next = vi.fn();
  await mw(req, res, next);
  return { res, next };
};

beforeEach(() => {
  vi.resetAllMocks();
  db.client.findUnique.mockResolvedValue(null);
  db.clientMember.findFirst.mockResolvedValue(null);
  db.client.findFirst.mockResolvedValue({ id: 'c1' });
  db.client.update.mockResolvedValue({ id: 'c1' });
  db.client.updateMany.mockResolvedValue({ count: 1 });
});

describe('rattachement par adresse', () => {
  it("refuse une adresse NON confirmée, sans même chercher le client", async () => {
    db.user.findUnique.mockResolvedValue({ email: 'victime@x.com', emailConfirmed: false });
    const { next } = await run(clientMiddleware, { userId: 'u1', userRole: 'client' });
    expect(next).not.toHaveBeenCalled();
    expect(db.client.findFirst).not.toHaveBeenCalled();
    expect(db.client.update).not.toHaveBeenCalled();
  });

  it('rattache une adresse confirmée', async () => {
    db.user.findUnique.mockResolvedValue({ email: 'vrai@x.com', emailConfirmed: true });
    const { next } = await run(clientMiddleware, { userId: 'u1', userRole: 'client' });
    expect(next).toHaveBeenCalled();
  });
});

it("l'adresse admin non confirmée n'ouvre pas l'admin", async () => {
  db.user.findUnique.mockResolvedValue({ email: env.ADMIN_EMAIL, emailConfirmed: false });
  const { next } = await run(requireAdmin, { userId: 'u1', userRole: 'client', headers: {} });
  expect(next).not.toHaveBeenCalled();
});
