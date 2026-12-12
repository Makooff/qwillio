import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { bookingBackendsController } from '../controllers/booking-backends.controller';

/** Le retour OAuth de Calendly, sans session: l'état chiffré dit pour quel client. */
const router = Router();
const limiter = rateLimit({ windowMs: 60_000, max: 20, standardHeaders: true, legacyHeaders: false });

router.get('/integrations/calendly/callback', limiter, (req, res) => bookingBackendsController.calendlyCallback(req, res));

export default router;
