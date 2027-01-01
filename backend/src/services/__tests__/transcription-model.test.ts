import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/env', () => ({ env: { OPENAI_API_KEY: 'k' } }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { transcriptionService } from '../transcription.service';

/** `whisper-1` s'arrête le 26/02/2027. Ce fichier garde le remplacement. */
const fetchMock = vi.fn();
const sent = (i: number) => fetchMock.mock.calls[i][1].body as FormData;
const ok = (text: string) => new Response(JSON.stringify({ text }), { status: 200 });

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2027-01-10T10:00:00Z')); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('le modèle de transcription', () => {
  it('demande le nouveau modèle, avec `languages[]` et jamais `language`', async () => {
    fetchMock.mockResolvedValue(ok('Bonjour'));
    expect(await transcriptionService.transcribe(Buffer.from('x'), 'audio/mp4', 'fr-BE', { prompt: 'Un appel', keywords: ['Qwillio', 'Garage <Peeters>\n'] })).toEqual({ text: 'Bonjour', language: 'fr' });
    const form = sent(0);
    expect(form.get('model')).toBe('gpt-transcribe');
    expect(form.getAll('languages[]')).toEqual(['fr']);
    expect(form.has('language')).toBe(false);
    // Un chevron ou un retour à la ligne ferait refuser toute la demande.
    expect(form.getAll('keywords[]')).toEqual(['Qwillio', 'Garage  Peeters']);
    expect((form.get('file') as File).name).toBe('dictation.mp4');
  });

  it('se rabat sur l’ancien modèle tant qu’il répond, et plus après son arrêt', async () => {
    fetchMock.mockResolvedValueOnce(new Response('bad format', { status: 400 })).mockResolvedValueOnce(ok('Salut'));
    expect((await transcriptionService.transcribe(Buffer.from('x'), 'audio/ogg', 'fr')).text).toBe('Salut');
    expect(sent(1).get('model')).toBe('whisper-1');
    expect(sent(1).get('language')).toBe('fr');

    vi.setSystemTime(new Date('2027-02-26T00:00:00Z'));
    fetchMock.mockReset().mockResolvedValue(new Response('bad format', { status: 400 }));
    await expect(transcriptionService.transcribe(Buffer.from('x'), 'audio/ogg', 'fr')).rejects.toThrow('transcription_failed');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ne repaie pas un second essai quand le crédit est épuisé', async () => {
    fetchMock.mockResolvedValue(new Response('quota', { status: 429 }));
    await expect(transcriptionService.transcribe(Buffer.from('x'), 'audio/webm')).rejects.toThrow('transcription_failed');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('un envoi en octets bruts va jusqu’à 25 Mo, la dictée du portail reste à 6', async () => {
    fetchMock.mockResolvedValue(ok('long'));
    const big = Buffer.alloc(7 * 1024 * 1024);
    await expect(transcriptionService.transcribe(big, 'audio/webm')).rejects.toThrow('audio_too_large');
    expect((await transcriptionService.transcribe(big, 'audio/webm', 'fr', { maxBytes: 25 * 1024 * 1024 })).text).toBe('long');
  });
});
