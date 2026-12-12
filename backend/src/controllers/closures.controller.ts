import type { Response } from 'express';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { parseClosureRules, validateClosureBody } from '../utils/closures';
import { mergeVapiConfig } from './client-dashboard.controller';

/**
 * GET/PUT /my-dashboard/closures: fermetures exceptionnelles et mode congés.
 *
 * Lu et écrit sous le `clientId` du jeton. Le PUT remplace la LISTE (c'est
 * l'écran qui la tient en entier) mais FUSIONNE `vapiConfig` (6sexies): les
 * autres clés restent intactes. Le cache du profil d'appel est vidé, sinon
 * l'agent continuerait de proposer un jour qu'on vient de fermer.
 */
export const closuresController = {
  async get(req: any, res: Response) {
    try {
      const client = await prisma.client.findUnique({ where: { id: req.clientId }, select: { vapiConfig: true } });
      if (!client) return res.status(404).json({ error: 'Client not found' });
      const rules = parseClosureRules(client.vapiConfig);
      res.json({ closures: rules.closures, vacation: rules.vacation ?? { enabled: false, message: null, until: null } });
    } catch (error: any) {
      res.status(500).json({ error: 'closures_unavailable' });
    }
  },

  async update(req: any, res: Response) {
    try {
      const v = validateClosureBody(req.body);
      if (!v.ok) return res.status(400).json({ error: v.error });
      const client = await prisma.client.findUnique({ where: { id: req.clientId }, select: { vapiConfig: true } });
      if (!client) return res.status(404).json({ error: 'Client not found' });
      const patch: Record<string, unknown> = {};
      if (req.body.closures !== undefined) patch.closures = v.rules.closures;
      if (req.body.vacation !== undefined) patch.vacation = v.rules.vacation;
      await prisma.client.update({
        where: { id: req.clientId },
        data: { vapiConfig: mergeVapiConfig(client.vapiConfig, patch) as object },
      });
      try {
        const { realtimeContextService } = await import('../services/voice/realtime-context.service');
        await realtimeContextService.invalidateClient(req.clientId);
      } catch (err) {
        logger.warn(`[Closures] cache du profil non vidé: ${(err as Error).message}`);
      }
      const fresh = parseClosureRules({ ...(client.vapiConfig as object ?? {}), ...patch });
      res.json({ closures: fresh.closures, vacation: fresh.vacation ?? { enabled: false, message: null, until: null } });
    } catch (error: any) {
      res.status(500).json({ error: 'closures_save_failed' });
    }
  },
};
