import { prisma } from '../config/database';

/**
 * La version des sessions d'un utilisateur, lue à chaque requête authentifiée.
 *
 * Un cache COURT (15 s) évite une lecture en base à chaque requête du portail,
 * qui en fait des dizaines par écran. Le prix: sur une AUTRE instance du
 * backend, une révocation met au plus 15 s à prendre effet. Sur l'instance qui
 * révoque, c'est immédiat: `bumpTokenVersion` vide son entrée.
 */
const TTL_MS = 15_000;
const cache = new Map<string, { version: number | null; at: number }>();

/** `null` = l'utilisateur n'existe plus. */
export async function currentTokenVersion(userId: string): Promise<number | null> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.version;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { tokenVersion: true } });
  const version = user ? (user.tokenVersion ?? 0) : null;
  cache.set(userId, { version, at: Date.now() });
  if (cache.size > 5000) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  return version;
}

/**
 * Coupe TOUTES les sessions de l'utilisateur, y compris celle qui demande.
 * Rend la nouvelle version, pour que l'appelant puisse signer un jeton neuf
 * s'il veut garder la session courante ouverte.
 */
export async function bumpTokenVersion(userId: string): Promise<number> {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { tokenVersion: { increment: 1 } },
    select: { tokenVersion: true },
  });
  cache.delete(userId);
  return updated.tokenVersion;
}

/** Après un incrément écrit ailleurs (réinitialisation du mot de passe). */
export function forgetTokenVersion(userId: string): void {
  cache.delete(userId);
}

/** Pour les tests. */
export function clearTokenVersionCache(): void {
  cache.clear();
}
