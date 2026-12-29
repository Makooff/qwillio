import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';

const { error } = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error, debug: vi.fn() } }));
import { NEUTRAL_ERROR, publicErrorMessage } from '../public-error';
import { sameSecret } from '../same-secret';

describe('publicErrorMessage', () => {
  it('garde les phrases et les codes que nous avons écrits', () => {
    for (const m of ['Client not found', 'Already on this plan', 'extraction_failed', 'elevenlabs_key_missing',
      'Slug invalide (3-30 chars, lowercase, hyphens only)', 'Webhook URL must use HTTPS']) {
      expect(publicErrorMessage(new Error(m))).toBe(m);
    }
  });

  it('masque ce qui décrit nos serveurs, et le journalise', () => {
    const prisma = Object.assign(new Error('Unique failed'), { code: 'P2002' });
    for (const e of [
      prisma,
      new Error('Invalid `prisma.client.findUnique()` invocation:\n\nCan\'t reach database server'),
      new Error('getaddrinfo ENOTFOUND ep-x.eu-central-1.aws.neon.tech'),
      new Error('connect ECONNREFUSED 10.0.0.4:5432'),
      new Error('OPENAI_API_KEY missing'),
      new Error('HubSpot API 401: nope'),
      new TypeError('x is not a function'),
      new Error("Cannot read properties of undefined (reading '0')"),
      null, undefined, 'texte',
    ]) {
      error.mockClear();
      expect(publicErrorMessage(e)).toBe(NEUTRAL_ERROR);
      expect(error).toHaveBeenCalledOnce();
    }
  });

  it('lit la première erreur Zod, jamais le tableau JSON', () => {
    const r = z.object({ email: z.string().email('Email invalide') }).safeParse({ email: 'x' });
    expect(publicErrorMessage(r.error)).toBe('email: Email invalide');
  });
});

describe('les routes ne rendent plus une erreur brute', () => {
  /* Écrans de diagnostic réservés à l'admin, et l'accusé de signature Stripe. */
  const ADMIN = new Set(['admin.routes.ts', 'admin-agents.controller.ts', 'voice-lab.controller.ts', 'webhooks.controller.ts']);
  it('aucune réponse 400 ou 500 ne porte error.message', () => {
    const root = path.join(__dirname, '../..');
    const bad: string[] = [];
    for (const dir of ['controllers', 'routes', 'middleware']) {
      for (const f of fs.readdirSync(path.join(root, dir)).filter(n => n.endsWith('.ts') && !ADMIN.has(n))) {
        fs.readFileSync(path.join(root, dir, f), 'utf8').split('\n').forEach((line, i) => {
          if (line.includes('instanceof WebhookInputError')) return; // un message que nous écrivons
          if (/status\((400|500)\)\.json\(.*(\b(err|error|e)\??\.message|String\((err|error|e)\))/.test(line)) bad.push(`${dir}/${f}:${i + 1}`);
        });
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('sameSecret', () => {
  it("n'accepte que l'égalité exacte, et jamais deux absences", () => {
    expect(sameSecret('abc', 'abc')).toBe(true);
    expect(sameSecret('abc', 'abd')).toBe(false);
    expect(sameSecret('abc', 'abcd')).toBe(false);
    expect(sameSecret('', '')).toBe(false);
    expect(sameSecret(undefined, null)).toBe(false);
    expect(sameSecret(['abc'], 'abc')).toBe(false);
  });
});
