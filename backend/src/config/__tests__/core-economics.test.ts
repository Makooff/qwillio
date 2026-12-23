import { describe, expect, it } from 'vitest';
import { LLM_RATES, STT_RATES, TTS_RATES, coreCallCost, rateFor } from '../core-economics';
import { normaliserUsage } from '../../services/voice/voice-completion-inbox.service';

describe('core-economics', () => {
  it('chaque tarif porte sa source', () => {
    for (const r of Object.values(LLM_RATES)) {
      for (const u of [r.input, r.output, r.cachedInput]) expect(u.source.length).toBeGreaterThan(10);
    }
    for (const r of [...Object.values(STT_RATES), ...Object.values(TTS_RATES)]) {
      expect(r.source.length).toBeGreaterThan(10);
    }
  });

  it('reconnaît un nom servi daté, préfixé par le fournisseur, au plus long préfixe', () => {
    expect(rateFor(LLM_RATES, 'openai/gpt-4.1-mini-2025-04-14')).toBe(LLM_RATES['gpt-4.1-mini']);
    expect(rateFor(LLM_RATES, 'gpt-4.1-nano')).toBe(LLM_RATES['gpt-4.1-nano']);
    expect(rateFor(LLM_RATES, 'gpt-4.1')).toBeNull();
    expect(rateFor(LLM_RATES, 'gpt-4.1-minimal')).toBeNull();
    expect(rateFor(STT_RATES, 'deepgram/nova-3')).toBe(STT_RATES['nova-3']);
  });

  it('calcule un appel entièrement connu, cache de préfixe compris', () => {
    const c = coreCallCost({
      llmInputTokens: 1_000_000, llmCachedTokens: 500_000, llmOutputTokens: 100_000, sttSeconds: 60,
      models: { llm: 'gpt-4.1-mini', stt: 'nova-3' },
    });
    expect(c.llmUsd).toBeCloseTo(0.5 * 0.40 + 0.5 * 0.10 + 0.1 * 1.60, 10);
    expect(c.sttUsd).toBeCloseTo(0.0077, 10);
    expect(c.ttsUsd).toBe(0);
    expect(c.totalUsd).toBeCloseTo(c.partialUsd, 10);
    expect(c.unknown).toEqual([]);
  });

  it('un tarif inconnu rend null et NOMME le poste, jamais une estimation', () => {
    const c = coreCallCost({
      llmInputTokens: 1000, llmOutputTokens: 100, ttsChars: 900,
      models: { llm: 'gpt-4.1-mini', tts: 'sonic-2' },
    });
    expect(c.ttsUsd).toBeNull();
    expect(c.totalUsd).toBeNull();
    expect(c.unknown).toEqual(['tts:sonic-2']);
    expect(c.partialUsd).toBeGreaterThan(0);
  });

  it('un usage sans modèle nommé ne se chiffre pas', () => {
    const c = coreCallCost({ llmInputTokens: 10 });
    expect(c.llmUsd).toBeNull();
    expect(c.unknown[0]).toMatch(/^llm:/);
  });
});

describe("normalisation de l'usage remonté", () => {
  it('garde les clés connues, écarte le reste sans refuser', () => {
    expect(normaliserUsage({
      llmInputTokens: 12, llmOutputTokens: -1, sttSeconds: 'x', ttsChars: 40, pirate: 1,
      models: { llm: 'gpt-4.1-mini', stt: 'a\u0000b', autre: 'x' },
    })).toEqual({ llmInputTokens: 12, ttsChars: 40, models: { llm: 'gpt-4.1-mini' } });
  });

  it('rien de lisible : pas de clé du tout', () => {
    expect(normaliserUsage(null)).toBeUndefined();
    expect(normaliserUsage({ llmInputTokens: Number.NaN })).toBeUndefined();
  });
});
