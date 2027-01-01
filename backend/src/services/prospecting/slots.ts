import { addDays, dayWindow, minutesOf } from '../../utils/opening-hours';
import { zonedInstant } from '../../utils/zoned-time';
import { todayIso } from '../voice/clock';
import { TIMEZONE, type ProspectingConfig } from './settings.service';

/** Les créneaux du fondateur. Pur : une configuration et des rendez-vous, des heures en sortie. */

export interface Busy { startsAt: Date; durationMinutes: number }

const MIN = 60_000;
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** « 2027-02-31 » n'est pas un jour. */
export function realDay(v: unknown): string | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
}

/** Deux rendez-vous se gênent quand l'un commence avant la fin de l'autre, trajet compris. */
export function clashes(start: Date, minutes: number, busy: Busy[], buffer: number): boolean {
  const s = start.getTime();
  const e = s + minutes * MIN;
  return busy.some(b => {
    const bs = b.startsAt.getTime();
    const be = bs + b.durationMinutes * MIN;
    return s < be + buffer * MIN && e + buffer * MIN > bs;
  });
}

export function freeSlots(config: ProspectingConfig, day: string, busy: Busy[], now: Date): string[] {
  const today = todayIso(TIMEZONE, now);
  if (day < today || day > addDays(today, config.horizonDays) || config.blockedDays.includes(day)) return [];
  const window = dayWindow(config.weekHours, day, TIMEZONE);
  if (!window.open) return [];
  const from = minutesOf(window.from) ?? 540;
  const to = minutesOf(window.to) ?? 1080;
  const earliest = now.getTime() + config.minNoticeHours * 3600_000;
  const out: string[] = [];
  for (let m = from; m + config.slotMinutes <= to; m += config.slotMinutes) {
    const start = zonedInstant(day, hhmm(m), TIMEZONE);
    if (start.getTime() < earliest || clashes(start, config.slotMinutes, busy, config.bufferMinutes)) continue;
    out.push(hhmm(m));
  }
  return out;
}

/** Les jours à griser dans le calendrier : fermés, bloqués, ou déjà pleins. */
export function openDays(config: ProspectingConfig, busy: Busy[], now: Date): Array<{ day: string; open: boolean }> {
  const today = todayIso(TIMEZONE, now);
  return Array.from({ length: config.horizonDays + 1 }, (_, i) => {
    const day = addDays(today, i);
    return { day, open: freeSlots(config, day, busy, now).length > 0 };
  });
}
