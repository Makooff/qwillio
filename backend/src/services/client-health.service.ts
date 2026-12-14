import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { discordService } from './discord.service';

/**
 * LES CLIENTS EN DANGER : une ligne qui s'est tue, ou qui n'a jamais parlé.
 *
 * Le mode d'échec le plus probable d'un client n'est pas une panne chez nous,
 * c'est un renvoi coupé chez lui : un changement d'opérateur, un téléphone
 * remplacé, un « ##002# » tapé pour essayer. Ses appels repartent alors sur sa
 * messagerie, rien ne casse de notre côté, et il découvre au mois suivant qu'il
 * paie un service qui ne reçoit plus rien. C'est un départ, et il est évitable
 * par un seul appel du support.
 *
 * Deux signatures, comptées et jamais estimées :
 *  - `silent` : une ligne qui RECEVAIT (au moins `SILENT_MIN_PRIOR_CALLS`
 *    appels dans les trente jours avant le silence) et qui n'a plus rien reçu
 *    depuis `SILENT_DAYS` jours ;
 *  - `never_connected` : un client inscrit depuis `NEVER_CONNECTED_DAYS` jours
 *    sans un seul appel entrant, donc jamais branché.
 *
 * Un client qui reçoit peu (un appel par semaine) n'est jamais déclaré
 * silencieux : quatre jours sans appel sont normaux chez lui. Le seuil d'appels
 * antérieurs est ce qui sépare un silence d'une habitude.
 */
export const SILENT_DAYS = 4;
export const SILENT_MIN_PRIOR_CALLS = 3;
export const NEVER_CONNECTED_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export type HealthIssue = 'silent' | 'never_connected';

export interface AtRiskClient {
  clientId: string;
  businessName: string;
  planType: string | null;
  subscriptionStatus: string | null;
  contactPhone: string | null;
  issue: HealthIssue;
  /** Jours depuis le dernier appel (silent) ou depuis l'inscription (never_connected). */
  days: number;
  lastCallAt: Date | null;
  priorCalls: number;
}

/** La règle, pure : se teste sans base. */
export function classifyHealth(
  p: { createdAt: Date; lastCallAt: Date | null; priorCalls: number },
  now: Date,
): { issue: HealthIssue; days: number } | null {
  if (!p.lastCallAt) {
    const days = Math.floor((now.getTime() - p.createdAt.getTime()) / DAY_MS);
    return days >= NEVER_CONNECTED_DAYS ? { issue: 'never_connected', days } : null;
  }
  const days = Math.floor((now.getTime() - p.lastCallAt.getTime()) / DAY_MS);
  if (days >= SILENT_DAYS && p.priorCalls >= SILENT_MIN_PRIOR_CALLS) return { issue: 'silent', days };
  return null;
}

export async function atRiskClients(now: Date = new Date()): Promise<AtRiskClient[]> {
  const clients = await prisma.client.findMany({
    where: { subscriptionStatus: { in: ['active', 'trialing'] } },
    select: { id: true, businessName: true, planType: true, subscriptionStatus: true, contactPhone: true, createdAt: true },
  });
  if (clients.length === 0) return [];
  const ids = clients.map((c) => c.id);
  const inbound = { clientId: { in: ids }, direction: 'inbound', isSpam: false } as const;

  const last = await prisma.clientCall.groupBy({ by: ['clientId'], where: inbound, _max: { createdAt: true } });
  const lastBy = new Map(last.map((r) => [r.clientId, r._max.createdAt ?? null]));

  /* Les appels des trente jours AVANT le dernier appel de chacun : une seule
     requête large (soixante jours), le tri par client se fait ici. */
  const recent = await prisma.clientCall.findMany({
    where: { ...inbound, createdAt: { gte: new Date(now.getTime() - 60 * DAY_MS) } },
    select: { clientId: true, createdAt: true },
  });

  const out: AtRiskClient[] = [];
  for (const c of clients) {
    const lastCallAt = lastBy.get(c.id) ?? null;
    const priorCalls = lastCallAt
      ? recent.filter((r) => r.clientId === c.id && r.createdAt.getTime() >= lastCallAt.getTime() - 30 * DAY_MS).length
      : 0;
    const verdict = classifyHealth({ createdAt: c.createdAt, lastCallAt, priorCalls }, now);
    if (!verdict) continue;
    out.push({
      clientId: c.id,
      businessName: c.businessName,
      planType: c.planType,
      subscriptionStatus: c.subscriptionStatus,
      contactPhone: c.contactPhone,
      issue: verdict.issue,
      days: verdict.days,
      lastCallAt,
      priorCalls,
    });
  }
  return out.sort((a, b) => (a.issue === b.issue ? b.days - a.days : a.issue === 'silent' ? -1 : 1));
}

/**
 * L'alerte, une fois par palier et non chaque matin : le jour où le silence
 * atteint 4, 7 puis 14 jours. Une alerte quotidienne pour le même client
 * apprendrait à ne plus la lire (6nonies).
 */
export const ALERT_DAYS: ReadonlySet<number> = new Set([SILENT_DAYS, 7, 14]);

export function alertMessage(c: AtRiskClient): string {
  if (c.issue === 'silent') {
    return `🔇 **${c.businessName}** ne reçoit plus d'appels depuis ${c.days} jours (${c.priorCalls} appels le mois d'avant). Renvoi probablement coupé : appeler le client${c.contactPhone ? ` (${c.contactPhone})` : ''}.`;
  }
  return `🔌 **${c.businessName}** est inscrit depuis ${c.days} jours et n'a reçu AUCUN appel : renvoi jamais activé. Appeler le client${c.contactPhone ? ` (${c.contactPhone})` : ''}.`;
}

export async function alertAtRiskClients(now: Date = new Date()): Promise<number> {
  const list = await atRiskClients(now);
  const due = list.filter((c) => ALERT_DAYS.has(c.days));
  for (const c of due) await discordService.notifyAlerts(alertMessage(c));
  if (list.length > 0) logger.info(`[ClientHealth] ${list.length} client(s) en danger, ${due.length} alerte(s)`);
  return due.length;
}
