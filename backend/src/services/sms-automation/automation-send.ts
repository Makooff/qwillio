import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { smsService } from '../sms.service';
import { isOptedOut, optOutKey } from './settings';

/**
 * Le chemin commun des SMS automatiques que le commerce allume (rappel de
 * retour, créneau libéré, relance d'appel sans rendez-vous). Trois règles qui
 * ne doivent diverger nulle part, donc écrites une fois :
 *  - STOP respecté, sur la même clé que l'opposition (`optOutKey`) ;
 *  - une ligne RÉCLAMÉE avant l'envoi, sous un index unique : deux instances
 *    du cron, ou un rejeu, ne doublent jamais un SMS ;
 *  - le statut réel écrit après l'envoi, jamais supposé.
 */
export type AutomationKind = 'recall' | 'slot_offer' | 'follow_up';

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Un envoi de ce genre vers ce numéro depuis `sinceMs` ? (envoyé ou en cours, pas les échecs). */
export async function sentSince(clientId: string, kind: AutomationKind, phone: string, since: Date): Promise<boolean> {
  const row = await prisma.automationSend.findFirst({
    where: { clientId, kind, phone, status: { in: ['pending', 'sent'] }, createdAt: { gte: since } },
    select: { id: true },
  });
  return !!row;
}

export type SendOutcome = 'sent' | 'failed' | 'skipped';

export async function claimAndSend(p: {
  clientId: string;
  kind: AutomationKind;
  refId: string;
  rawPhone: string;
  country: string | null;
  body: string;
  /** Cooldown par numéro, en jours, pour ce genre d'envoi. */
  cooldownDays: number;
  now: Date;
}): Promise<SendOutcome> {
  const phone = optOutKey(p.rawPhone, p.country);
  if (!phone) return 'skipped';
  if (await isOptedOut(p.clientId, p.rawPhone, p.country)) return 'skipped';
  if (await sentSince(p.clientId, p.kind, phone, new Date(p.now.getTime() - p.cooldownDays * DAY_MS))) return 'skipped';

  let row: { id: string };
  try {
    row = await prisma.automationSend.create({
      data: { clientId: p.clientId, kind: p.kind, refId: p.refId, phone, status: 'pending' },
      select: { id: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return 'skipped';
    throw error;
  }

  const result = await smsService.sendSMS(p.rawPhone, p.body, { messageType: p.kind, clientId: p.clientId });
  await prisma.automationSend.updateMany({
    where: { id: row.id, clientId: p.clientId },
    data: result.success ? { status: 'sent', sentAt: p.now } : { status: 'failed' },
  });
  return result.success ? 'sent' : 'failed';
}

/** La ligne à rappeler dans un SMS : celle que le commerce donne, sinon sa ligne Qwillio. */
export function businessPhoneOf(client: { contactPhone?: string | null; vapiPhoneNumber?: string | null }): string | null {
  return client.contactPhone || client.vapiPhoneNumber || null;
}

export function firstNameOf(name: string | null | undefined): string {
  const first = String(name ?? '').trim().split(/\s+/)[0] ?? '';
  return /\d/.test(first) ? '' : first;
}
