import type { Request } from 'express';
import { prisma } from '../config/database';
import { logger } from '../config/logger';

/**
 * Le journal d'activité du compte: qui a fait quoi, quand, d'où.
 *
 * Deux règles:
 * - `record` ne lève JAMAIS. Une écriture de journal qui échoue ne doit pas
 *   faire échouer la connexion ou le changement qu'elle décrit; elle laisse
 *   une ligne `warn`, et c'est tout.
 * - aucune donnée secrète dans `metadata`: ni mot de passe, ni code, ni jeton,
 *   ni clé. On écrit l'ACTION et sa cible, pas son contenu.
 *
 * Les lignes n'ont pas de clé étrangère: le journal d'une suppression de
 * compte doit survivre à la suppression qu'il décrit.
 */

export type AuditAction =
  | 'auth.login_succeeded'
  | 'auth.login_failed'
  | 'auth.mfa_enabled'
  | 'auth.mfa_disabled'
  | 'auth.mfa_recovery_regenerated'
  | 'auth.sessions_revoked'
  | 'password.changed'
  | 'password.reset'
  | 'team.member_invited'
  | 'team.invitation_revoked'
  | 'team.invitation_accepted'
  | 'team.member_removed'
  | 'team.member_role_changed'
  | 'api_key.created'
  | 'api_key.revoked'
  | 'data.exported'
  | 'account.deleted'
  | 'settings.updated'
  | 'profile.updated';

export interface AuditData {
  clientId?: string | null;
  userId?: string | null;
  target?: string | null;
  metadata?: Record<string, unknown> | null;
}

function clientIp(req: Request | undefined): string | null {
  if (!req) return null;
  const ip = (req.ip || (req.headers?.['x-forwarded-for'] as string | undefined)?.split(',')[0] || '').trim();
  return ip ? ip.slice(0, 64) : null;
}

export const auditLog = {
  async record(req: Request | undefined, action: AuditAction, data: AuditData = {}): Promise<void> {
    try {
      const anyReq = req as (Request & { userId?: string; clientId?: string }) | undefined;
      await prisma.auditLog.create({
        data: {
          action,
          clientId: data.clientId ?? anyReq?.clientId ?? null,
          userId: data.userId ?? anyReq?.userId ?? null,
          target: data.target ? String(data.target).slice(0, 255) : null,
          ip: clientIp(req),
          userAgent: req?.headers?.['user-agent'] ? String(req.headers['user-agent']).slice(0, 500) : null,
          metadata: (data.metadata ?? undefined) as any,
        },
      });
    } catch (err) {
      logger.warn(`[audit] ${action} non journalisé: ${(err as Error)?.message ?? err}`);
    }
  },

  /** Les entrées d'UN client, les plus récentes d'abord. */
  async list(clientId: string, opts: { page?: unknown; limit?: unknown } = {}) {
    const page = Math.max(1, Math.floor(Number(opts.page) || 1));
    const limit = Math.min(100, Math.max(1, Math.floor(Number(opts.limit) || 25)));
    const where = { clientId };
    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: { id: true, action: true, userId: true, target: true, ip: true, userAgent: true, metadata: true, createdAt: true },
      }),
      prisma.auditLog.count({ where }),
    ]);
    // Le nom de l'auteur, lu sur les comptes encore existants.
    const ids = [...new Set(rows.map((r) => r.userId).filter((v): v is string => !!v))];
    const users = ids.length
      ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } })
      : [];
    const byId = new Map(users.map((u) => [u.id, u]));
    return {
      page,
      limit,
      total,
      entries: rows.map((r) => ({
        ...r,
        actor: r.userId ? (byId.get(r.userId) ? { name: byId.get(r.userId)!.name, email: byId.get(r.userId)!.email } : null) : null,
      })),
    };
  },
};
