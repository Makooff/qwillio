import { Router, type NextFunction, type Request, type Response } from 'express';
import { logger } from '../config/logger';
import { discordService } from '../services/discord.service';
import { narrowToTenant, tenantContextMiddleware } from '../config/tenant-rls';
import { SlidingLimiter } from '../services/chat/chat-widget.service';
import {
  bookFromPage, bookingPageByKey, gatePage, pageLang, pageSlots, publicConfig,
} from '../services/chat/booking-page.service';
import type { ClientVoiceProfile } from '../services/voice/realtime-context.service';
import type { BookingPageSettings } from '../services/chat/booking-page.service';

/**
 * La page publique de réservation. Montée sous `/api/public`, donc servie aux
 * origines de Qwillio par la politique CORS globale: la page vit sur
 * qwillio.com, pas sur le site du commerce.
 */

/** Lectures de créneaux: un humain qui hésite entre trois jours n'approche pas ça. */
export function freshBookingPageLimiters() {
  return {
    readsPerIp: new SlidingLimiter(120, 10 * 60_000),
    /** Réservations par IP: une famille qui réserve pour trois personnes passe. */
    bookingsPerIp: new SlidingLimiter(5, 60 * 60_000),
    /** Par commerce, toutes IP confondues: plafond si la clé est abusée. */
    bookingsPerClient: new SlidingLimiter(60, 24 * 60 * 60_000),
  };
}

/** Lu à chaque requête (et non capturé), pour que les tests repartent à zéro. */
export const bookingPageLimiters = freshBookingPageLimiters();

interface PageReq extends Request { page?: BookingPageSettings; profile?: ClientVoiceProfile }

const lastAlert = new Map<string, number>();
function alertCalendarDown(clientId: string, message: string, now = Date.now()) {
  if ((lastAlert.get(clientId) ?? 0) > now - 60 * 60_000) return;
  lastAlert.set(clientId, now);
  const hint = /invalid_grant|expired|revoked/i.test(message)
    ? 'Le jeton Google est refusé: le commerce doit reconnecter son agenda (Intégrations). Si ça revient chaque semaine, l\'app Google est encore en mode Test.'
    : 'Lire la cause ci-dessus.';
  void discordService.notify(`📅 PAGE DE RÉSERVATION: agenda illisible\n\nClient: ${clientId}\nCause: ${message.slice(0, 300)}\n${hint}`).catch(() => undefined);
}

const router = Router();
router.use(tenantContextMiddleware());

async function resolvePage(req: PageReq, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const settings = await bookingPageByKey(String(req.params.key || ''));
    const gate = await gatePage(settings);
    /* Une seule réponse pour les trois refus: la page ne dit pas à un inconnu
       si le commerce a coupé son abonnement ou son agenda. */
    if (!gate.ok || !settings) return res.status(404).json({ error: 'booking_page_unavailable' });
    narrowToTenant(settings.clientId);
    req.page = settings;
    req.profile = gate.profile;
    return next();
  } catch (error) {
    logger.error('[booking-page] résolution impossible:', error);
    return res.status(500).json({ error: 'booking_page_failed' });
  }
}

router.get('/booking-page/:key', resolvePage, (req: PageReq, res) => {
  res.json(publicConfig(req.page!, req.profile!, pageLang(req.query.lang)));
});

router.get('/booking-page/:key/slots', resolvePage, async (req: PageReq, res) => {
  if (!bookingPageLimiters.readsPerIp.take(`${req.page!.clientId}:${req.ip || 'unknown'}`)) return res.status(429).json({ error: 'rate_limited' });
  try {
    const r = await pageSlots(req.profile!, req.query.day);
    if (!r.ok) return res.status(r.reason === 'bad_date' ? 400 : 200).json(r);
    return res.json(r);
  } catch (error) {
    /* L'agenda du commerce n'a pas répondu (jeton Google révoqué ou expiré,
       Outlook ou Calendly en panne). On ne montre JAMAIS de créneaux sans
       l'avoir lu: ce serait réserver par-dessus un rendez-vous existant. Le
       visiteur reçoit le numéro du commerce, et l'équipe est prévenue, une
       fois par heure et par commerce, avec la cause. */
    const message = (error as Error)?.message || String(error);
    logger.error(`[booking-page] agenda illisible (${req.page!.clientId}): ${message}`);
    alertCalendarDown(req.page!.clientId, message);
    return res.status(503).json({ error: 'calendar_unavailable' });
  }
});

router.post('/booking-page/:key/bookings', resolvePage, async (req: PageReq, res) => {
  const body = req.body ?? {};
  /* Le pot de miel: un champ caché qu'aucun humain ne remplit. Le robot reçoit
     un succès et ne réessaie pas; rien n'est écrit. */
  if (typeof body.website === 'string' && body.website.trim()) return res.status(201).json({ ok: true });

  const clientId = req.page!.clientId;
  if (!bookingPageLimiters.bookingsPerIp.take(`${clientId}:${req.ip || 'unknown'}`) || !bookingPageLimiters.bookingsPerClient.take(clientId)) {
    return res.status(429).json({ error: 'rate_limited' });
  }
  try {
    const r = await bookFromPage(req.profile!, {
      day: body.day, slot: body.slot, firstName: body.firstName, lastName: body.lastName,
      phone: body.phone, email: body.email, service: body.service, notes: body.notes,
    });
    if (r.ok) return res.status(201).json({ ok: true });
    const status = r.reason === 'slot_taken' ? 409 : r.reason === 'failed' ? 500 : 400;
    return res.status(status).json({ error: r.reason });
  } catch (error) {
    logger.error('[booking-page] réservation refusée:', error);
    return res.status(500).json({ error: 'failed' });
  }
});

export default router;
