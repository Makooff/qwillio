import { describe, expect, it } from 'vitest';
import {
  asCallerLanguage,
  callerLanguageSettings,
  callerLanguagesPayload,
  languageOpener,
  parseCallerLanguages,
} from '../caller-languages';
import { validateVoiceCompletionPayload } from '../../services/voice/voice-completion-inbox.service';
import { mergeVapiConfig } from '../../controllers/client-dashboard.controller';

describe('callerLanguageSettings', () => {
  it('defaults to the client locale alone, auto off (behaviour unchanged)', () => {
    expect(callerLanguageSettings({ agentLanguage: 'fr', vapiConfig: {} }))
      .toEqual({ primary: 'fr', languages: ['fr'], auto: false });
    expect(callerLanguageSettings({ agentLanguage: null, country: 'BE', vapiConfig: null }))
      .toEqual({ primary: 'fr', languages: ['fr'], auto: false });
  });

  it('keeps the primary language first even if the client unticked it', () => {
    const s = callerLanguageSettings({ agentLanguage: 'fr', vapiConfig: { callerLanguages: ['nl', 'en'], autoLanguage: true } });
    expect(s.languages).toEqual(['fr', 'nl', 'en']);
    expect(s.auto).toBe(true);
  });

  it('auto needs at least two languages', () => {
    expect(callerLanguageSettings({ agentLanguage: 'nl', vapiConfig: { callerLanguages: ['nl'], autoLanguage: true } }).auto)
      .toBe(false);
  });

  it('an unreadable list falls back to the primary language, never to a guess', () => {
    const s = callerLanguageSettings({ agentLanguage: 'en', vapiConfig: { callerLanguages: ['de'], autoLanguage: true } });
    expect(s).toEqual({ primary: 'en', languages: ['en'], auto: false });
  });

  it('autoLanguage must be literally true', () => {
    expect(callerLanguageSettings({ agentLanguage: 'fr', vapiConfig: { callerLanguages: ['fr', 'nl'], autoLanguage: 'yes' } }).auto)
      .toBe(false);
  });
});

describe('parseCallerLanguages', () => {
  it('accepts a subset, dedupes, rejects anything else', () => {
    expect(parseCallerLanguages(['fr', 'nl', 'fr'])).toEqual(['fr', 'nl']);
    expect(parseCallerLanguages([])).toEqual([]);
    expect(parseCallerLanguages(['fr', 'de'])).toBeNull();
    expect(parseCallerLanguages('fr')).toBeNull();
    expect(parseCallerLanguages(['fr', 'nl', 'en', 'fr'])).toBeNull();
  });
});

describe('callerLanguagesPayload (voice-core context)', () => {
  it('exposes, per language, greeting, opener, voice key and prompt language', () => {
    const p = callerLanguagesPayload(
      { language: 'fr', businessName: 'Cabinet Dupont', callerLanguages: ['fr', 'nl'], autoLanguage: true },
      'Bonjour, cabinet Dupont, que puis-je pour vous ?',
    );
    expect(p.auto).toBe(true);
    expect(p.primary).toBe('fr');
    expect(p.languages).toEqual([
      { code: 'fr', greeting: 'Bonjour, cabinet Dupont, que puis-je pour vous ?', opener: 'Bonjour, Cabinet Dupont.',
        voiceKey: 'VC_TTS_VOICE_FR', promptLanguage: 'fr' },
      { code: 'nl', greeting: null, opener: 'Goedendag, Cabinet Dupont.', voiceKey: 'VC_TTS_VOICE_NL', promptLanguage: 'nl' },
    ]);
  });

  it('an old profile without the fields yields the primary language only, auto off', () => {
    const p = callerLanguagesPayload({ language: 'nl', businessName: 'Bakkerij' }, null);
    expect(p.auto).toBe(false);
    expect(p.languages.map((l) => l.code)).toEqual(['nl']);
  });

  it('a client opener wins over the composed one', () => {
    expect(languageOpener('nl', 'X', { nl: 'Dag, bakkerij X.' })).toBe('Dag, bakkerij X.');
    expect(languageOpener('en', '', null)).toBe('Hello.');
  });
});

describe('end-of-call callerLanguage', () => {
  const base = { room: 'r1', clientId: 'c1' };
  it('is kept when valid and normalised', () => {
    expect(validateVoiceCompletionPayload({ ...base, callerLanguage: 'nl-BE' }).callerLanguage).toBe('nl');
  });
  it('is dropped, not fatal, when invalid', () => {
    const p = validateVoiceCompletionPayload({ ...base, callerLanguage: 'de' });
    expect(p.callerLanguage).toBeUndefined();
    expect(p.room).toBe('r1');
  });
  it('asCallerLanguage refuses prefixes that are not a language', () => {
    expect(asCallerLanguage('english')).toBeNull();
    expect(asCallerLanguage('FR')).toBe('fr');
  });
});

describe('vapiConfig merge keeps the language settings (6sexies)', () => {
  it('an unrelated save does not erase them, null removes them', () => {
    const cur = { callerLanguages: ['fr', 'nl'], autoLanguage: true, customLlm: false };
    expect(mergeVapiConfig(cur, { recordCalls: false })).toMatchObject({ callerLanguages: ['fr', 'nl'], autoLanguage: true });
    expect(mergeVapiConfig(cur, { autoLanguage: null })).not.toHaveProperty('autoLanguage');
  });
});
