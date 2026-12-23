import { describe, expect, it } from 'vitest';
import { documentLangFor } from './useDocumentLang';

describe('documentLangFor (<html lang>, WCAG 3.1.1)', () => {
  it('le préfixe /nl donne nl, quelle que soit la langue mémorisée', () => {
    expect(documentLangFor('/nl', 'fr')).toBe('nl');
    expect(documentLangFor('/nl/pricing', 'en')).toBe('nl');
  });
  it('les préfixes /fr et /en', () => {
    expect(documentLangFor('/fr/faq', 'en')).toBe('fr');
    expect(documentLangFor('/en', 'fr')).toBe('en');
  });
  it('sans préfixe, la langue du site', () => {
    expect(documentLangFor('/pricing', 'en')).toBe('en');
    expect(documentLangFor('/', 'fr')).toBe('fr');
    expect(documentLangFor('/', 'nl')).toBe('nl');
  });
  it('un chemin qui commence seulement par les lettres ne compte pas', () => {
    expect(documentLangFor('/nlx', 'fr')).toBe('fr');
  });
});
