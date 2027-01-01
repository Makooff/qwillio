/**
 * Ce que le site public demande au système de prospection : la page
 * personnelle d'un prospect, la prise de rendez-vous, le compteur de vues.
 */
import { Router, type Request, type Response } from 'express';
import { logger } from '../config/logger';
import { SlidingLimiter } from '../services/chat/chat-widget.service';
import { bookAppointment, busyBetween, byToken, cancelAppointment, moveAppointment, onlineBookingsToday, slotsOn, type Lang } from '../services/prospecting/appointments.service';
import { optOut, prospectByToken, recordEvent } from '../services/prospecting/page.service';
import { getConfig, TIMEZONE } from '../services/prospecting/settings.service';
import { openDays } from '../services/prospecting/slots';
import { recordView } from '../services/prospecting/traffic.service';

const router = Router();

export const publicProspectingLimiters = {
  reads: new SlidingLimiter(180, 10 * 60_000),
  views: new SlidingLimiter(120, 10 * 60_000),
  /** Des ESSAIS, fautes de frappe comprises : quatre par heure bloquaient un visiteur honnête. */
  bookings: new SlidingLimiter(15, 60 * 60_000),
  /** Chaque déplacement renvoie un SMS au numéro de la réservation, à nos frais. */
  moves: new SlidingLimiter(6, 60 * 60_000),
};

/** Chaque réservation envoie un mail et un SMS. Au-delà, c'est un robot. */
const MAX_ONLINE_PER_DAY = 40;

const ip = (req: Request) => req.ip || 'unknown';
const langOf = (v: unknown): Lang => (v === 'nl' || v === 'en' ? v : 'fr');
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>, limiter: keyof typeof publicProspectingLimiters = 'reads') =>
  async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!publicProspectingLimiters[limiter].take(ip(req))) return res.status(429).json({ error: 'rate_limited' });
    try { return await fn(req, res); } catch (error) {
      logger.error(`[prospection publique] ${req.method} ${req.path.split('/')[1] ?? ''}: ${(error as Error).message}`);
      return res.status(500).json({ error: 'failed' });
    }
  };

/** Ce que le calendrier public a besoin de savoir, et rien de plus. */
async function calendar() {
  const config = await getConfig();
  const now = new Date();
  if (!config.bookingOpen) return { open: false as const, hostName: config.hostName };
  const busy = await busyBetween(now, new Date(now.getTime() + (config.horizonDays + 2) * 86_400_000));
  return {
    open: true as const, timezone: TIMEZONE, minutes: config.slotMinutes, modes: config.modes,
    hostName: config.hostName, days: openDays(config, busy, now),
  };
}

router.post('/view', wrap(async (req, res) => {
  await recordView(req.body?.path, req.body?.ref, req.body?.tag, req.get('user-agent'));
  return res.status(204).end();
}, 'views'));

// ── La page d'un prospect ────────────────────────────────────────────────────

router.get('/prospect-page/:token', wrap(async (req, res) => {
  const p = await prospectByToken(req.params.token);
  if (!p) return res.status(404).json({ error: 'not_found' });
  return res.json({
    businessName: p.businessName, businessType: p.niche ?? p.businessType, city: p.city,
    optedOut: p.callOptedOut, calendar: await calendar(),
  });
}));

router.post('/prospect-page/:token/event', wrap(async (req, res) => {
  await recordEvent(req.params.token, req.body?.kind, req.body?.source, req.get('user-agent'));
  return res.status(204).end();
}));

router.post('/prospect-page/:token/opt-out', wrap(async (req, res) =>
  (await optOut(req.params.token)) ? res.json({ ok: true }) : res.status(404).json({ error: 'not_found' })));

// ── Rendez-vous ──────────────────────────────────────────────────────────────

router.get('/meeting', wrap(async (_req, res) => res.json(await calendar())));

router.get('/meeting/slots', wrap(async (req, res) => {
  const config = await getConfig();
  if (!config.bookingOpen) return res.status(404).json({ error: 'closed' });
  const moving = typeof req.query.moving === 'string' ? await byToken(req.query.moving) : null;
  const slots = await slotsOn(req.query.day, config, new Date(), moving?.id);
  return slots ? res.json({ slots }) : res.status(400).json({ error: 'bad_day' });
}));

router.post('/meeting', wrap(async (req, res) => {
  const b = req.body ?? {};
  // Le pot de miel : un champ caché qu'aucun humain ne remplit.
  if (typeof b.website === 'string' && b.website.trim()) return res.status(201).json({ ok: true });
  if (!publicProspectingLimiters.bookings.take(ip(req)) || await onlineBookingsToday() >= MAX_ONLINE_PER_DAY) return res.status(429).json({ error: 'rate_limited' });
  const prospect = b.token ? await prospectByToken(b.token) : null;
  const r = await bookAppointment({
    source: prospect ? 'page' : 'site', prospectId: prospect?.id ?? null, day: b.day, slot: b.slot, mode: b.mode,
    name: b.name, businessName: b.businessName || prospect?.businessName, phone: b.phone, email: b.email, address: b.address, note: b.note, lang: langOf(b.lang),
  });
  if (!r.ok) return res.status(r.error === 'slot_taken' ? 409 : r.error === 'closed' ? 404 : 400).json({ error: r.error });
  return res.status(201).json({ ok: true, token: r.appointment.token });
}));

router.get('/meeting/:token', wrap(async (req, res) => {
  const a = await byToken(String(req.params.token));
  if (!a) return res.status(404).json({ error: 'not_found' });
  return res.json({
    startsAt: a.startsAt, minutes: a.durationMinutes, mode: a.mode, status: a.status, name: a.name, address: a.address, lang: a.lang,
    editable: a.status === 'booked' && a.startsAt.getTime() > Date.now(), calendar: await calendar(),
  });
}));

router.post('/meeting/:token/cancel', wrap(async (req, res) => {
  const a = await byToken(String(req.params.token));
  if (!a) return res.status(404).json({ error: 'not_found' });
  return res.json({ ok: await cancelAppointment(a, 'prospect') });
}));

router.post('/meeting/:token/move', wrap(async (req, res) => {
  const a = await byToken(String(req.params.token));
  if (!a) return res.status(404).json({ error: 'not_found' });
  const r = await moveAppointment(a, req.body?.day, req.body?.slot, 'prospect');
  return r.ok ? res.json({ ok: true, startsAt: r.appointment.startsAt }) : res.status(r.error === 'slot_taken' ? 409 : 400).json({ error: r.error });
}, 'moves'));

export default router;
