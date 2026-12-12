import crypto from 'crypto';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { encryptSecret, decryptSecret } from '../services/mfa.service';

/**
 * Le coffre des identifiants d'agenda tiers (Calendly, Cal.com).
 *
 * Même chiffrement que le secret MFA (AES-256-GCM, `v1.<iv>.<tag>.<chiffré>`),
 * mais une clé DISTINCTE: une fuite de l'une ne doit pas ouvrir l'autre.
 * `INTEGRATION_ENCRYPTION_KEY` en hex (64) ou base64 (32 octets); toute autre
 * chaîne est condensée. Absente, la clé est dérivée de `JWT_SECRET` avec un
 * avertissement, sur le modèle de `MFA_ENCRYPTION_KEY`.
 */
let warned = false;

export function integrationKey(): Buffer {
  const raw = (process.env.INTEGRATION_ENCRYPTION_KEY || '').trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, 'hex');
    const b64 = Buffer.from(raw, 'base64');
    if (b64.length === 32 && /^[A-Za-z0-9+/]+=*$/.test(raw)) return b64;
    return crypto.createHash('sha256').update(raw).digest();
  }
  if (!warned) {
    warned = true;
    logger.warn('[integrations] INTEGRATION_ENCRYPTION_KEY absente: clé dérivée de JWT_SECRET. Posez une clé distincte de 32 octets.');
  }
  return crypto.createHash('sha256').update(`qwillio-integrations:${env.JWT_SECRET}`).digest();
}

export function sealJson(value: unknown, key: Buffer = integrationKey()): string {
  return encryptSecret(JSON.stringify(value), key);
}

/** `null` quand la valeur est absente ou illisible: un identifiant qu'on ne sait
 *  pas relire vaut un agenda débranché, jamais une exception au milieu d'un appel. */
export function openJson<T>(stored: string | null | undefined, key: Buffer = integrationKey()): T | null {
  if (!stored) return null;
  try {
    return JSON.parse(decryptSecret(stored, key)) as T;
  } catch {
    return null;
  }
}
