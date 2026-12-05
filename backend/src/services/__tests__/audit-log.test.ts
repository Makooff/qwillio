import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';

const db = vi.hoisted(() => ({ create: vi.fn(), findMany: vi.fn(), count: vi.fn(), userFindMany: vi.fn() }));
vi.mock('../../config/database', () => ({
  prisma: {
    auditLog: { create: db.create, findMany: db.findMany, count: db.count },
    user: { findMany: db.userFindMany },
  },
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { auditLog, auditOnSuccess, listAuditLogHandler } from '../audit-log.service';

beforeEach(() => vi.clearAllMocks());

describe('auditLog.record', () => {
  it('écrit action, acteur, client, IP et navigateur', async () => {
    db.create.mockResolvedValue({});
    const req: any = { ip: '203.0.113.9', headers: { 'user-agent': 'Safari' }, userId: 'u1', clientId: 'c1' };
    await auditLog.record(req, 'auth.mfa_enabled');
    expect(db.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'auth.mfa_enabled', userId: 'u1', clientId: 'c1', ip: '203.0.113.9', userAgent: 'Safari' }),
    });
  });

  it('ne lève jamais, même si la base refuse', async () => {
    db.create.mockRejectedValue(new Error('down'));
    await expect(auditLog.record(undefined, 'auth.login_failed', { userId: 'u1' })).resolves.toBeUndefined();
  });
});

describe('lecture', () => {
  it('cloisonne par le clientId du jeton et pagine', async () => {
    db.findMany.mockResolvedValue([{ id: 'a', action: 'x', userId: 'u1', createdAt: new Date() }]);
    db.count.mockResolvedValue(1);
    db.userFindMany.mockResolvedValue([{ id: 'u1', name: 'Anne', email: 'a@x.com' }]);
    const res: any = { json: vi.fn(), status: vi.fn().mockReturnThis() };
    await listAuditLogHandler({ clientId: 'c1', query: { page: '2', limit: '500', clientId: 'other' } } as any, res);
    const args = db.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ clientId: 'c1' });
    expect(args.take).toBe(100);
    expect(args.skip).toBe(100);
    expect(res.json.mock.calls[0][0].entries[0].actor).toEqual({ name: 'Anne', email: 'a@x.com' });
  });

  it('refuse sans client', async () => {
    const res: any = { json: vi.fn(), status: vi.fn().mockReturnThis() };
    await listAuditLogHandler({ query: {} } as any, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(db.findMany).not.toHaveBeenCalled();
  });
});

describe('auditOnSuccess', () => {
  function fakeRes(status: number) {
    const r: any = new EventEmitter();
    r.statusCode = status;
    return r;
  }

  it('journalise une réponse 2xx', async () => {
    db.create.mockResolvedValue({});
    const res = fakeRes(201);
    const next = vi.fn();
    auditOnSuccess('api_key.created')({ headers: {}, clientId: 'c1' } as any, res, next);
    expect(next).toHaveBeenCalled();
    res.emit('finish');
    await new Promise((r) => setImmediate(r));
    expect(db.create).toHaveBeenCalled();
  });

  it('ne journalise pas un refus', async () => {
    const res = fakeRes(403);
    auditOnSuccess('api_key.created')({ headers: {} } as any, res, vi.fn());
    res.emit('finish');
    await new Promise((r) => setImmediate(r));
    expect(db.create).not.toHaveBeenCalled();
  });
});
