import { prisma } from '../../config/database';
import { DEFAULT_WEEK_HOURS, parseWeekHours, minutesOf, type WeekHours } from '../../utils/opening-hours';
import { normalizeLeadPhone } from '../lead-identity';

/**
 * Les réglages de prospection du fondateur : ses créneaux, son nom, son numéro.
 * Une seule ligne en base. Sans ligne, la prise de rendez-vous est FERMÉE :
 * personne n'offre ses soirées à des inconnus sans l'avoir décidé.
 */

export const TIMEZONE = 'Europe/Brussels';
export const MODES = ['phone', 'visit', 'video'] as const;
export type Mode = (typeof MODES)[number];

export interface ProspectingConfig {
  bookingOpen: boolean;
  weekHours: WeekHours;
  slotMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  horizonDays: number;
  modes: Mode[];
  blockedDays: string[];
  hostName: string | null;
  hostPhone: string | null;
  visitAlerts: boolean;
}

export const DEFAULT_CONFIG: ProspectingConfig = {
  bookingOpen: false, weekHours: DEFAULT_WEEK_HOURS, slotMinutes: 30, bufferMinutes: 30, minNoticeHours: 12,
  horizonDays: 21, modes: ['phone', 'visit'], blockedDays: [], hostName: null, hostPhone: null, visitAlerts: true,
};

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function configOf(row: Record<string, unknown> | null): ProspectingConfig {
  if (!row) return DEFAULT_CONFIG;
  const modes = (Array.isArray(row.modes) ? row.modes : []).filter((m): m is Mode => (MODES as readonly string[]).includes(String(m)));
  return {
    ...DEFAULT_CONFIG,
    ...(row as Partial<ProspectingConfig>),
    weekHours: parseWeekHours(row.weekHours) ?? DEFAULT_WEEK_HOURS,
    modes: modes.length ? modes : DEFAULT_CONFIG.modes,
  };
}

export async function getConfig(): Promise<ProspectingConfig> {
  return configOf(await prisma.prospectingSettings.findUnique({ where: { id: 'main' } }) as Record<string, unknown> | null);
}

export type ConfigError = 'bad_hours' | 'bad_phone' | 'no_open_day';

/** Ne touche qu'aux champs envoyés. Une valeur illisible est refusée, jamais corrigée en silence. */
export async function updateConfig(body: Record<string, unknown>): Promise<{ ok: true; config: ProspectingConfig } | { ok: false; error: ConfigError }> {
  const data: Record<string, unknown> = {};
  const int = (v: unknown, min: number, max: number) => Math.min(Math.max(Math.round(Number(v)) || min, min), max);

  if (body.weekHours !== undefined) {
    const hours = parseWeekHours(body.weekHours);
    if (!hours) return { ok: false, error: 'bad_hours' };
    for (const day of Object.values(hours)) {
      if (day?.open && (minutesOf(day.from) ?? 0) >= (minutesOf(day.to) ?? 0)) return { ok: false, error: 'bad_hours' };
    }
    data.weekHours = hours;
  }
  if (body.slotMinutes !== undefined) data.slotMinutes = int(body.slotMinutes, 15, 120);
  if (body.bufferMinutes !== undefined) data.bufferMinutes = int(body.bufferMinutes, 0, 180);
  if (body.minNoticeHours !== undefined) data.minNoticeHours = int(body.minNoticeHours, 0, 168);
  if (body.horizonDays !== undefined) data.horizonDays = int(body.horizonDays, 3, 90);
  if (Array.isArray(body.modes)) {
    const modes = MODES.filter(m => (body.modes as unknown[]).includes(m));
    if (modes.length) data.modes = modes;
  }
  if (Array.isArray(body.blockedDays)) {
    data.blockedDays = [...new Set(body.blockedDays.filter((d): d is string => typeof d === 'string' && YMD.test(d)))].sort().slice(0, 200);
  }
  if (body.hostName !== undefined) data.hostName = String(body.hostName ?? '').trim().slice(0, 80) || null;
  if (body.hostPhone !== undefined) {
    const raw = String(body.hostPhone ?? '').trim();
    const phone = raw ? normalizeLeadPhone(raw, 'BE') : null;
    if (raw && !phone) return { ok: false, error: 'bad_phone' };
    data.hostPhone = phone;
  }
  if (typeof body.visitAlerts === 'boolean') data.visitAlerts = body.visitAlerts;
  if (typeof body.bookingOpen === 'boolean') {
    const hours = (data.weekHours as WeekHours | undefined) ?? (await getConfig()).weekHours;
    if (body.bookingOpen && !Object.values(hours).some(d => d?.open)) return { ok: false, error: 'no_open_day' };
    data.bookingOpen = body.bookingOpen;
  }

  const row = await prisma.prospectingSettings.upsert({
    where: { id: 'main' },
    create: { id: 'main', ...data } as any,
    update: data as any,
  });
  return { ok: true, config: configOf(row as unknown as Record<string, unknown>) };
}
