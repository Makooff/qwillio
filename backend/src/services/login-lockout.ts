import { prisma } from '../config/database';
import { logger } from '../config/logger';

/**
 * Le verrouillage après échecs de connexion.
 *
 * Avant, rien ne bornait les essais sur un compte: seul le limiteur par IP de
 * `server.ts` freinait, et il ne voit pas une attaque répartie sur plusieurs
 * adresses. Ici le compteur vit sur le COMPTE.
 *
 * Cinq échecs consécutifs ferment la connexion quinze minutes. Pendant ce
 * temps, le mot de passe n'est même pas comparé: un essai juste ne révèle
 * donc pas qu'il l'était. Le message rendu reste le même que pour un mauvais
 * mot de passe, pour ne rien dire de l'existence du compte.
 */
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

/** Le message de TOUT refus de connexion par mot de passe, verrou compris. */
export const GENERIC_LOGIN_ERROR =
  'Email ou mot de passe incorrect. Après 5 essais manqués, la connexion est suspendue 15 minutes.';

export function isLocked(user: { lockedUntil?: Date | null }, now = new Date()): boolean {
  return !!user.lockedUntil && user.lockedUntil.getTime() > now.getTime();
}

/**
 * Compte un échec. L'incrément est atomique en base: deux essais simultanés
 * ne peuvent pas lire le même compteur et n'en ajouter qu'un.
 * Rend `true` si cet échec vient de verrouiller le compte.
 */
export async function recordFailedLogin(userId: string): Promise<boolean> {
  try {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    if ((updated?.failedLoginCount ?? 0) >= MAX_FAILED_LOGINS) {
      await prisma.user.update({
        where: { id: userId },
        data: { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
      });
      logger.warn(`[auth] compte ${userId} verrouillé ${LOCK_MINUTES} min après ${MAX_FAILED_LOGINS} échecs`);
      return true;
    }
    return false;
  } catch (err) {
    // Le compteur ne doit jamais empêcher de répondre au refus lui-même.
    logger.warn(`[auth] compteur d'échecs non écrit pour ${userId}: ${(err as Error)?.message ?? err}`);
    return false;
  }
}

/** Un succès remet le compteur à zéro, sans écriture inutile s'il y est déjà. */
export async function clearFailedLogins(user: { id: string; failedLoginCount?: number | null; lockedUntil?: Date | null }): Promise<void> {
  if (!user.failedLoginCount && !user.lockedUntil) return;
  try {
    await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
  } catch (err) {
    logger.warn(`[auth] compteur d'échecs non remis à zéro pour ${user.id}: ${(err as Error)?.message ?? err}`);
  }
}
