import { describe, it, expect, vi } from 'vitest';

vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import {
  hotp, totp, verifyTotp, base32Encode, base32Decode, generateSecret, otpauthUri,
  encryptSecret, decryptSecret, generateRecoveryCodes, consumeRecoveryCode, checkSecondFactor,
} from '../mfa.service';

const RFC_KEY = Buffer.from('12345678901234567890', 'ascii');

describe('HOTP, vecteurs de la RFC 4226 (annexe D)', () => {
  const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  expected.forEach((code, counter) => {
    it(`compteur ${counter} → ${code}`, () => expect(hotp(RFC_KEY, counter)).toBe(code));
  });
});

describe('TOTP, vecteurs SHA-1 de la RFC 6238 (annexe B)', () => {
  const vectors: Array<[number, string]> = [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ];
  for (const [t, code] of vectors) {
    it(`T=${t} → ${code}`, () => expect(totp(RFC_KEY, t * 1000, 8)).toBe(code));
  }

  it('SHA-256 et SHA-512 (clés de longueur de la RFC)', () => {
    const k256 = Buffer.from('12345678901234567890123456789012', 'ascii');
    const k512 = Buffer.from('1234567890123456789012345678901234567890123456789012345678901234', 'ascii');
    expect(totp(k256, 59_000, 8, 'sha256')).toBe('46119246');
    expect(totp(k512, 59_000, 8, 'sha512')).toBe('90693936');
  });
});

describe('base32', () => {
  it('fait l’aller-retour et lit les vecteurs de la RFC 4648', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar');
    const s = generateSecret();
    expect(s).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(s))).toBe(s);
  });
});

describe('vérification', () => {
  const secret = base32Encode(RFC_KEY);
  const now = 1111111111 * 1000;

  it('accepte le code courant et un pas de dérive, pas deux', () => {
    const current = hotp(RFC_KEY, Math.floor(1111111111 / 30));
    expect(verifyTotp(secret, current, { timeMs: now })).not.toBeNull();
    expect(verifyTotp(secret, current, { timeMs: now + 30_000 })).not.toBeNull();
    expect(verifyTotp(secret, current, { timeMs: now + 90_000 })).toBeNull();
  });

  it('refuse un code déjà servi', () => {
    const step = Math.floor(1111111111 / 30);
    const current = hotp(RFC_KEY, step);
    expect(verifyTotp(secret, current, { timeMs: now, lastUsedStep: step })).toBeNull();
  });

  it('refuse ce qui n’est pas six chiffres', () => {
    expect(verifyTotp(secret, '12345', { timeMs: now })).toBeNull();
    expect(verifyTotp(secret, 'abcdef', { timeMs: now })).toBeNull();
  });

  it('l’adresse otpauth porte le secret et l’émetteur', () => {
    const uri = otpauthUri('ABC', 'a@x.com');
    expect(uri.startsWith('otpauth://totp/Qwillio%3Aa%40x.com?')).toBe(true);
    expect(uri).toContain('secret=ABC');
    expect(uri).toContain('issuer=Qwillio');
  });
});

describe('chiffrement au repos', () => {
  it('fait l’aller-retour, avec un IV différent à chaque fois', () => {
    const a = encryptSecret('JBSWY3DPEHPK3PXP');
    const b = encryptSecret('JBSWY3DPEHPK3PXP');
    expect(a).not.toBe(b);
    expect(a).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptSecret(a)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('refuse un chiffré altéré ou une autre clé', () => {
    const enc = encryptSecret('SECRET');
    const parts = enc.split('.');
    parts[3] = Buffer.from('XXXXXX').toString('base64url');
    expect(() => decryptSecret(parts.join('.'))).toThrow();
    expect(() => decryptSecret(enc, Buffer.alloc(32, 7))).toThrow();
  });
});

describe('codes de secours', () => {
  it('dix codes, stockés hachés, chacun utilisable une fois', () => {
    const { plain, hashed } = generateRecoveryCodes();
    expect(plain).toHaveLength(10);
    expect(new Set(plain).size).toBe(10);
    expect(hashed.some((h) => plain.includes(h))).toBe(false);
    const rest = consumeRecoveryCode(hashed, plain[3].toLowerCase());
    expect(rest).toHaveLength(9);
    expect(consumeRecoveryCode(rest!, plain[3])).toBeNull();
  });

  it('checkSecondFactor accepte l’application ou un code de secours', () => {
    const secret = generateSecret();
    const { plain, hashed } = generateRecoveryCodes();
    const user = { mfaSecret: encryptSecret(secret), mfaRecoveryCodes: hashed, mfaLastUsedStep: null };
    const t = Date.now();
    const code = totp(base32Decode(secret), t);
    expect(checkSecondFactor(user, code, t)?.kind).toBe('totp');
    expect(checkSecondFactor(user, plain[0], t)?.kind).toBe('recovery');
    expect(checkSecondFactor(user, '000000', t + 10 * 60_000)).toBeNull();
  });
});
