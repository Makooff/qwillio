import crypto from 'crypto';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { frontendBaseUrl } from '../../utils/urls';
import { discordService } from '../discord.service';
import { emailService } from '../email.service';
import { brandButton, brandCard, brandText, brandTitle, brandWrap } from '../email-template';
import { refreshHeat } from './heat.service';
import { getConfig } from './settings.service';

/**
 * La page personnelle d'un prospect (`/p/<token>`) : il y entend comment SON
 * téléphone répondrait, et peut prendre rendez-vous.
 *
 * L'ouverture est comptée, et le fondateur prévenu. La page le DIT au visiteur,
 * et porte le bouton « Ne plus être contacté ». Rien n'est posé sur son
 * appareil, aucune adresse IP n'est gardée : le lien suffit à savoir de quelle
 * fiche il s'agit.
 */

const TOKEN = /^[A-Za-z0-9]{8,16}$/;
// Sans 0/O/1/l/I : le lien se lit aussi à voix haute.
const ALPHABET = '23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
const newToken = () => Array.from({ length: 10 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

export const pageUrl = (token: string, source?: string) => `${frontendBaseUrl()}/p/${token}${source ? `?s=${source}` : ''}`;

/** Le code de la page, créé au premier besoin. */
export async function ensurePageToken(prospectId: string): Promise<string | null> {
  const p = await prisma.prospect.findUnique({ where: { id: prospectId }, select: { pageToken: true } });
  if (!p) return null;
  if (p.pageToken) return p.pageToken;
  await prisma.prospect.updateMany({ where: { id: prospectId, pageToken: null }, data: { pageToken: newToken() } });
  return (await prisma.prospect.findUnique({ where: { id: prospectId }, select: { pageToken: true } }))?.pageToken ?? null;
}

const PAGE_FIELDS = {
  id: true, businessName: true, businessType: true, niche: true, city: true, country: true, status: true,
  lastVisitAlertAt: true, phone: true, callOptedOut: true, pageVisits: true,
} as const;

export async function prospectByToken(token: unknown) {
  if (typeof token !== 'string' || !TOKEN.test(token)) return null;
  return prisma.prospect.findUnique({ where: { pageToken: token }, select: PAGE_FIELDS });
}

/** Les robots de messagerie et d'aperçu ouvrent tous les liens : ce ne sont pas des visites. */
export function isRobot(userAgent: string | undefined): boolean {
  const ua = userAgent ?? '';
  return ua.length < 20 || /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|skype|headless|python|curl|wget|axios|node-fetch|go-http|java\/|proofpoint|mimecast|barracuda|safelinks|scanner|lighthouse/i.test(ua);
}

export const EVENTS = ['open', 'call', 'slots'] as const;
export type PageEvent = (typeof EVENTS)[number];
const SOURCES = new Set(['mail', 'sms', 'qr', 'visite', 'appel']);
const SAME_VISIT_MS = 30 * 60_000;
const ALERT_EVERY_MS = 6 * 3600_000;

/** Vrai quand l'action a été comptée (ni robot, ni deuxième fois dans la demi-heure). */
export async function recordEvent(token: unknown, kind: unknown, source: unknown, userAgent: string | undefined, now = new Date()): Promise<boolean> {
  if (!(EVENTS as readonly string[]).includes(String(kind)) || isRobot(userAgent)) return false;
  const p = await prospectByToken(token);
  if (!p) return false;
  const event = kind as PageEvent;
  const recent = await prisma.prospectVisit.findFirst({
    where: { prospectId: p.id, kind: event, createdAt: { gte: new Date(now.getTime() - SAME_VISIT_MS) } }, select: { id: true },
  });
  if (recent) return false;

  await prisma.prospectVisit.create({ data: { prospectId: p.id, kind: event, source: SOURCES.has(String(source)) ? String(source) : null } });
  await prisma.prospect.update({ where: { id: p.id }, data: { lastVisitAt: now, ...(event === 'open' ? { pageVisits: { increment: 1 } } : {}) } });
  await refreshHeat(p.id, now);

  const quiet = p.lastVisitAlertAt && now.getTime() - p.lastVisitAlertAt.getTime() < ALERT_EVERY_MS;
  if (event === 'call' || (event === 'open' && !quiet)) void alertFounder(p, event, now);
  return true;
}

async function alertFounder(p: NonNullable<Awaited<ReturnType<typeof prospectByToken>>>, event: PageEvent, now: Date): Promise<void> {
  try {
    if (!(await getConfig()).visitAlerts || p.callOptedOut) return;
    await prisma.prospect.update({ where: { id: p.id }, data: { lastVisitAlertAt: now } });
    const what = event === 'call' ? 'essaie la réceptionniste en ce moment' : 'vient d’ouvrir sa page';
    const where = [p.city, p.phone].filter(Boolean).join(' · ');
    const safe = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
    await Promise.allSettled([
      discordService.notifyLeads(`👀 ${p.businessName} ${what}\n${where}\nAppelez maintenant, ils pensent à vous.`),
      emailService.send({
        to: env.ADMIN_EMAIL, lang: 'fr', subject: `${p.businessName} ${what}`,
        html: brandWrap({
          title: p.businessName, lang: 'fr',
          body: brandTitle(safe(p.businessName)) + brandCard(`${safe(what.charAt(0).toUpperCase() + what.slice(1))}.<br>${safe(where)}`)
            + (p.phone ? brandButton('Appeler', `tel:${p.phone}`) : '') + brandText('C’est le bon moment pour appeler.'),
        }),
        tags: [{ name: 'type', value: 'prospect_visit' }],
      }),
    ]);
  } catch (error) {
    logger.warn(`[Page prospect] alerte non partie (${p.id}): ${(error as Error).message}`);
  }
}

/** « Ne plus être contacté » : par téléphone, par mail et par SMS, pour toujours. */
export async function optOut(token: unknown, now = new Date()): Promise<boolean> {
  const p = await prospectByToken(token);
  if (!p) return false;
  await prisma.prospect.update({
    where: { id: p.id },
    data: {
      callOptedOut: true, callOptedOutAt: now, callOptOutSource: 'page', eligibleForCall: false,
      smsOptedOut: true, smsOptedOutAt: now, emailUnsubscribed: true, emailUnsubscribedAt: now,
      callListAt: null, nextActionDate: null, heat: 0, heatReasons: [],
      ...(p.status === 'converted' ? {} : { status: 'rejected' }),
    },
  });
  return true;
}

/** Douze mois, puis les visites s'effacent. */
export async function purgeVisits(now = new Date()): Promise<number> {
  const { count } = await prisma.prospectVisit.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 365 * 86_400_000) } } });
  return count;
}
