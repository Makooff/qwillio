import { prisma } from '../config/database';

export type MemberRole = 'owner' | 'admin' | 'member';

/**
 * À quel client ce compte donne-t-il accès, et avec quel rôle ?
 * Le propriétaire (`Client.userId`) d'abord, chemin historique inchangé.
 */
export async function resolveClientAccess(userId: string): Promise<{ clientId: string; memberRole: MemberRole } | null> {
  const owned = await prisma.client.findUnique({ where: { userId }, select: { id: true } });
  if (owned) return { clientId: owned.id, memberRole: 'owner' };
  return null;
}
