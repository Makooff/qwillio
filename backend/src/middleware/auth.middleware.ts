import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { prisma } from '../config/database';
import { isAdminSecretAuthorized } from '../utils/admin-secret';
import { decodeAccessToken, tokenVersionOf, type AccessClaims } from '../utils/auth-tokens';
import { currentTokenVersion } from '../services/session-version';
import { publicErrorMessage } from '../utils/public-error';
import { logger } from '../config/logger';

/**
 * Le jeton est-il encore celui d'une session vivante ?
 *
 * La signature seule ne le dit pas: un jeton signé il y a vingt heures reste
 * cryptographiquement valide après « déconnecter toutes les sessions » ou un
 * changement de mot de passe. C'est `tv`, comparé à la version en base, qui
 * répond. `null` = refusé; `'unavailable'` = la base ne répond pas.
 */
export async function verifySession(token: string): Promise<AccessClaims | null | 'unavailable'> {
  const decoded = decodeAccessToken(token);
  if (!decoded) return null;
  try {
    const version = await currentTokenVersion(decoded.id);
    if (version === null) return null; // compte supprimé
    if (version !== tokenVersionOf(decoded)) return null; // session révoquée
    return decoded;
  } catch (err) {
    logger.warn(`[auth] version de session illisible pour ${decoded.id}: ${(err as Error)?.message ?? err}`);
    return 'unavailable';
  }
}
import { narrowToTenant } from '../config/tenant-rls';

export interface AuthRequest extends Request {
  userId?: string;
  userRole?: string;
}

export async function authMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  // Porte de service opérateur: comparaison à temps constant, longueur
  // minimale imposée, et chaque franchissement laisse une trace.
  if (isAdminSecretAuthorized(req, 'authMiddleware')) {
    req.userRole = 'admin';
    return next();
  }

  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token manquant' });
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Token manquant' });
  }

  const session = await verifySession(token);
  if (session === 'unavailable') return res.status(503).json({ error: 'Service momentanément indisponible' });
  if (!session) return res.status(401).json({ error: 'Token invalide' });
  req.userId = session.id;
  req.userRole = session.role;
  next();
}

/**
 * Blocks anything that must not happen before the address is proven real.
 *
 * The UI hides these steps too, but the JWT is handed out at registration —
 * before confirmation — so an unconfirmed account can call the API directly.
 * This is the guard that actually holds.
 */
export async function requireConfirmedEmail(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ error: 'Non authentifié' });

    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { emailConfirmed: true },
    });
    if (!user) return res.status(401).json({ error: 'Non authentifié' });
    if (!user.emailConfirmed) {
      return res.status(403).json({ error: 'email_not_confirmed' });
    }
    next();
  } catch (error: any) {
    res.status(500).json({ error: publicErrorMessage(error) });
  }
}

export function adminMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  // Allow X-Admin-Secret header as alternative to JWT admin role
  if (isAdminSecretAuthorized(req, 'adminMiddleware')) {
    return next();
  }
  if (req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Accès refusé' });
  }
  next();
}

/**
 * requireAdmin — combined auth + admin-only guard for prospecting routes.
 * Grants access if ANY of the following is true:
 *   1. JWT role === 'admin'
 *   2. JWT user email === ADMIN_EMAIL (makho.off@gmail.com)
 *   3. X-Admin-Secret header matches ADMIN_SECRET (voir `utils/admin-secret`:
 *      longueur minimale imposée, comparaison à temps constant, usage tracé)
 * Returns 401 if no valid token, 403 if authenticated but not admin.
 */
export async function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  // ── Option 3: secret header (no JWT needed) ───────────────
  if (isAdminSecretAuthorized(req, 'requireAdmin')) {
    return next();
  }

  // ── JWT verification ──────────────────────────────────────
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token manquant' });
  }

  const token = authHeader.split(' ')[1];
  const session = await verifySession(token);
  if (session === 'unavailable') return res.status(503).json({ error: 'Service momentanément indisponible' });
  if (!session) return res.status(401).json({ error: 'Token invalide' });
  const decoded = session;

  req.userId   = decoded.id;
  req.userRole = decoded.role;

  // ── Option 1: role in JWT ─────────────────────────────────
  if (decoded.role === 'admin') return next();

  // ── Option 2: email match (DB lookup) ────────────────────
  try {
    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      select: { email: true, emailConfirmed: true },
    });
    // Le jeton est remis dès l'inscription: sans confirmation, l'adresse n'est
    // qu'une déclaration, pas une preuve.
    if (user?.emailConfirmed && user.email === env.ADMIN_EMAIL) return next();
  } catch {
    // DB unavailable — fall through to 403
  }

  return res.status(403).json({ error: 'Accès refusé — zone admin uniquement' });
}

export function closerMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  // Admins can impersonate the closer dashboard for QA
  if (req.userRole === 'closer' || req.userRole === 'admin') return next();
  return res.status(403).json({ error: 'Accès refusé — closeuse uniquement' });
}

export async function clientMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.userRole !== 'client') {
    return res.status(403).json({ error: 'Client access only' });
  }

  try {
    // Primary lookup: by userId
    let client = await prisma.client.findUnique({
      where: { userId: req.userId },
      select: { id: true },
    });

    let memberRole: 'owner' | 'admin' | 'member' = 'owner';

    // Membre d'une équipe: le client du propriétaire, avec son rôle.
    if (!client) {
      const membership = await prisma.clientMember.findFirst({
        where: { userId: req.userId },
        select: { clientId: true, role: true },
      });
      if (membership) {
        client = { id: membership.clientId };
        memberRole = membership.role === 'admin' ? 'admin' : 'member';
      }
    }

    // Fallback: match by contactEmail (for admin-created clients without userId set)
    if (!client) {
      const user = await prisma.user.findUnique({
        where: { id: req.userId },
        select: { email: true, emailConfirmed: true },
      });
      /* L'adresse doit être CONFIRMÉE. Le jeton est remis dès l'inscription:
         sans cette condition, s'inscrire avec l'adresse d'un client créé par
         l'admin suffisait à prendre son portail (appels, contacts, agenda). */
      if (user?.email && user.emailConfirmed) {
        client = await prisma.client.findFirst({
          where: { contactEmail: user.email, userId: null },
          select: { id: true },
        });
        // Auto-link userId so future lookups are instant
        if (client) {
          await prisma.client.update({
            where: { id: client.id },
            data: { userId: req.userId },
          }).catch(() => {}); // non-blocking, best-effort
        }
      }
    }

    if (!client) {
      // Reset onboardingCompleted so the frontend redirects to /onboard cleanly
      await prisma.user.update({
        where: { id: req.userId },
        data: { onboardingCompleted: false },
      }).catch(() => {});
      return res.status(404).json({ error: 'onboarding_required' });
    }

    (req as any).clientId = client.id;
    (req as any).memberRole = memberRole;
    /* RLS (docs/RLS-RUNBOOK.md): resserre la suite de la requête à ce client.
       Sans effet tant que TENANT_RLS n'est pas `enforce`. */
    narrowToTenant(client.id);
    next();
  } catch (error: any) {
    res.status(500).json({ error: publicErrorMessage(error) });
  }
}

/**
 * Réserve une route à certains rôles de l'équipe. À poser APRÈS
 * `clientMiddleware`, qui pose `memberRole` (`owner` pour le propriétaire,
 * chemin historique). Un rôle absent vaut refus: une route montée sans
 * `clientMiddleware` ne doit pas s'ouvrir par oubli.
 */
export function requireMemberRole(...roles: Array<'owner' | 'admin' | 'member'>) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const role = (req as any).memberRole as string | undefined;
    if (role && (roles as string[]).includes(role)) return next();
    return res.status(403).json({ error: 'Réservé au propriétaire du compte ou à un administrateur.', reason: 'role_forbidden' });
  };
}
