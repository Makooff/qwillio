import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { logger } from '../config/logger';
import { depositService } from '../services/deposit.service';

/**
 * GET /api/public/deposit/:id : le lien du SMS d'acompte. Mène à la page de
 * paiement Stripe du commerce, et sert aussi de page de retour.
 */
const router = Router();
const limiter = rateLimit({ windowMs: 60_000, max: 20, standardHeaders: true, legacyHeaders: false });
const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const page = (lines: [string, string, string], link?: string) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Acompte</title></head>`
  + `<body style="font-family:Outfit,-apple-system,Segoe UI,Arial,sans-serif;background:#FDFCFC;color:#1D1D1F;margin:0"><main style="max-width:480px;margin:0 auto;padding:48px 20px">`
  + `<h1 style="font-size:22px;font-weight:500;margin:0 0 12px">${lines[0]}</h1><p lang="nl" style="color:#504B45;margin:0 0 4px">${lines[1]}</p><p lang="en" style="color:#504B45;margin:0">${lines[2]}</p>`
  + (link ? `<p style="margin:24px 0 0"><a href="${link}" style="display:inline-block;background:#1D1D1F;color:#FDFCFC;text-decoration:none;border-radius:9999px;padding:12px 22px">Payer / Betalen / Pay</a></p>` : '')
  + `</main></body></html>`;

const MISSING = page(['Ce lien n’est pas valable.', 'Deze link is niet geldig.', 'This link is not valid.']);

router.get('/deposit/:id', limiter, async (req, res) => {
  const id = String(req.params.id);
  res.set('Cache-Control', 'no-store');
  if (!UUID_RE.test(id)) return res.status(404).type('html').send(MISSING);
  if (req.query.retour) {
    return res.type('html').send(page(['L’acompte n’est pas encore payé.', 'Het voorschot is nog niet betaald.', 'The deposit has not been paid yet.'], `/api/public/deposit/${id}`));
  }
  try {
    const out = await depositService.open(id);
    if (out.kind === 'redirect') return res.redirect(303, out.url);
    if (out.kind === 'paid') return res.type('html').send(page(['Merci, votre acompte est bien reçu.', 'Dank u, uw voorschot is goed ontvangen.', 'Thank you, your deposit has been received.']));
    if (out.kind === 'closed') return res.type('html').send(page(['Ce rendez-vous n’est plus à payer.', 'Voor deze afspraak hoeft niet meer betaald te worden.', 'This appointment no longer needs a payment.']));
    return res.status(404).type('html').send(MISSING);
  } catch (error) {
    logger.error(`[Acompte] page non ouverte: ${(error as Error).message}`);
    return res.status(502).type('html').send(page(['Le paiement est indisponible pour le moment. Réessayez dans quelques minutes.', 'Betalen lukt nu niet. Probeer het over enkele minuten opnieuw.', 'Payment is unavailable right now. Try again in a few minutes.']));
  }
});

export default router;
