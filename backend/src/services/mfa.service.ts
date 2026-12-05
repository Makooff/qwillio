import crypto from 'crypto';
import { env } from '../config/env';
import { logger } from '../config/logger';

/**
 * Double authentification par application (TOTP, RFC 6238), écrite avec le
 * module `crypto` de Node: aucune dépendance de plus pour une primitive de
 * trente lignes, vérifiée contre les vecteurs de test des RFC 4226 et 6238
 * (`__tests__/mfa.test.ts`).
 *
 * Trois choix, chacun pour un risque précis:
 * - le secret est CHIFFRÉ en base (AES-256-GCM). Une copie de la base ne
 *   suffit pas à générer les codes; il faut aussi la clé, qui vit dans
 *   l'environnement de l'hébergeur.
 * - les codes de secours ne sont stockés que HACHÉS, comme un mot de passe,
 *   et chacun ne sert qu'une fois.
 * - un code accepté ne l'est qu'une fois (`mfaLastUsedStep`): un code lu par
 *   dessus l'épaule ne se rejoue pas dans les trente secondes qui suivent.
 */

// ─── Base32 (RFC 4648), le format que lisent les applications ─────────────
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error('invalid_base32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

// ─── HOTP / TOTP ───────────────────────────────────────────────────────────
export type HashAlgo = 'sha1' | 'sha256' | 'sha512';

/** RFC 4226. `counter` jusqu'à 2^53, largement au-delà de nos pas. */
export function hotp(key: Buffer, counter: number, digits = 6, algo: HashAlgo = 'sha1'): string {
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  msg.writeUInt32BE(counter >>> 0, 4);
  const mac = crypto.createHmac(algo, key).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const bin =
    ((mac[offset] & 0x7f) << 24) |
    ((mac[offset + 1] & 0xff) << 16) |
    ((mac[offset + 2] & 0xff) << 8) |
    (mac[offset + 3] & 0xff);
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export const TOTP_STEP_SECONDS = 30;

export function totpStep(timeMs: number = Date.now(), stepSeconds = TOTP_STEP_SECONDS): number {
  return Math.floor(timeMs / 1000 / stepSeconds);
}

/** RFC 6238. */
export function totp(key: Buffer, timeMs: number = Date.now(), digits = 6, algo: HashAlgo = 'sha1'): string {
  return hotp(key, totpStep(timeMs), digits, algo);
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/**
 * Vérifie un code à six chiffres avec une tolérance d'un pas de chaque côté
 * (horloge du téléphone en avance ou en retard de trente secondes). Rend le
 * pas accepté, ou `null`. Un pas inférieur ou égal à `lastUsedStep` est refusé.
 */
export function verifyTotp(
  base32Secret: string,
  code: string,
  opts: { timeMs?: number; window?: number; lastUsedStep?: number | null } = {},
): number | null {
  const digits = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(digits)) return null;
  const key = base32Decode(base32Secret);
  const now = totpStep(opts.timeMs ?? Date.now());
  const window = opts.window ?? 1;
  for (let delta = -window; delta <= window; delta++) {
    const step = now + delta;
    if (opts.lastUsedStep != null && step <= opts.lastUsedStep) continue;
    if (safeEqual(hotp(key, step), digits)) return step;
  }
  return null;
}

export function generateSecret(): string {
  return base32Encode(crypto.randomBytes(20)); // 160 bits, la taille de la RFC
}

/** L'adresse que lit un QR code ou que l'on colle dans l'application. */
export function otpauthUri(secret: string, accountEmail: string, issuer = 'Qwillio'): string {
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  const params = new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: '6', period: String(TOTP_STEP_SECONDS) });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// ─── Chiffrement du secret au repos ────────────────────────────────────────
let warnedKey = false;

/**
 * La clé de chiffrement. `MFA_ENCRYPTION_KEY` en hex (64) ou base64 (44) pour
 * 32 octets exacts; toute autre chaîne est condensée en SHA-256. Absente, elle
 * est dérivée de `JWT_SECRET`, avec un avertissement: le chiffrement tient
 * toujours, mais une fuite de `JWT_SECRET` emporterait alors les deux.
 */
export function encryptionKey(): Buffer {
  const raw = (process.env.MFA_ENCRYPTION_KEY || '').trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, 'hex');
    const b64 = Buffer.from(raw, 'base64');
    if (b64.length === 32 && /^[A-Za-z0-9+/]+=*$/.test(raw)) return b64;
    return crypto.createHash('sha256').update(raw).digest();
  }
  if (!warnedKey) {
    warnedKey = true;
    logger.warn('[mfa] MFA_ENCRYPTION_KEY absente: clé dérivée de JWT_SECRET. Posez une clé distincte de 32 octets.');
  }
  return crypto.createHash('sha256').update(`qwillio-mfa:${env.JWT_SECRET}`).digest();
}

/** `v1.<iv>.<tag>.<chiffré>`, en base64url. */
export function encryptSecret(plain: string, key: Buffer = encryptionKey()): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), enc.toString('base64url')].join('.');
}

export function decryptSecret(stored: string, key: Buffer = encryptionKey()): string {
  const [version, iv, tag, enc] = String(stored).split('.');
  if (version !== 'v1' || !iv || !tag || !enc) throw new Error('mfa_secret_unreadable');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(enc, 'base64url')), decipher.final()]).toString('utf8');
}

// ─── Codes de secours ──────────────────────────────────────────────────────
// Sans 0/O ni 1/I/L: un code recopié d'un papier ne doit pas être ambigu.
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const RECOVERY_CODE_COUNT = 10;

export function normaliseRecoveryCode(code: string): string {
  return String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashRecoveryCode(code: string): string {
  return crypto.createHash('sha256').update(`qwillio-recovery:${normaliseRecoveryCode(code)}`).digest('hex');
}

/** Dix codes `XXXXX-XXXXX`: les clairs pour l'affichage UNIQUE, les hachés pour la base. */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): { plain: string[]; hashed: string[] } {
  const plain: string[] = [];
  for (let i = 0; i < count; i++) {
    let s = '';
    for (let j = 0; j < 10; j++) s += RECOVERY_ALPHABET[crypto.randomInt(RECOVERY_ALPHABET.length)];
    plain.push(`${s.slice(0, 5)}-${s.slice(5)}`);
  }
  return { plain, hashed: plain.map(hashRecoveryCode) };
}

/** Rend la liste sans le code utilisé, ou `null` si le code n'en fait pas partie. */
export function consumeRecoveryCode(hashedCodes: string[], code: string): string[] | null {
  const normalised = normaliseRecoveryCode(code);
  if (normalised.length !== 10) return null;
  const h = hashRecoveryCode(normalised);
  const idx = hashedCodes.findIndex((c) => safeEqual(c, h));
  if (idx === -1) return null;
  return [...hashedCodes.slice(0, idx), ...hashedCodes.slice(idx + 1)];
}

/**
 * La vérification d'un second facteur sur un utilisateur: code de
 * l'application OU code de secours. Rend ce qu'il faut écrire en base, ou
 * `null` si le code est refusé. Ne lit ni n'écrit la base: l'appelant écrit.
 */
export function checkSecondFactor(
  user: { mfaSecret?: string | null; mfaRecoveryCodes?: string[] | null; mfaLastUsedStep?: number | null },
  code: string,
  timeMs: number = Date.now(),
): { kind: 'totp'; mfaLastUsedStep: number } | { kind: 'recovery'; mfaRecoveryCodes: string[] } | null {
  const raw = String(code ?? '').trim();
  if (!raw) return null;
  if (/^\d[\d\s]*$/.test(raw) && user.mfaSecret) {
    let secret: string;
    try {
      secret = decryptSecret(user.mfaSecret);
    } catch {
      logger.error('[mfa] secret illisible: clé de chiffrement changée ?');
      return null;
    }
    const step = verifyTotp(secret, raw, { timeMs, lastUsedStep: user.mfaLastUsedStep ?? null });
    return step === null ? null : { kind: 'totp', mfaLastUsedStep: step };
  }
  const rest = consumeRecoveryCode(user.mfaRecoveryCodes ?? [], raw);
  return rest === null ? null : { kind: 'recovery', mfaRecoveryCodes: rest };
}
