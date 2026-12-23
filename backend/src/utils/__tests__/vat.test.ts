import { describe, it, expect } from 'vitest';
import { checkVat, isValidBelgianVat } from '../vat';

describe('TVA', () => {
  it('valide la clé de contrôle belge', () => {
    expect(isValidBelgianVat('BE0123456749')).toBe(true);
    expect(isValidBelgianVat('BE0123456748')).toBe(false);
    expect(isValidBelgianVat('BE2123456749')).toBe(false);
  });
  it('normalise la saisie et accepte le vide', () => {
    expect(checkVat('BE 0123.456.749')).toEqual({ ok: true, value: 'BE0123456749' });
    expect(checkVat('')).toEqual({ ok: true, value: null });
    expect(checkVat('BE 0123.456.748')).toEqual({ ok: false, error: 'vat_be_checksum' });
    expect(checkVat('FR40303265045')).toEqual({ ok: true, value: 'FR40303265045' });
    expect(checkVat('12')).toEqual({ ok: false, error: 'vat_invalid' });
  });
});
