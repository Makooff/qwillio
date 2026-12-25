import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../config/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
import { chatParams, liveModel, TEXT_MODEL } from '../openai-chat';

const BEFORE = Date.UTC(2027, 0, 13, 23, 59);
const AFTER = Date.UTC(2027, 0, 14);

describe('liveModel', () => {
  it.each(['gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4o-2024-11-20', 'gpt-4.1-mini-2025-04-14'])(
    '%s sert jusqu\'à la veille, puis est remplacé', (m) => {
      expect(liveModel(m, BEFORE)).toBe(m);
      expect(liveModel(m, AFTER)).toBe(TEXT_MODEL);
    });
  it('gpt-4.1-nano est déjà arrêté', () => expect(liveModel('gpt-4.1-nano', BEFORE)).toBe(TEXT_MODEL));
  it('laisse tout autre nom', () => {
    for (const m of [TEXT_MODEL, 'gpt-5.4-mini', 'gpt-4o-mini-transcribe', 'gpt-4o-realtime-preview-2024-12-17']) expect(liveModel(m, AFTER)).toBe(m);
  });
});

describe('chatParams', () => {
  const form = { messages: [], max_tokens: 40, temperature: 0.3, tools: [{}] };
  it('un modèle à raisonnement : effort none, max_completion_tokens', () => {
    expect(chatParams({ ...form })).toEqual({
      model: TEXT_MODEL, messages: [], tools: [{}], reasoning_effort: 'none', temperature: 0.3, max_completion_tokens: 40,
    });
  });
  it('sans température dès que le modèle raisonne', () => {
    expect(chatParams({ ...form, reasoning_effort: 'low' })).not.toHaveProperty('temperature');
  });
  it('un ancien modèle garde ses paramètres, jusqu\'à sa date', () => {
    expect(chatParams({ ...form, model: 'gpt-4o' }, BEFORE)).toEqual({ model: 'gpt-4o', messages: [], tools: [{}], temperature: 0.3, max_tokens: 40 });
    expect(chatParams({ ...form, model: 'gpt-4o' }, AFTER)).toMatchObject({ model: TEXT_MODEL, max_completion_tokens: 40 });
  });
});

describe('aucun autre fichier ne nomme un modèle arrêté', () => {
  const src = join(__dirname, '../../..');
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter(f => f.endsWith('.ts') && !f.includes('__tests__'));
  const code = (f: string) => readFileSync(join(src, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('ni un nom, ni un corps écrit à la main', () => {
    /* `core-economics` porte des TARIFS : les appels passés restent à chiffrer. */
    const allowed = new Set(['services/ai/openai-chat.ts', 'config/core-economics.ts']);
    const bad = files.filter(f => !allowed.has(relative('.', f)) && /'gpt-4(o|\.1)(-mini|-nano)?'/.test(code(f)));
    expect(bad).toEqual([]);
    const byHand = files.filter(f => code(f).includes('/v1/chat/completions') && !/chatBody|chatParams/.test(code(f)));
    /* La revue d'appels a sa propre politique de modèle, sans repli. */
    expect(byHand).toEqual(['services/voice/call-review.ts']);
  });

  it('les défauts de l\'environnement suivent', () => {
    const env = code('config/env.ts');
    expect(env).toContain(`VAPI_MODEL || '${TEXT_MODEL}'`);
    expect(env).toContain(`VOICE_SMALL_MODEL || '${TEXT_MODEL}'`);
  });
});
