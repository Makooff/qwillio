import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const h = vi.hoisted(() => ({ create: vi.fn(), research: vi.fn() }));

vi.mock('../../middleware/auth.middleware', () => ({
  authMiddleware: (_req: any, _res: any, next: any) => next(),
  adminMiddleware: (_req: any, _res: any, next: any) => next(),
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../controllers/prospects.controller', () => ({ prospectsController: {} }));
vi.mock('../../services/prospect-workbench.service', () => ({ prospectWorkbenchService: {}, savedSearchService: {} }));
vi.mock('../../services/outreach.service', () => ({ outreachService: {} }));
vi.mock('../../services/call-list.service', () => ({ callListService: {} }));
vi.mock('../../services/admin-copilot-intake', () => ({ createProspect: h.create, researchProspect: h.research }));

import router from '../prospects.routes';

const app = express();
app.use(express.json());
app.use('/api/prospects', router);

beforeEach(() => {
  vi.clearAllMocks();
  h.research.mockResolvedValue({ ok: true });
});

describe('POST /prospects (ajout à la main)', () => {
  it('crée la fiche par le même chemin que l’agent, et lance les recherches après la réponse', async () => {
    h.create.mockResolvedValue({ ok: true, prospectId: 'p1', businessName: 'Cabinet Dupont' });
    const r = await request(app).post('/api/prospects').send({ businessName: 'Cabinet Dupont', email: 'info@dupont.be', research: true });
    expect(r.status).toBe(201);
    expect(h.create).toHaveBeenCalledWith({ source: 'ajout manuel', businessName: 'Cabinet Dupont', email: 'info@dupont.be' }, { activity: [] });
    await new Promise(res => setImmediate(res));
    expect(h.research).toHaveBeenCalledWith('p1', { activity: [] });
  });

  it('complète un doublon (200) et ne cherche rien sans le demander', async () => {
    h.create.mockResolvedValue({ ok: true, prospectId: 'p2', dejaExistant: true });
    const r = await request(app).post('/api/prospects').send({ businessName: 'Cabinet Dupont' });
    expect(r.status).toBe(200);
    await new Promise(res => setImmediate(res));
    expect(h.research).not.toHaveBeenCalled();
  });

  it('refuse une fiche incomplète avec la raison', async () => {
    h.create.mockResolvedValue({ ok: false, error: 'Il faut au moins le nom du commerce.' });
    const r = await request(app).post('/api/prospects').send({});
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/nom du commerce/);
  });
});
