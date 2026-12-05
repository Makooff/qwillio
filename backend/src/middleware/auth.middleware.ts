import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/database';
import { isAdminSecretAuthorized } from '../utils/admin-secret';
import { narrowToTenant } from '../config/tenant-rls';

export interface AuthRequest extends Request {
  userId?: string;
  userRole?: string;
}

export function authMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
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

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as { id: string; role: string };
    req.userId = decoded.id;
    req.userRole = decoded.role;
    next();
  } catch {
    return res.status(401).json({ error: 'Token invalide' });
  }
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
    res.status(500).json({ error: error.message });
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
  let decoded: { id: string; role: string };
  try {
    decoded = jwt.verify(token, env.JWT_SECRET) as { id: string; role: string };
  } catch {
    return res.status(401).json({ error: 'Token invalide' });
  }

  req.userId   = decoded.id;
  req.userRole = decoded.role;

  // ── Option 1: role in JWT ─────────────────────────────────
  if (decoded.role === 'admin') return next();

  // ── Option 2: email match (DB lookup) ────────────────────
  try {
    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      select: { email: true },
    });
    if (user?.email === env.ADMIN_EMAIL) return next();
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

    // Fallback: match by contactEmail (for admin-created clients without userId set)
    if (!client) {
      const user = await prisma.user.findUnique({
        where: { id: req.userId },
        select: { email: true },
      });
      if (user?.email) {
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
    /* RLS (docs/RLS-RUNBOOK.md): resserre la suite de la requête à ce client.
       Sans effet tant que TENANT_RLS n'est pas `enforce`. */
    narrowToTenant(client.id);
    next();
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
}
