import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Qui peut quoi dans une équipe. Le propriétaire gère tout sauf lui-même;
 * l'administrateur gère les membres et la facturation; le membre utilise le
 * portail, sans facturation ni suppression du compte.
 */
const db = vi.hoisted(() => ({
  clientFindUnique: vi.fn(),
  userFindUnique: vi.fn(),
  userCreate: vi.fn(),
  userUpdate: vi.fn(),
  memberFindFirst: vi.fn(),
  memberCreate: vi.fn(),
  memberDeleteMany: vi.fn(),
  memberUpdateMany: vi.fn(),
  invFindUnique: vi.fn(),
  invCreate: vi.fn(),
  invUpdate: vi.fn(),
  invDeleteMany: vi.fn(),
  send: vi.fn(),
}));

vi.mock('../../config/database', () => ({
  prisma: {
    client: { findUnique: db.clientFindUnique, findFirst: vi.fn(), update: vi.fn() },
    user: { findUnique: db.userFindUnique, create: db.userCreate, update: db.userUpdate },
    clientMember: { findFirst: db.memberFindFirst, create: db.memberCreate, deleteMany: db.memberDeleteMany, updateMany: db.memberUpdateMany },
    clientInvitation: { findUnique: db.invFindUnique, create: db.invCreate, updateMany: db.invUpdate, deleteMany: db.invDeleteMany },
  },
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../email.service', () => ({ emailService: { send: db.send } }));
vi.mock('bcryptjs', () => ({ default: { hash: vi.fn().mockResolvedValue('h'), compare: vi.fn() } }));

import {
  canActOn, canManageTeam, invite, acceptInvitation, removeMember, changeRole, hashInvitationToken,
  renderInvitationEmail, resolveClientAccess,
} from '../team.service';
import { clientMiddleware, requireMemberRole } from '../../middleware/auth.middleware';

function res() {
  const r: any = {};
  r.status = vi.fn().mockReturnValue(r);
  r.json = vi.fn().mockReturnValue(r);
  return r;
}

const TOKEN = 'a'.repeat(64);
const LIVE_INV = {
  id: 'inv1', clientId: 'c1', email: 'sec@x.com', role: 'member', tokenHash: hashInvitationToken(TOKEN),
  expiresAt: new Date(Date.now() + 3600_000), acceptedAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  db.userUpdate.mockResolvedValue({ tokenVersion: 1 });
});

describe('matrice des rôles', () => {
  it('seuls propriétaire et administrateur gèrent l’équipe', () => {
    expect(canManageTeam('owner')).toBe(true);
    expect(canManageTeam('admin')).toBe(true);
    expect(canManageTeam('member')).toBe(false);
    expect(canManageTeam(undefined)).toBe(false);
  });

  it('personne n’agit sur le propriétaire; l’administrateur n’agit que sur les membres', () => {
    expect(canActOn('owner', 'owner')).toBe(false);
    expect(canActOn('owner', 'admin')).toBe(true);
    expect(canActOn('admin', 'admin')).toBe(false);
    expect(canActOn('admin', 'member')).toBe(true);
    expect(canActOn('member', 'member')).toBe(false);
  });
});

describe('requireMemberRole', () => {
  it('ouvre au rôle permis, ferme aux autres et au rôle absent', () => {
    const guard = requireMemberRole('owner', 'admin');
    const next = vi.fn();
    guard({ memberRole: 'admin' } as any, res(), next);
    expect(next).toHaveBeenCalledTimes(1);
    const r = res();
    guard({ memberRole: 'member' } as any, r, next);
    expect(r.status).toHaveBeenCalledWith(403);
    const r2 = res();
    guard({} as any, r2, next);
    expect(r2.status).toHaveBeenCalledWith(403);
    expect(next).toHaveBeenCalledTimes(1);
  });
});

describe('clientMiddleware', () => {
  it('le propriétaire garde son chemin, rôle owner', async () => {
    db.clientFindUnique.mockResolvedValue({ id: 'c1' });
    const req: any = { userRole: 'client', userId: 'u1' };
    const next = vi.fn();
    await clientMiddleware(req, res(), next);
    expect(req.clientId).toBe('c1');
    expect(req.memberRole).toBe('owner');
  });

  it('un membre reçoit le client de son équipe et son rôle', async () => {
    db.clientFindUnique.mockResolvedValue(null);
    db.memberFindFirst.mockResolvedValue({ clientId: 'c9', role: 'member' });
    const req: any = { userRole: 'client', userId: 'u2' };
    const next = vi.fn();
    await clientMiddleware(req, res(), next);
    expect(next).toHaveBeenCalled();
    expect(req.clientId).toBe('c9');
    expect(req.memberRole).toBe('member');
  });

  it('resolveClientAccess suit le même ordre', async () => {
    db.clientFindUnique.mockResolvedValue(null);
    db.memberFindFirst.mockResolvedValue({ clientId: 'c9', role: 'admin' });
    expect(await resolveClientAccess('u2')).toEqual({ clientId: 'c9', memberRole: 'admin' });
  });
});

describe('invitation', () => {
  beforeEach(() => {
    db.clientFindUnique.mockResolvedValue({ id: 'c1', businessName: 'Cabinet Dupont', userId: 'owner1', agentLanguage: 'fr', country: 'BE' });
    db.invCreate.mockResolvedValue({ id: 'inv1' });
    db.send.mockResolvedValue({ ok: true });
  });

  it('un membre ne peut pas inviter', async () => {
    await expect(invite({ clientId: 'c1', actor: { userId: 'm', role: 'member' }, email: 'a@x.com', role: 'member' }))
      .rejects.toMatchObject({ status: 403 });
  });

  it('un administrateur ne peut pas inviter un administrateur', async () => {
    await expect(invite({ clientId: 'c1', actor: { userId: 'a', role: 'admin' }, email: 'a@x.com', role: 'admin' }))
      .rejects.toMatchObject({ status: 403 });
  });

  it('personne ne peut inviter un propriétaire', async () => {
    await expect(invite({ clientId: 'c1', actor: { userId: 'o', role: 'owner' }, email: 'a@x.com', role: 'owner' }))
      .rejects.toMatchObject({ status: 400 });
  });

  it('le propriétaire invite: seul le hachage du jeton est stocké, le courriel part', async () => {
    db.userFindUnique.mockResolvedValue(null);
    const out = await invite({ clientId: 'c1', actor: { userId: 'owner1', role: 'owner' }, email: ' Sec@X.com ', role: 'member' });
    expect(out.email).toBe('sec@x.com');
    expect(out.emailSent).toBe(true);
    const data = db.invCreate.mock.calls[0][0].data;
    expect(data.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    const html: string = db.send.mock.calls[0][0].html;
    expect(html).toContain('/invitation/');
    expect(html).not.toContain(data.tokenHash);
  });

  it('le courriel suit la langue du client, néerlandais compris', () => {
    const nl = renderInvitationEmail({ locale: 'nl', business: 'Bakkerij', inviter: 'Jan', role: 'member', url: 'https://q/x' });
    expect(nl.subject).toContain('Uitnodiging');
    expect(nl.html).toContain('nodigt u uit');
    // Le pied de page suit la langue: plus de slogan anglais sous un courriel néerlandais.
    expect(nl.html).toContain('<html lang="nl">');
    expect(nl.html).toContain('dienstverlenende zaken');
    expect(nl.html).not.toContain('the AI receptionist');
    const fr = renderInvitationEmail({ locale: 'fr', business: '<b>X</b>', inviter: 'A', role: 'admin', url: 'https://q/x' });
    expect(fr.html).toContain('vous invite');
    expect(fr.html).not.toContain('<b>X</b>');
  });
});

describe('acceptation', () => {
  it('refuse un compte connecté dont l’adresse n’est pas celle invitée', async () => {
    db.invFindUnique.mockResolvedValue(LIVE_INV);
    db.userFindUnique.mockResolvedValue({ id: 'u5', email: 'other@x.com', role: 'client' });
    await expect(acceptInvitation(TOKEN, { userId: 'u5' })).rejects.toMatchObject({ code: 'wrong_account' });
    expect(db.memberCreate).not.toHaveBeenCalled();
  });

  it('exige une connexion si l’adresse a déjà un compte', async () => {
    db.invFindUnique.mockResolvedValue(LIVE_INV);
    db.userFindUnique.mockResolvedValue({ id: 'u5' });
    await expect(acceptInvitation(TOKEN, { name: 'Sec', password: 'x'.repeat(12) })).rejects.toMatchObject({ code: 'login_required' });
  });

  it('crée le compte et l’appartenance, et consomme le jeton', async () => {
    db.invFindUnique.mockResolvedValue(LIVE_INV);
    db.userFindUnique.mockResolvedValue(null);
    db.userCreate.mockResolvedValue({ id: 'new1' });
    db.clientFindUnique.mockResolvedValue(null);
    db.memberFindFirst.mockResolvedValue(null);
    const out = await acceptInvitation(TOKEN, { name: 'Secrétaire', password: 'motdepasse-long' });
    expect(out).toMatchObject({ userId: 'new1', clientId: 'c1', role: 'member', created: true });
    expect(db.userCreate.mock.calls[0][0].data).toMatchObject({ email: 'sec@x.com', emailConfirmed: true, role: 'client' });
    expect(db.memberCreate).toHaveBeenCalledWith({ data: { clientId: 'c1', userId: 'new1', role: 'member' } });
    expect(db.invUpdate).toHaveBeenCalled();
  });

  it('refuse un mot de passe trop court', async () => {
    db.invFindUnique.mockResolvedValue(LIVE_INV);
    db.userFindUnique.mockResolvedValue(null);
    await expect(acceptInvitation(TOKEN, { name: 'Sec', password: 'court' })).rejects.toMatchObject({ code: 'weak_password' });
  });

  it('refuse une invitation expirée ou déjà utilisée', async () => {
    db.invFindUnique.mockResolvedValue({ ...LIVE_INV, expiresAt: new Date(Date.now() - 1000) });
    await expect(acceptInvitation(TOKEN, { userId: 'u' })).rejects.toMatchObject({ code: 'expired' });
    db.invFindUnique.mockResolvedValue({ ...LIVE_INV, acceptedAt: new Date() });
    await expect(acceptInvitation(TOKEN, { userId: 'u' })).rejects.toMatchObject({ code: 'used' });
  });

  it('refuse un propriétaire d’un autre espace', async () => {
    db.invFindUnique.mockResolvedValue(LIVE_INV);
    db.userFindUnique.mockResolvedValue({ id: 'u5', email: 'sec@x.com', role: 'client' });
    db.clientFindUnique.mockResolvedValue({ id: 'other' });
    await expect(acceptInvitation(TOKEN, { userId: 'u5' })).rejects.toMatchObject({ code: 'already_owner' });
  });
});

describe('gestion des membres', () => {
  it('un administrateur ne retire pas un autre administrateur', async () => {
    db.memberFindFirst.mockResolvedValue({ id: 'm1', clientId: 'c1', userId: 'u7', role: 'admin' });
    await expect(removeMember('c1', { userId: 'u6', role: 'admin' }, 'm1')).rejects.toMatchObject({ status: 403 });
    expect(db.memberDeleteMany).not.toHaveBeenCalled();
  });

  it('retirer un membre le cherche DANS ce client et coupe ses sessions', async () => {
    db.memberFindFirst.mockResolvedValue({ id: 'm1', clientId: 'c1', userId: 'u7', role: 'member' });
    await removeMember('c1', { userId: 'u6', role: 'admin' }, 'm1');
    expect(db.memberFindFirst).toHaveBeenCalledWith({ where: { id: 'm1', clientId: 'c1' } });
    expect(db.memberDeleteMany).toHaveBeenCalledWith({ where: { id: 'm1', clientId: 'c1' } });
    expect(db.userUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'u7' }, data: { tokenVersion: { increment: 1 } } }));
  });

  it('un membre d’un autre client est introuvable', async () => {
    db.memberFindFirst.mockResolvedValue(null);
    await expect(removeMember('c1', { userId: 'o', role: 'owner' }, 'mX')).rejects.toMatchObject({ status: 404 });
  });

  it('seul le propriétaire nomme un administrateur', async () => {
    db.memberFindFirst.mockResolvedValue({ id: 'm1', clientId: 'c1', userId: 'u7', role: 'member' });
    await expect(changeRole('c1', { userId: 'a', role: 'admin' }, 'm1', 'admin')).rejects.toMatchObject({ status: 403 });
    await changeRole('c1', { userId: 'o', role: 'owner' }, 'm1', 'admin');
    expect(db.memberUpdateMany).toHaveBeenCalledWith({ where: { id: 'm1', clientId: 'c1' }, data: { role: 'admin' } });
  });

  it('un membre peut quitter l’équipe de lui-même', async () => {
    db.memberFindFirst.mockResolvedValue({ id: 'm1', clientId: 'c1', userId: 'u7', role: 'member' });
    await removeMember('c1', { userId: 'u7', role: 'member' }, 'm1');
    expect(db.memberDeleteMany).toHaveBeenCalled();
  });
});
