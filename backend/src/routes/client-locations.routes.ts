import { Router } from 'express';
import { requireCapability } from '../middleware/plan.middleware';
import { requireMemberRole } from '../middleware/auth.middleware';
import { clientLocationService, parseLocationInput } from '../services/client-location.service';
import { logger } from '../config/logger';

/**
 * /api/my-dashboard/locations — les sites d'un client Enterprise.
 *
 * Monté APRÈS `authMiddleware` + `clientMiddleware` (my-dashboard.routes), donc
 * `req.clientId` vient du jeton, jamais de la requête. La porte du forfait est
 * ICI, sur le serveur: masquer « Sites » dans le menu n'est qu'une décoration.
 * Les écritures (dont la prise d'une ligne au stock, qui consomme un numéro
 * payé) sont réservées au propriétaire et aux administrateurs.
 */
const router = Router();
router.use(requireCapability('multiSite'));
const writers = requireMemberRole('owner', 'admin');

router.get('/', async (req: any, res) => {
  try {
    res.json({ data: await clientLocationService.list(req.clientId) });
  } catch (error) {
    logger.error('[locations] liste illisible:', error);
    res.status(500).json({ error: 'locations_failed' });
  }
});

router.post('/', writers, async (req: any, res) => {
  const parsed = parseLocationInput(req.body, true);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  try {
    const out = await clientLocationService.create(req.clientId, parsed.data);
    if ('error' in out) return res.status(400).json({ error: out.error });
    res.status(201).json({ location: out.location });
  } catch (error) {
    logger.error('[locations] création refusée:', error);
    res.status(500).json({ error: 'location_create_failed' });
  }
});

router.put('/:id', writers, async (req: any, res) => {
  const parsed = parseLocationInput(req.body, false);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  try {
    const out = await clientLocationService.update(req.clientId, String(req.params.id), parsed.data);
    if ('error' in out) return res.status(out.error === 'not_found' ? 404 : 400).json({ error: out.error });
    res.json({ location: out.location });
  } catch (error) {
    logger.error('[locations] mise à jour refusée:', error);
    res.status(500).json({ error: 'location_update_failed' });
  }
});

router.delete('/:id', writers, async (req: any, res) => {
  try {
    const ok = await clientLocationService.remove(req.clientId, String(req.params.id));
    if (!ok) return res.status(404).json({ error: 'not_found' });
    res.json({ ok: true });
  } catch (error) {
    logger.error('[locations] suppression refusée:', error);
    res.status(500).json({ error: 'location_delete_failed' });
  }
});

/** POST /:id/line — une ligne belge du stock pour ce site. */
router.post('/:id/line', writers, async (req: any, res) => {
  try {
    const claim = await clientLocationService.assignLine(req.clientId, String(req.params.id));
    if (claim.kind === 'not_found') return res.status(404).json({ error: 'not_found' });
    if (claim.kind === 'empty') return res.status(409).json({ error: 'stock_empty' });
    if (claim.kind === 'failed') return res.status(502).json({ error: 'line_failed' });
    res.status(claim.reused ? 200 : 201).json({ number: claim.number, reused: claim.reused });
  } catch (error) {
    logger.error('[locations] ligne non attribuée:', error);
    res.status(500).json({ error: 'line_failed' });
  }
});

export default router;
