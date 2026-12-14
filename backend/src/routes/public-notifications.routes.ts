import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { logger } from '../config/logger';
import { weeklySummaryService, verifyUnsubscribeToken } from '../services/weekly-summary.service';

/**
 * GET /api/public/notifications/weekly-unsubscribe?c=&u=&t=
 *
 * Le lien en pied du récapitulatif. Sans connexion: un lien de désinscription
 * qui demande un mot de passe est un lien qu'on ne clique pas, et on finit
 * marqué comme indésirable. Le jeton est un HMAC lié au client ET au membre:
 * il ne coupe que CE récapitulatif, pour CETTE personne.
 */
const router = Router();
const limiter = rateLimit({ windowMs: 60_000, max: 20, standardHeaders: true, legacyHeaders: false });

const PAGE = (title: string, text: string) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>`
  + `<body style="font-family:Outfit,-apple-system,Segoe UI,Arial,sans-serif;background:#FDFCFC;color:#1D1D1F;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0">`
  + `<main style="max-width:420px;padding:32px;text-align:center"><h1 style="font-size:20px;font-weight:600">${title}</h1><p style="color:#777169;line-height:1.5">${text}</p></main></body></html>`;

router.get('/notifications/weekly-unsubscribe', limiter, async (req, res) => {
  const c = String(req.query.c || '');
  const u = String(req.query.u || '');
  const t = String(req.query.t || '');
  const ok = /^[0-9a-f-]{36}$/i.test(c) && /^[0-9a-f-]{36}$/i.test(u) && verifyUnsubscribeToken(c, u, t);
  if (!ok) {
    return res.status(400).type('html').send(PAGE('Lien invalide / Ongeldige link / Invalid link',
      'Ce lien ne fonctionne plus. Vous pouvez régler vos notifications dans le portail. / Deze link werkt niet meer. U kunt uw meldingen in het portaal instellen.'));
  }
  try {
    await weeklySummaryService.unsubscribe(c, u);
    return res.type('html').send(PAGE('Désinscription confirmée / Uitschrijving bevestigd / Unsubscribed',
      'Vous ne recevrez plus les récapitulatifs de la semaine et du mois. / U ontvangt de week- en maandoverzichten niet meer. / You will no longer receive the weekly and monthly summaries.'));
  } catch (error) {
    logger.warn(`[WeeklySummary] désinscription refusée: ${(error as Error).message}`);
    return res.status(500).type('html').send(PAGE('Erreur / Fout / Error', 'Réessayez plus tard. / Probeer later opnieuw. / Please try again later.'));
  }
});

export default router;
