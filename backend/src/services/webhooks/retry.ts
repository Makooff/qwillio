/**
 * Calendrier des essais d'un webhook sortant.
 *
 * Six essais au plus: le premier tout de suite, puis après 1 min, 10 min,
 * 1 h, 6 h et 16 h, soit environ 23 h 11 entre le premier et le dernier. Un
 * destinataire en panne une nuit entière reçoit encore l'événement le
 * lendemain matin, et un destinataire mort ne nous fait pas réessayer pour
 * toujours.
 *
 * La gigue (±10 %) étale les reprises quand un destinataire revient: sans
 * elle, tout ce qui a échoué à la même minute repart à la même minute.
 */

export const MAX_ATTEMPTS = 6;

/** Délai après l'essai n (1-indexé) qui a échoué, avant l'essai n+1. */
export const RETRY_DELAYS_MS = [
  60_000,
  10 * 60_000,
  60 * 60_000,
  6 * 60 * 60_000,
  16 * 60 * 60_000,
] as const;

/**
 * Nombre d'essais ratés d'affilée (toutes livraisons confondues) qui coupe un
 * point de terminaison: trois livraisons épuisées complètement. Un seul
 * succès remet le compteur à zéro.
 */
export const AUTO_DISABLE_AFTER_FAILURES = MAX_ATTEMPTS * 3;

/**
 * Prochaine date d'essai après l'échec de l'essai `attempt`, ou `null` quand
 * il n'y en a plus. `random` est injectable pour les tests.
 */
export function nextAttemptAt(attempt: number, now: Date = new Date(), random: () => number = Math.random): Date | null {
  if (attempt >= MAX_ATTEMPTS) return null;
  const base = RETRY_DELAYS_MS[Math.max(0, attempt - 1)];
  if (base === undefined) return null;
  const jitter = 1 + (random() * 0.2 - 0.1);
  return new Date(now.getTime() + Math.round(base * jitter));
}

/** Un statut HTTP qui compte comme livré. */
export function isSuccessStatus(status: number | null | undefined): boolean {
  return typeof status === 'number' && status >= 200 && status < 300;
}

export function shouldAutoDisable(consecutiveFailures: number): boolean {
  return consecutiveFailures >= AUTO_DISABLE_AFTER_FAILURES;
}
