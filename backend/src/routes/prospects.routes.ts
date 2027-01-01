import { Router, Response } from 'express';
import { prospectsController } from '../controllers/prospects.controller';
import { authMiddleware, adminMiddleware, AuthRequest } from '../middleware/auth.middleware';
import { prospectWorkbenchService, savedSearchService } from '../services/prospect-workbench.service';
import { logger } from '../config/logger';
import { outreachService, type OutreachRequest } from '../services/outreach.service';
import { outreachLogService } from '../services/outreach-log.service';
import { callListService } from '../services/call-list.service';
import { publicErrorMessage } from '../utils/public-error';

const router = Router();

router.use(authMiddleware);
router.use(adminMiddleware);

// ─── Saved searches ───────────────────────────────────────
// Declared before `/:id`, otherwise "saved-searches" is swallowed as an id.

router.get('/saved-searches', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.userId) return res.status(401).json({ error: 'Non authentifié' });
    res.json(await savedSearchService.list(req.userId));
  } catch (err: any) {
    res.status(500).json({ error: publicErrorMessage(err) });
  }
});

router.post('/saved-searches', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.userId) return res.status(401).json({ error: 'Non authentifié' });
    const saved = await savedSearchService.save(req.userId, req.body?.name, req.body?.filters || {});
    if (!saved) return res.status(400).json({ error: 'name_required' });
    res.status(201).json(saved);
  } catch (err: any) {
    res.status(500).json({ error: publicErrorMessage(err) });
  }
});

router.patch('/saved-searches/:id', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.userId) return res.status(401).json({ error: 'Non authentifié' });
    const updated = await savedSearchService.setProgress(
      req.userId,
      String(req.params.id),
      req.body?.lastProspectId ? String(req.body.lastProspectId) : null,
    );
    if (!updated) return res.status(404).json({ error: 'not_found' });
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: publicErrorMessage(err) });
  }
});

router.delete('/saved-searches/:id', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.userId) return res.status(401).json({ error: 'Non authentifié' });
    const gone = await savedSearchService.remove(req.userId, String(req.params.id));
    if (!gone) return res.status(404).json({ error: 'not_found' });
    res.status(204).end();
  } catch (err: any) {
    res.status(500).json({ error: publicErrorMessage(err) });
  }
});

// ─── Mails et SMS envoyés à la main ───────────────────────
// Déclarés avant `/:id`, pour la même raison que les recherches sauvegardées.

function outreachRequest(body: any): OutreachRequest {
  const b = body && typeof body === 'object' ? body : {};
  return {
    channel: b.channel === 'sms' ? 'sms' : 'email',
    templateId: String(b.templateId || ''),
    prospectId: b.prospectId ? String(b.prospectId) : null,
    to: typeof b.to === 'string' ? b.to : null,
    vars: b.vars && typeof b.vars === 'object' ? b.vars : {},
    sender: b.sender && typeof b.sender === 'object' ? b.sender : { prenom: '' },
    fromKey: typeof b.fromKey === 'string' ? b.fromKey : null,
    accord: b.accord === true,
  };
}

router.get('/outreach/templates', (_req: AuthRequest, res: Response) => {
  res.json(outreachService.templates());
});

router.post('/outreach/preview', async (req: AuthRequest, res: Response) => {
  try {
    res.json(await outreachService.preview(outreachRequest(req.body)));
  } catch (err: any) {
    logger.error('[prospects] outreach preview failed', err);
    res.status(500).json({ error: 'preview_failed' });
  }
});

// Le fil des échanges : envois manuels (avec leur statut Resend) et réponses.
router.get('/outreach/messages', async (req: AuthRequest, res: Response) => {
  try {
    const prospectId = typeof req.query.prospectId === 'string' && /^[0-9a-f-]{36}$/i.test(req.query.prospectId)
      ? req.query.prospectId : null;
    const direction = req.query.direction === 'in' || req.query.direction === 'out' ? req.query.direction : null;
    const limit = Number(req.query.limit) || 50;
    res.json(await outreachLogService.list({ prospectId, direction, limit }));
  } catch (err: any) {
    logger.error('[prospects] outreach messages failed', err);
    res.status(500).json({ error: 'messages_failed' });
  }
});

router.post('/outreach/send', async (req: AuthRequest, res: Response) => {
  try {
    const result = await outreachService.send(outreachRequest(req.body));
    if (!result.ok) {
      const status = result.error === 'send_failed' || result.error === 'sms_unavailable' ? 502 : 400;
      return res.status(status).json(result);
    }
    res.json(result);
  } catch (err: any) {
    logger.error('[prospects] outreach send failed', err);
    res.status(500).json({ ok: false, error: 'send_failed' });
  }
});

// Un premier mail parti de la messagerie du fondateur : on le note, rien ne part d'ici.
router.post('/outreach/manual', async (req: AuthRequest, res: Response) => {
  try {
    const result = await outreachService.logManual(outreachRequest(req.body));
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err: any) {
    logger.error('[prospects] outreach manual failed', err);
    res.status(500).json({ ok: false, error: 'send_failed' });
  }
});

// ─── La liste d'appels et son journal ─────────────────────
// `/call-list` et `/call-list/stats` avant `/:id`, sinon ils sont pris pour un identifiant.

router.get('/call-list', async (_req: AuthRequest, res: Response) => {
  try {
    res.json({ data: await callListService.list() });
  } catch (err: any) {
    logger.error('[prospects] call list failed', err);
    res.status(500).json({ error: 'call_list_failed' });
  }
});

router.get('/call-list/stats', async (req: AuthRequest, res: Response) => {
  try {
    res.json(await callListService.stats(Number(req.query.days) || 30));
  } catch (err: any) {
    logger.error('[prospects] call stats failed', err);
    res.status(500).json({ error: 'call_stats_failed' });
  }
});

// ─── Prospects ────────────────────────────────────────────

router.get('/', (req, res) => prospectsController.list(req, res));

/**
 * Ajout à la main (formulaire « Ajouter » de Prospection). Même chemin que
 * l'agent : un doublon (mail, numéro, site ou nom connu) complète la fiche
 * existante au lieu d'en créer une seconde. `research` lance les recherches
 * (site, fiche Google) après la réponse, pour ne pas faire attendre l'écran.
 */
router.post('/', async (req: AuthRequest, res: Response) => {
  const { createProspect, researchProspect } = await import('../services/admin-copilot-intake');
  try {
    const { research, ...fields } = (req.body ?? {}) as Record<string, unknown>;
    const out: any = await createProspect({ source: 'ajout manuel', ...fields }, { activity: [] });
    if (!out.ok) return res.status(400).json({ error: out.error });
    if (research === true) {
      setImmediate(() => {
        researchProspect(out.prospectId, { activity: [] })
          .catch(err => logger.warn(`[Prospects] recherches en échec pour ${out.prospectId}: ${(err as Error).message}`));
      });
    }
    return res.status(out.dejaExistant ? 200 : 201).json(out);
  } catch (err) {
    logger.error('[Prospects] ajout manuel en échec:', err);
    return res.status(500).json({ error: 'Ajout impossible pour le moment.' });
  }
});
/** Cherche un commerce sur Google Maps par son NOM, sans rien écrire. */
router.get('/google-lookup', async (req: AuthRequest, res: Response) => {
  const { lookupPlaces } = await import('../services/admin-copilot-intake');
  try {
    const out = await lookupPlaces(String(req.query.q ?? ''));
    if (!out.ok) return res.status(400).json({ error: out.error });
    return res.json(out);
  } catch (err) {
    logger.error('[Prospects] recherche Google par nom en échec:', err);
    return res.status(502).json({ error: 'Google ne répond pas pour le moment.' });
  }
});

/** Ajoute le commerce choisi parmi les résultats Google, puis lance les recherches. */
router.post('/from-google', async (req: AuthRequest, res: Response) => {
  const { addProspectFromPlace, researchProspect } = await import('../services/admin-copilot-intake');
  try {
    const out: any = await addProspectFromPlace(String(req.body?.placeId ?? ''), { activity: [] });
    if (!out.ok) return res.status(400).json({ error: out.error });
    setImmediate(() => {
      researchProspect(out.prospectId, { activity: [] })
        .catch(err => logger.warn(`[Prospects] recherches en échec pour ${out.prospectId}: ${(err as Error).message}`));
    });
    return res.status(out.dejaExistant ? 200 : 201).json(out);
  } catch (err) {
    logger.error('[Prospects] ajout depuis Google en échec:', err);
    return res.status(500).json({ error: 'Ajout impossible pour le moment.' });
  }
});
router.get('/stats', (req, res) => prospectsController.getStats(req, res));
router.get('/:id', (req, res) => prospectsController.getById(req, res));
router.put('/:id', (req, res) => prospectsController.update(req, res));
router.patch('/:id/favorite', (req, res) => prospectsController.setFavorite(req, res));
router.delete('/:id', (req, res) => prospectsController.delete(req, res));

/** Ajoute la fiche à la liste d'appels, ou l'en retire. */
router.post('/:id/call-list', async (req: AuthRequest, res: Response) => {
  try {
    const updated = await callListService.setInList(String(req.params.id), req.body?.inList !== false);
    if (!updated) return res.status(404).json({ error: 'not_found' });
    res.json(updated);
  } catch (err: any) {
    logger.error('[prospects] call list toggle failed', err);
    res.status(500).json({ error: 'call_list_failed' });
  }
});

router.get('/:id/call-logs', async (req: AuthRequest, res: Response) => {
  try {
    res.json({ data: await callListService.logs(String(req.params.id)) });
  } catch (err: any) {
    res.status(500).json({ error: 'call_logs_failed' });
  }
});

/** Consigne un appel passé à la main: l'issue, l'objection, la note. */
router.post('/:id/call-logs', async (req: AuthRequest, res: Response) => {
  try {
    const result = await callListService.log(String(req.params.id), req.userId ?? null, req.body || {});
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result);
  } catch (err: any) {
    logger.error('[prospects] call log failed', err);
    res.status(500).json({ error: 'call_log_failed' });
  }
});

/** The sales script for this business. Generated once, then read for free. */
router.post('/:id/script', async (req: AuthRequest, res: Response) => {
  try {
    const refresh = req.query.refresh === 'true';
    const result = await prospectWorkbenchService.script(String(req.params.id), refresh);
    if (!result) return res.status(404).json({ error: 'not_found' });
    res.json(result);
  } catch (err: any) {
    logger.error('[prospects] script failed', err);
    res.status(500).json({ error: publicErrorMessage(err) });
  }
});

/** The founder dialled this business himself. */
router.post('/:id/touch', async (req: AuthRequest, res: Response) => {
  try {
    const updated = await prospectWorkbenchService.markContacted(String(req.params.id));
    if (!updated) return res.status(404).json({ error: 'not_found' });
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: publicErrorMessage(err) });
  }
});

/** Prospect → customer, once the call went well. */
router.post('/:id/convert', async (req: AuthRequest, res: Response) => {
  try {
    const result = await prospectWorkbenchService.convert(String(req.params.id), req.body || {});
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error, clientId: (result as any).clientId });
    }
    res.status(201).json({ success: true, clientId: result.client.id, client: result.client });
  } catch (err: any) {
    logger.error('[prospects] convert failed', err);
    res.status(500).json({ error: publicErrorMessage(err) });
  }
});

export default router;
