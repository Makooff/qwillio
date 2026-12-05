import { describe, it, expect, vi } from 'vitest';
import {
  tenantRlsMode,
  rlsSettings,
  currentTenantScope,
  runAsSystem,
  runWithTenant,
  narrowToTenant,
  tenantContextMiddleware,
  isInPreparedTransaction,
} from '../config/tenant-rls';
import { withTenantRls } from '../config/tenant-rls-extension';

const A = '11111111-2222-4333-8444-555555555555';
const B = '99999999-8888-4777-8666-555555555555';

describe('TENANT_RLS: seule la valeur exacte « enforce » active', () => {
  it('éteint par défaut, sur une faute de frappe et sur toute autre valeur', () => {
    expect(tenantRlsMode(undefined)).toBe('off');
    expect(tenantRlsMode('')).toBe('off');
    expect(tenantRlsMode('off')).toBe('off');
    expect(tenantRlsMode('enforced')).toBe('off');
    expect(tenantRlsMode('on')).toBe('off');
    expect(tenantRlsMode('true')).toBe('off');
  });
  it('active sur « enforce », casse et espaces tolérés', () => {
    expect(tenantRlsMode('enforce')).toBe('enforce');
    expect(tenantRlsMode(' ENFORCE ')).toBe('enforce');
  });
});

describe('ce que la connexion porte', () => {
  it('système: contournement, aucun client', () => {
    expect(rlsSettings({ kind: 'system' })).toEqual({ clientId: '', bypass: 'on' });
  });
  it('client: son identifiant, contournement coupé', () => {
    expect(rlsSettings({ kind: 'tenant', clientId: A })).toEqual({ clientId: A, bypass: 'off' });
  });
  it("un identifiant illisible ne retombe JAMAIS sur le contournement", () => {
    for (const bad of ['', 'undefined', 'abc', "x' OR 1=1 --", `${A}x`]) {
      expect(rlsSettings({ kind: 'tenant', clientId: bad })).toEqual({ clientId: '', bypass: 'off' });
    }
  });
});

describe('portée asynchrone', () => {
  it('hors contexte: système (le comportement d’aujourd’hui)', () => {
    expect(currentTenantScope()).toEqual({ kind: 'system' });
    expect(narrowToTenant(A)).toBe(false);
    expect(currentTenantScope()).toEqual({ kind: 'system' });
  });

  it('runWithTenant et runAsSystem portent leur portée à travers les await', async () => {
    await runWithTenant(A, async () => {
      await new Promise(r => setTimeout(r, 1));
      expect(currentTenantScope()).toEqual({ kind: 'tenant', clientId: A });
      await runAsSystem(async () => {
        await Promise.resolve();
        expect(currentTenantScope()).toEqual({ kind: 'system' });
      });
      expect(currentTenantScope()).toEqual({ kind: 'tenant', clientId: A });
    });
  });

  it('deux requêtes simultanées ne se voient pas', async () => {
    const seen: string[] = [];
    await Promise.all([
      runAsSystem(async () => { narrowToTenant(A); await new Promise(r => setTimeout(r, 5)); seen.push((currentTenantScope() as any).clientId); }),
      runAsSystem(async () => { narrowToTenant(B); await new Promise(r => setTimeout(r, 1)); seen.push((currentTenantScope() as any).clientId); }),
    ]);
    expect(seen.sort()).toEqual([A, B].sort());
  });
});

describe('middleware de requête', () => {
  it('en off: un simple next(), aucun contexte créé', () => {
    const mw = tenantContextMiddleware('off');
    let scopeInside: unknown;
    mw({} as any, {} as any, () => { scopeInside = narrowToTenant(A); });
    expect(scopeInside).toBe(false);
  });
  it('en enforce: part système, et clientMiddleware peut resserrer', () => {
    const mw = tenantContextMiddleware('enforce');
    mw({} as any, {} as any, () => {
      expect(currentTenantScope()).toEqual({ kind: 'system' });
      expect(narrowToTenant(A)).toBe(true);
      expect(currentTenantScope()).toEqual({ kind: 'tenant', clientId: A });
    });
    expect(currentTenantScope()).toEqual({ kind: 'system' });
  });
});

/** Un faux client Prisma: assez pour vérifier l'ordre et le contenu des instructions. */
function fakeClient() {
  const log: string[] = [];
  let hook: ((p: any) => Promise<any>) | null = null;
  const raw = (strings: TemplateStringsArray, ...values: any[]) => {
    const entry = `set:${values.join('|')}`;
    return { kind: 'raw', entry, run: async () => { log.push(entry); return 1; } };
  };
  const runAll = async (items: any[]) => {
    const out = [];
    for (const it of items) out.push(await (it.run ? it.run() : it));
    return out;
  };
  const base: any = {
    $executeRaw: raw,
    $transaction: vi.fn(async (arg: any) => (typeof arg === 'function' ? arg(base) : runAll(arg))),
    $extends(ext: any) {
      hook = ext.query.$allOperations;
      const extended: any = {
        $executeRaw: (s: TemplateStringsArray, ...v: any[]) => {
          const r = raw(s, ...v);
          const run = () => hook!({ args: null, query: () => r.run() });
          return { run, then: (res: any, rej: any) => run().then(res, rej) };
        },
        $transaction: async (arg: any) => (typeof arg === 'function' ? arg(extended) : runAll(arg)),
        user: {
          /* Comme une PrismaPromise: rien ne part avant qu'on la consomme. */
          findMany: (args: any) => hook!({
            args,
            query: (a: any) => {
              const run = async () => { log.push(`query:${JSON.stringify(a)}`); return ['row']; };
              return { run, then: (res: any, rej: any) => run().then(res, rej) };
            },
          }),
        },
      };
      return extended;
    },
  };
  return { base, log };
}

describe("extension Prisma (n'est installée qu'en enforce)", () => {
  it('pose SET LOCAL puis la requête, dans UNE transaction, et rend le résultat', async () => {
    const { base, log } = fakeClient();
    const client: any = withTenantRls(base);
    const rows = await runWithTenant(A, () => client.user.findMany({ where: {} }));
    expect(rows).toEqual(['row']);
    expect(base.$transaction).toHaveBeenCalledTimes(1);
    expect(log).toEqual([`set:${A}|off`, 'query:{"where":{}}']);
  });

  it('hors contexte: contournement système', async () => {
    const { base, log } = fakeClient();
    const client: any = withTenantRls(base);
    await client.user.findMany({});
    expect(log[0]).toBe('set:|on');
  });

  it('transaction interactive: paramétrage UNE fois en tête, requêtes non ré-enveloppées', async () => {
    const { base, log } = fakeClient();
    const client: any = withTenantRls(base);
    await runWithTenant(A, () =>
      client.$transaction(async (tx: any) => {
        expect(isInPreparedTransaction()).toBe(true);
        await tx.user.findMany({ a: 1 });
        await tx.user.findMany({ a: 2 });
      }),
    );
    expect(log).toEqual([`set:${A}|off`, 'query:{"a":1}', 'query:{"a":2}']);
    expect(base.$transaction).not.toHaveBeenCalled();
  });

  it('transaction de lot: paramétrage préfixé, retiré du résultat', async () => {
    const { base, log } = fakeClient();
    const client: any = withTenantRls(base);
    const r = await runWithTenant(A, () => client.$transaction(['x', 'y']));
    expect(r).toEqual(['x', 'y']);
    expect(log).toEqual([`set:${A}|off`]);
  });
});
