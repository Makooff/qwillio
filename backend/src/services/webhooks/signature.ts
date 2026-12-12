import crypto from 'crypto';

/**
 * Signature des webhooks sortants.
 *
 * Schéma: HMAC-SHA256 du texte `${timestamp}.${corps brut}`, avec le secret
 * du point de terminaison. L'en-tête porte les deux:
 *
 *   Qwillio-Signature: t=1733390000,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e77a0e56ff536d0ce8e108d8bd
 *
 * Le timestamp est DANS ce qui est signé: sans lui, une requête interceptée
 * se rejouerait indéfiniment. Le destinataire refuse une signature trop
 * vieille (`DEFAULT_TOLERANCE_SECONDS`).
 */

export const SIGNATURE_HEADER = 'Qwillio-Signature';
export const EVENT_HEADER = 'Qwillio-Event';
export const DELIVERY_HEADER = 'Qwillio-Delivery';
export const DEFAULT_TOLERANCE_SECONDS = 300;
export const SECRET_PREFIX = 'whsec_';

export function generateWebhookSecret(): string {
  return SECRET_PREFIX + crypto.randomBytes(24).toString('base64url');
}

/** Ce qui reste affichable d'un secret: le préfixe et les quatre derniers caractères. */
export function secretHint(secret: string): string {
  return `${SECRET_PREFIX}…${secret.slice(-4)}`;
}

export function computeSignature(secret: string, timestamp: number, rawBody: string): string {
  return crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`, 'utf8').digest('hex');
}

export function signatureHeader(secret: string, rawBody: string, timestamp: number = Math.floor(Date.now() / 1000)): string {
  return `t=${timestamp},v1=${computeSignature(secret, timestamp, rawBody)}`;
}

export function parseSignatureHeader(header: string | null | undefined): { timestamp: number; signatures: string[] } | null {
  if (!header) return null;
  let timestamp = NaN;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [k, v] = part.trim().split('=', 2);
    if (k === 't') timestamp = Number(v);
    else if (k === 'v1' && v) signatures.push(v);
  }
  if (!Number.isInteger(timestamp) || signatures.length === 0) return null;
  return { timestamp, signatures };
}

export type VerifyResult = { ok: true } | { ok: false; reason: 'malformed' | 'expired' | 'mismatch' };

/**
 * La vérification que nous documentons pour les clients, et que nos tests
 * rejouent: comparaison à temps constant, fenêtre de tolérance dans les
 * deux sens (une horloge en avance ne doit pas ouvrir une fenêtre infinie).
 */
export function verifySignature(
  secret: string,
  header: string | null | undefined,
  rawBody: string,
  opts: { toleranceSeconds?: number; nowSeconds?: number } = {},
): VerifyResult {
  const parsed = parseSignatureHeader(header);
  if (!parsed) return { ok: false, reason: 'malformed' };
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = opts.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  if (Math.abs(now - parsed.timestamp) > tolerance) return { ok: false, reason: 'expired' };
  const expected = Buffer.from(computeSignature(secret, parsed.timestamp, rawBody), 'hex');
  const match = parsed.signatures.some(sig => {
    if (!/^[0-9a-f]+$/i.test(sig)) return false;
    const given = Buffer.from(sig, 'hex');
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  });
  return match ? { ok: true } : { ok: false, reason: 'mismatch' };
}
