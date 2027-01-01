/** L'écran Prospection de l'admin : qui appeler, les visites, les rendez-vous. */
import { raw, Router, type Request, type Response } from 'express';
import { prisma } from '../config/database';
import { authMiddleware, adminMiddleware } from '../middleware/auth.middleware';
import { publicErrorMessage } from '../utils/public-error';
import { bookAppointment, cancelAppointment, closeAppointment, moveAppointment, slotsOn } from '../services/prospecting/appointments.service';
import { coach, debrief, DebriefError } from '../services/prospecting/call-debrief.service';
import { enrichPending } from '../services/prospecting/enrich-queue.service';
import { refreshAllHeat } from '../services/prospecting/heat.service';
import { hub, NEXT_FILTERS, nextProspects, prospectDetail, setCallTest, type NextFilter } from '../services/prospecting/hub.service';
import { ensurePageToken, pageUrl } from '../services/prospecting/page.service';
import { getConfig, updateConfig } from '../services/prospecting/settings.service';
import { isReadableAudio, MAX_RAW_AUDIO_BYTES } from '../services/transcription.service';

const router = Router();
router.use(authMiddleware);
router.use(adminMiddleware);

const UUID = /^[0-9a-f-]{36}$/i;
type Handler = (req: Request, res: Response) => Promise<unknown>;
const safely = (fn: Handler) => async (req: Request, res: Response) => {
  if (req.params.id !== undefined && !UUID.test(String(req.params.id))) return res.status(404).json({ error: 'not_found' });
  try { return await fn(req, res); } catch (error) { return res.status(500).json({ error: publicErrorMessage(error) }); }
};
const appointment = (id: string) => prisma.demoAppointment.findUnique({ where: { id } });

router.get('/hub', safely(async (_req, res) => res.json(await hub())));

router.get('/next', safely(async (req, res) => {
  const filter = (NEXT_FILTERS as readonly string[]).includes(String(req.query.filter)) ? String(req.query.filter) as NextFilter : 'all';
  const page = Math.min(Math.max(Number(req.query.page) || 1, 1), 500);
  res.json(await nextProspects(filter, page));
}));

/** Lit les sites qui ne l'ont pas été et reclasse tout, tout de suite. */
router.post('/refresh', safely(async (_req, res) => {
  void enrichPending(60).then(() => refreshAllHeat()).catch(() => undefined);
  res.status(202).json({ ok: true });
}));

router.put('/settings', safely(async (req, res) => {
  const r = await updateConfig(req.body && typeof req.body === 'object' ? req.body : {});
  return r.ok ? res.json(r.config) : res.status(400).json({ error: r.error });
}));

router.get('/slots', safely(async (req, res) => {
  const slots = await slotsOn(req.query.day, await getConfig());
  return slots ? res.json({ slots }) : res.status(400).json({ error: 'bad_day' });
}));

router.get('/prospects/:id', safely(async (req, res) => {
  const detail = await prospectDetail(String(req.params.id));
  return detail ? res.json(detail) : res.status(404).json({ error: 'not_found' });
}));

router.post('/prospects/:id/link', safely(async (req, res) => {
  const token = await ensurePageToken(String(req.params.id));
  return token ? res.json({ token, url: pageUrl(token) }) : res.status(404).json({ error: 'not_found' });
}));

router.post('/prospects/:id/test', safely(async (req, res) => {
  const ok = await setCallTest(String(req.params.id), req.body?.result ?? null);
  return ok ? res.json({ ok: true }) : res.status(400).json({ error: 'invalid_result' });
}));

// ── Raconter ou enregistrer un appel ─────────────────────────────────────────

const AUDIO_FAILURE: Record<string, number> = {
  nothing_heard: 422, empty_audio: 422, audio_too_large: 413, transcription_unavailable: 503, analysis_unavailable: 503, transcription_failed: 502, not_enough_calls: 409,
};
const audioFailure = (error: unknown, res: Response) => {
  const code = (error as Error).message;
  const status = error instanceof DebriefError || AUDIO_FAILURE[code] ? AUDIO_FAILURE[code] ?? 500 : null;
  if (!status) throw error;
  return res.status(status).json({ error: code });
};
/* Les octets bruts, pas du base64 dans du JSON : un appel de vingt minutes y
   dépasserait la limite de 10 Mo du corps JSON. */
const audioBody = raw({ type: ['audio/*', 'video/webm'], limit: MAX_RAW_AUDIO_BYTES });

/** Rend la fiche à relire. N'écrit rien : c'est « Consigner l'appel » qui enregistre. */
router.post('/prospects/:id/debrief', audioBody, safely(async (req, res) => {
  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (!Buffer.isBuffer(req.body) || !isReadableAudio(type)) return res.status(415).json({ error: 'audio_unreadable' });
  try {
    const result = await debrief(String(req.params.id), req.body, type, req.query.kind === 'recorded' ? 'recorded' : 'dictated');
    return result ? res.json(result) : res.status(404).json({ error: 'not_found' });
  } catch (error) { return audioFailure(error, res); }
}));

router.post('/coaching', safely(async (_req, res) => {
  try { return res.json(await coach()); } catch (error) { return audioFailure(error, res); }
}));

const bookingStatus = (e: string) => (e === 'slot_taken' ? 409 : 400);

router.post('/appointments', safely(async (req, res) => {
  const b = req.body ?? {};
  const r = await bookAppointment({
    source: 'manual', prospectId: UUID.test(String(b.prospectId ?? '')) ? String(b.prospectId) : null,
    day: b.day, slot: b.slot, mode: b.mode, minutes: b.minutes, name: b.name, businessName: b.businessName, phone: b.phone,
    email: b.email, address: b.address, note: b.note, notify: b.notify === true,
  });
  return r.ok ? res.status(201).json(r.appointment) : res.status(bookingStatus(r.error)).json({ error: r.error });
}));

router.patch('/appointments/:id', safely(async (req, res) => {
  const a = await appointment(String(req.params.id));
  if (!a) return res.status(404).json({ error: 'not_found' });
  const b = req.body ?? {};
  if (b.status === 'cancelled') return res.json({ ok: await cancelAppointment(a, 'founder') });
  if (b.status === 'done' || b.status === 'no_show') return res.json({ ok: await closeAppointment(a.id, b.status) });
  if (b.day && b.slot) {
    const r = await moveAppointment(a, b.day, b.slot, 'founder');
    return r.ok ? res.json(r.appointment) : res.status(bookingStatus(r.error)).json({ error: r.error });
  }
  return res.status(400).json({ error: 'nothing_to_do' });
}));

export default router;
