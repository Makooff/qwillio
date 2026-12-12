import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { logger } from '../config/logger';

/**
 * Les jetons de connexion, signés et relus à UN seul endroit.
 *
 * Avant, chaque route recopiait son `jwt.sign(...)`: sept copies, et le jeton
 * de rafraîchissement était signé avec le MÊME secret que le jeton d'accès,
 * sans rien qui les distingue. Un jeton de rafraîchissement (sept jours)
 * passait donc le contrôle d'accès comme un jeton d'accès (vingt-quatre
 * heures), et la déconnexion ne révoquait rien: le jeton restait valable
 * jusqu'à son expiration.
 *
 * Trois règles tiennent ici:
 * - chaque jeton porte `tv`, la version des sessions de l'utilisateur au
 *   moment de la signature. Le middleware la compare à `users.token_version`;
 *   l'incrémenter coupe toutes les sessions d'un coup. Un jeton sans `tv`
 *   vaut 0, pour que ceux d'avant cette règle restent valides.
 * - chaque jeton qui n'est PAS un jeton d'accès porte un `typ`, et le
 *   middleware refuse tout `typ` autre que l'accès. Sans ça, un jeton
 *   d'étape 2FA ou de rafraîchissement ouvrirait l'API.
 * - le rafraîchissement a son propre secret (`JWT_REFRESH_SECRET`), avec repli
 *   sur `JWT_SECRET` et un avertissement au démarrage.
 */

export type TokenType = 'access' | 'refresh' | 'mfa';

export interface AccessClaims {
  id: string;
  role: string;
  tv?: number;
  typ?: TokenType;
}

let warnedRefresh = false;

/** Le secret des jetons de rafraîchissement, avec repli prévenu. */
export function refreshSecret(): string {
  const own = process.env.JWT_REFRESH_SECRET;
  if (own && own.trim().length >= 32) return own.trim();
  if (!warnedRefresh) {
    warnedRefresh = true;
    logger.warn(
      '[auth] JWT_REFRESH_SECRET absent ou trop court (32 caractères min.): repli sur JWT_SECRET. ' +
        'Posez un secret distinct pour que les deux familles de jetons ne partagent pas la même clé.',
    );
  }
  return env.JWT_SECRET;
}

export function tokenVersionOf(claims: { tv?: unknown }): number {
  return typeof claims.tv === 'number' && Number.isInteger(claims.tv) ? claims.tv : 0;
}

/** Le jeton d'accès, celui que le portail envoie à chaque requête. */
export function signAccessToken(user: { id: string; role: string; tokenVersion?: number | null }): string {
  return jwt.sign({ id: user.id, role: user.role, tv: user.tokenVersion ?? 0 }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

export function signRefreshToken(user: { id: string; tokenVersion?: number | null }): string {
  return jwt.sign({ id: user.id, tv: user.tokenVersion ?? 0, typ: 'refresh' }, refreshSecret(), {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN,
  });
}

/**
 * Le jeton de l'étape 2 d'une connexion avec double authentification. Il ne
 * prouve QUE le mot de passe, vit cinq minutes, et n'ouvre aucune route: le
 * middleware refuse son `typ`.
 */
export function signMfaToken(user: { id: string; tokenVersion?: number | null }): string {
  return jwt.sign({ id: user.id, tv: user.tokenVersion ?? 0, typ: 'mfa' }, env.JWT_SECRET, { expiresIn: '5m' });
}

/** Décode un jeton d'accès; `null` s'il est invalide, expiré ou d'un autre type. */
export function decodeAccessToken(token: string): AccessClaims | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as AccessClaims;
    if (!decoded || typeof decoded.id !== 'string') return null;
    if (decoded.typ && decoded.typ !== 'access') return null;
    // Un jeton de rafraîchissement d'avant la règle n'a ni `typ` ni rôle.
    if (typeof decoded.role !== 'string') return null;
    return decoded;
  } catch {
    return null;
  }
}

export function decodeMfaToken(token: string): { id: string; tv: number } | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as { id?: string; typ?: string; tv?: unknown };
    if (!decoded || decoded.typ !== 'mfa' || typeof decoded.id !== 'string') return null;
    return { id: decoded.id, tv: tokenVersionOf(decoded) };
  } catch {
    return null;
  }
}

export function decodeRefreshToken(token: string): { id: string; tv: number } | null {
  try {
    const decoded = jwt.verify(token, refreshSecret()) as { id?: string; typ?: string; tv?: unknown };
    if (!decoded || decoded.typ !== 'refresh' || typeof decoded.id !== 'string') return null;
    return { id: decoded.id, tv: tokenVersionOf(decoded) };
  } catch {
    return null;
  }
}

// L'avertissement part au DÉMARRAGE (ce module est chargé avec le middleware),
// pas à la première connexion, des heures plus tard.
if (process.env.NODE_ENV !== 'test') refreshSecret();
