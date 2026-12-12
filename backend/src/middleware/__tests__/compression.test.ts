import express from 'express';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { compressionMiddleware } from '../compression.middleware';

const big = { rows: Array.from({ length: 200 }, (_, i) => ({ i, transcript: 'Bonjour, je voudrais un rendez-vous.' })) };

function app() {
  const a = express();
  a.use(compressionMiddleware);
  a.get('/api/my-dashboard/calls', (_req, res) => res.json(big));
  a.get('/api/voice-core/context/by-number/1', (_req, res) => res.json(big));
  a.get('/api/my-dashboard/assistant/chat/stream', (_req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.flushHeaders();
    res.write(`data: ${JSON.stringify(big)}\n\n`);
    res.end();
  });
  a.get('/tiny', (_req, res) => res.json({ ok: true }));
  return a;
}

describe('compressionMiddleware', () => {
  it('compresse une grosse réponse JSON du portail', async () => {
    const r = await request(app()).get('/api/my-dashboard/calls').set('Accept-Encoding', 'gzip');
    expect(r.headers['content-encoding']).toBe('gzip');
    expect(r.body.rows).toHaveLength(200);
  });

  it('ne compresse JAMAIS un flux SSE (sinon zlib le met en tampon)', async () => {
    const r = await request(app()).get('/api/my-dashboard/assistant/chat/stream').set('Accept-Encoding', 'gzip');
    expect(r.headers['content-encoding']).toBeUndefined();
  });

  it('laisse le pont voice-core tel quel', async () => {
    const r = await request(app()).get('/api/voice-core/context/by-number/1').set('Accept-Encoding', 'gzip');
    expect(r.headers['content-encoding']).toBeUndefined();
  });

  it('ne compresse pas une petite réponse (sous le seuil)', async () => {
    const r = await request(app()).get('/tiny').set('Accept-Encoding', 'gzip');
    expect(r.headers['content-encoding']).toBeUndefined();
  });

  it('ne compresse pas une requête Range', async () => {
    const r = await request(app()).get('/api/my-dashboard/calls').set('Accept-Encoding', 'gzip').set('Range', 'bytes=0-10');
    expect(r.headers['content-encoding']).toBeUndefined();
  });
});
