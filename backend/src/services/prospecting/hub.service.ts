import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { smsReadiness } from '../sms-ready';
import { refreshAllHeat, refreshHeat, SALES_COUNTRIES } from './heat.service';
import { getConfig } from './settings.service';
import { trafficOver } from './traffic.service';

/** L'écran Prospection : quoi faire maintenant, qui appeler, et où ça bloque. */

const DAY = 86_400_000;
const CLOSED = ['converted', 'rejected', 'lost', 'exhausted'];
const OPEN_PROSPECT = { country: { in: SALES_COUNTRIES }, callOptedOut: false, status: { notIn: CLOSED } };

const CARD = {
  id: true, businessName: true, niche: true, businessType: true, city: true, phone: true, email: true, website: true,
  googleRating: true, googleReviewsCount: true, status: true, heat: true, heatReasons: true, callTestResult: true,
  callTestAt: true, lastVisitAt: true, pageVisits: true, lastContactDate: true, callAttempts: true, callListAt: true,
} as const;

export const TEST_RESULTS = ['missed', 'voicemail', 'answered', 'called_back'] as const;
export const NEXT_FILTERS = ['all', 'to_test', 'missed', 'visitors'] as const;
export type NextFilter = (typeof NEXT_FILTERS)[number];

/** Qui appeler, du plus chaud au plus froid. Ceux qu'on vient d'appeler attendent trois jours. */
export async function nextProspects(filter: NextFilter, page = 1, limit = 20, now = new Date()) {
  const rested = { OR: [{ lastContactDate: null }, { lastContactDate: { lt: new Date(now.getTime() - 3 * DAY) } }] };
  const due = { OR: [{ nextActionDate: null }, { nextActionDate: { lte: now } }] };
  const where = {
    ...OPEN_PROSPECT, phone: { not: null },
    // Un rendez-vous est déjà pris : il est dans l'agenda, plus dans la liste d'appels.
    appointments: { none: { status: 'booked', startsAt: { gt: now } } },
    ...(filter === 'to_test' ? { callTestResult: null, AND: [due] }
      : filter === 'missed' ? { callTestResult: { in: ['missed', 'voicemail'] }, AND: [rested, due] }
        : filter === 'visitors' ? { lastVisitAt: { gte: new Date(now.getTime() - 30 * DAY) } }
          : { AND: [rested, due] }),
  };
  const [rows, total] = await Promise.all([
    prisma.prospect.findMany({
      where, select: CARD, take: limit, skip: (page - 1) * limit,
      orderBy: filter === 'visitors' ? [{ lastVisitAt: 'desc' }] : [{ heat: 'desc' }, { googleReviewsCount: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
    }),
    prisma.prospect.count({ where }),
  ]);
  return { rows, total };
}

/** Le test d'appel : il a composé le numéro comme un client, et note ce qui s'est passé. */
export async function setCallTest(prospectId: string, result: unknown, now = new Date()): Promise<boolean> {
  const value = result === null ? null : (TEST_RESULTS as readonly string[]).includes(String(result)) ? String(result) : undefined;
  if (value === undefined) return false;
  const { count } = await prisma.prospect.updateMany({ where: { id: prospectId }, data: { callTestResult: value, callTestAt: value ? now : null } });
  if (count) await refreshHeat(prospectId, now);
  return count > 0;
}

export type TodoKind = 'appointment' | 'close' | 'reply' | 'visitor' | 'callback';
export interface Todo {
  kind: TodoKind; key: string; prospectId: string | null; appointmentId?: string;
  name: string; phone: string | null; at: Date; detail: string | null;
}

/** Les choses du jour, la plus périssable en tête. Une fiche n'apparaît qu'une fois. */
export function rankTodos(groups: Record<TodoKind, Todo[]>): Todo[] {
  const seen = new Set<string>();
  return [...groups.appointment, ...groups.reply, ...groups.visitor, ...groups.callback, ...groups.close].filter(t => {
    const k = t.prospectId ?? t.key;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function todos(now: Date): Promise<Todo[]> {
  const person = { id: true, businessName: true, phone: true } as const;
  const [today, past, replies, visitors, callbacks] = await Promise.all([
    prisma.demoAppointment.findMany({ where: { status: 'booked', startsAt: { gt: now, lte: new Date(now.getTime() + DAY) } }, orderBy: { startsAt: 'asc' }, take: 20 }),
    prisma.demoAppointment.findMany({ where: { status: 'booked', startsAt: { lte: now } }, orderBy: { startsAt: 'desc' }, take: 20 }),
    prisma.outreachMessage.findMany({
      where: { direction: 'in', createdAt: { gte: new Date(now.getTime() - 7 * DAY) }, prospect: { callOptedOut: false } },
      orderBy: { createdAt: 'desc' }, take: 20,
      select: { id: true, createdAt: true, excerpt: true, subject: true, prospect: { select: { ...person, lastContactDate: true } } },
    }),
    prisma.prospect.findMany({
      where: { ...OPEN_PROSPECT, lastVisitAt: { gte: new Date(now.getTime() - 3 * DAY) } },
      orderBy: { lastVisitAt: 'desc' }, take: 30,
      select: { ...person, lastVisitAt: true, lastContactDate: true, pageVisits: true, visits: { where: { kind: 'call' }, take: 1, select: { id: true } } },
    }),
    prisma.prospect.findMany({
      where: { ...OPEN_PROSPECT, nextActionDate: { lte: new Date(now.getTime() + DAY / 2) } },
      orderBy: { nextActionDate: 'asc' }, take: 30,
      select: { ...person, nextActionDate: true, nextAction: true, callLogs: { orderBy: { createdAt: 'desc' }, take: 1, select: { note: true } } },
    }),
  ]);
  // Rappelé depuis : ce n'est plus à faire.
  // Deux minutes de marge : l'arrivée d'une réponse pose elle-même la date de contact.
  const stale = (at: Date, contact: Date | null) => Boolean(contact && contact.getTime() > at.getTime() + 120_000);
  const ofAppointment = (kind: 'appointment' | 'close') => (a: (typeof today)[number]): Todo => ({
    kind, key: a.id, appointmentId: a.id, prospectId: a.prospectId, name: a.businessName ?? a.name, phone: a.phone, at: a.startsAt,
    detail: kind === 'close' ? null : a.address,
  });
  return rankTodos({
    appointment: today.map(ofAppointment('appointment')),
    close: past.map(ofAppointment('close')),
    reply: replies.filter(r => r.prospect && !stale(r.createdAt, r.prospect.lastContactDate)).map(r => ({
      kind: 'reply', key: r.id, prospectId: r.prospect!.id, name: r.prospect!.businessName, phone: r.prospect!.phone, at: r.createdAt,
      detail: (r.excerpt ?? r.subject ?? '').slice(0, 160) || null,
    })),
    visitor: visitors.filter(v => !stale(v.lastVisitAt!, v.lastContactDate)).map(v => ({
      kind: 'visitor', key: v.id, prospectId: v.id, name: v.businessName, phone: v.phone, at: v.lastVisitAt!,
      detail: v.visits.length ? 'A parlé à la réceptionniste' : v.pageVisits > 1 ? `Page ouverte ${v.pageVisits} fois` : null,
    })),
    callback: callbacks.map(c => ({
      kind: 'callback', key: c.id, prospectId: c.id, name: c.businessName, phone: c.phone, at: c.nextActionDate!,
      detail: c.callLogs[0]?.note ?? c.nextAction ?? null,
    })),
  });
}

/** Trente jours, du prospect trouvé au client. */
async function funnel(since: Date) {
  const inSales = { country: { in: SALES_COUNTRIES } };
  const [added, tested, contacted, visited, booked, clients, missed] = await Promise.all([
    prisma.prospect.count({ where: { ...inSales, createdAt: { gte: since } } }),
    prisma.prospect.count({ where: { callTestAt: { gte: since } } }),
    prisma.prospect.count({ where: { ...inSales, lastContactDate: { gte: since } } }),
    prisma.prospect.count({ where: { lastVisitAt: { gte: since } } }),
    prisma.demoAppointment.count({ where: { createdAt: { gte: since }, status: { not: 'cancelled' } } }),
    prisma.client.count({ where: { createdAt: { gte: since }, subscriptionStatus: { in: ['active', 'trialing'] } } }),
    prisma.prospect.count({ where: { callTestAt: { gte: since }, callTestResult: { in: ['missed', 'voicemail'] } } }),
  ]);
  return { added, tested, missed, contacted, visited, booked, clients };
}

let backfill: Promise<unknown> | null = null;

export async function hub(now = new Date()) {
  const [config, todo, appointments, steps, traffic, stock, unread, scored] = await Promise.all([
    getConfig(),
    todos(now),
    prisma.demoAppointment.findMany({ where: { status: 'booked', startsAt: { gt: new Date(now.getTime() - DAY) } }, orderBy: { startsAt: 'asc' }, take: 60 }),
    funnel(new Date(now.getTime() - 30 * DAY)),
    trafficOver(30, now),
    prisma.prospect.count({ where: { ...OPEN_PROSPECT, phone: { not: null } } }),
    prisma.prospect.count({ where: { ...OPEN_PROSPECT, enrichedAt: null } }),
    prisma.prospect.count({ where: { ...OPEN_PROSPECT, heat: { gt: 0 } } }),
  ]);
  /* Le stock d'avant cette page n'a pas de score : on le calcule une fois, en
     tâche de fond, au lieu d'afficher une liste rangée au hasard jusqu'à la nuit. */
  if (stock > 0 && scored === 0 && !backfill) {
    backfill = refreshAllHeat(now).catch(e => logger.warn(`[Prospection] premier classement: ${(e as Error).message}`)).finally(() => { backfill = null; });
  }
  return {
    config, todo, appointments, funnel: steps, traffic,
    stock: { callable: stock, unread, ranking: scored === 0 && stock > 0 },
    setup: {
      googleMaps: Boolean(env.APIFY_API_KEY),
      googlePlaces: Boolean(env.GOOGLE_PLACES_API_KEY),
      sms: smsReadiness().ok,
      discord: Boolean(env.DISCORD_WEBHOOK_URL || env.DISCORD_WEBHOOK_LEADS),
    },
  };
}

/** Tout ce qu'on sait d'une fiche, pour la feuille de détail. */
export async function prospectDetail(id: string) {
  const p = await prisma.prospect.findUnique({
    where: { id },
    select: {
      ...CARD, address: true, postalCode: true, country: true, contactName: true, notes: true, enrichedData: true, enrichedAt: true,
      nextActionDate: true, callOptedOut: true, emailUnsubscribed: true, pageToken: true, googleTypes: true, createdAt: true,
      visits: { orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, kind: true, source: true, createdAt: true } },
      callLogs: { orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, outcome: true, objection: true, note: true, callbackAt: true, insights: true, createdAt: true } },
      appointments: { orderBy: { startsAt: 'desc' }, take: 10 },
    },
  });
  if (!p) return null;
  const { enrichedData, ...rest } = p;
  const data = (enrichedData && typeof enrichedData === 'object' && !Array.isArray(enrichedData) ? enrichedData : {}) as Record<string, unknown>;
  return { ...rest, research: data.research ?? null };
}
