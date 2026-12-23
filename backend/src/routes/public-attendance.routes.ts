import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { emailLocale, type EmailLang } from '../utils/client-locale';
import { bookingInstant, bookingReminderService } from '../services/booking-reminder.service';
import { businessTimezone } from '../utils/zoned-time';
import {
  bookingLine, dayBookings, dayBounds, dayLabel, esc, recapToken, verifyRecapToken, type RecapBooking,
} from '../services/sms-automation/attendance-recap.service';

/**
 * GET/POST /api/public/attendance?c=&d=&t=
 *
 * La page du récapitulatif du soir: la liste du jour, un bouton « Absent » par
 * nom. Sans connexion, par le lien signé du courriel ou du SMS.
 *
 * GET ne fait QUE lire: les antivirus de messagerie ouvrent les liens d'un
 * courriel, et un lien qui marquerait une absence à l'ouverture marquerait
 * tout le monde absent. Le geste est un bouton, donc un POST, qui revient sur
 * la page (303) pour qu'un rafraîchissement ne renvoie rien.
 */
const router = Router();
const limiter = rateLimit({ windowMs: 60_000, max: 40, standardHeaders: true, legacyHeaders: false });
const UUID_RE = /^[0-9a-f-]{36}$/i;

function tr(l: EmailLang, fr: string, nl: string, en: string): string {
  return l === 'fr' ? fr : l === 'nl' ? nl : en;
}

const shell = (lang: string, title: string, inner: string) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head>`
  + `<body style="font-family:Outfit,-apple-system,Segoe UI,Arial,sans-serif;background:#FDFCFC;color:#1D1D1F;margin:0">`
  + `<main style="max-width:480px;margin:0 auto;padding:32px 20px">${inner}</main></body></html>`;

const INVALID = shell('fr', 'Lien invalide', `<h1 style="font-size:20px;font-weight:500">Lien invalide / Ongeldige link / Invalid link</h1>`
  + `<p style="color:#504B45;line-height:1.5">Ce lien a expiré. Les absences se signalent aussi dans le portail, page Rendez-vous. / Deze link is verlopen. Afwezigheden meldt u ook in het portaal, pagina Afspraken. / This link has expired. No-shows can also be reported in the portal, Appointments page.</p>`);

interface Params { c: string; d: string; t: string }

function params(req: Request): Params | null {
  const c = String(req.query.c || '');
  const d = String(req.query.d || '');
  const t = String(req.query.t || '');
  return verifyRecapToken(c, d, t) ? { c, d, t } : null;
}

function selfUrl(p: Params, extra = ''): string {
  const q = new URLSearchParams({ c: p.c, d: p.d, t: recapToken(p.c, p.d) });
  return `/api/public/attendance?${q.toString()}${extra}`;
}

function row(b: RecapBooking, p: Params, lang: EmailLang, upcoming: boolean): string {
  const label = esc(bookingLine(b, lang));
  const form = (action: 'absent' | 'present', text: string, style: string) =>
    `<form method="post" action="${esc(selfUrl(p))}" style="margin:0"><input type="hidden" name="b" value="${b.id}"><input type="hidden" name="a" value="${action}">`
    + `<button type="submit" style="font:inherit;font-size:14px;padding:8px 16px;border-radius:9999px;cursor:pointer;${style}">${text}</button></form>`;
  let right: string;
  if (b.status === 'no_show') {
    right = `<span style="color:#B42318;font-weight:500;margin-right:8px">${tr(lang, 'Absent', 'Afwezig', 'No-show')}</span>`
      + form('present', tr(lang, 'Finalement venu', 'Toch gekomen', 'Actually came'), 'border:1px solid #E0E0DE;background:transparent;color:#44403B');
  } else if (upcoming) {
    right = `<span style="color:#58534C">${tr(lang, 'À venir', 'Nog niet', 'Upcoming')}</span>`;
  } else {
    right = form('absent', tr(lang, 'Absent', 'Afwezig', 'No-show'), 'border:1px solid #B42318;background:transparent;color:#B42318');
  }
  return `<li style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 0;border-bottom:1px solid #E0E0DE">`
    + `<span style="font-size:15px">${label}</span><span style="display:flex;align-items:center">${right}</span></li>`;
}

async function render(res: Response, p: Params, notice: string | null): Promise<void> {
  const client = await prisma.client.findUnique({
    where: { id: p.c },
    select: { businessName: true, agentLanguage: true, country: true, city: true, onboardingData: true, timezone: true },
  });
  if (!client) { res.status(404).type('html').send(INVALID); return; }
  const lang = emailLocale(client);
  const now = new Date();
  const bookings = await dayBookings(p.c, p.d);
  const tz = businessTimezone(client);
  const items = bookings.map(b => {
    const start = bookingInstant({ bookingDate: new Date(`${p.d}T12:00:00Z`), bookingTime: b.bookingTime }, tz);
    return row(b, p, lang, !!start && start.getTime() > now.getTime());
  }).join('');
  const title = tr(lang, 'Les présences du jour', 'Aanwezigheden van de dag', 'Attendance');
  const inner = `<p style="color:#58534C;font-size:13px;margin:0 0 4px">${esc(client.businessName)}</p>`
    + `<h1 style="font-size:22px;font-weight:500;margin:0 0 8px">${esc(dayLabel(p.d, lang))}</h1>`
    + `<p style="color:#504B45;line-height:1.5;margin:0 0 16px">${tr(lang,
      'Cliquez « Absent » pour chaque personne qui n’est pas venue : elle reçoit tout de suite un message pour reprendre rendez-vous. Les autres sont comptées comme venues.',
      'Klik op « Afwezig » voor elke persoon die niet gekomen is: die krijgt meteen een bericht om een nieuwe afspraak te maken. De anderen tellen als gekomen.',
      'Click “No-show” for each person who did not come: they instantly get a message to rebook. Everyone else counts as having come.')}</p>`
    + (notice ? `<p role="status" style="background:#F6F6F5;border:1px solid #E0E0DE;border-radius:16px;padding:10px 12px;margin:0 0 8px">${notice}</p>` : '')
    + (bookings.length
      ? `<ul style="list-style:none;padding:0;margin:0">${items}</ul>`
      : `<p style="color:#504B45">${tr(lang, 'Aucun rendez-vous ce jour-là.', 'Geen afspraken die dag.', 'No appointments that day.')}</p>`);
  res.set('Cache-Control', 'no-store').type('html').send(shell(lang, title, inner));
}

router.get('/attendance', limiter, async (req, res) => {
  const p = params(req);
  if (!p) return res.status(400).type('html').send(INVALID);
  const done = String(req.query.ok || '');
  try {
    const client = await prisma.client.findUnique({ where: { id: p.c }, select: { agentLanguage: true, country: true } });
    const lang = client ? emailLocale(client) : 'fr';
    const notice = done === 'absent'
      ? tr(lang, 'Absence enregistrée. Le message pour reprendre rendez-vous est parti.', 'Afwezigheid opgeslagen. Het bericht om een nieuwe afspraak te maken is verstuurd.', 'No-show saved. The rebooking message has been sent.')
      : done === 'present'
        ? tr(lang, 'Corrigé : compté comme venu.', 'Gecorrigeerd: telt als gekomen.', 'Corrected: counted as having come.')
        : done === 'late'
          ? tr(lang, 'Absence enregistrée. Le rendez-vous date de plus de 24 h : aucun message n’est parti.', 'Afwezigheid opgeslagen. De afspraak is meer dan 24 uur oud: er is geen bericht verstuurd.', 'No-show saved. The appointment is over 24 hours old: no message was sent.')
          : done === 'early'
            ? tr(lang, 'Ce rendez-vous n’a pas encore eu lieu.', 'Deze afspraak heeft nog niet plaatsgevonden.', 'This appointment has not happened yet.')
            : null;
    await render(res, p, notice);
  } catch (error) {
    logger.warn(`[Attendance] page non rendue: ${(error as Error).message}`);
    res.status(500).type('html').send(INVALID);
  }
});

router.post('/attendance', limiter, async (req, res) => {
  const p = params(req);
  if (!p) return res.status(400).type('html').send(INVALID);
  const bookingId = String(req.body?.b || '');
  const action = String(req.body?.a || '');
  if (!UUID_RE.test(bookingId) || (action !== 'absent' && action !== 'present')) {
    return res.redirect(303, selfUrl(p));
  }
  try {
    /* Le jeton couvre UN client et UN jour: le rendez-vous doit être des deux. */
    const booking = await prisma.clientBooking.findFirst({
      where: { id: bookingId, clientId: p.c, bookingDate: dayBounds(p.d) },
      select: { id: true, bookingDate: true, bookingTime: true },
    });
    if (!booking) return res.redirect(303, selfUrl(p));

    if (action === 'present') {
      await prisma.clientBooking.updateMany({
        where: { id: bookingId, clientId: p.c, status: { in: ['no_show', 'confirmed'] } },
        data: { status: 'completed' },
      });
      return res.redirect(303, selfUrl(p, '&ok=present'));
    }

    const result = await bookingReminderService.markNoShow(p.c, bookingId, new Date());
    if (result === 'not_yet') return res.redirect(303, selfUrl(p, '&ok=early'));
    if (result === 'marked') {
      const client = await prisma.client.findUnique({
        where: { id: p.c },
        select: { agentLanguage: true, country: true, city: true, onboardingData: true, timezone: true },
      });
      const start = client ? bookingInstant(booking, businessTimezone(client)) : null;
      const late = !!start && Date.now() - start.getTime() > 24 * 60 * 60 * 1000;
      return res.redirect(303, selfUrl(p, late ? '&ok=late' : '&ok=absent'));
    }
    return res.redirect(303, selfUrl(p));
  } catch (error) {
    logger.warn(`[Attendance] action refusée: ${(error as Error).message}`);
    return res.status(500).type('html').send(INVALID);
  }
});

export default router;
