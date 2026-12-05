import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

vi.mock('../../config/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const {
  voiceCoreAuth, voiceCoreJson, voiceCoreSignature, signerRequete, createIdempotency,
} = await import('../voice-core.middleware');

const CLE = 'cle-de-test-du-pont';

function build(handler?: express.RequestHandler) {
  const app = express();
  app.use('/api/voice-core', voiceCoreJson);
  app.use(express.json()); // le parseur global de server.ts, qui doit sauter
  const r = express.Router();
  r.use(voiceCoreAuth, voiceCoreSignature);
  const idem = createIdempotency();
  let n = 0;
  r.post('/bookings', idem, handler ?? ((req, res) => { n += 1; res.status(201).json({ id: `b${n}`, body: req.body }); }));
  r.get('/bookings/day', (_req, res) => res.json({ ok: true }));
  r.post('/boom', idem, (_req, res) => { n += 1; res.status(n === 1 ? 500 : 201).json({ n }); });
  app.use('/api/voice-core', r);
  return { app, compte: () => n };
}

function signe(methode: string, chemin: string, corps: string, ts = String(Math.floor(Date.now() / 1000))) {
  return { 'x-vc-timestamp': ts, 'x-vc-signature': signerRequete(CLE, ts, methode, chemin, corps) };
}

beforeEach(() => { process.env.VOICE_CORE_API_KEY = CLE; delete process.env.VOICE_CORE_REQUIRE_SIGNATURE; });
afterEach(() => { delete process.env.VOICE_CORE_API_KEY; delete process.env.VOICE_CORE_REQUIRE_SIGNATURE; });

describe('signature HMAC du worker', () => {
  const corps = '{ "clientId": "c1",  "name": "Polle é" }';

  it('sans en-têtes et sans obligation, la clé suffit (non cassant)', async () => {
    const { app } = build();
    const res = await request(app).post('/api/voice-core/bookings').set('x-api-key', CLE)
      .set('Content-Type', 'application/json').send(corps);
    expect(res.status).toBe(201);
  });

  it('accepte une signature juste sur les octets EXACTS, espaces et accents compris', async () => {
    const { app } = build();
    const res = await request(app).post('/api/voice-core/bookings').set('x-api-key', CLE)
      .set('Content-Type', 'application/json').set(signe('POST', '/api/voice-core/bookings', corps)).send(corps);
    expect(res.status).toBe(201);
    expect(res.body.body.name).toBe('Polle é');
  });

  it('refuse un corps modifié, même sémantiquement identique', async () => {
    const { app } = build();
    const res = await request(app).post('/api/voice-core/bookings').set('x-api-key', CLE)
      .set('Content-Type', 'application/json').set(signe('POST', '/api/voice-core/bookings', corps))
      .send(JSON.stringify(JSON.parse(corps)));
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('invalid_signature');
  });

  it('signe la requête GET avec sa chaîne de requête et un corps vide', async () => {
    const { app } = build();
    const chemin = '/api/voice-core/bookings/day?clientId=c1&date=2026-12-07';
    expect((await request(app).get(chemin).set('x-api-key', CLE).set(signe('GET', chemin, ''))).status).toBe(200);
    const autre = '/api/voice-core/bookings/day?clientId=c2&date=2026-12-07';
    expect((await request(app).get(autre).set('x-api-key', CLE).set(signe('GET', chemin, ''))).status).toBe(401);
  });

  it.each([-301, 301])('refuse hors de la fenêtre de 5 minutes (%s s)', async delta => {
    const { app } = build();
    const ts = String(Math.floor(Date.now() / 1000) + delta);
    const res = await request(app).post('/api/voice-core/bookings').set('x-api-key', CLE)
      .set('Content-Type', 'application/json').set(signe('POST', '/api/voice-core/bookings', corps, ts)).send(corps);
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('signature_expired');
  });

  it('refuse un en-tête seul ou une signature mal formée', async () => {
    const { app } = build();
    const res = await request(app).post('/api/voice-core/bookings').set('x-api-key', CLE)
      .set('x-vc-timestamp', String(Math.floor(Date.now() / 1000))).send({});
    expect(res.status).toBe(401);
  });

  it('VOICE_CORE_REQUIRE_SIGNATURE=true exige la signature', async () => {
    process.env.VOICE_CORE_REQUIRE_SIGNATURE = 'true';
    const { app } = build();
    const sans = await request(app).post('/api/voice-core/bookings').set('x-api-key', CLE).send({});
    expect(sans.status).toBe(401);
    expect(sans.body.error).toBe('signature_required');
    const avec = await request(app).post('/api/voice-core/bookings').set('x-api-key', CLE)
      .set('Content-Type', 'application/json').set(signe('POST', '/api/voice-core/bookings', corps)).send(corps);
    expect(avec.status).toBe(201);
  });

  it('la clé reste exigée avant la signature', async () => {
    const { app } = build();
    const res = await request(app).post('/api/voice-core/bookings')
      .set('Content-Type', 'application/json').set(signe('POST', '/api/voice-core/bookings', corps)).send(corps);
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('invalid_api_key');
  });
});

describe('X-Idempotency-Key', () => {
  it('un réessai rend la PREMIÈRE réponse sans réécrire', async () => {
    const { app, compte } = build();
    const envoi = () => request(app).post('/api/voice-core/bookings').set('x-api-key', CLE)
      .set('x-idempotency-key', 'resa-1').send({ clientId: 'c1', time: '09:00' });
    const a = await envoi();
    const b = await envoi();
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.body).toEqual(a.body);
    expect(b.headers['idempotent-replayed']).toBe('true');
    expect(compte()).toBe(1);
  });

  it('même clé, autre corps : 422', async () => {
    const { app } = build();
    await request(app).post('/api/voice-core/bookings').set('x-api-key', CLE)
      .set('x-idempotency-key', 'k').send({ time: '09:00' });
    const res = await request(app).post('/api/voice-core/bookings').set('x-api-key', CLE)
      .set('x-idempotency-key', 'k').send({ time: '10:00' });
    expect(res.status).toBe(422);
  });

  it('pendant que la première tourne : 409', async () => {
    let ouvrir!: () => void;
    const porte = new Promise<void>(r => { ouvrir = r; });
    const { app } = build(async (_req, res) => { await porte; res.status(201).json({ ok: true }); });
    const premiere = request(app).post('/api/voice-core/bookings').set('x-api-key', CLE)
      .set('x-idempotency-key', 'lent').send({ a: 1 }).then(r => r);
    await new Promise(r => setTimeout(r, 30));
    const seconde = await request(app).post('/api/voice-core/bookings').set('x-api-key', CLE)
      .set('x-idempotency-key', 'lent').send({ a: 1 });
    expect(seconde.status).toBe(409);
    ouvrir();
    expect((await premiere).status).toBe(201);
  });

  it("un 5xx n'est pas retenu : le réessai passe", async () => {
    const { app } = build();
    const envoi = () => request(app).post('/api/voice-core/boom').set('x-api-key', CLE)
      .set('x-idempotency-key', 'boom').send({});
    expect((await envoi()).status).toBe(500);
    expect((await envoi()).status).toBe(201);
  });

  it('sans en-tête, aucune déduplication', async () => {
    const { app, compte } = build();
    await request(app).post('/api/voice-core/bookings').set('x-api-key', CLE).send({ a: 1 });
    await request(app).post('/api/voice-core/bookings').set('x-api-key', CLE).send({ a: 1 });
    expect(compte()).toBe(2);
  });
});
