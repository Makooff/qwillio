/** Partagé par les pages publiques d'un commerce (réservation, chat). */

export type Lang = 'fr' | 'nl' | 'en';

export function pickLang(param: string | null, browser: string | undefined): Lang {
  const s = (param || browser || '').toLowerCase().slice(0, 2);
  return s === 'nl' ? 'nl' : s === 'en' ? 'en' : 'fr';
}

/** Texte lisible sur la couleur du commerce: noir sur une couleur claire, blanc sinon. */
export function inkOn(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return l > 0.4 ? '#1D1D1F' : '#ffffff';
}

