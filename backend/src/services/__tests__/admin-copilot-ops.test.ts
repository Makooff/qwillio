import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Les outils « tableau de bord » de l'agent.
 *
 * Ce qui compte : un geste qui engage (conversion, ligne, recherche
 * payante) ne s'exécute JAMAIS sur la parole du modèle. L'outil rend un jeton
 * signé, et seul ce jeton, présenté une fois, avant expiration, sans
 * modification, déclenche l'action.
 */
const m = vi.hoisted(() => ({
  botFindFirst: vi.fn(),
  botUpdate: vi.fn(),
  botCreate: vi.fn(),
  prospectFindUnique: vi.fn(),
  prospectUpdate: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  clientUpdate: vi.fn(),
  convert: vi.fn(),
}));

vi.mock('../../config/database', () => ({
  prisma: {
    botStatus: { findFirst: m.botFindFirst, update: m.botUpdate, create: m.botCreate },
    prospect: { findUnique: m.prospectFindUnique, update: m.prospectUpdate },
    client: { findUnique: m.clientFindUnique, updateMany: m.clientUpdateMany, update: m.clientUpdate },
  },
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../prospect-workbench.service', () => ({ prospectWorkbenchService: { convert: m.convert, brief: vi.fn(), script: vi.fn() } }));

import { runOpsTool, readToken, issueToken, executeConfirmed, OPS_TOOLS, type OpsContext } from '../admin-copilot-ops';

const ctx = (): OpsContext => ({ activity: [], pending: [] });

beforeEach(() => {
  vi.clearAllMocks();
  m.clientFindUnique.mockResolvedValue({ id: 'c1', businessName: 'Cabinet Dupont', phoneSetupState: 'pending', vapiPhoneNumber: null });
  m.clientUpdateMany.mockResolvedValue({ count: 1 });
});

describe('les gestes qui engagent', () => {
  it('set_line_state ne touche à rien : il propose un bouton Confirmer', async () => {
    const c = ctx();
    const out: any = await runOpsTool('set_line_state', { clientId: 'c1', state: 'active', number: '+32460000000' }, c);

    expect(m.clientUpdateMany).not.toHaveBeenCalled();
    expect(out.statut).toBe('en_attente_de_confirmation');
    expect(c.pending).toHaveLength(1);
    expect(c.pending[0]).toMatchObject({ tool: 'set_line_state', label: 'Ligne de Cabinet Dupont : active' });
  });

  it('le jeton rendu exécute l’action, une seule fois', async () => {
    const c = ctx();
    await runOpsTool('set_line_state', { clientId: 'c1', state: 'active', number: '+32460000000' }, c);
    const action = readToken(c.pending[0].token);
    expect(action).toEqual({ tool: 'set_line_state', args: { clientId: 'c1', state: 'active', number: '+32460000000' } });

    const done = await executeConfirmed(action!.tool, action!.args);
    expect(done.ok).toBe(true);
    expect(m.clientUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'c1' } }));

    expect(readToken(c.pending[0].token)).toBeNull();
  });

  it('l’agent ne sait plus allumer de bot d’appels', () => {
    expect(OPS_TOOLS.map(t => t.function.name)).not.toContain('bot_control');
    expect(OPS_TOOLS.map(t => t.function.name)).not.toContain('prospect_calls');
  });

  it('refuse un jeton modifié, périmé ou visant un outil libre', () => {
    const token = issueToken('set_line_state', { clientId: 'c1', state: 'paused' });
    const [payload, mac] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ tool: 'set_line_state', args: { clientId: 'c2', state: 'active' }, exp: Date.now() + 60_000 })).toString('base64url');

    expect(readToken(`${forged}.${mac}`)).toBeNull();
    expect(readToken(issueToken('set_line_state', { clientId: 'c1', state: 'paused' }, Date.now() - 31 * 60_000))).toBeNull();
    expect(readToken(issueToken('update_prospect', { prospectId: 'p1' }))).toBeNull();
    expect(readToken('n’importe quoi')).toBeNull();
    expect(readToken(`${payload}.${mac}`, Date.now(), false)).not.toBeNull();
  });

  it('convert_prospect refuse sans e-mail plutôt que de créer un client sans contact', async () => {
    m.prospectFindUnique.mockResolvedValue({ id: 'p1', businessName: 'Cabinet Dupont', email: null, status: 'interested', city: 'Wavre' });
    const c = ctx();
    const out: any = await runOpsTool('convert_prospect', { prospectId: 'p1', planType: 'pro' }, c);

    expect(out.ok).toBe(false);
    expect(c.pending).toHaveLength(0);
    expect(m.convert).not.toHaveBeenCalled();
  });

  it('convert_prospect prépare la création avec le forfait, puis la fait au clic', async () => {
    m.prospectFindUnique.mockResolvedValue({ id: 'p1', businessName: 'Cabinet Dupont', email: 'cabinet@dupont.be', status: 'interested', city: 'Wavre' });
    m.convert.mockResolvedValue({ ok: true, client: { id: 'c1', businessName: 'Cabinet Dupont' } });
    const c = ctx();
    await runOpsTool('convert_prospect', { prospectId: 'p1', planType: 'Pro' }, c);
    expect(m.convert).not.toHaveBeenCalled();

    const action = readToken(c.pending[0].token)!;
    const done = await executeConfirmed(action.tool, action.args);
    expect(m.convert).toHaveBeenCalledWith('p1', expect.objectContaining({ planType: 'pro', contactEmail: 'cabinet@dupont.be' }));
    expect(done).toMatchObject({ ok: true, clientId: 'c1' });
  });

  it('set_line_state exige un numéro pour une ligne active', async () => {
    const out: any = await runOpsTool('set_line_state', { clientId: 'c1', state: 'active' }, ctx());
    expect(out.ok).toBe(false);
    expect(m.clientUpdateMany).not.toHaveBeenCalled();
  });
});

describe('les outils directs', () => {
  it('update_prospect n’écrit que les champs autorisés et refuse un e-mail illisible', async () => {
    m.prospectUpdate.mockResolvedValue({ id: 'p1', businessName: 'Cabinet Dupont' });
    await runOpsTool('update_prospect', { prospectId: 'p1', email: 'contact@dupont.be', status: 'converted', score: 99, interestLevel: 14 }, ctx());
    expect(m.prospectUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'p1' }, data: { email: 'contact@dupont.be', interestLevel: 10 },
    }));

    m.prospectUpdate.mockClear();
    const bad: any = await runOpsTool('update_prospect', { prospectId: 'p1', email: 'pas un mail' }, ctx());
    expect(bad.ok).toBe(false);
    expect(m.prospectUpdate).not.toHaveBeenCalled();
  });

  it('chaque outil déclaré a un nom unique', () => {
    const names = OPS_TOOLS.map(t => t.function.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining(['today_briefing', 'dashboard', 'list_clients', 'revenue', 'set_line_state', 'scrape_prospects']));
  });
});
