import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const { prismaMock, notify } = vi.hoisted(() => ({
  prismaMock: {
    clientCall: { findMany: vi.fn(async () => [{ id: 'a' }]) },
    call: { findMany: vi.fn(async () => []) },
    prospect: { findMany: vi.fn(async () => []) },
  },
  notify: vi.fn(async () => undefined),
}));
vi.mock('../../config/database', () => ({ prisma: prismaMock }));
vi.mock('../../config/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../services/discord.service', () => ({ discordService: { notify } }));

const { runCallBackup } = await import('../backup-calls');

let dir: string | null = null;
beforeEach(() => { vi.clearAllMocks(); delete process.env.BACKUP_DIR; delete process.env.BACKUP_UPLOAD_URL_TEMPLATE; });
afterEach(async () => {
  delete process.env.BACKUP_DIR;
  if (dir) await fs.rm(dir, { recursive: true, force: true });
  dir = null;
});

describe('runCallBackup', () => {
  it("ne fait RIEN sans BACKUP_DIR: ni lecture, ni fichier dans /tmp, ni « Backup » sur Discord", async () => {
    expect(await runCallBackup()).toEqual([]);
    expect(prismaMock.clientCall.findMany).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('écrit les instantanés quand BACKUP_DIR est posé', async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'qw-backup-'));
    process.env.BACKUP_DIR = dir;
    const res = await runCallBackup(new Date('2026-12-05T03:30:00Z'));
    expect(res.map(r => r.table)).toEqual(['client_calls', 'calls', 'prospects_touched']);
    expect(res[0].rowCount).toBe(1);
    expect((await fs.readdir(dir)).sort()).toContain('2026-12-05-client_calls.jsonl.gz');
  });
});
