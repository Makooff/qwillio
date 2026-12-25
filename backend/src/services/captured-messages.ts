import { prisma } from '../config/database';
import { logger } from '../config/logger';

/**
 * LE MESSAGE LAISSÉ PAR L'APPELANT, tel que l'agent l'a noté pendant l'appel.
 *
 * Il vit dans `agent_crm_activities` (type `lead_capture`) et aucun écran ne le
 * montrait : le portail n'affichait que le résumé écrit après coup, qui peut
 * manquer. Une lecture par page, jamais une par ligne.
 */
export interface CapturedMessage {
  text: string;
  forPerson: string | null;
  callbackWhen: string | null;
  phone: string | null;
  urgent: boolean;
}

interface CallRef { id: string; vapiCallId?: string | null; createdAt: Date }

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

export function messageFrom(content: unknown): CapturedMessage | null {
  if (typeof content !== 'object' || content === null || Array.isArray(content)) return null;
  const c = content as Record<string, any>;
  const text = str(c.reason);
  const forPerson = str(c.forPerson);
  const callbackWhen = str(c.callbackWhen);
  /* Un numéro seul n'est pas un message : la fiche l'affiche déjà. */
  if (!text && !forPerson && !callbackWhen) return null;
  return { text: text ?? '', forPerson, callbackWhen, phone: str(c.contact?.phone), urgent: c.urgency === 'high' };
}

/** Les messages de ces appels, par identifiant d'appel. Ne lève jamais. */
export async function capturedMessages(clientId: string, calls: CallRef[]): Promise<Map<string, CapturedMessage>> {
  const out = new Map<string, CapturedMessage>();
  if (!calls.length) return out;
  try {
    const times = calls.map(c => c.createdAt.getTime());
    const rows = await prisma.agentCrmActivity.findMany({
      where: {
        clientId,
        type: 'lead_capture',
        /* La fiche naît au décroché, la capture pendant l'appel. Sur l'ancien
           moteur la fiche naît APRÈS : d'où la marge des deux côtés. */
        createdAt: { gte: new Date(Math.min(...times) - 3 * 3600_000), lte: new Date(Math.max(...times) + 3 * 3600_000) },
      },
      select: { content: true },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    });
    const byKey = new Map<string, string>();
    for (const c of calls) {
      byKey.set(c.id, c.id);
      if (c.vapiCallId) byKey.set(c.vapiCallId, c.id);
    }
    for (const { content } of rows) {
      const c = (content ?? {}) as Record<string, unknown>;
      const callId = byKey.get(String(c.clientCallId ?? '')) ?? byKey.get(String(c.vapiCallId ?? ''));
      const message = messageFrom(content);
      if (callId && message && !out.has(callId)) out.set(callId, message);
    }
  } catch (error) {
    logger.warn(`[Messages] captures illisibles pour ${clientId}: ${(error as Error).message}`);
  }
  return out;
}
