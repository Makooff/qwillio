/**
 * Numéro de TVA, forme compacte (`BE0123456749`).
 *
 * Belgique: BE + 10 chiffres commençant par 0 ou 1, et les deux derniers
 * valent 97 - (les huit premiers modulo 97). Un numéro faux ne se voit qu'au
 * moment où la facture part, chez le comptable: la clé de contrôle l'arrête à
 * la saisie. Les autres pays de l'UE gardent le contrôle de forme générique.
 */
export function normalizeVat(raw: unknown): string {
  return String(raw ?? '').replace(/[\s.\-]/g, '').toUpperCase();
}

export function isValidBelgianVat(compact: string): boolean {
  const m = /^BE([01]\d{9})$/.exec(compact);
  if (!m) return false;
  const digits = m[1];
  const base = Number(digits.slice(0, 8));
  const check = Number(digits.slice(8));
  return 97 - (base % 97) === check;
}

export type VatCheck = { ok: true; value: string | null } | { ok: false; error: 'vat_invalid' | 'vat_be_checksum' };

export function checkVat(raw: unknown): VatCheck {
  const v = normalizeVat(raw);
  if (!v) return { ok: true, value: null };
  if (v.startsWith('BE')) return isValidBelgianVat(v) ? { ok: true, value: v } : { ok: false, error: 'vat_be_checksum' };
  return /^[A-Z]{2}[A-Z0-9]{2,13}$/.test(v) ? { ok: true, value: v } : { ok: false, error: 'vat_invalid' };
}
