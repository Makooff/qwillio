import { describe, it, expect } from 'vitest';
import { portalStrings, pt, portalI18n, portalLang } from './index';

const entries = Object.entries(portalStrings);

describe('textes du portail', () => {
  it('chaque clé française a son néerlandais et son anglais, non vides', () => {
    const missing = entries.filter(([, e]) => !e.fr.trim() || !e.nl.trim() || !e.en.trim()).map(([k]) => k);
    expect(missing).toEqual([]);
  });

  it('aucun tiret cadratin, dans aucune langue', () => {
    const bad = entries.filter(([, e]) => [e.fr, e.nl, e.en].some((v) => v.includes('—'))).map(([k]) => k);
    expect(bad).toEqual([]);
  });

  it('les variables sont les mêmes dans les trois langues', () => {
    const vars = (v: string) => (v.match(/\{(\w+)\}/g) ?? []).sort().join(',');
    const bad = entries.filter(([, e]) => vars(e.fr) !== vars(e.nl) || vars(e.fr) !== vars(e.en)).map(([k]) => k);
    expect(bad).toEqual([]);
  });

  it('le néerlandais vouvoie (u), il ne tutoie pas (je, jij)', () => {
    const bad = entries.filter(([, e]) => /\b(jij|jou|jouw)\b/i.test(e.nl) || /(^|\s)je\s/i.test(e.nl)).map(([k]) => k);
    expect(bad).toEqual([]);
  });

  it('interpole et retombe sur le français pour une langue inconnue', () => {
    expect(pt('team.toast.sent', 'nl', { email: 'a@b.be' })).toBe('Uitnodiging verstuurd naar a@b.be');
    expect(portalLang('de')).toBe('fr');
    expect(portalLang('nl')).toBe('nl');
  });

  it('formate les dates et montants en nl-BE et fr-BE', () => {
    const d = new Date(Date.UTC(2026, 2, 5, 12));
    expect(portalI18n('nl').date(d)).toMatch(/maart/);
    expect(portalI18n('fr').date(d)).toMatch(/mars/);
    expect(portalI18n('nl').eur(1234.5)).toMatch(/€/);
  });
});
