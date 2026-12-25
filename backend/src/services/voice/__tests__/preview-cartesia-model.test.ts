import { beforeEach, describe, expect, it, vi } from 'vitest';

/** L'extrait à écouter porte le modèle du moteur vocal, pas celui de Vapi. */
const envState = vi.hoisted(() => ({
  ELEVENLABS_API_KEY: '', VOICE_PREVIEW_PROVIDER: '11labs', VOICE_TTS_MODEL: 'x',
  VOICE_TTS_PROVIDER: 'cartesia', CARTESIA_API_KEY: 'k', CARTESIA_VOICES: '',
  CARTESIA_DEFAULT_VOICE_ID: '', CARTESIA_MODEL: 'sonic-3.5', CARTESIA_PREVIEW_MODEL: 'sonic-3.6',
}));
vi.mock('../../../config/env', () => ({ env: envState }));
vi.mock('../../../config/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() },
}));
vi.mock('fs/promises', () => ({
  mkdir: vi.fn(async () => undefined),
  readFile: vi.fn(async () => { throw new Error('ENOENT'); }),
  writeFile: vi.fn(async () => undefined),
}));

const { previewAudioService, previewKey } = await import('../preview-audio.service');
const req = {
  voiceId: 'ca_marie', text: 'Bonjour', stability: 0.4, similarityBoost: 0.8, style: 0.4,
  voiceProvider: 'cartesia' as const, lang: 'fr' as const,
};

function reponses(...statuts: number[]) {
  const modeles: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
    modeles.push(JSON.parse(init.body).model_id);
    const status = statuts.shift() ?? 200;
    return { ok: status === 200, status, text: async () => 'refus',
             arrayBuffer: async () => new Uint8Array([1, 2]).buffer };
  }));
  return modeles;
}

beforeEach(() => {
  previewAudioService.clear();
  envState.CARTESIA_PREVIEW_MODEL = 'sonic-3.6';
});

describe("le modèle de l'extrait Cartesia", () => {
  it('demande sonic-3.6', async () => {
    const modeles = reponses(200);
    await previewAudioService.get(req);
    expect(modeles).toEqual(['sonic-3.6']);
  });

  it("repart sur l'ancien modèle si Cartesia refuse le nouveau", async () => {
    const modeles = reponses(400, 200);
    await previewAudioService.get(req);
    expect(modeles).toEqual(['sonic-3.6', 'sonic-3.5']);
  });

  it('ne réessaie pas quand la clé est refusée', async () => {
    const modeles = reponses(401);
    await expect(previewAudioService.get(req)).rejects.toThrow('cartesia_tts_failed');
    expect(modeles).toEqual(['sonic-3.6']);
  });

  it('un autre modèle est un autre extrait en cache', () => {
    const avant = previewKey(req);
    envState.CARTESIA_PREVIEW_MODEL = 'sonic-3.5';
    expect(previewKey(req)).not.toBe(avant);
  });
});
