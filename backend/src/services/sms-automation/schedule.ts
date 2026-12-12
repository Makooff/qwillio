import { ymdOf, zonedInstant } from '../../utils/zoned-time';

/** En deçà, un rappel ne ferait que doubler la confirmation qui vient de partir. */
export const REMINDER_FLOOR_MS = 2 * 60 * 60 * 1000;

export const DEFAULT_REMINDER_HOUR = 18;

export function clampHour(raw: unknown, fallback = DEFAULT_REMINDER_HOUR): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 23) return fallback;
  return n;
}

/** Le jour d'avant, en `YYYY-MM-DD`, sans passer par le fuseau du serveur. */
export function previousDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1, 12)).toISOString().slice(0, 10);
}

/**
 * L'instant du rappel: la VEILLE du rendez-vous, à l'heure choisie par le
 * commerce, dans SON fuseau. `bookingDate` porte le jour posé à midi UTC
 * (convention de `parseDate`), donc `ymdOf` en lit le bon jour.
 * `zonedInstant` absorbe les changements d'heure: 18 h reste 18 h murales la
 * veille d'un passage à l'heure d'hiver comme d'été.
 */
export function reminderSendAt(bookingDate: Date, timezone: string, hour: number): Date {
  const hh = String(clampHour(hour)).padStart(2, '0');
  return zonedInstant(previousDay(ymdOf(bookingDate)), `${hh}:00`, timezone);
}

/**
 * Le rappel est-il dû maintenant ?
 *
 *  - pas avant l'heure choisie la veille;
 *  - pas à moins de deux heures du rendez-vous (trop tard, et ça doublerait
 *    la confirmation);
 *  - pas pour un rendez-vous pris APRÈS l'heure du rappel: la confirmation
 *    vient de partir, elle dit déjà tout.
 *
 * Un passage manqué (service endormi) se rattrape tant que ces trois bornes
 * tiennent: le rappel part en retard plutôt que jamais.
 */
export function reminderDue(input: { start: Date; sendAt: Date; createdAt: Date; now: Date }): boolean {
  const { start, sendAt, createdAt, now } = input;
  if (now.getTime() < sendAt.getTime()) return false;
  if (start.getTime() - now.getTime() <= REMINDER_FLOOR_MS) return false;
  if (createdAt.getTime() >= sendAt.getTime()) return false;
  return true;
}
