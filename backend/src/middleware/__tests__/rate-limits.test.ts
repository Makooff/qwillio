import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createApiLimiter, createVoiceCoreLimiter } from '../rate-limits';

/* Le montage exact de server.ts, avec des plafonds minuscules pour que le
   dépassement se voie en trois requêtes. */
function build() {
  const app = express();
  app.use('/api/voice-core', createVoiceCoreLimiter({ max: 3 }));
  app.use('/api/', createApiLimiter({ max: 2 }));
  app.get('/api/voice-core/ping', (_req, res) => res.json({ ok: true }));
  app.post('/api/webhooks/stripe', (_req, res) => res.json({ ok: true }));
  app.get('/api/dashboard', (_req, res) => res.json({ ok: true }));
  return app;
}

describe('rate limits', () => {
  it('le limiteur global compte les routes ordinaires par IP', async () => {
    const app = build();
    expect((await request(app).get('/api/dashboard')).status).toBe(200);
    expect((await request(app).get('/api/dashboard')).status).toBe(200);
    expect((await request(app).get('/api/dashboard')).status).toBe(429);
  });

  it('le pont voix ne consomme PAS le quota global par IP', async () => {
    const app = build();
    for (let i = 0; i < 3; i++) {
      expect((await request(app).get('/api/voice-core/ping').set('x-api-key', 'k1')).status).toBe(200);
    }
    // Le quota global de cette IP est intact.
    expect((await request(app).get('/api/dashboard')).status).toBe(200);
  });

  it('les webhooks sortent du limiteur global', async () => {
    const app = build();
    for (let i = 0; i < 5; i++) expect((await request(app).post('/api/webhooks/stripe')).status).toBe(200);
  });

  it('le pont a son propre plafond, compté par clé et non par IP', async () => {
    const app = build();
    for (let i = 0; i < 3; i++) {
      expect((await request(app).get('/api/voice-core/ping').set('x-api-key', 'k1')).status).toBe(200);
    }
    const refus = await request(app).get('/api/voice-core/ping').set('x-api-key', 'k1');
    expect(refus.status).toBe(429);
    expect(refus.body).toEqual({ error: 'voice_core_rate_limited' });
    // Une autre clé, même IP : son propre compteur.
    expect((await request(app).get('/api/voice-core/ping').set('x-api-key', 'k2')).status).toBe(200);
  });

  it('server.ts monte bien ces limiteurs et plus l’ancien limiteur global sans exemption', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const src = readFileSync(join(__dirname, '../../server.ts'), 'utf8');
    expect(src).toContain("app.use('/api/voice-core', createVoiceCoreLimiter())");
    expect(src).toContain("app.use('/api/', createApiLimiter())");
    expect(src).not.toMatch(/app\.use\('\/api\/', limiter\)/);
  });
});
