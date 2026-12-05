import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { clientLocale, type ClientLocale } from '../utils/client-locale';
import { frontendBaseUrl } from '../utils/urls';
import { brandWrap, brandTitle, brandText, brandButton, brandSmall } from './email-template';
import { bumpTokenVersion } from './session-version';

/**
 * L'équipe d'un client: plusieurs connexions pour un même compte.
 *
 * Avant, `Client.userId @unique` voulait dire UNE connexion par entreprise:
 * le gérant partageait son mot de passe avec sa secrétaire, et ne pouvait ni
 * savoir qui avait fait quoi, ni retirer l'accès de quelqu'un qui part.
 *
 * Le propriétaire reste `Client.userId` (chemin historique, rien ne change
 * pour les comptes existants). Les autres sont des `ClientMember`:
 * - `admin` gère l'équipe (membres seulement) et la facturation;
 * - `member` utilise le portail, sans facturation, sans équipe, sans
 *   suppression du compte.
 * Seul le propriétaire nomme ou retire un administrateur.
 */

export type MemberRole = 'owner' | 'admin' | 'member';
export type InvitableRole = 'admin' | 'member';

export const INVITATION_TTL_DAYS = 7;

export class TeamError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function isInvitableRole(role: unknown): role is InvitableRole {
  return role === 'admin' || role === 'member';
}

/**
 * À quel client ce compte donne-t-il accès, et avec quel rôle ?
 * Le propriétaire d'abord: un compte qui possède son propre client y reste,
 * même s'il a été invité ailleurs (l'invitation le refuse de toute façon).
 */
export async function resolveClientAccess(userId: string): Promise<{ clientId: string; memberRole: MemberRole } | null> {
  const owned = await prisma.client.findUnique({ where: { userId }, select: { id: true } });
  if (owned) return { clientId: owned.id, memberRole: 'owner' };
  const membership = await prisma.clientMember.findFirst({ where: { userId }, select: { clientId: true, role: true } });
  if (membership) return { clientId: membership.clientId, memberRole: membership.role === 'admin' ? 'admin' : 'member' };
  return null;
}

/** Qui peut gérer l'équipe: le propriétaire et les administrateurs. */
export function canManageTeam(actor: MemberRole | undefined | null): boolean {
  return actor === 'owner' || actor === 'admin';
}

/**
 * L'acteur peut-il agir sur un compte de ce rôle (retirer, changer de rôle,
 * inviter à ce rôle) ? Le propriétaire: tout sauf lui-même. L'administrateur:
 * les membres seulement, sinon deux administrateurs pourraient s'exclure
 * l'un l'autre et le propriétaire perdrait la main sur son équipe.
 */
export function canActOn(actor: MemberRole | undefined | null, target: MemberRole): boolean {
  if (target === 'owner') return false;
  if (actor === 'owner') return true;
  if (actor === 'admin') return target === 'member';
  return false;
}

export function hashInvitationToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function normaliseEmail(email: unknown): string {
  return String(email ?? '').trim().toLowerCase();
}

// ─── Lecture ───────────────────────────────────────────────────────────────

export async function listTeam(clientId: string) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { userId: true, contactName: true, contactEmail: true, createdAt: true },
  });
  const owner = client?.userId
    ? await prisma.user.findUnique({ where: { id: client.userId }, select: { id: true, name: true, email: true, createdAt: true, mfaEnabled: true } })
    : null;
  const members = await prisma.clientMember.findMany({
    where: { clientId },
    orderBy: { createdAt: 'asc' },
    select: { id: true, role: true, createdAt: true, user: { select: { id: true, name: true, email: true, mfaEnabled: true } } },
  });
  const invitations = await prisma.clientInvitation.findMany({
    where: { clientId, acceptedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
  });
  return {
    owner: owner
      ? { userId: owner.id, name: owner.name, email: owner.email, role: 'owner' as const, mfaEnabled: owner.mfaEnabled, since: owner.createdAt }
      : null,
    members: members.map((m) => ({
      id: m.id,
      userId: m.user.id,
      name: m.user.name,
      email: m.user.email,
      role: (m.role === 'admin' ? 'admin' : 'member') as InvitableRole,
      mfaEnabled: m.user.mfaEnabled,
      since: m.createdAt,
    })),
    invitations,
  };
}

// ─── Invitation ────────────────────────────────────────────────────────────

const INVITE_COPY: Record<ClientLocale, (v: { business: string; inviter: string; role: InvitableRole; url: string }) => { subject: string; title: string; body: string; button: string; small: string }> = {
  fr: (v) => ({
    subject: `Invitation à rejoindre ${v.business} sur Qwillio`,
    title: `Rejoignez ${v.business}`,
    body: `${v.inviter} vous invite à rejoindre l’espace Qwillio de <strong>${v.business}</strong> en tant que ${v.role === 'admin' ? 'administrateur' : 'membre'}.`,
    button: 'Accepter l’invitation',
    small: `Ce lien est valable ${INVITATION_TTL_DAYS} jours et ne sert qu’une fois. Si vous ne vous attendiez pas à cette invitation, ignorez ce message.`,
  }),
  nl: (v) => ({
    subject: `Uitnodiging om ${v.business} te vervoegen op Qwillio`,
    title: `Vervoeg ${v.business}`,
    body: `${v.inviter} nodigt u uit om de Qwillio-omgeving van <strong>${v.business}</strong> te vervoegen als ${v.role === 'admin' ? 'beheerder' : 'lid'}.`,
    button: 'Uitnodiging aanvaarden',
    small: `Deze link is ${INVITATION_TTL_DAYS} dagen geldig en werkt maar één keer. Verwachtte u deze uitnodiging niet, dan mag u dit bericht negeren.`,
  }),
  en: (v) => ({
    subject: `Invitation to join ${v.business} on Qwillio`,
    title: `Join ${v.business}`,
    body: `${v.inviter} invites you to join the Qwillio workspace of <strong>${v.business}</strong> as ${v.role === 'admin' ? 'an administrator' : 'a member'}.`,
    button: 'Accept the invitation',
    small: `This link is valid for ${INVITATION_TTL_DAYS} days and works only once. If you were not expecting this invitation, you can ignore this message.`,
  }),
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function renderInvitationEmail(v: { locale: ClientLocale; business: string; inviter: string; role: InvitableRole; url: string }) {
  const copy = INVITE_COPY[v.locale]({ business: escapeHtml(v.business), inviter: escapeHtml(v.inviter), role: v.role, url: v.url });
  const html = brandWrap({
    // Le gabarit n'a que deux pieds de page; le néerlandais prend l'anglais.
    lang: v.locale === 'fr' ? 'fr' : 'en',
    title: copy.title,
    preheader: copy.title,
    body: [brandTitle(copy.title), brandText(copy.body), brandButton(copy.button, v.url), brandSmall(copy.small)].join(''),
  });
  return { subject: INVITE_COPY[v.locale]({ ...v }).subject, html };
}

export async function invite(input: {
  clientId: string;
  actor: { userId: string; role: MemberRole };
  email: unknown;
  role: unknown;
}): Promise<{ id: string; email: string; role: InvitableRole; expiresAt: Date; emailSent: boolean }> {
  if (!canManageTeam(input.actor.role)) throw new TeamError(403, 'forbidden', 'Seuls le propriétaire et les administrateurs gèrent l’équipe.');
  const email = normaliseEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 255) throw new TeamError(400, 'invalid_email', 'Adresse invalide.');
  if (!isInvitableRole(input.role)) throw new TeamError(400, 'invalid_role', 'Rôle invalide.');
  const role = input.role;
  if (!canActOn(input.actor.role, role)) throw new TeamError(403, 'forbidden', 'Seul le propriétaire peut inviter un administrateur.');

  const client = await prisma.client.findUnique({
    where: { id: input.clientId },
    select: { id: true, businessName: true, userId: true, agentLanguage: true, country: true },
  });
  if (!client) throw new TeamError(404, 'not_found', 'Client introuvable.');

  // Déjà dans l'équipe ?
  const existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existingUser) {
    if (existingUser.id === client.userId) throw new TeamError(409, 'already_member', 'Ce compte est déjà le propriétaire.');
    const member = await prisma.clientMember.findFirst({ where: { userId: existingUser.id }, select: { clientId: true } });
    if (member?.clientId === client.id) throw new TeamError(409, 'already_member', 'Cette personne fait déjà partie de l’équipe.');
  }

  // Une seule invitation en cours par adresse: la nouvelle remplace l'ancienne.
  await prisma.clientInvitation.deleteMany({ where: { clientId: client.id, email, acceptedAt: null } });

  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + INVITATION_TTL_DAYS * 24 * 3600_000);
  const created = await prisma.clientInvitation.create({
    data: { clientId: client.id, email, role, tokenHash: hashInvitationToken(token), invitedById: input.actor.userId, expiresAt },
    select: { id: true },
  });

  const inviter = await prisma.user.findUnique({ where: { id: input.actor.userId }, select: { name: true } });
  const url = `${frontendBaseUrl()}/invitation/${token}`;
  const { subject, html } = renderInvitationEmail({
    locale: clientLocale(client),
    business: client.businessName,
    inviter: inviter?.name || client.businessName,
    role,
    url,
  });
  let emailSent = true;
  try {
    const { emailService } = await import('./email.service');
    await emailService.send({ to: email, subject, html, tags: [{ name: 'campaign', value: 'team_invitation' }] });
  } catch (err) {
    /* L'invitation reste: l'écran dit que le courriel n'est pas parti, et le
       bouton « Renvoyer » refait une invitation neuve. */
    emailSent = false;
    logger.warn(`[team] invitation ${created.id} créée, courriel non envoyé: ${(err as Error)?.message ?? err}`);
  }
  return { id: created.id, email, role, expiresAt, emailSent };
}

/** Ce que la page d'acceptation affiche AVANT toute action. */
export async function describeInvitation(token: string) {
  const inv = await findLiveInvitation(token);
  const client = await prisma.client.findUnique({ where: { id: inv.clientId }, select: { businessName: true } });
  const existing = await prisma.user.findUnique({ where: { email: inv.email }, select: { id: true } });
  return { email: inv.email, role: inv.role, businessName: client?.businessName ?? '', accountExists: !!existing, expiresAt: inv.expiresAt };
}

async function findLiveInvitation(token: string) {
  if (!/^[0-9a-f]{64}$/.test(String(token ?? ''))) throw new TeamError(404, 'invalid', 'Invitation invalide.');
  const inv = await prisma.clientInvitation.findUnique({ where: { tokenHash: hashInvitationToken(token) } });
  if (!inv) throw new TeamError(404, 'invalid', 'Invitation invalide ou déjà utilisée.');
  if (inv.acceptedAt) throw new TeamError(410, 'used', 'Cette invitation a déjà été acceptée.');
  if (inv.expiresAt.getTime() < Date.now()) throw new TeamError(410, 'expired', 'Cette invitation a expiré. Demandez-en une nouvelle.');
  return inv;
}

/**
 * Accepte une invitation.
 *
 * - Connecté: le compte doit porter l'adresse INVITÉE. Un lien transféré à
 *   quelqu'un d'autre ne fait entrer personne d'autre.
 * - Pas connecté, adresse sans compte: le compte naît ici, adresse confirmée
 *   (le lien reçu dans la boîte le prouve).
 * - Pas connecté, adresse avec compte: il faut d'abord se connecter.
 */
export async function acceptInvitation(
  token: string,
  who: { userId: string } | { name: unknown; password: unknown },
): Promise<{ userId: string; clientId: string; role: InvitableRole; created: boolean }> {
  const inv = await findLiveInvitation(token);
  const role: InvitableRole = inv.role === 'admin' ? 'admin' : 'member';
  let userId: string;
  let created = false;

  if ('userId' in who) {
    const user = await prisma.user.findUnique({ where: { id: who.userId }, select: { id: true, email: true, role: true } });
    if (!user) throw new TeamError(401, 'unauthenticated', 'Session expirée.');
    if (normaliseEmail(user.email) !== inv.email) {
      throw new TeamError(403, 'wrong_account', `Cette invitation est adressée à ${inv.email}. Connectez-vous avec cette adresse.`);
    }
    if (user.role !== 'client') throw new TeamError(409, 'incompatible_account', 'Ce compte ne peut pas rejoindre une équipe client.');
    userId = user.id;
  } else {
    const existing = await prisma.user.findUnique({ where: { email: inv.email }, select: { id: true } });
    if (existing) throw new TeamError(409, 'login_required', 'Un compte existe déjà pour cette adresse. Connectez-vous pour accepter.');
    const name = String(who.name ?? '').trim();
    const password = String(who.password ?? '');
    if (name.length < 2) throw new TeamError(400, 'invalid_name', 'Indiquez votre nom.');
    const { newPasswordSchema, NEW_PASSWORD_RULE_FR } = await import('../utils/validators');
    if (!newPasswordSchema.safeParse(password).success) throw new TeamError(400, 'weak_password', NEW_PASSWORD_RULE_FR);
    const user = await prisma.user.create({
      data: {
        email: inv.email,
        name,
        passwordHash: await bcrypt.hash(password, env.BCRYPT_ROUNDS),
        role: 'client',
        emailConfirmed: true,
        onboardingCompleted: true,
      },
      select: { id: true },
    });
    userId = user.id;
    created = true;
  }

  const owns = await prisma.client.findUnique({ where: { userId }, select: { id: true } });
  if (owns) throw new TeamError(409, 'already_owner', 'Ce compte possède déjà son propre espace Qwillio et ne peut pas en rejoindre un autre.');
  const membership = await prisma.clientMember.findFirst({ where: { userId }, select: { clientId: true } });
  if (membership && membership.clientId !== inv.clientId) {
    throw new TeamError(409, 'other_team', 'Ce compte fait déjà partie d’une autre équipe.');
  }
  if (!membership) {
    await prisma.clientMember.create({ data: { clientId: inv.clientId, userId, role } });
  }
  await prisma.clientInvitation.updateMany({ where: { id: inv.id, clientId: inv.clientId }, data: { acceptedAt: new Date() } });
  // Un compte existant peut avoir été envoyé vers l'inscription faute de client.
  if (!created) await prisma.user.update({ where: { id: userId }, data: { onboardingCompleted: true } }).catch(() => {});
  return { userId, clientId: inv.clientId, role, created };
}

// ─── Gestion ───────────────────────────────────────────────────────────────

async function memberOf(clientId: string, memberId: string) {
  const member = await prisma.clientMember.findFirst({ where: { id: memberId, clientId } });
  if (!member) throw new TeamError(404, 'not_found', 'Membre introuvable.');
  return member;
}

export async function removeMember(clientId: string, actor: { userId: string; role: MemberRole }, memberId: string) {
  const member = await memberOf(clientId, memberId);
  const target: MemberRole = member.role === 'admin' ? 'admin' : 'member';
  // Quitter l'équipe soi-même reste permis, quel que soit le rôle.
  if (member.userId !== actor.userId && !canActOn(actor.role, target)) {
    throw new TeamError(403, 'forbidden', 'Vous ne pouvez pas retirer ce compte.');
  }
  await prisma.clientMember.deleteMany({ where: { id: member.id, clientId } });
  // Ses sessions tombent tout de suite: retirer quelqu'un qui part ne doit pas
  // lui laisser vingt-quatre heures de jeton.
  await bumpTokenVersion(member.userId).catch(() => {});
  return { userId: member.userId, role: target };
}

export async function changeRole(clientId: string, actor: { userId: string; role: MemberRole }, memberId: string, role: unknown) {
  if (!isInvitableRole(role)) throw new TeamError(400, 'invalid_role', 'Rôle invalide.');
  const member = await memberOf(clientId, memberId);
  const from: MemberRole = member.role === 'admin' ? 'admin' : 'member';
  if (!canActOn(actor.role, from) || !canActOn(actor.role, role)) {
    throw new TeamError(403, 'forbidden', 'Seul le propriétaire peut nommer ou rétrograder un administrateur.');
  }
  await prisma.clientMember.updateMany({ where: { id: member.id, clientId }, data: { role } });
  return { userId: member.userId, from, to: role };
}

export async function revokeInvitation(clientId: string, actor: { role: MemberRole }, invitationId: string) {
  const inv = await prisma.clientInvitation.findFirst({ where: { id: invitationId, clientId, acceptedAt: null } });
  if (!inv) throw new TeamError(404, 'not_found', 'Invitation introuvable.');
  if (!canActOn(actor.role, inv.role === 'admin' ? 'admin' : 'member')) throw new TeamError(403, 'forbidden', 'Vous ne pouvez pas annuler cette invitation.');
  await prisma.clientInvitation.deleteMany({ where: { id: inv.id, clientId } });
  return { email: inv.email };
}
