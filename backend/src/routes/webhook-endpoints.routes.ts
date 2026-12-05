import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { logger } from '../config/logger';
import { requireCapability } from '../middleware/plan.middleware';
import { requireMemberRole } from '../middleware/auth.middleware';
import { auditOnSuccess } from '../services/audit-log.service';
import { outboundWebhookService, WebhookInputError } from '../services/webhooks/outbound-webhook.service';
import { WEBHOOK_EVENTS } from '../services/webhooks/events';

/**
 * /api/my-dashboard/webhook-endpoints — les webhooks sortants du client.
 *
 * Monté SOUS `my-dashboard`, donc derrière `authMiddleware` et
 * `clientMiddleware`: le `clientId` vient du jeton, jamais de la requête.
 * Réservé au forfait qui porte l'API (même promesse, même palier), et les
 * écritures au propriétaire ou à un administrateur.
 */

const router = Router();
const writers = requireMemberRole('owner', 'admin');

/* Un test part vers une URL choisie par le client: borné, pour que le bouton
   ne serve pas à marteler un tiers depuis nos serveurs. */
const testLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  keyGenerator: (req: any) => String(req.clientId ?? req.ip),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'rate_limited', message: 'Trop de tests en une minute. Réessayez dans un instant.' },
});

router.use(requireCapability('api'));

function cid(req: Request): string {
  return String((req as Request & { clientId?: string }).clientId);
}

function fail(res: Response, err: unknown, what: string) {
  if (err instanceof WebhookInputError) return res.status(400).json({ error: err.code, message: err.message });
  logger.error(`[webhooks] ${what}:`, err);
  return res.status(500).json({ error: 'webhook_failed', message: 'Une erreur est survenue. Réessayez.' });
}

router.get('/', async (req, res) => {
  try {
    res.json({ endpoints: await outboundWebhookService.listEndpoints(cid(req)), events: WEBHOOK_EVENTS });
  } catch (err) { fail(res, err, 'liste'); }
});

router.post('/', writers, auditOnSuccess('webhook.endpoint_created'), async (req, res) => {
  try {
    const { endpoint, secret } = await outboundWebhookService.createEndpoint(cid(req), req.body ?? {});
    res.status(201).json({ endpoint, secret });
  } catch (err) { fail(res, err, 'création'); }
});

router.patch('/:id', writers, auditOnSuccess('webhook.endpoint_updated', req => ({ target: String(req.params.id) })), async (req, res) => {
  try {
    const endpoint = await outboundWebhookService.updateEndpoint(cid(req), String(req.params.id), req.body ?? {});
    if (!endpoint) return res.status(404).json({ error: 'not_found' });
    res.json({ endpoint });
  } catch (err) { fail(res, err, 'modification'); }
});

router.delete('/:id', writers, auditOnSuccess('webhook.endpoint_deleted', req => ({ target: String(req.params.id) })), async (req, res) => {
  try {
    const ok = await outboundWebhookService.deleteEndpoint(cid(req), String(req.params.id));
    if (!ok) return res.status(404).json({ error: 'not_found' });
    res.json({ ok: true });
  } catch (err) { fail(res, err, 'suppression'); }
});

router.post('/:id/rotate-secret', writers, auditOnSuccess('webhook.secret_rotated', req => ({ target: String(req.params.id) })), async (req, res) => {
  try {
    const secret = await outboundWebhookService.rotateSecret(cid(req), String(req.params.id));
    if (!secret) return res.status(404).json({ error: 'not_found' });
    res.json({ secret });
  } catch (err) { fail(res, err, 'rotation'); }
});

router.post('/:id/test', writers, testLimiter, async (req, res) => {
  try {
    const delivery = await outboundWebhookService.sendTest(cid(req), String(req.params.id));
    if (!delivery) return res.status(404).json({ error: 'not_found' });
    res.json({ delivery });
  } catch (err) { fail(res, err, 'test'); }
});

router.get('/deliveries', async (req, res) => {
  try {
    const endpointId = typeof req.query.endpointId === 'string' ? req.query.endpointId : undefined;
    res.json({ deliveries: await outboundWebhookService.listDeliveries(cid(req), { endpointId, limit: req.query.limit }) });
  } catch (err) { fail(res, err, 'livraisons'); }
});

router.post('/deliveries/:id/resend', writers, async (req, res) => {
  try {
    const created = await outboundWebhookService.resend(cid(req), String(req.params.id));
    if (!created) return res.status(404).json({ error: 'not_found' });
    res.status(202).json({ id: created.id });
  } catch (err) { fail(res, err, 'renvoi'); }
});

export default router;
