import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { openApiSpec } from '../qwillio-openapi';
import crypto from 'crypto';
import { WEBHOOK_EVENTS } from '../../services/webhooks/events';
import { signatureHeader } from '../../services/webhooks/signature';

const spec = JSON.parse(JSON.stringify(openApiSpec));

describe('la spécification OpenAPI', () => {
  it('est un document OpenAPI 3.1 sérialisable', () => {
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.info.title).toBeTruthy();
    expect(Object.keys(spec.paths).length).toBeGreaterThan(0);
  });

  it('liste chaque route de public-api.routes.ts, et rien de plus', () => {
    const src = readFileSync(join(__dirname, '..', '..', 'routes', 'public-api.routes.ts'), 'utf8');
    const routes = [...src.matchAll(/router\.(get|post|put|patch|delete)\(\s*'([^']+)'/g)]
      .map(m => `${m[1]} ${m[2].replace(/:(\w+)/g, '{$1}')}`);
    expect(routes.length).toBeGreaterThan(0);
    const documented = Object.entries(spec.paths as Record<string, Record<string, unknown>>)
      .flatMap(([path, ops]) => Object.keys(ops).map(op => `${op} ${path}`));
    expect(documented.sort()).toEqual(routes.sort());
  });

  it('documente chaque événement de webhook', () => {
    expect(Object.keys(spec.webhooks).sort()).toEqual([...WEBHOOK_EVENTS].sort());
  });

  it('chaque $ref pointe vers un schéma qui existe', () => {
    const refs = [...JSON.stringify(spec).matchAll(/"\$ref":"#\/components\/schemas\/(\w+)"/g)].map(m => m[1]);
    expect(refs.length).toBeGreaterThan(5);
    for (const r of refs) expect(spec.components.schemas[r], r).toBeDefined();
  });

  it('chaque route déclare une réponse 200 et un 401', () => {
    for (const ops of Object.values(spec.paths as Record<string, Record<string, any>>)) {
      for (const op of Object.values(ops)) {
        expect(op.responses['200']).toBeDefined();
        expect(op.responses['401']).toBeDefined();
      }
    }
  });

  it('est servie à GET /api/public/openapi.json', () => {
    const server = readFileSync(join(__dirname, '..', '..', 'server.ts'), 'utf8');
    expect(server).toMatch(/app\.get\('\/api\/public\/openapi\.json'[^\n]*openApiSpec/);
  });

  it('le portail propose exactement les mêmes événements que le serveur', () => {
    const copy = readFileSync(join(__dirname, '..', '..', '..', '..', 'frontend', 'src', 'components', 'client', 'webhooks-copy.ts'), 'utf8');
    const block = copy.slice(copy.indexOf('WEBHOOK_EVENT_TYPES = ['), copy.indexOf('] as const'));
    const front = [...block.matchAll(/'([a-z]+\.[a-z]+)'/g)].map(m => m[1]);
    expect(front.sort()).toEqual([...WEBHOOK_EVENTS].sort());
  });

  it("l'exemple Node de la documentation vérifie réellement nos signatures", () => {
    const page = readFileSync(join(__dirname, '..', '..', '..', '..', 'frontend', 'src', 'pages', 'client', 'ClientDeveloperDocs.tsx'), 'utf8');
    const start = page.indexOf('function verify(');
    const end = page.indexOf('\n}\n', start) + 2;
    expect(start).toBeGreaterThan(0);
    const code = page.slice(start, end).replace(/\\`/g, '`').replace(/\\\$\{/g, '${');
    const verify = new Function('crypto', 'SECRET', 'TOLERANCE_SECONDS', `${code}\nreturn verify;`)(crypto, 'whsec_doc', 300);
    const raw = JSON.stringify({ id: 'evt_1', type: 'booking.created', data: { id: 'b1' } });
    expect(verify(signatureHeader('whsec_doc', raw), raw)).toBe(true);
    expect(verify(signatureHeader('whsec_other', raw), raw)).toBe(false);
    expect(verify(signatureHeader('whsec_doc', raw, Math.floor(Date.now() / 1000) - 3600), raw)).toBe(false);
    expect(verify(signatureHeader('whsec_doc', raw), raw + ' ')).toBe(false);
  });
});
