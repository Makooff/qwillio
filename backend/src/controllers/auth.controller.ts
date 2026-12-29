import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { signAccessToken, signRefreshToken, decodeRefreshToken, signMfaToken, decodeMfaToken } from '../utils/auth-tokens';
import { checkSecondFactor, decryptSecret, encryptSecret, generateRecoveryCodes, generateSecret, otpauthUri, verifyTotp } from '../services/mfa.service';
import { resolveClientAccess } from '../services/team.service';
import { auditLog, type AuditAction } from '../services/audit-log.service';

/** Journalise un geste d'authentification, rattaché au client du compte. */
async function recordAuth(req: Request, action: AuditAction, userId: string, metadata?: Record<string, unknown>) {
  try {
    const access = await resolveClientAccess(userId);
    await auditLog.record(req, action, { userId, clientId: access?.clientId ?? null, metadata: metadata ?? null });
  } catch {
    /* le journal ne fait jamais échouer la connexion */
  }
}
import { bumpTokenVersion, currentTokenVersion, forgetTokenVersion } from '../services/session-version';
import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { isNoCardTrial, startNoCardTrial } from '../services/trial-no-card.service';
import { loginSchema, registerSchema, forgotPasswordSchema, resetPasswordSchema, NEW_PASSWORD_RULE_FR } from '../utils/validators';
import { emailService } from '../services/email.service';
import { logger } from '../config/logger';
import { GENERIC_LOGIN_ERROR, isLocked, recordFailedLogin, clearFailedLogins } from '../services/login-lockout';
import { getPlan, PLANS } from '../config/plans';
import { affiliateService } from '../services/affiliate.service';
import { asEmailLang } from '../utils/client-locale';
import { publicErrorMessage } from '../utils/public-error';

const googleClient = new OAuth2Client(env.GOOGLE_CLIENT_ID);

/** Un hachage bcrypt valide d'une chaîne que personne ne tapera, coût 12. */
const DUMMY_HASH = '$2a$12$Em7ruEOx.KqH2HYt6JOGh.cUiW3U/efYUOBhj0e.NSueE0yjUnFVu';

/** La langue du site telle que le front l'envoie, ou rien: jamais une chaîne libre en base. */
function siteLanguage(raw: unknown): 'fr' | 'nl' | 'en' | null {
  return raw === 'fr' || raw === 'nl' || raw === 'en' ? raw : null;
}

const GENERIC_MFA_ERROR = 'Code incorrect. Après 5 essais manqués, la connexion est suspendue 15 minutes.';

/**
 * Ce qu'une connexion réussie rend, en UN endroit: jeton, et la fiche que le
 * front range dans son store. `clientId` suit la règle du middleware (le
 * propriétaire d'abord, puis l'appartenance à une équipe).
 */
async function sessionPayload(
  user: { id: string; email: string; name: string; role: string; emailConfirmed: boolean; onboardingCompleted: boolean; tokenVersion?: number | null; language?: string | null },
  opts: { refresh?: boolean } = {},
) {
  const access = user.role === 'client' ? await resolveClientAccess(user.id) : null;
  /* Un affilié n'est pas forcément client: sans ce drapeau, la connexion
     l'envoyait vers l'inscription d'un commerce (`/onboard`) au lieu de son
     espace affilié. Une lecture par clé unique, ratée en silence. */
  let isAffiliate = false;
  try {
    isAffiliate = !!(await prisma.affiliate.findUnique({ where: { userId: user.id }, select: { id: true } }));
  } catch { /* sans réponse, on ne déclare pas d'affilié: la connexion passe */ }
  return {
    token: signAccessToken(user),
    ...(opts.refresh ? { refreshToken: signRefreshToken(user) } : {}),
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      emailConfirmed: user.emailConfirmed,
      onboardingCompleted: user.onboardingCompleted || (!!access && access.memberRole !== 'owner'),
      clientId: access?.clientId ?? null,
      memberRole: access?.memberRole ?? null,
      language: user.language ?? null,
      isAffiliate,
    },
  };
}

export class AuthController {
  async login(req: Request, res: Response) {
    try {
      const { email, password } = loginSchema.parse(req.body);

      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) {
        // Le même coût qu'une vraie comparaison: le délai de réponse ne doit
        // pas dire si l'adresse a un compte.
        await bcrypt.compare(password, DUMMY_HASH).catch(() => false);
        return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      }

      // Verrouillé: on ne compare même pas. Un essai juste pendant le verrou
      // ne doit rien révéler, et le refus est le même qu'un mauvais mot de passe.
      if (isLocked(user)) {
        void recordAuth(req, 'auth.login_failed', user.id, { method: 'password', reason: 'locked' });
        return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      }

      if (!user.passwordHash) {
        // Même réponse et même délai qu'un mauvais mot de passe: dire « ce compte
        // utilise Google » apprenait à n'importe qui que l'adresse a un compte.
        await bcrypt.compare(password, DUMMY_HASH).catch(() => false);
        return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      }

      const isValid = await bcrypt.compare(password, user.passwordHash);
      if (!isValid) {
        const locked = await recordFailedLogin(user.id);
        void recordAuth(req, 'auth.login_failed', user.id, { method: 'password', locked });
        return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      }
      /* Double authentification: le mot de passe seul n'ouvre rien. Le
         compteur d'échecs n'est PAS remis à zéro ici, sinon un attaquant qui
         connaît le mot de passe alternerait mot de passe juste et quatre codes
         au hasard, sans jamais atteindre le verrou. */
      if (user.mfaEnabled) {
        return res.json({ mfaRequired: true, mfaToken: signMfaToken(user) });
      }
      await clearFailedLogins(user);
      void recordAuth(req, 'auth.login_succeeded', user.id, { method: 'password' });
      res.json(await sessionPayload(user, { refresh: true }));
    } catch (error: any) {
      res.status(400).json({ error: publicErrorMessage(error) });
    }
  }

  /**
   * POST /auth/login/mfa — étape 2: le jeton de l'étape 1 et un code (de
   * l'application ou de secours). Les échecs comptent dans le même verrou que
   * les mauvais mots de passe.
   */
  async loginMfa(req: Request, res: Response) {
    try {
      const decoded = decodeMfaToken(String(req.body?.mfaToken || ''));
      if (!decoded) return res.status(401).json({ error: 'Étape expirée. Reconnectez-vous.', reason: 'mfa_token_invalid' });
      const user = await prisma.user.findUnique({ where: { id: decoded.id } });
      if (!user || !user.mfaEnabled || (user.tokenVersion ?? 0) !== decoded.tv) {
        return res.status(401).json({ error: 'Étape expirée. Reconnectez-vous.', reason: 'mfa_token_invalid' });
      }
      if (isLocked(user)) return res.status(401).json({ error: GENERIC_MFA_ERROR });

      const outcome = checkSecondFactor(user, String(req.body?.code || ''));
      if (!outcome) {
        const locked = await recordFailedLogin(user.id);
        void recordAuth(req, 'auth.login_failed', user.id, { method: 'mfa', locked });
        return res.status(401).json({ error: GENERIC_MFA_ERROR });
      }
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: 0,
          lockedUntil: null,
          ...(outcome.kind === 'totp' ? { mfaLastUsedStep: outcome.mfaLastUsedStep } : { mfaRecoveryCodes: outcome.mfaRecoveryCodes }),
        },
      });
      void recordAuth(req, 'auth.login_succeeded', user.id, { method: 'password+mfa', factor: outcome.kind });
      const payload = await sessionPayload(user, { refresh: true });
      res.json({
        ...payload,
        ...(outcome.kind === 'recovery' ? { recoveryCodesLeft: outcome.mfaRecoveryCodes.length } : {}),
      });
    } catch (error: any) {
      logger.error('loginMfa failed', error);
      res.status(500).json({ error: 'Connexion impossible pour le moment.' });
    }
  }

  // ── Double authentification: réglage ────────────────────────────────────

  /** GET /auth/mfa — l'état, sans aucun secret. */
  async mfaStatus(req: any, res: Response) {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { mfaEnabled: true, mfaEnabledAt: true, mfaRecoveryCodes: true, passwordHash: true },
    });
    if (!user) return res.status(404).json({ error: 'Compte introuvable' });
    res.json({
      enabled: user.mfaEnabled,
      enabledAt: user.mfaEnabledAt,
      recoveryCodesLeft: user.mfaEnabled ? (user.mfaRecoveryCodes ?? []).length : 0,
      hasPassword: !!user.passwordHash,
    });
  }

  /**
   * POST /auth/mfa/setup — un secret neuf, EN ATTENTE. Rien n'est activé tant
   * que `enable` n'a pas vu un premier code juste: un réglage abandonné à mi-
   * chemin ne doit pas fermer le compte à son propriétaire.
   */
  async mfaSetup(req: any, res: Response) {
    try {
      const user = await prisma.user.findUnique({ where: { id: req.userId } });
      if (!user) return res.status(404).json({ error: 'Compte introuvable' });
      if (user.mfaEnabled) return res.status(409).json({ error: 'La double authentification est déjà active.' });
      const secret = generateSecret();
      await prisma.user.update({ where: { id: user.id }, data: { mfaPendingSecret: encryptSecret(secret) } });
      res.json({ secret, otpauthUri: otpauthUri(secret, user.email) });
    } catch (error: any) {
      logger.error('mfaSetup failed', error);
      res.status(500).json({ error: 'Réglage impossible pour le moment.' });
    }
  }

  /** POST /auth/mfa/enable { code } — active, et rend les codes de secours UNE fois. */
  async mfaEnable(req: any, res: Response) {
    try {
      const user = await prisma.user.findUnique({ where: { id: req.userId } });
      if (!user) return res.status(404).json({ error: 'Compte introuvable' });
      if (user.mfaEnabled) return res.status(409).json({ error: 'La double authentification est déjà active.' });
      if (!user.mfaPendingSecret) return res.status(400).json({ error: 'Commencez par générer un secret.' });
      let secret: string;
      try {
        secret = decryptSecret(user.mfaPendingSecret);
      } catch {
        return res.status(400).json({ error: 'Secret illisible. Recommencez le réglage.' });
      }
      const step = verifyTotp(secret, String(req.body?.code || ''));
      if (step === null) return res.status(400).json({ error: 'Code incorrect. Vérifiez l’heure de votre téléphone et réessayez.' });
      const codes = generateRecoveryCodes();
      await prisma.user.update({
        where: { id: user.id },
        data: {
          mfaEnabled: true,
          mfaSecret: user.mfaPendingSecret,
          mfaPendingSecret: null,
          mfaRecoveryCodes: codes.hashed,
          mfaLastUsedStep: step,
          mfaEnabledAt: new Date(),
        },
      });
      void recordAuth(req, 'auth.mfa_enabled', user.id);
      res.json({ success: true, recoveryCodes: codes.plain });
    } catch (error: any) {
      logger.error('mfaEnable failed', error);
      res.status(500).json({ error: 'Activation impossible pour le moment.' });
    }
  }

  /**
   * POST /auth/mfa/disable { password, code } — les DEUX sont exigés: une
   * session restée ouverte sur un poste partagé ne doit pas suffire à retirer
   * le second facteur. Un compte Google, sans mot de passe, donne le code seul.
   */
  async mfaDisable(req: any, res: Response) {
    try {
      const user = await prisma.user.findUnique({ where: { id: req.userId } });
      if (!user) return res.status(404).json({ error: 'Compte introuvable' });
      if (!user.mfaEnabled) return res.status(400).json({ error: 'La double authentification n’est pas active.' });
      if (user.passwordHash) {
        const password = String(req.body?.password || '');
        if (!password || !(await bcrypt.compare(password, user.passwordHash))) {
          return res.status(401).json({ error: 'Mot de passe incorrect' });
        }
      }
      if (!checkSecondFactor(user, String(req.body?.code || ''))) {
        return res.status(401).json({ error: 'Code incorrect' });
      }
      await prisma.user.update({
        where: { id: user.id },
        data: { mfaEnabled: false, mfaSecret: null, mfaPendingSecret: null, mfaRecoveryCodes: [], mfaLastUsedStep: null, mfaEnabledAt: null },
      });
      void recordAuth(req, 'auth.mfa_disabled', user.id);
      res.json({ success: true });
    } catch (error: any) {
      logger.error('mfaDisable failed', error);
      res.status(500).json({ error: 'Désactivation impossible pour le moment.' });
    }
  }

  /** POST /auth/mfa/recovery-codes { code } — dix codes neufs, les anciens ne valent plus rien. */
  async mfaRegenerateRecovery(req: any, res: Response) {
    try {
      const user = await prisma.user.findUnique({ where: { id: req.userId } });
      if (!user || !user.mfaEnabled) return res.status(400).json({ error: 'La double authentification n’est pas active.' });
      const outcome = checkSecondFactor(user, String(req.body?.code || ''));
      if (!outcome || outcome.kind !== 'totp') return res.status(401).json({ error: 'Code de l’application incorrect' });
      const codes = generateRecoveryCodes();
      await prisma.user.update({
        where: { id: user.id },
        data: { mfaRecoveryCodes: codes.hashed, mfaLastUsedStep: outcome.mfaLastUsedStep },
      });
      void recordAuth(req, 'auth.mfa_recovery_regenerated', user.id);
      res.json({ recoveryCodes: codes.plain });
    } catch (error: any) {
      logger.error('mfaRegenerateRecovery failed', error);
      res.status(500).json({ error: 'Génération impossible pour le moment.' });
    }
  }

  async register(req: Request, res: Response) {
    try {
      const { email, password, name, language } = registerSchema.parse(req.body);

      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        return res.status(409).json({ error: 'Un compte existe déjà avec cet email' });
      }

      const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
      const confirmationToken = crypto.randomUUID();

      // Auto-confirm email when using Resend test domain (can only deliver to verified address)
      const isTestEmail = env.RESEND_FROM_EMAIL.includes('resend.dev');
      const autoConfirm = isTestEmail;

      const user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          name,
          role: 'client',
          confirmationToken: autoConfirm ? null : confirmationToken,
          emailConfirmed: autoConfirm,
          onboardingCompleted: false,
          /* La langue du site au moment de l'inscription. Le client n'existe
             pas encore (il naît au webhook Stripe, après la caisse): elle
             attend ici pour devenir la langue de son agent. */
          language: language ?? null,
        },
      });

      const token = signAccessToken(user);

      /* L'échec d'envoi était journalisé puis avalé: l'inscrit recevait un 201,
         arrivait sur /verify-email, et attendait un message qui ne partirait
         jamais. On le dit désormais dans la réponse, pour que la page propose un
         renvoi (POST /auth/resend-confirmation) au lieu d'une attente sans fin. */
      let confirmationEmailSent = autoConfirm;

      // Send confirmation email (skip if auto-confirmed)
      if (!autoConfirm) {
        const frontendUrl = env.FRONTEND_URL.split(',')[0].trim();
        const confirmUrl = `${frontendUrl}/auth/confirm?token=${confirmationToken}`;
        try {
          await emailService.sendConfirmationEmail({
            to: email,
            name,
            confirmUrl,
            lang: asEmailLang(req.body?.language ?? user.language),
          });
          confirmationEmailSent = true;
          logger.info(`Confirmation email sent to ${email}`);
        } catch (emailErr) {
          logger.error('Failed to send confirmation email:', emailErr);
        }
      } else {
        logger.info(`Auto-confirmed email for ${email} (Resend test domain)`);
      }

      res.status(201).json({
        token,
        confirmationEmailSent,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          emailConfirmed: user.emailConfirmed,
          onboardingCompleted: false,
        },
      });
    } catch (error: any) {
      // Une erreur de schéma se dit par son premier message, lisible, et non
      // par le JSON brut de zod.
      const issue = error?.name === 'ZodError' ? error.issues?.[0]?.message : null;
      res.status(400).json({ error: issue || publicErrorMessage(error) });
    }
  }

  async confirmEmail(req: Request, res: Response) {
    try {
      const token = req.params.token as string;

      const user = await prisma.user.findUnique({
        where: { confirmationToken: token },
      });

      if (!user) {
        return res.status(400).json({ error: 'Invalid or expired confirmation token' });
      }

      if (user.emailConfirmed) {
        // Already confirmed — just return a JWT so they can proceed
        const jwtToken = signAccessToken(user);
        return res.json({
          message: 'Email already confirmed',
          token: jwtToken,
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
            emailConfirmed: true,
            onboardingCompleted: user.onboardingCompleted,
          },
        });
      }

      await prisma.user.update({
        where: { id: user.id },
        data: {
          emailConfirmed: true,
        },
      });

      const jwtToken = signAccessToken(user);

      logger.info(`Email confirmed for user ${user.email}`);

      res.json({
        message: 'Email confirmed successfully',
        token: jwtToken,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          emailConfirmed: true,
          onboardingCompleted: user.onboardingCompleted,
        },
      });
    } catch (error: any) {
      res.status(500).json({ error: publicErrorMessage(error) });
    }
  }

  /**
   * GET /auth/confirm-email-change/:token
   *
   * Le second temps du changement d'adresse: c'est ici seulement que `email`
   * bascule. L'appel vient de la page `/auth/confirm-email-change`, ouverte
   * depuis la boîte mail, donc SANS session ni en-tête d'authentification: le
   * jeton fait foi, et lui seul. Il est à usage unique et expire en une heure.
   *
   * Elle rend du JSON et non une redirection, pour la même raison que
   * `/auth/confirm/:token`: le lien de l'email passe par le frontend, qui seul
   * connaît l'adresse de l'API. Le backend, lui, n'a aucune variable qui lui
   * dise sous quel nom de domaine il est joignable.
   *
   * Le contrôle d'unicité est REFAIT ici: entre la demande et le clic, quelqu'un
   * d'autre a pu s'inscrire avec cette adresse. Sans lui, la contrainte de la
   * base ferait remonter une erreur brute.
   */
  async confirmEmailChange(req: Request, res: Response) {
    try {
      const token = String(req.params.token || '');
      const user = await prisma.user.findFirst({ where: { pendingEmailToken: token } });
      if (!user || !user.pendingEmail) {
        return res.status(400).json({ error: 'Lien invalide ou déjà utilisé', reason: 'invalid' });
      }

      const clearPending = { pendingEmail: null, pendingEmailToken: null, pendingEmailExpiry: null };

      if (!user.pendingEmailExpiry || user.pendingEmailExpiry.getTime() < Date.now()) {
        await prisma.user.update({ where: { id: user.id }, data: clearPending });
        return res.status(400).json({ error: 'Lien expiré. Refaites la demande.', reason: 'expired' });
      }

      const taken = await prisma.user.findFirst({ where: { email: user.pendingEmail } });
      if (taken) {
        await prisma.user.update({ where: { id: user.id }, data: clearPending });
        return res.status(409).json({ error: 'Cette adresse a été prise entre-temps.', reason: 'taken' });
      }

      const newEmail = user.pendingEmail;
      await prisma.user.update({
        where: { id: user.id },
        data: { email: newEmail, ...clearPending },
      });

      /* L'adresse de contact du client suit l'adresse de connexion: c'est elle
         qui reçoit les factures et les notifications d'appel. Les laisser
         diverger enverrait les factures à une boîte que le client a quittée. */
      await prisma.client.updateMany({
        where: { userId: user.id },
        data: { contactEmail: newEmail },
      });

      logger.info(`[EMAIL-CHANGE] Adresse confirmée pour l'utilisateur ${user.id}`);
      res.json({ success: true, email: newEmail });
    } catch (error) {
      logger.error('confirmEmailChange failed', error);
      res.status(500).json({ error: 'Confirmation impossible pour le moment.', reason: 'error' });
    }
  }

  // ── FORGOT PASSWORD — issue a one-time reset link ────────
  async forgotPassword(req: Request, res: Response) {
    // Generic response in every branch — never reveal whether the email exists.
    const genericMessage = 'Si un compte existe pour cette adresse, un lien de réinitialisation a été envoyé.';
    try {
      const { email, language } = forgotPasswordSchema.parse(req.body);
      const user = await prisma.user.findUnique({ where: { email } });
      /* La langue de la page d'où part la demande, sinon celle du compte. */
      const lang = asEmailLang(language ?? user?.language);

      if (user) {
        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
        const resetTokenExpiry = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
        await prisma.user.update({
          where: { id: user.id },
          data: { resetToken: tokenHash, resetTokenExpiry },
        });
        const frontendUrl = env.FRONTEND_URL.split(',')[0].trim();
        const resetUrl = `${frontendUrl}/reset-password?token=${rawToken}`;
        await emailService.sendPasswordResetEmail({ to: user.email, name: user.name, resetUrl, lang });
        logger.info(`Password reset link issued for ${email}`);
      } else {
        logger.info(`Password reset requested for unknown email: ${email}`);
      }
      return res.json({ message: genericMessage });
    } catch (error: any) {
      // Validation failure (bad email) still returns the generic message to
      // avoid leaking, but log for diagnostics.
      logger.warn('forgotPassword error:', error?.message);
      return res.json({ message: genericMessage });
    }
  }

  // ── RESET PASSWORD — consume token, set new password ─────
  async resetPassword(req: Request, res: Response) {
    try {
      const { token, password } = resetPasswordSchema.parse(req.body);
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const user = await prisma.user.findUnique({ where: { resetToken: tokenHash } });

      if (!user || !user.resetTokenExpiry || user.resetTokenExpiry.getTime() < Date.now()) {
        return res.status(400).json({ error: 'Lien invalide ou expiré. Veuillez en demander un nouveau.' });
      }

      const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
      await prisma.user.update({
        where: { id: user.id },
        // One-time use: clear the token so the link cannot be replayed.
        // Et toutes les sessions tombent: une réinitialisation suit souvent un
        // mot de passe compromis, dont les sessions ouvertes le sont aussi.
        data: { passwordHash, resetToken: null, resetTokenExpiry: null, tokenVersion: { increment: 1 }, failedLoginCount: 0, lockedUntil: null },
      });
      forgetTokenVersion(user.id);
      void recordAuth(req, 'password.reset', user.id);
      logger.info(`Password reset completed for ${user.email}`);
      return res.json({ message: 'Mot de passe mis à jour. Vous pouvez maintenant vous connecter.' });
    } catch (error: any) {
      if (error?.name === 'ZodError') {
        return res.status(400).json({ error: NEW_PASSWORD_RULE_FR });
      }
      logger.error('resetPassword error:', error?.message);
      return res.status(500).json({ error: 'Impossible de réinitialiser le mot de passe.' });
    }
  }

  async resendConfirmation(req: any, res: Response) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.userId },
      });

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      if (user.emailConfirmed) {
        return res.json({ message: 'Email already confirmed' });
      }

      // Generate new token if none exists
      const confirmationToken = user.confirmationToken || crypto.randomUUID();
      if (!user.confirmationToken) {
        await prisma.user.update({
          where: { id: user.id },
          data: { confirmationToken },
        });
      }

      const frontendUrl = env.FRONTEND_URL.split(',')[0].trim();
      const confirmUrl = `${frontendUrl}/auth/confirm?token=${confirmationToken}`;
      await emailService.sendConfirmationEmail({
        to: user.email,
        name: user.name,
        confirmUrl,
        lang: asEmailLang(req.body?.language ?? user.language),
      });

      logger.info(`Confirmation email resent to ${user.email}`);
      res.json({ message: 'Confirmation email sent' });
    } catch (error: any) {
      res.status(500).json({ error: publicErrorMessage(error) });
    }
  }

  /**
   * Step 2 of sign-up: pick a plan and register a card.
   *
   * Returns a Stripe Checkout URL. The Client row is not created here — the
   * `checkout.session.completed` webhook does that, so a customer only ever
   * exists once a card actually cleared.
   */
  async startSubscription(req: any, res: Response) {
    try {
      const businessName = String(req.body?.businessName || '').trim();
      const planType = String(req.body?.planType || '').trim();
      const industry = req.body?.industry ? String(req.body.industry).trim() : null;

      if (!businessName || !planType) {
        return res.status(400).json({ error: 'Business name and plan are required' });
      }

      // getPlan falls back to `starter` for anything it does not recognise, so
      // an unknown value would quietly bill a plan the customer never chose.
      if (!Object.prototype.hasOwnProperty.call(PLANS, planType.toLowerCase())) {
        return res.status(400).json({ error: 'unknown_plan' });
      }
      const plan = getPlan(planType);

      const user = await prisma.user.findUnique({ where: { id: req.userId } });
      if (!user) return res.status(401).json({ error: 'Non authentifié' });

      /* UN ABONNEMENT RÉSILIÉ N'EST PLUS UN ABONNEMENT.
         Ce garde lisait la PRÉSENCE de `stripeSubscriptionId`, pas son état.
         Or cet identifiant reste en base à vie: un client qui résilie ne
         pouvait donc PLUS JAMAIS se réabonner. Il remplissait la page, et
         recevait un 409 que l'écran traduisait en rechargement muet.
         Ce n'est pas un cas de test: c'est le retour d'un client perdu, la
         vente la moins chère qui existe, et elle était refusée en silence.
         Seuls les états où Stripe facture encore ferment la caisse — y
         compris `past_due` et `unpaid`, où un second abonnement doublerait
         le prélèvement au lieu de régler l'impayé. */
      const ABONNEMENT_VIVANT = ['active', 'trialing', 'past_due', 'unpaid'];
      const existing = await prisma.client.findUnique({ where: { userId: user.id } });
      const etat = String(existing?.subscriptionStatus ?? '').toLowerCase();
      if (existing?.stripeSubscriptionId && ABONNEMENT_VIVANT.includes(etat)) {
        return res.status(409).json({ error: 'subscription_exists', clientId: existing.id });
      }
      /* UN ESSAI SANS CARTE SE CONVERTIT PAR LA FACTURATION, JAMAIS ICI.
         La caisse d'inscription ouvre un abonnement AVEC un nouvel essai, et
         son webhook ignore un client qui existe déjà: Stripe facturerait un
         abonnement que Qwillio ne pointe pas (6undecies). La conversion passe
         par `createUpgradeCheckout`, qui rattache l'abonnement au client. */
      if (existing && !existing.stripeSubscriptionId && isNoCardTrial(existing)) {
        return res.status(409).json({ error: 'trial_no_card_use_billing', clientId: existing.id });
      }

      // Kept on the User so the webhook can name the business it creates.
      await prisma.user.update({
        where: { id: user.id },
        data: {
          businessName,
          industry: industry || null,
          website: req.body?.website ? String(req.body.website).trim() : undefined,
          businessPhone: req.body?.businessPhone ? String(req.body.businessPhone).trim() : undefined,
          planType: plan.id,
        },
      });

      // Lazy: importing the Stripe service at module scope builds the Stripe
      // client on load, which breaks every test that touches this controller
      // without a STRIPE_SECRET_KEY.
      const { stripeService } = await import('../services/stripe.service');
      /* La page tarifs propose mensuel ou annuel. Tout ce qui n'est pas
         explicitement « annual » reste mensuel: sur une valeur inattendue, on
         prélève moins souvent, jamais douze mois d'un coup par accident. */
      const billingPeriod = req.body?.billingPeriod === 'annual' ? 'annual' : 'monthly';
      /* La langue du site à la caisse l'emporte sur celle de l'inscription:
         c'est la plus récente, et c'est la page que le client regarde. */
      const language = siteLanguage(req.body?.language) ?? user.language ?? null;
      /* Le pays est un CHOIX du formulaire de souscription (Belgique ou
         France, les deux marchés vendus). Règle du contrat: absent → repli
         EXPLICITE sur 'BE' pour les sessions ouvertes avant ce champ; présent
         mais invalide → 400, la caisse ne s'ouvre pas sur un marché inventé.
         La langue du site ne devine JAMAIS le pays (A5). */
      const countryRaw = req.body?.country;
      let country: 'BE' | 'FR';
      if (countryRaw === undefined || countryRaw === null || countryRaw === '') {
        country = 'BE';
      } else {
        const normalizedCountry = String(countryRaw).trim().toUpperCase();
        if (normalizedCountry !== 'BE' && normalizedCountry !== 'FR') {
          return res.status(400).json({ error: 'invalid_country' });
        }
        country = normalizedCountry;
      }
      /* L'ESSAI SANS CARTE, seulement si le drapeau est allumé ET que la page
         le demande. Drapeau éteint: `noCard` est ignoré et la caisse s'ouvre,
         exactement comme avant. */
      if (env.TRIAL_NO_CARD && req.body?.noCard === true) {
        const signals = req.body?.signals || {};
        const result = await startNoCardTrial({
          user: { id: user.id, email: user.email, name: user.name, language: user.language },
          planId: plan.id,
          businessName,
          industry,
          businessPhone: req.body?.businessPhone ? String(req.body.businessPhone).trim() : null,
          country,
          language,
          signals: {
            deviceFingerprint: typeof signals.deviceFingerprint === 'string' ? signals.deviceFingerprint : undefined,
            formSubmitTime: typeof signals.formSubmitTime === 'number' ? signals.formSubmitTime : undefined,
            honeypotFilled: signals.honeypotFilled === true,
            ipAddress: String(req.ip || req.headers['x-forwarded-for'] || ''),
          },
        });
        if (!result.ok) return res.status(403).json({ error: result.error, reason: result.reason });
        return res.json({ trialStarted: true, clientId: result.clientId, trialEndDate: result.trialEndDate, trialMinutes: result.trialMinutes });
      }

      const checkoutUrl = await stripeService.createSelfOnboardingCheckout(
        { id: user.id, email: user.email },
        plan.id,
        businessName,
        industry,
        billingPeriod,
        language,
        country,
        req.body?.withSetup === true,
      );
      if (!checkoutUrl) return res.status(502).json({ error: 'checkout_unavailable' });

      res.json({ checkoutUrl });
    } catch (error: any) {
      logger.error('[auth] startSubscription failed', error);
      res.status(500).json({ error: publicErrorMessage(error) });
    }
  }

  /**
   * Final step of sign-up: the receptionist is configured, open the dashboard.
   *
   * Requires a Client that already carries a Stripe subscription, so this can
   * never be the step that hands out access on its own. Setting
   * `onboardingCompleted` here (and only here) is also what keeps existing
   * customers grandfathered: they already have the flag and never come back
   * through this path.
   */
  async onboard(req: any, res: Response) {
    try {
      const { businessName, businessPhone, industry, website } = req.body;

      const user = await prisma.user.findUnique({ where: { id: req.userId } });
      if (!user) return res.status(401).json({ error: 'Non authentifié' });

      const client = await prisma.client.findUnique({ where: { userId: user.id } });
      /* Un essai sans carte passe aussi: il n'a pas d'abonnement par
         construction, et c'est `isNoCardTrial` qui le dit, pas le navigateur. */
      if (!client || (!client.stripeSubscriptionId && !isNoCardTrial(client))) {
        return res.status(402).json({ error: 'payment_required' });
      }

      const planType = client.planType;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          businessName: businessName || user.businessName,
          businessPhone: businessPhone ?? user.businessPhone,
          industry: industry ?? user.industry,
          website: website ?? user.website,
          onboardingCompleted: true,
        },
      });

      // Mirror anything the owner corrected during onboarding onto the Client,
      // which is what the receptionist is actually built from.
      await prisma.client.update({
        where: { id: client.id },
        data: {
          businessName: businessName || client.businessName,
          businessType: industry || client.businessType,
          contactPhone: businessPhone ?? client.contactPhone,
          // Deliberately not touching transferNumber: this field is the
          // business's own line, and the onboarding copy promises forwarding is
          // configured later. Copying it here would make the receptionist
          // transfer callers to the number it answers on.
          onboardingCompletedAt: new Date(),
        },
      });

      const clientId = client.id;

      // Referral attribution, decided once. A bad or missing code is ignored
      // rather than blocking the customer from finishing.
      const referralCode = typeof req.body?.referralCode === 'string' ? req.body.referralCode : null;
      await affiliateService.attribute(clientId, referralCode);

      // Now that there is a real config to build from, provision the assistant.
      // Fire-and-forget: the 5-min retry cron picks up failures.
      void import('../services/onboarding.service').then(({ onboardingService }) =>
        onboardingService.onboardClient(clientId).catch((err: Error) => {
          logger.error(`Async onboarding failed for client ${clientId}: ${err.message}`);
        }),
      );

      logger.info(`Onboarding completed for user ${user.email} — plan: ${planType}`);

      // Issue a fresh JWT with the correct role from DB
      const freshToken = signAccessToken(user);

      res.json({
        message: 'Onboarding completed',
        token: freshToken,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          emailConfirmed: user.emailConfirmed,
          onboardingCompleted: true,
          hasSubscription: true,
          clientId,
        },
      });
    } catch (error: any) {
      res.status(500).json({ error: publicErrorMessage(error) });
    }
  }

  async googleAuth(req: Request, res: Response) {
    try {
      const { credential, access_token, code } = req.body;
      if (!credential && !access_token && !code) {
        return res.status(400).json({ error: 'Google credential required' });
      }

      let payload: { sub: string; email: string; email_verified?: boolean | string; name?: string } | null = null;

      if (code) {
        /* Flux par CODE d'autorisation, celui que Google demande.
         *
         * Le code est échangé ICI, avec le secret client, contre un jeton
         * d'identité signé. Rien d'exploitable ne transite par le navigateur:
         * un code intercepté ne vaut rien sans le secret, et il ne sert qu'une
         * fois. C'est ce qui remplace le flux implicite, où un jeton d'accès
         * utilisable était remis au navigateur.
         *
         * `postmessage` est l'URI de redirection conventionnelle du mode popup
         * de la bibliothèque cliente: le code revient par un message entre
         * fenêtres et non par une redirection, mais l'échange doit citer la
         * même valeur, sinon Google refuse.
         *
         * Les deux autres chemins restent acceptés. Le site et l'API se
         * déploient séparément: les retirer maintenant déconnecterait tout le
         * monde pendant l'intervalle où l'un des deux est en avance. */
        const exchange = new OAuth2Client(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, 'postmessage');
        let idToken: string | undefined;
        try {
          const { tokens } = await exchange.getToken(code);
          idToken = tokens.id_token ?? undefined;
        } catch (err: any) {
          logger.warn(`[Auth] échange du code Google refusé: ${err?.message ?? 'raison inconnue'}`);
          return res.status(401).json({ error: 'Invalid Google code' });
        }
        if (!idToken) return res.status(401).json({ error: 'Invalid Google code' });

        const ticket = await googleClient.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_ID });
        const p = ticket.getPayload();
        if (!p?.email) return res.status(401).json({ error: 'Invalid Google token' });
        payload = { sub: p.sub!, email: p.email, email_verified: p.email_verified, name: p.name };
      } else if (credential) {
        // ID token flow (legacy / desktop)
        const ticket = await googleClient.verifyIdToken({
          idToken: credential,
          audience: env.GOOGLE_CLIENT_ID,
        });
        const p = ticket.getPayload();
        if (!p || !p.email) return res.status(401).json({ error: 'Invalid Google token' });
        payload = { sub: p.sub!, email: p.email, email_verified: p.email_verified, name: p.name };
      } else {
        /* Access token flow (mobile / Safari via useGoogleLogin).
         *
         * LE JETON EST D'ABORD VÉRIFIÉ CONTRE NOTRE CLIENT, et c'est tout le
         * correctif. `userinfo` répond à « à qui appartient ce jeton », jamais
         * à « pour QUI ce jeton a-t-il été délivré ». On acceptait donc
         * n'importe quel jeton d'accès Google, quelle que soit l'application
         * qui l'avait obtenu: un attaquant détenant un jeton d'une AUTRE
         * application, la sienne par exemple, le postait ici et se retrouvait
         * connecté sous l'identité de sa victime. C'est l'usurpation que la
         * console Google signale, et elle ne demandait aucun accès à Qwillio.
         *
         * `tokeninfo` rend l'audience (`aud`), c'est-à-dire le client à qui
         * Google a délivré le jeton. Un jeton qui ne nous désigne pas est
         * refusé avant toute lecture de profil. */
        const tokenInfoRes = await fetch(
          `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(access_token)}`,
        );
        if (!tokenInfoRes.ok) return res.status(401).json({ error: 'Invalid Google access token' });
        const tokenInfo = await tokenInfoRes.json() as { aud?: string };
        if (!env.GOOGLE_CLIENT_ID || tokenInfo.aud !== env.GOOGLE_CLIENT_ID) {
          logger.warn(`[Auth] jeton Google refusé: délivré à ${tokenInfo.aud ?? 'inconnu'}, pas à nous`);
          return res.status(401).json({ error: 'Invalid Google access token' });
        }

        const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${access_token}` },
        });
        if (!userInfoRes.ok) return res.status(401).json({ error: 'Invalid Google access token' });
        const info = await userInfoRes.json() as { sub: string; email: string; email_verified?: boolean | string; name?: string };
        if (!info.email) return res.status(401).json({ error: 'No email from Google' });
        payload = info;
      }

      if (!payload || !payload.email) {
        return res.status(401).json({ error: 'Invalid Google token' });
      }

      /* Une adresse que Google dit NON vérifiée ne prouve rien: elle ne doit ni
         ouvrir ni rattacher un compte. Absente, on ne conclut pas. */
      if (payload.email_verified === false || payload.email_verified === 'false') {
        return res.status(401).json({ error: 'Invalid Google token' });
      }

      // Find existing user by googleId or email
      let user = await prisma.user.findFirst({
        where: { OR: [{ googleId: payload.sub }, { email: payload.email }] },
      });

      if (user) {
        if (!user.emailConfirmed && user.email === payload.email) {
          /* COMPTE PRÉPARÉ PAR UN AUTRE. N'importe qui peut s'inscrire avec
             l'adresse d'autrui: le compte existe, non confirmé, avec un mot de
             passe que l'attaquant connaît. Quand le vrai titulaire arrivait par
             Google, on rattachait Google à CE compte et le mot de passe
             continuait d'ouvrir. Google prouve l'adresse: tout ce qui a été posé
             avant cette preuve tombe, mot de passe, second facteur et sessions. */
          user = await prisma.user.update({
            where: { id: user.id },
            data: {
              googleId: payload.sub,
              emailConfirmed: true,
              confirmationToken: null,
              passwordHash: null,
              resetToken: null,
              resetTokenExpiry: null,
              mfaEnabled: false,
              mfaSecret: null,
              mfaPendingSecret: null,
              mfaRecoveryCodes: [],
              mfaLastUsedStep: null,
              mfaEnabledAt: null,
              failedLoginCount: 0,
              lockedUntil: null,
              tokenVersion: { increment: 1 },
            },
          });
          forgetTokenVersion(user.id);
        } else if (!user.googleId) {
          // Link Google ID if not yet linked
          await prisma.user.update({ where: { id: user.id }, data: { googleId: payload.sub } });
        }
      } else {
        // Create new user
        user = await prisma.user.create({
          data: {
            email: payload.email,
            name: payload.name || payload.email.split('@')[0],
            googleId: payload.sub,
            passwordHash: null,
            role: 'client',
            emailConfirmed: true,
            onboardingCompleted: false,
            language: siteLanguage(req.body?.language),
          },
        });
        logger.info(`New Google user registered: ${payload.email}`);
      }

      // Google prouve l'adresse, pas le second facteur: même étape 2 qu'un
      // mot de passe.
      if (isLocked(user)) return res.status(401).json({ error: GENERIC_MFA_ERROR });
      if (user.mfaEnabled) {
        return res.json({ mfaRequired: true, mfaToken: signMfaToken(user) });
      }
      void recordAuth(req, 'auth.login_succeeded', user.id, { method: 'google' });
      res.json(await sessionPayload(user));
    } catch (error: any) {
      logger.error('Google auth error:', error);
      res.status(401).json({ error: 'Google authentication failed' });
    }
  }

  async logout(_req: Request, res: Response) {
    // Déconnexion de CE navigateur: le front efface son jeton. Pour couper
    // toutes les sessions, c'est `POST /auth/logout-all`.
    res.json({ message: 'Logged out' });
  }

  /**
   * POST /auth/logout-all — coupe toutes les sessions, celle-ci comprise.
   *
   * Un jeton volé (poste partagé, téléphone perdu) restait valable jusqu'à son
   * expiration: la déconnexion ne faisait rien côté serveur. L'incrément de
   * `tokenVersion` rend caduc tout jeton signé avant.
   */
  async logoutAll(req: any, res: Response) {
    try {
      await bumpTokenVersion(req.userId);
      void recordAuth(req, 'auth.sessions_revoked', req.userId);
      res.json({ success: true });
    } catch (error: any) {
      logger.error('logoutAll failed', error);
      res.status(500).json({ error: 'Déconnexion impossible pour le moment.' });
    }
  }

  /**
   * POST /auth/refresh — un jeton d'accès neuf contre un jeton de
   * rafraîchissement encore valable ET d'une session non révoquée.
   */
  async refresh(req: Request, res: Response) {
    const raw = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
    const decoded = raw ? decodeRefreshToken(raw) : null;
    if (!decoded) return res.status(401).json({ error: 'Token invalide' });
    try {
      const version = await currentTokenVersion(decoded.id);
      if (version === null || version !== decoded.tv) return res.status(401).json({ error: 'Token invalide' });
      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: { id: true, role: true, tokenVersion: true },
      });
      if (!user) return res.status(401).json({ error: 'Token invalide' });
      res.json({ token: signAccessToken(user) });
    } catch (error: any) {
      logger.error('refresh failed', error);
      res.status(500).json({ error: 'Session indisponible pour le moment.' });
    }
  }

  async me(req: any, res: Response) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.userId },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          createdAt: true,
          emailConfirmed: true,
          onboardingCompleted: true,
          tokenVersion: true,
          language: true,
          client: { select: { id: true, stripeSubscriptionId: true, planType: true, timezone: true, isTrial: true, vapiConfig: true } },
        },
      });

      if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé' });
      // Return a fresh JWT so stale tokens (wrong role) get auto-corrected
      const freshToken = signAccessToken(user);
      const { client: owned, tokenVersion: _tv, ...rest } = user;
      /* Membre d'une équipe: le client du propriétaire. Sans ça, le routeur
         du front voyait `clientId: null` et renvoyait le membre vers
         l'inscription. */
      let client = owned;
      let memberRole: 'owner' | 'admin' | 'member' | null = owned ? 'owner' : null;
      if (!owned && user.role === 'client') {
        const membership = await prisma.clientMember.findFirst({
          where: { userId: user.id },
          select: { role: true, client: { select: { id: true, stripeSubscriptionId: true, planType: true, timezone: true, isTrial: true, vapiConfig: true } } },
        });
        if (membership) {
          client = membership.client;
          memberRole = membership.role === 'admin' ? 'admin' : 'member';
        }
      }
      res.json({
        ...rest,
        onboardingCompleted: rest.onboardingCompleted || (memberRole !== null && memberRole !== 'owner'),
        clientId: client?.id || null,
        memberRole,
        // Le fuseau du commerce, réglable par `PUT /my-dashboard/profile`.
        timezone: client?.timezone ?? null,
        /* Le forfait REEL du client. Sans lui, la page Compte lisait
           `user.planType`, absent de cette reponse, et affichait « Non défini »
           a tout le monde. C'est la fiche client qui fait foi. */
        planType: client?.planType || null,
        // Drives the sign-up gate in the router. Existing customers reach the
        // dashboard on `onboardingCompleted` alone, so a legacy client with no
        // Stripe subscription is never bounced back to the card step.
        // Un essai sans carte a franchi l'étape de la carte: il n'en a pas besoin.
        hasSubscription: !!client?.stripeSubscriptionId || isNoCardTrial(client),
        token: freshToken,
      });
    } catch (error: any) {
      res.status(500).json({ error: publicErrorMessage(error) });
    }
  }
}

export const authController = new AuthController();
