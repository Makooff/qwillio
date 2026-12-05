import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';

/**
 * Toute table de locataire a sa politique RLS, et la politique reste INERTE
 * tant que le propriétaire n'a pas activé (docs/RLS-RUNBOOK.md).
 *
 * Ce test lit le SOURCE: le schéma d'un côté, les migrations de l'autre. Il
 * tombe le jour où un modèle gagne un `clientId` sans qu'une migration ajoute
 * sa table à un tableau `tenant_tables` — c'est-à-dire le jour où la RLS
 * cesserait, en silence, de couvrir une table nouvelle.
 */

const ROOT = join(__dirname, '..', '..');
const SCHEMA = readFileSync(join(ROOT, 'prisma', 'schema.prisma'), 'utf8');
const MIGRATIONS_DIR = join(ROOT, 'prisma', 'migrations');

/** Tables volontairement HORS RLS, avec leur raison. Vide aujourd'hui. */
const EXEMPT: Record<string, string> = {};

function tenantTablesFromSchema(schema: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = /^model (\w+) \{([\s\S]*?)^\}/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(schema))) {
    const body = m[2];
    if (!body.split('\n').some(l => /^\s*clientId\s/.test(l))) continue;
    const table = body.match(/@@map\("([^"]+)"\)/)?.[1] ?? m[1];
    out.set(table, m[1]);
  }
  return out;
}

function migrationSql(): Array<{ name: string; sql: string }> {
  return readdirSync(MIGRATIONS_DIR)
    .filter(d => existsSync(join(MIGRATIONS_DIR, d, 'migration.sql')))
    .sort()
    .map(d => ({ name: d, sql: readFileSync(join(MIGRATIONS_DIR, d, 'migration.sql'), 'utf8') }));
}

function policedTables(): Set<string> {
  const out = new Set<string>();
  for (const { sql } of migrationSql()) {
    const re = /tenant_tables\s+text\[\]\s*:=\s*ARRAY\[([\s\S]*?)\]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sql))) {
      for (const t of m[1].matchAll(/'([a-z0-9_]+)'/g)) out.add(t[1]);
    }
  }
  return out;
}

describe('chaque table de locataire a sa politique RLS', () => {
  const tenant = tenantTablesFromSchema(SCHEMA);
  const policed = policedTables();

  it('le schéma en compte bien (garde contre un analyseur qui ne lirait rien)', () => {
    expect(tenant.size).toBeGreaterThanOrEqual(50);
    expect(tenant.get('client_calls')).toBe('ClientCall');
    expect(tenant.get('client_bookings')).toBe('ClientBooking');
  });

  it('aucune table à client_id sans politique', () => {
    const missing = [...tenant.keys()].filter(t => !policed.has(t) && !(t in EXEMPT));
    expect(missing, `tables sans politique RLS: ajouter une migration qui les met dans tenant_tables`).toEqual([]);
  });

  it("l'analyseur tombe vraiment sur une table nouvelle", () => {
    const withNew = tenantTablesFromSchema(
      SCHEMA + '\nmodel Nouvelle {\n  id String @id\n  clientId String @map("client_id") @db.Uuid\n  @@map("nouvelle_table")\n}\n',
    );
    expect([...withNew.keys()].filter(t => !policed.has(t))).toEqual(['nouvelle_table']);
  });
});

describe('la migration RLS ne change rien en production', () => {
  const rls = migrationSql().find(m => m.name.endsWith('_tenant_rls_policies'));

  it('existe', () => {
    expect(rls).toBeDefined();
  });

  const sql = (rls?.sql ?? '').replace(/^\s*--.*$/gm, '');

  it('ENABLE, jamais FORCE (le propriétaire reste hors RLS)', () => {
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).not.toMatch(/FORCE\s+ROW\s+LEVEL\s+SECURITY/i);
  });

  it('laisse passer tout rôle autre que qwillio_app, et le contournement système', () => {
    expect(sql).toMatch(/current_user <> %L/);
    expect(sql).toMatch(/'qwillio_app'/);
    expect(sql).toMatch(/app\.rls_bypass/);
  });

  it("lit le client avec NULLIF: '' après un SET LOCAL ne doit pas lever", () => {
    expect(sql).toMatch(/NULLIF\(current_setting\(''app\.client_id'', true\), ''''\)/);
  });

  it("idempotente et tolérante: table absente ou d'un autre propriétaire sautée", () => {
    expect(sql).toMatch(/to_regclass/);
    expect(sql).toMatch(/pg_has_role\(current_user, c\.relowner/);
    expect(sql).toMatch(/FROM pg_policies/);
  });

  it('ne crée ni rôle ni droit (gestes du propriétaire, au runbook)', () => {
    expect(sql).not.toMatch(/CREATE\s+ROLE|GRANT\s|ALTER\s+ROLE|DROP\s/i);
  });
});

describe("l'application n'est câblée qu'en enforce", () => {
  const src = (p: string) => readFileSync(join(ROOT, 'src', p), 'utf8');

  it("database.ts n'installe l'extension que si TENANT_RLS=enforce", () => {
    expect(src('config/database.ts')).toMatch(
      /tenantRlsMode\(\) === 'enforce' \? withTenantRls\(retryPrisma\) : retryPrisma/,
    );
  });

  it('server.ts monte le contexte avant les routes', () => {
    const s = src('server.ts');
    const mw = s.indexOf('app.use(tenantContextMiddleware())');
    expect(mw).toBeGreaterThan(-1);
    expect(mw).toBeLessThan(s.indexOf("app.use('/api/my-dashboard'"));
  });

  it('clientMiddleware resserre la portée au client du jeton', () => {
    expect(src('middleware/auth.middleware.ts')).toMatch(/narrowToTenant\(client\.id\)/);
  });
});
