import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import express from 'express';
import type { Server } from 'http';
import fs from 'fs';
import path from 'path';

/** Trois portes trouvées ouvertes à l'audit du 28/12/2026, tenues fermées ici. */
const { session, notify, check } = vi.hoisted(() => ({
  session: { role: 'client' as string | null }, notify: vi.fn(), check: vi.fn(),
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../config/database', () => ({ prisma: { user: { findUnique: vi.fn().mockResolvedValue({ email: 'c@x.com', emailConfirmed: true }) } } }));
vi.mock('../../services/discord.service', () => ({ discordService: { notify } }));
vi.mock('../../services/agency.service', () => ({ agencyService: { getAgencyByOwner: vi.fn().mockResolvedValue({ id: 'a' }), addClientToAgency: check } }));
vi.mock('../../services/trial-abuse.service', () => ({ trialAbuseService: { checkSignals: check, recordSignals: check } }));
vi.mock('../../middleware/auth.middleware', async importOriginal => ({
  ...(await importOriginal<any>()),
  authMiddleware: (req: any, res: any, next: any) => {
    if (!session.role) return res.status(401).json({ error: 'non' });
    req.userId = 'u1'; req.userRole = session.role; next();
  },
}));

import agency from '../agency.routes';
import trial from '../trial.routes';
import autofix from '../autofix.routes';
import { getFix, proposeFix } from '../../config/autofix-store';

let server: Server; let base = '';
beforeAll(async () => {
  const app = express(); app.use(express.json());
  app.use('/agency', agency); app.use('/trial', trial); app.use('/autofix', autofix);
  await new Promise<void>(r => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(() => new Promise<void>(r => { server.close(() => r()); }));
const post = (url: string, body: unknown = {}) => fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('agence', () => {
  it("un simple client ne rattache pas le client d'un autre", async () => {
    expect((await post('/agency/clients', { clientId: 'autre' })).status).toBe(403);
    expect(check).not.toHaveBeenCalled();
  });
});

describe("signaux d'essai", () => {
  it("ne répondent pas à un inconnu", async () => {
    for (const p of ['check-signals', 'record-signals']) {
      expect([401, 403]).toContain((await post(`/trial/${p}`, { email: 'a@x.com', accountId: 'x' })).status);
    }
    expect(check).not.toHaveBeenCalled();
  });
});

describe('autofix', () => {
  it('ouvrir le lien ne décide rien, le bouton si', async () => {
    const fix = proposeFix({ errorFingerprint: 'f', errorMessage: 'm', riskLevel: 'low', title: 't', reasoning: 'r' } as any);
    const page = await fetch(`${base}/autofix/approve/${fix.id}`);
    expect(await page.text()).toContain('method="post"');
    expect(getFix(fix.id)?.status).toBe('pending');
    await post(`/autofix/approve/${fix.id}`);
    expect(getFix(fix.id)?.status).toBe('approved');
  });
});

it('aucun mot de passe écrit dans le seed', () => {
  const seed = fs.readFileSync(path.join(__dirname, '../../../prisma/seed.ts'), 'utf8');
  expect(seed).not.toMatch(/bcrypt\.hash\(\s*['"`]/);
});
