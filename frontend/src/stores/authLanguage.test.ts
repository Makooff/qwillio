import { describe, it, expect, beforeEach } from 'vitest';
import { adoptUserLanguage } from './authStore';
import { useLang } from './langStore';

describe('la langue enregistrée sur le compte suit la personne', () => {
  beforeEach(() => useLang.setState({ lang: 'fr' }));

  it('adopte la langue de la fiche utilisateur', () => {
    adoptUserLanguage({ id: 'u1', language: 'nl' });
    expect(useLang.getState().lang).toBe('nl');
    expect(localStorage.getItem('qwillio-lang')).toBe('nl');
  });

  it('une fiche sans langue, ou avec une langue inconnue, ne change rien', () => {
    adoptUserLanguage({ id: 'u1', language: null });
    adoptUserLanguage({ id: 'u1', language: 'de' });
    adoptUserLanguage(null);
    expect(useLang.getState().lang).toBe('fr');
  });
});
