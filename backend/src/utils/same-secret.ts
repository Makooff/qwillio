import crypto from 'crypto';

/**
 * Deux secrets sont-ils égaux, sans que le temps de réponse dise jusqu'où ils
 * le sont. On compare des condensats: `timingSafeEqual` lève sur deux longueurs
 * différentes, et la longueur du secret ne se dit pas non plus.
 */
export function sameSecret(given: unknown, expected: string | null | undefined): boolean {
  if (typeof given !== 'string' || !given || !expected) return false;
  const digest = (v: string) => crypto.createHash('sha256').update(v).digest();
  return crypto.timingSafeEqual(digest(given), digest(expected));
}
