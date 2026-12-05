import { Router, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { authMiddleware, clientMiddleware, verifySession, type AuthRequest } from '../middleware/auth.middleware';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { signAccessToken } from '../utils/auth-tokens';
import {
  TeamError, listTeam, invite, describeInvitation, acceptInvitation, removeMember, changeRole, revokeInvitation,
  canManageTeam, type MemberRole,
} from '../services/team.service';
import { auditLog } from '../services/audit-log.service';

/**
 * `/api/team` — l'équipe d'un client.
 *
 * Les deux routes d'invitation sont PUBLIQUES (le lien arrive dans une boîte
 * mail, sans session); le jeton à usage unique fait foi. Tout le reste passe
 * par `clientMiddleware`, qui pose `clientId` et `memberRole` depuis le jeton,
 * jamais depuis la requête.
 */
const router = Router();

const invitationLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives, réessayez dans quelques minutes.' },
});

function fail(res: Response, err: unknown) {
  if (err instanceof TeamError) return res.status(err.status).json({ error: err.message, reason: err.code });
  logger.error('[team] erreur inattendue', err);
  return res.status(500).json({ error: 'Action impossible pour le moment.' });
}

function actorOf(req: AuthRequest): { userId: string; role: MemberRole } {
  return { userId: req.userId!, role: ((req as any).memberRole ?? 'member') as MemberRole };
}

// ─── Public: lire et accepter une invitation ──────────────────────────────
router.get('/invitations/:token', invitationLimiter, async (req, res) => {
  try {
    res.json(await describeInvitation(String(req.params.token)));
  } catch (err) {
    fail(res, err);
  }
});

router.post('/invitations/:token/accept', invitationLimiter, async (req: AuthRequest, res) => {
  try {
    // Connecté ? La session est relue comme partout (version comprise).
    const header = req.headers.authorization;
    let userId: string | null = null;
    if (header?.startsWith('Bearer ')) {
      const session = await verifySession(header.slice(7));
      if (session === 'unavailable') return res.status(503).json({ error: 'Service momentanément indisponible' });
      if (session) userId = session.id;
    }
    const result = await acceptInvitation(
      String(req.params.token),
      userId ? { userId } : { name: req.body?.name, password: req.body?.password },
    );
    req.userId = result.userId;
    void auditLog.record(req, 'team.invitation_accepted', {
      clientId: result.clientId,
      userId: result.userId,
      metadata: { role: result.role, newAccount: result.created },
    });
    const user = await prisma.user.findUnique({
      where: { id: result.userId },
      select: { id: true, email: true, name: true, role: true, tokenVersion: true, emailConfirmed: true },
    });
    res.json({
      success: true,
      clientId: result.clientId,
      memberRole: result.role,
      // Un compte né ici est connecté tout de suite; un compte existant l'est déjà.
      ...(result.created && user
        ? {
            token: signAccessToken(user),
            user: { id: user.id, email: user.email, name: user.name, role: user.role, emailConfirmed: true, onboardingCompleted: true, clientId: result.clientId, memberRole: result.role },
          }
        : {}),
    });
  } catch (err) {
    fail(res, err);
  }
});

// ─── Gestion: membres de l'équipe connectés ───────────────────────────────
router.use(authMiddleware);
router.use(clientMiddleware);

router.get('/', async (req: AuthRequest, res) => {
  try {
    const team = await listTeam((req as any).clientId);
    res.json({ ...team, me: { userId: req.userId, role: (req as any).memberRole, canManage: canManageTeam((req as any).memberRole) } });
  } catch (err) {
    fail(res, err);
  }
});

router.post('/invitations', invitationLimiter, async (req: AuthRequest, res) => {
  try {
    const clientId = (req as any).clientId as string;
    const created = await invite({ clientId, actor: actorOf(req), email: req.body?.email, role: req.body?.role });
    void auditLog.record(req, 'team.member_invited', { clientId, target: created.email, metadata: { role: created.role, emailSent: created.emailSent } });
    res.status(201).json(created);
  } catch (err) {
    fail(res, err);
  }
});

router.delete('/invitations/:id', async (req: AuthRequest, res) => {
  try {
    const clientId = (req as any).clientId as string;
    const revoked = await revokeInvitation(clientId, actorOf(req), String(req.params.id));
    void auditLog.record(req, 'team.invitation_revoked', { clientId, target: revoked.email });
    res.json({ success: true });
  } catch (err) {
    fail(res, err);
  }
});

router.patch('/members/:id', async (req: AuthRequest, res) => {
  try {
    const clientId = (req as any).clientId as string;
    const changed = await changeRole(clientId, actorOf(req), String(req.params.id), req.body?.role);
    void auditLog.record(req, 'team.member_role_changed', { clientId, target: changed.userId, metadata: { from: changed.from, to: changed.to } });
    res.json({ success: true });
  } catch (err) {
    fail(res, err);
  }
});

router.delete('/members/:id', async (req: AuthRequest, res) => {
  try {
    const clientId = (req as any).clientId as string;
    const removed = await removeMember(clientId, actorOf(req), String(req.params.id));
    void auditLog.record(req, 'team.member_removed', { clientId, target: removed.userId, metadata: { role: removed.role } });
    res.json({ success: true });
  } catch (err) {
    fail(res, err);
  }
});

export default router;
