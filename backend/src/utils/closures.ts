/**
 * Fermetures exceptionnelles et congés.
 *
 * Les horaires de la semaine disent quand le commerce ouvre d'habitude. Ils ne
 * disent rien d'un pont, des vacances d'été ou d'un jour de formation: sans
 * ce fichier, l'agent proposait un créneau le 15 août chez un dentiste en
 * congé, parce que le 15 août est un vendredi comme un autre.
 *
 * Stocké dans `vapiConfig.closures` (une liste de plages) et
 * `vapiConfig.vacation` (l'interrupteur « en congé », sans date de fin
 * obligatoire). Une seule lecture, partagée par les créneaux, la réservation et
 * le contexte envoyé au moteur vocal.
 */

export interface Closure {
  /** Premier jour fermé, `YYYY-MM-DD`, dans le fuseau du commerce. */
  from: string;
  /** Dernier jour fermé, inclus. */
  to: string;
  /** Ce que l'agent peut dire à l'appelant (« congés d'été, retour le 25 »). */
  message?: string | null;
}

export interface Vacation {
  enabled: boolean;
  message?: string | null;
  /** Dernier jour de congé, inclus. Sans date, le mode reste actif jusqu'à ce qu'on le coupe. */
  until?: string | null;
}

export interface ClosureRules {
  closures: Closure[];
  vacation: Vacation | null;
}

export const MAX_CLOSURES = 60;
export const MAX_CLOSURE_MESSAGE = 200;

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Un jour réel du calendrier, pas seulement la bonne forme (le 31 février est refusé). */
export function isYmd(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !YMD.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function cleanMessage(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_CLOSURE_MESSAGE);
  return t || null;
}

/** Ce qui est en base, réduit à des règles valides. Ne lève jamais. */
export function parseClosureRules(vapiConfig: unknown): ClosureRules {
  const cfg = (vapiConfig && typeof vapiConfig === 'object' ? vapiConfig : {}) as Record<string, unknown>;
  const closures: Closure[] = [];
  if (Array.isArray(cfg.closures)) {
    for (const c of cfg.closures) {
      if (!c || typeof c !== 'object') continue;
      const { from, to, message } = c as Record<string, unknown>;
      if (!isYmd(from)) continue;
      const end = isYmd(to) && to >= from ? to : from;
      closures.push({ from, to: end, message: cleanMessage(message) });
    }
  }
  let vacation: Vacation | null = null;
  const v = cfg.vacation as Record<string, unknown> | undefined;
  if (v && typeof v === 'object' && v.enabled === true) {
    vacation = { enabled: true, message: cleanMessage(v.message), until: isYmd(v.until) ? v.until : null };
  }
  closures.sort((a, b) => a.from.localeCompare(b.from));
  return { closures, vacation };
}

export type ClosureValidation =
  | { ok: true; rules: ClosureRules }
  | { ok: false; error: 'invalid_date' | 'range_reversed' | 'too_many' | 'invalid_body' };

/** Le corps d'un PUT. Refuse plutôt que corriger: une date inversée n'est pas devinable. */
export function validateClosureBody(body: unknown): ClosureValidation {
  if (!body || typeof body !== 'object') return { ok: false, error: 'invalid_body' };
  const { closures, vacation } = body as Record<string, unknown>;
  if (closures !== undefined && !Array.isArray(closures)) return { ok: false, error: 'invalid_body' };
  const list = (closures as unknown[] | undefined) ?? [];
  if (list.length > MAX_CLOSURES) return { ok: false, error: 'too_many' };
  const out: Closure[] = [];
  for (const c of list) {
    if (!c || typeof c !== 'object') return { ok: false, error: 'invalid_body' };
    const { from, to, message } = c as Record<string, unknown>;
    const end = to === undefined || to === null || to === '' ? from : to;
    if (!isYmd(from) || !isYmd(end)) return { ok: false, error: 'invalid_date' };
    if (end < from) return { ok: false, error: 'range_reversed' };
    out.push({ from, to: end, message: cleanMessage(message) });
  }
  let vac: Vacation | null = null;
  if (vacation !== undefined && vacation !== null) {
    if (typeof vacation !== 'object') return { ok: false, error: 'invalid_body' };
    const v = vacation as Record<string, unknown>;
    if (v.until !== undefined && v.until !== null && v.until !== '' && !isYmd(v.until)) return { ok: false, error: 'invalid_date' };
    vac = { enabled: v.enabled === true, message: cleanMessage(v.message), until: isYmd(v.until) ? v.until : null };
  }
  out.sort((a, b) => a.from.localeCompare(b.from));
  return { ok: true, rules: { closures: out, vacation: vac } };
}

/** La fermeture qui couvre ce jour, ou `null`. Les congés passent avant une plage. */
export function closureOn(rules: ClosureRules | null | undefined, ymd: string): Closure | null {
  if (!rules) return null;
  const v = rules.vacation;
  if (v?.enabled && (!v.until || ymd <= v.until)) {
    return { from: ymd, to: v.until ?? ymd, message: v.message ?? null };
  }
  return rules.closures.find(c => c.from <= ymd && ymd <= c.to) ?? null;
}

/** Les plages encore à venir (ou en cours), pour ce que le moteur vocal a besoin de savoir. */
export function upcomingClosures(rules: ClosureRules, todayYmd: string, limit = 20): Closure[] {
  return rules.closures.filter(c => c.to >= todayYmd).slice(0, limit);
}

/** Aujourd'hui, `YYYY-MM-DD`, dans le fuseau du commerce. */
export function todayIn(timezone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}
