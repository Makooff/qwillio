import type { Response } from 'express';
import { logger } from '../config/logger';
import { depositService } from '../services/deposit.service';

/** L'acompte par SMS : réglage du commerce et connexion de son compte Stripe. */
export const depositController = {
  async get(req: any, res: Response) {
    try {
      res.json(await depositService.view(req.clientId));
    } catch (error) {
      res.status(500).json({ error: (error as Error).message });
    }
  },
  async update(req: any, res: Response) {
    try {
      const out = await depositService.update(req.clientId, req.body ?? {});
      if (!out.ok) return res.status(400).json({ error: out.error });
      res.json(await depositService.view(req.clientId));
    } catch (error) {
      res.status(500).json({ error: (error as Error).message });
    }
  },
  async connect(req: any, res: Response) {
    try {
      res.json({ url: await depositService.connectUrl(req.clientId) });
    } catch (error) {
      /* Le cas courant : Connect n'est pas activé sur le compte Stripe de Qwillio. */
      logger.error(`[Acompte] connexion Stripe refusée: ${(error as Error).message}`);
      res.status(502).json({ error: 'stripe_connect_failed' });
    }
  },
};
