import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { isEmail, toGsm } from '../../config/outreach-templates';
import { nameProblem } from '../../utils/spelled-name';
import { phoneForms } from '../../utils/phone-forms';
import { frontendBaseUrl } from '../../utils/urls';
import { zonedInstant } from '../../utils/zoned-time';
import { googleCalendarTemplateUrl } from '../booking-ics';
import { discordService } from '../discord.service';
import { emailService } from '../email.service';
import { brandButton, brandCard, brandLink, brandText, brandTitle, brandWrap } from '../email-template';
import { normalizeLeadPhone } from '../lead-identity';
import { smsReadiness } from '../sms-ready';
import { smsService } from '../sms.service';
import { refreshHeat } from './heat.service';
import { getConfig, MODES, TIMEZONE, type Mode, type ProspectingConfig } from './settings.service';
import { clashes, freeSlots, realDay, type Busy } from './slots';

/**
 * Les rendez-vous du FONDATEUR (démonstrations), pris depuis le site, depuis la
 * page d'un prospect, ou notés par lui pendant un appel. Les rendez-vous des
 * commerces clients vivent ailleurs (`ClientBooking`).
 */

export type Lang = 'fr' | 'nl' | 'en';
export type AppointmentSource = 'page' | 'site' | 'call' | 'manual';
export const STATUSES = ['booked', 'done', 'no_show', 'cancelled'] as const;

const DAY = 86_400_000;
const LOCK_KEY = 420701;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const str = (v: unknown, max: number): string | null =>
  (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export async function busyBetween(from: Date, to: Date, except?: string, db: Pick<typeof prisma, 'demoAppointment'> = prisma): Promise<Busy[]> {
  return db.demoAppointment.findMany({
    where: { status: 'booked', startsAt: { gte: from, lte: to }, ...(except ? { id: { not: except } } : {}) },
    select: { startsAt: true, durationMinutes: true },
    take: 1000,
  });
}

export async function slotsOn(day: unknown, config: ProspectingConfig, now = new Date(), except?: string): Promise<string[] | null> {
  const ymd = realDay(day);
  if (!ymd) return null;
  const noon = zonedInstant(ymd, '12:00', TIMEZONE).getTime();
  return freeSlots(config, ymd, await busyBetween(new Date(noon - DAY), new Date(noon + DAY), except), now);
}

export interface BookInput {
  source: AppointmentSource;
  prospectId?: string | null;
  day: unknown; slot: unknown; mode?: unknown; minutes?: unknown;
  name: unknown; businessName?: unknown; phone?: unknown; email?: unknown; address?: unknown; note?: unknown;
  lang?: Lang;
  /** Prévenir le prospect par mail et SMS. Toujours vrai quand c'est lui qui réserve. */
  notify?: boolean;
}
export type BookFailure = 'closed' | 'bad_day' | 'bad_slot' | 'bad_name' | 'bad_phone' | 'bad_email' | 'bad_mode' | 'address_required' | 'slot_taken' | 'past';
export type BookResult = { ok: true; appointment: Appointment } | { ok: false; error: BookFailure };
export type Appointment = Prisma.DemoAppointmentGetPayload<{}>;

export async function bookAppointment(input: BookInput, now = new Date()): Promise<BookResult> {
  const config = await getConfig();
  const online = input.source === 'page' || input.source === 'site';
  if (online && !config.bookingOpen) return { ok: false, error: 'closed' };

  const day = realDay(input.day);
  if (!day) return { ok: false, error: 'bad_day' };
  const slot = typeof input.slot === 'string' && TIME.test(input.slot) ? input.slot : null;
  if (!slot) return { ok: false, error: 'bad_slot' };
  const mode = (input.mode ?? (online ? config.modes[0] : 'visit')) as Mode;
  if (!(online ? config.modes : MODES).includes(mode)) return { ok: false, error: 'bad_mode' };

  const name = str(input.name, 200);
  /* Le patron qui se présente « Karim » est le bienvenu : un prénom suffit ici,
     contrairement à l'agenda d'un commerce. */
  const problem = name ? nameProblem(name) : 'missing';
  if (!name || problem === 'missing' || problem === 'placeholder') return { ok: false, error: 'bad_name' };
  const phone = normalizeLeadPhone(str(input.phone, 40), 'BE');
  if (!phone && (online || str(input.phone, 40))) return { ok: false, error: 'bad_phone' };
  const email = str(input.email, 255)?.toLowerCase() ?? null;
  if (email && !isEmail(email)) return { ok: false, error: 'bad_email' };
  const address = str(input.address, 500);
  if (online && mode === 'visit' && !address) return { ok: false, error: 'address_required' };

  const startsAt = zonedInstant(day, slot, TIMEZONE);
  if (startsAt.getTime() <= now.getTime()) return { ok: false, error: 'past' };
  const minutes = online ? config.slotMinutes : Math.min(Math.max(Math.round(Number(input.minutes)) || config.slotMinutes, 10), 240);

  const businessName = str(input.businessName, 300);
  const prospectId = input.prospectId ?? await prospectFor({ name, businessName, phone, email, address });

  const created = await prisma.$transaction(async tx => {
    /* Un verrou, puis la lecture : deux visiteurs qui cliquent ensemble sur
       10:00 et 10:30 ne se voient pas, et l'index unique ne garde que l'heure
       exacte. */
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_KEY})`;
    const busy = await busyBetween(new Date(startsAt.getTime() - DAY), new Date(startsAt.getTime() + DAY), undefined, tx as unknown as typeof prisma);
    const free = online
      ? freeSlots(config, day, busy, now).includes(slot)
      // Le fondateur décide de son temps : on lui refuse seulement d'être à deux endroits.
      : !clashes(startsAt, minutes, busy, 0);
    if (!free) return null;
    return tx.demoAppointment.create({
      data: {
        prospectId, token: crypto.randomBytes(18).toString('base64url'), startsAt, durationMinutes: minutes, mode,
        source: input.source, name, businessName, phone, email, address, note: str(input.note, 1000), lang: input.lang ?? 'fr', notify: online || input.notify !== false,
      },
    });
  });
  if (!created) return { ok: false, error: 'slot_taken' };

  if (prospectId) await touchProspect(prospectId, email);
  await tellProspect(created, config, 'booked');
  if (online) await tellFounder(created, 'booked');
  return { ok: true, appointment: created };
}

/** Une personne qui réserve depuis le site devient une fiche, ou retrouve la sienne. */
async function prospectFor(b: { name: string; businessName: string | null; phone: string | null; email: string | null; address: string | null }): Promise<string | null> {
  try {
    const known = await prisma.prospect.findFirst({
      where: { OR: [
        ...(b.phone ? [{ phone: { in: phoneForms(b.phone) } }] : []),
        ...(b.email ? [{ email: { equals: b.email, mode: 'insensitive' as const } }] : []),
      ] },
      orderBy: { updatedAt: 'desc' }, select: { id: true },
    });
    if (known) return known.id;
    const made = await prisma.prospect.create({
      data: {
        businessName: b.businessName ?? b.name, businessType: 'other', contactName: b.name, phone: b.phone, email: b.email,
        address: b.address, country: 'BE', timezone: TIMEZONE, status: 'qualified', eligibleForCall: false,
        notes: 'A pris rendez-vous depuis le site.',
      },
      select: { id: true },
    });
    return made.id;
  } catch (error) {
    logger.warn(`[Rendez-vous] fiche non reliée: ${(error as Error).message}`);
    return null;
  }
}

async function touchProspect(id: string, email: string | null) {
  try {
    const p = await prisma.prospect.findUnique({ where: { id }, select: { status: true, email: true } });
    if (!p) return;
    await prisma.prospect.update({
      where: { id },
      data: {
        status: p.status === 'converted' ? p.status : 'qualified', callListAt: null, nextActionDate: null,
        ...(!p.email && email ? { email } : {}),
      },
    });
    await refreshHeat(id);
  } catch (error) {
    logger.warn(`[Rendez-vous] fiche non mise à jour (${id}): ${(error as Error).message}`);
  }
}

export const onlineBookingsToday = (now = new Date()) =>
  prisma.demoAppointment.count({ where: { source: { in: ['page', 'site'] }, createdAt: { gte: new Date(now.getTime() - DAY) } } });

// ── Déplacer, annuler, clore ─────────────────────────────────────────────────

export async function byToken(token: string): Promise<Appointment | null> {
  return /^[\w-]{16,40}$/.test(token) ? prisma.demoAppointment.findUnique({ where: { token } }) : null;
}

export async function cancelAppointment(a: Appointment, by: 'prospect' | 'founder', now = new Date()): Promise<boolean> {
  const { count } = await prisma.demoAppointment.updateMany({ where: { id: a.id, status: 'booked' }, data: { status: 'cancelled', cancelledAt: now } });
  if (!count) return false;
  if (a.prospectId) await refreshHeat(a.prospectId);
  if (by === 'prospect') await tellFounder(a, 'cancelled');
  else await tellProspect(a, await getConfig(), 'cancelled');
  return true;
}

export async function moveAppointment(a: Appointment, day: unknown, slot: unknown, by: 'prospect' | 'founder', now = new Date()): Promise<BookResult> {
  const config = await getConfig();
  const ymd = realDay(day);
  if (!ymd) return { ok: false, error: 'bad_day' };
  if (typeof slot !== 'string' || !TIME.test(slot)) return { ok: false, error: 'bad_slot' };
  const startsAt = zonedInstant(ymd, slot, TIMEZONE);
  if (startsAt.getTime() <= now.getTime()) return { ok: false, error: 'past' };
  const moved = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_KEY})`;
    const busy = await busyBetween(new Date(startsAt.getTime() - DAY), new Date(startsAt.getTime() + DAY), a.id, tx as unknown as typeof prisma);
    const free = by === 'prospect' ? freeSlots(config, ymd, busy, now).includes(slot) : !clashes(startsAt, a.durationMinutes, busy, 0);
    if (!free) return null;
    const { count } = await tx.demoAppointment.updateMany({ where: { id: a.id, status: 'booked' }, data: { startsAt, reminderSentAt: null } });
    return count ? tx.demoAppointment.findUnique({ where: { id: a.id } }) : null;
  });
  if (!moved) return { ok: false, error: 'slot_taken' };
  if (by === 'prospect') await tellFounder(moved, 'moved');
  await tellProspect(moved, config, 'moved');
  return { ok: true, appointment: moved };
}

/** « Il est venu », « il n'était pas là » : la seule chose que le code ne peut pas savoir. */
export async function closeAppointment(id: string, status: 'done' | 'no_show'): Promise<boolean> {
  const { count } = await prisma.demoAppointment.updateMany({ where: { id, status: { in: ['booked', 'done', 'no_show'] } }, data: { status } });
  const row = count ? await prisma.demoAppointment.findUnique({ where: { id }, select: { prospectId: true } }) : null;
  if (row?.prospectId) await refreshHeat(row.prospectId);
  return count > 0;
}

// ── Prévenir ─────────────────────────────────────────────────────────────────

const LOCALE: Record<Lang, string> = { fr: 'fr-BE', nl: 'nl-BE', en: 'en-GB' };
export function spoken(date: Date, lang: Lang): string {
  const d = new Intl.DateTimeFormat(LOCALE[lang], { weekday: 'long', day: 'numeric', month: 'long', timeZone: TIMEZONE }).format(date);
  const t = new Intl.DateTimeFormat('fr-BE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TIMEZONE }).format(date);
  return lang === 'fr' ? `${d} à ${t.replace(/^0/, '').replace(':', ' h ').replace(/ 00$/, '')}` : lang === 'nl' ? `${d} om ${t}` : `${d} at ${t}`;
}

export const manageUrl = (token: string) => `${frontendBaseUrl()}/rdv/${token}`;

function placeLine(a: Appointment, host: { name: string; phone: string | null }, lang: Lang): string {
  const at = a.address ?? '';
  if (a.mode === 'visit') return { fr: `${host.name} vient chez vous${at ? ` : ${at}` : ''}.`, nl: `${host.name} komt bij u langs${at ? `: ${at}` : ''}.`, en: `${host.name} comes to you${at ? `: ${at}` : ''}.` }[lang];
  if (a.mode === 'video') return { fr: `${host.name} vous envoie le lien de la visio avant le rendez-vous.`, nl: `${host.name} stuurt u vooraf de link voor het videogesprek.`, en: `${host.name} will send you the video link beforehand.` }[lang];
  return { fr: `${host.name} vous appelle au ${a.phone ?? ''}.`, nl: `${host.name} belt u op ${a.phone ?? ''}.`, en: `${host.name} calls you on ${a.phone ?? ''}.` }[lang];
}

type Moment = 'booked' | 'moved' | 'cancelled' | 'reminder';

async function tellProspect(a: Appointment, config: ProspectingConfig, moment: Moment): Promise<void> {
  if (!a.notify) return;
  const lang = (['fr', 'nl', 'en'].includes(a.lang) ? a.lang : 'fr') as Lang;
  const host = { name: config.hostName || 'Qwillio', phone: config.hostPhone };
  const when = spoken(a.startsAt, lang);
  const title = {
    booked: { fr: 'Rendez-vous confirmé', nl: 'Afspraak bevestigd', en: 'Appointment confirmed' },
    moved: { fr: 'Rendez-vous déplacé', nl: 'Afspraak verplaatst', en: 'Appointment moved' },
    cancelled: { fr: 'Rendez-vous annulé', nl: 'Afspraak geannuleerd', en: 'Appointment cancelled' },
    reminder: { fr: 'À bientôt', nl: 'Tot binnenkort', en: 'See you soon' },
  }[moment][lang];
  const manage = { fr: 'Déplacer ou annuler', nl: 'Verplaatsen of annuleren', en: 'Move or cancel' }[lang];

  if (a.email) {
    try {
      const calendar = googleCalendarTemplateUrl({
        summary: 'Qwillio', start: a.startsAt, end: new Date(a.startsAt.getTime() + a.durationMinutes * 60_000),
        location: a.mode === 'visit' ? a.address ?? '' : '', description: placeLine(a, host, lang), timezone: TIMEZONE,
      });
      const body = moment === 'cancelled'
        ? brandTitle(title) + brandText(esc(when)) + brandButton({ fr: 'Choisir un autre moment', nl: 'Een ander moment kiezen', en: 'Pick another time' }[lang], `${frontendBaseUrl()}/rdv`)
        : brandTitle(title)
          + brandCard(`<strong>${esc(when)}</strong><br>${esc(placeLine(a, host, lang))}<br>${a.durationMinutes} min`)
          + brandButton({ fr: 'Ajouter à mon agenda', nl: 'Toevoegen aan mijn agenda', en: 'Add to my calendar' }[lang], calendar)
          + brandText(`${brandLink(manage, manageUrl(a.token))}${host.phone ? ` · ${esc(host.phone)}` : ''}`);
      await emailService.send({
        to: a.email, subject: `${title} : ${when}`, lang, replyTo: 'hello@qwillio.com',
        html: brandWrap({ title, preheader: when, body, lang }),
        tags: [{ name: 'type', value: 'demo_appointment' }],
      });
    } catch (error) {
      logger.warn(`[Rendez-vous] mail non parti (${a.id}): ${(error as Error).message}`);
    }
  }
  if (a.phone && smsReadiness().ok) {
    const text = moment === 'cancelled'
      ? `Qwillio : ${title.toLowerCase()} (${when}).`
      : `Qwillio : ${title.toLowerCase()}, ${when}. ${manage} : ${manageUrl(a.token)}`;
    const sent = await smsService.sendSMS(a.phone, toGsm(text), { messageType: 'demo_appointment', prospectId: a.prospectId ?? undefined })
      .catch((e: Error) => ({ success: false as const, error: e.message }));
    if (!sent.success) logger.warn(`[Rendez-vous] SMS non parti (${a.id}): ${sent.error}`);
  }
}

const MODE_FR: Record<string, string> = { phone: 'par téléphone', visit: 'sur place', video: 'en visio' };

async function tellFounder(a: Appointment, moment: 'booked' | 'moved' | 'cancelled'): Promise<void> {
  const when = spoken(a.startsAt, 'fr');
  const who = a.businessName && a.businessName !== a.name ? `${a.name} (${a.businessName})` : a.name;
  const head = { booked: 'Nouveau rendez-vous', moved: 'Rendez-vous déplacé', cancelled: 'Rendez-vous annulé' }[moment];
  const lines = [`${when}, ${MODE_FR[a.mode] ?? a.mode}`, a.phone, a.email, a.address, a.note].filter((l): l is string => Boolean(l));
  const calendar = googleCalendarTemplateUrl({
    summary: `Démo ${a.businessName ?? a.name}`, start: a.startsAt, end: new Date(a.startsAt.getTime() + a.durationMinutes * 60_000),
    location: a.address ?? '', description: lines.join(' · '), timezone: TIMEZONE,
  });
  await Promise.allSettled([
    discordService.notifyLeads(`📅 ${head.toUpperCase()}\n\n${who}\n${lines.join('\n')}`),
    emailService.send({
      to: env.ADMIN_EMAIL, subject: `${head} : ${a.businessName ?? a.name}, ${when}`, lang: 'fr',
      ...(a.email ? { replyTo: a.email } : {}),
      html: brandWrap({
        title: head, lang: 'fr',
        body: brandTitle(head) + brandCard(`<strong>${esc(who)}</strong><br>${lines.map(esc).join('<br>')}`)
          + (moment === 'cancelled' ? '' : brandButton('Ajouter à Google Agenda', calendar))
          + brandText(brandLink('Ouvrir la prospection', `${frontendBaseUrl()}/admin/prospection`)),
      }),
      tags: [{ name: 'type', value: 'demo_founder' }],
    }),
  ]).then(rs => rs.forEach(r => { if (r.status === 'rejected') logger.warn(`[Rendez-vous] fondateur non prévenu: ${(r.reason as Error).message}`); }));
}

/** La veille, entre 9 h et 20 h. Pris moins de trois heures avant : la confirmation suffit. */
export async function sendReminders(now = new Date()): Promise<number> {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: TIMEZONE }).format(now));
  if (hour < 9 || hour >= 20) return 0;
  const due = await prisma.demoAppointment.findMany({
    where: {
      status: 'booked', notify: true, reminderSentAt: null, createdAt: { lte: new Date(now.getTime() - 3 * 3600_000) },
      startsAt: { gt: new Date(now.getTime() + 3600_000), lte: new Date(now.getTime() + DAY) },
    },
    take: 50,
  });
  const config = due.length ? await getConfig() : null;
  let sent = 0;
  for (const a of due) {
    // Réclamé AVANT l'envoi : deux passages ne rappellent pas deux fois.
    const { count } = await prisma.demoAppointment.updateMany({ where: { id: a.id, reminderSentAt: null, status: 'booked' }, data: { reminderSentAt: now } });
    if (!count) continue;
    await tellProspect(a, config!, 'reminder');
    sent += 1;
  }
  return sent;
}
