import { prisma } from '../config/database';
import { logger } from '../config/logger';

/**
 * La fiche client de l'admin : tout ce qu'il faut pour savoir où en est un
 * client, et les gestes SÛRS qu'on peut faire depuis l'écran.
 *
 * Ce qui n'est volontairement PAS modifiable ici, et pourquoi :
 * - le forfait, le prix et le statut d'abonnement : ils vivent chez Stripe.
 *   Les écrire en base ferait dire à l'écran une chose et prélever une autre
 *   (6duodecies). Ils se changent par le portail Stripe.
 * - l'e-mail du contact : c'est par lui qu'une inscription se rattache au
 *   client (`clientMiddleware`). Le changer ici décrocherait son accès.
 * - le numéro de transfert et la langue de l'agent : ils ont leurs règles
 *   (boucle de renvoi, `clientLocale`) dans le portail du client.
 */

const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

export interface ClientListFilters { search?: string; status?: string }

export async function listClients(f: ClientListFilters = {}) {
  const where: any = {};
  const status = (f.status ?? '').trim();
  if (status && status !== 'all') {
    where.subscriptionStatus = status === 'issue' ? { in: ['past_due', 'unpaid', 'incomplete'] } : status;
  }
  const q = (f.search ?? '').trim().slice(0, 100);
  if (q) {
    const digits = q.replace(/\D/g, '');
    where.OR = [
      { businessName: { contains: q, mode: 'insensitive' } },
      { contactName: { contains: q, mode: 'insensitive' } },
      { contactEmail: { contains: q, mode: 'insensitive' } },
      { city: { contains: q, mode: 'insensitive' } },
      ...(digits.length >= 4 ? [
        { contactPhone: { contains: digits.slice(-8) } },
        { vapiPhoneNumber: { contains: digits.slice(-8) } },
      ] : []),
    ];
  }
  const rows = await prisma.client.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 200,
    select: {
      id: true, businessName: true, contactName: true, contactEmail: true, contactPhone: true,
      city: true, planType: true, subscriptionStatus: true, monthlyFee: true, setupFee: true,
      trialEndDate: true, phoneSetupState: true, vapiPhoneNumber: true, lastCallDate: true,
      createdAt: true, businessType: true,
    },
  });
  const ids = rows.map(r => r.id);
  const calls = ids.length
    ? await prisma.clientCall.groupBy({
      by: ['clientId'], where: { clientId: { in: ids }, createdAt: { gte: daysAgo(30) } }, _count: { _all: true },
    }).catch(() => [])
    : [];
  const byClient = new Map((calls as any[]).map(c => [c.clientId, c._count._all as number]));
  return rows.map(r => ({
    ...r,
    monthlyFee: Number(r.monthlyFee ?? 0),
    setupFee: Number(r.setupFee ?? 0),
    calls30d: byClient.get(r.id) ?? 0,
  }));
}

export async function clientOverview(id: string) {
  const client = await prisma.client.findUnique({
    where: { id },
    select: {
      id: true, businessName: true, businessType: true, contactName: true, contactEmail: true, contactPhone: true,
      address: true, city: true, postalCode: true, country: true, vatNumber: true,
      planType: true, subscriptionStatus: true, monthlyFee: true, setupFee: true,
      stripeCustomerId: true, stripeSubscriptionId: true,
      isTrial: true, trialStartDate: true, trialEndDate: true,
      vapiPhoneNumber: true, phoneSetupState: true, phoneSetupReason: true,
      transferNumber: true, forwardingStatus: true, forwardingType: true,
      agentName: true, agentLanguage: true, calendarProvider: true,
      monthlyMinutesQuota: true, onboardingStatus: true, lastCallDate: true,
      notes: true, createdAt: true, userId: true,
    },
  });
  if (!client) return null;

  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const [recentCalls, calls30, leads30, minutes, bookings, payments] = await Promise.all([
    prisma.clientCall.findMany({
      where: { clientId: id }, orderBy: { createdAt: 'desc' }, take: 8,
      select: {
        id: true, createdAt: true, callerNumber: true, callerName: true, durationSeconds: true,
        summary: true, isLead: true, bookingRequested: true, status: true,
      },
    }).catch(() => []),
    prisma.clientCall.count({ where: { clientId: id, createdAt: { gte: daysAgo(30) } } }).catch(() => 0),
    prisma.clientCall.count({ where: { clientId: id, createdAt: { gte: daysAgo(30) }, isLead: true } }).catch(() => 0),
    prisma.clientCall.aggregate({
      where: { clientId: id, createdAt: { gte: monthStart } }, _sum: { durationSeconds: true },
    }).catch(() => ({ _sum: { durationSeconds: 0 } })),
    prisma.clientBooking.findMany({
      where: { clientId: id, bookingDate: { gte: new Date(Date.now() - DAY) }, status: { not: 'cancelled' } },
      orderBy: { bookingDate: 'asc' }, take: 6,
      select: { id: true, customerName: true, bookingDate: true, bookingTime: true, serviceType: true, status: true },
    }).catch(() => []),
    prisma.payment.findMany({
      where: { clientId: id }, orderBy: { createdAt: 'desc' }, take: 6,
      select: { id: true, amount: true, status: true, paymentType: true, createdAt: true, failureReason: true },
    }).catch(() => []),
  ]);

  return {
    client: {
      ...client,
      monthlyFee: Number(client.monthlyFee ?? 0),
      setupFee: Number(client.setupFee ?? 0),
      hasLogin: Boolean(client.userId),
      userId: undefined,
    },
    usage: {
      calls30d: calls30,
      leads30d: leads30,
      minutesThisMonth: Math.round(Number((minutes as any)._sum?.durationSeconds ?? 0) / 60),
      minutesQuota: client.monthlyMinutesQuota ?? null,
    },
    recentCalls,
    upcomingBookings: bookings,
    payments: payments.map(p => ({ ...p, amount: Number(p.amount ?? 0) })),
  };
}

type Ok<T> = { ok: true } & T;
type Err = { ok: false; status: number; error: string };

const EDITABLE = ['businessName', 'contactName', 'contactPhone', 'city', 'address', 'postalCode', 'vatNumber', 'agentName'] as const;
const MAX_LEN: Record<(typeof EDITABLE)[number], number> = {
  businessName: 500, contactName: 255, contactPhone: 50, city: 100, address: 500, postalCode: 20, vatNumber: 32, agentName: 100,
};

/** Seuls les champs listés passent, chacun borné à sa colonne. */
export async function updateClient(id: string, body: Record<string, unknown>): Promise<Ok<{ updated: string[] }> | Err> {
  const data: Record<string, unknown> = {};
  for (const key of EDITABLE) {
    if (!(key in body)) continue;
    const raw = body[key];
    if (raw !== null && typeof raw !== 'string') return { ok: false, status: 400, error: `${key} doit être un texte.` };
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (key === 'businessName' && !value) return { ok: false, status: 400, error: 'Le nom du commerce ne peut pas être vide.' };
    if (value.length > MAX_LEN[key]) return { ok: false, status: 400, error: `${key} est trop long.` };
    data[key] = key === 'businessName' || key === 'contactName' ? value : value || null;
  }
  if ('monthlyMinutesQuota' in body) {
    const n = body.monthlyMinutesQuota;
    if (n === null || n === '') data.monthlyMinutesQuota = null;
    else {
      const v = Number(n);
      if (!Number.isInteger(v) || v < 0 || v > 100_000) return { ok: false, status: 400, error: 'Quota de minutes invalide.' };
      data.monthlyMinutesQuota = v;
    }
  }
  const keys = Object.keys(data);
  if (!keys.length) return { ok: false, status: 400, error: 'Rien à modifier.' };
  const exists = await prisma.client.findUnique({ where: { id }, select: { id: true } });
  if (!exists) return { ok: false, status: 404, error: 'Client introuvable.' };
  await prisma.client.update({ where: { id }, data });
  await invalidateProfile(id);
  return { ok: true, updated: keys };
}

/** Une note datée, ajoutée : on n'efface jamais l'historique d'un client. */
export async function addClientNote(id: string, note: unknown): Promise<Ok<{ notes: string }> | Err> {
  const text = typeof note === 'string' ? note.trim().slice(0, 2000) : '';
  if (!text) return { ok: false, status: 400, error: 'La note est vide.' };
  const c = await prisma.client.findUnique({ where: { id }, select: { notes: true } });
  if (!c) return { ok: false, status: 404, error: 'Client introuvable.' };
  const line = `[${new Date().toISOString().slice(0, 10)}] ${text}`;
  const notes = c.notes ? `${c.notes}\n${line}` : line;
  await prisma.client.update({ where: { id }, data: { notes } });
  return { ok: true, notes };
}

/**
 * Prolonger un essai. Refusé quand un abonnement Stripe existe : la fin
 * d'essai qui compte est alors celle de Stripe, et décaler la nôtre seule
 * ferait prélever le client le jour où l'écran lui dit qu'il est encore en
 * essai.
 */
export async function extendTrial(id: string, days: unknown): Promise<Ok<{ trialEndDate: Date }> | Err> {
  const n = Number(days);
  if (!Number.isInteger(n) || n < 1 || n > 60) return { ok: false, status: 400, error: 'Entre 1 et 60 jours.' };
  const c = await prisma.client.findUnique({
    where: { id }, select: { trialEndDate: true, stripeSubscriptionId: true, subscriptionStatus: true },
  });
  if (!c) return { ok: false, status: 404, error: 'Client introuvable.' };
  if (c.stripeSubscriptionId) {
    return { ok: false, status: 409, error: 'Ce client a un abonnement Stripe : son essai se prolonge dans Stripe, pas ici.' };
  }
  const base = c.trialEndDate && c.trialEndDate.getTime() > Date.now() ? c.trialEndDate : new Date();
  const trialEndDate = new Date(base.getTime() + n * DAY);
  await prisma.client.update({
    where: { id },
    data: {
      trialEndDate, isTrial: true,
      ...(c.subscriptionStatus === 'trial_expired' ? { subscriptionStatus: 'trialing' } : {}),
    },
  });
  logger.info(`[Admin] essai prolongé de ${n} j pour ${id} → ${trialEndDate.toISOString()}`);
  return { ok: true, trialEndDate };
}

async function invalidateProfile(id: string) {
  try {
    const { realtimeContextService } = await import('./voice/realtime-context.service');
    await realtimeContextService.invalidateClient(id);
  } catch (err) {
    logger.warn(`[Admin] cache du profil non vidé pour ${id}: ${(err as Error).message}`);
  }
}
