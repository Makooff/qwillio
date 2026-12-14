/**
 * Les préférences de notification d'UN membre: quel événement, par quel canal.
 *
 * Pure, sans base: c'est la règle que le portail règle et que chaque expéditeur
 * relit, et elle se vérifie sans monter un appel.
 *
 * ── Les défauts ne changent rien pour qui n'a rien réglé ─────────────────────
 *
 * Le propriétaire recevait déjà, avant ce fichier, un courriel et un SMS par
 * appel, l'alerte de quota par courriel et le récapitulatif de la semaine. Ses
 * défauts reprennent exactement ça, et relisent les anciens interrupteurs de
 * la page Compte (`vapiConfig.notifications`): un client qui avait coupé le
 * SMS ne le voit pas revenir parce qu'une table est née.
 *
 * Un collègue invité ne recevait RIEN. Ses défauts restent muets sur les
 * canaux payants ou intrusifs: la cloche du portail le prévient, et il choisit
 * lui-même ce qu'il veut en plus.
 */

export const NOTIFY_EVENTS = [
  'lead',
  'booking',
  'cancellation',
  'callbackPromise',
  'call',
  'quota80',
  'quota100',
  'weeklySummary',
  'attendanceRecap',
  'monthlyReport',
] as const;

export type NotifyEvent = (typeof NOTIFY_EVENTS)[number];

export interface ChannelChoice {
  email: boolean;
  sms: boolean;
}

export type NotificationPrefs = Record<NotifyEvent, ChannelChoice>;

/** Les événements qui n'ont pas de version SMS: un récapitulatif chiffré ne tient pas dans un SMS. */
export const EMAIL_ONLY_EVENTS: ReadonlySet<NotifyEvent> = new Set(['weeklySummary', 'monthlyReport', 'quota80', 'quota100']);

export interface LegacyToggles {
  notifEmail?: boolean;
  notifSms?: boolean;
  notifWeekly?: boolean;
  notifLeads?: boolean;
  notifQuota?: boolean;
}

const both = (email: boolean, sms: boolean): ChannelChoice => ({ email, sms });

/** Ce que reçoit quelqu'un qui n'a jamais rien réglé. */
export function defaultPrefs(isOwner: boolean, legacy?: LegacyToggles | null): NotificationPrefs {
  if (!isOwner) {
    return {
      lead: both(false, false),
      booking: both(false, false),
      cancellation: both(false, false),
      callbackPromise: both(false, false),
      call: both(false, false),
      quota80: both(false, false),
      quota100: both(false, false),
      weeklySummary: both(false, false),
      attendanceRecap: both(false, false),
      monthlyReport: both(false, false),
    };
  }
  const l = legacy ?? {};
  const email = l.notifEmail !== false;
  const sms = l.notifSms !== false;
  /* « Nouveaux leads » décoché voulait dire « seulement ce qui compte »: les
     appels sans lead ni rendez-vous ne notifiaient plus. */
  const everyCall = l.notifLeads !== false;
  const quota = l.notifQuota !== false;
  return {
    lead: both(email, sms),
    booking: both(email, sms),
    cancellation: both(email, sms),
    /* Une promesse de rappel est la notification qu'on ne peut pas rater: un
       appelant attend. Elle suit les mêmes canaux que les leads. */
    callbackPromise: both(email, sms),
    call: both(email && everyCall, sms && everyCall),
    quota80: both(quota, false),
    quota100: both(quota, false),
    weeklySummary: both(l.notifWeekly !== false, false),
    /* Le récapitulatif du soir (« quelqu'un n'est pas venu ? ») suit les
       canaux des rendez-vous: c'est lui qui fait signaler les absences sans
       ouvrir le portail. */
    attendanceRecap: both(email, sms),
    /* Le bilan du mois suit le récapitulatif de la semaine : celui qui a
       décoché l'un ne veut pas recevoir l'autre. */
    monthlyReport: both(l.notifWeekly !== false, false),
  };
}

/**
 * Fusionne ce qui est stocké sur les défauts. Une clé inconnue est ignorée,
 * une valeur non booléenne aussi: la ligne en base ne peut pas fabriquer un
 * canal qui n'existe pas.
 */
export function resolvePrefs(stored: unknown, isOwner: boolean, legacy?: LegacyToggles | null): NotificationPrefs {
  const out = defaultPrefs(isOwner, legacy);
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return out;
  for (const event of NOTIFY_EVENTS) {
    const raw = (stored as Record<string, unknown>)[event];
    if (!raw || typeof raw !== 'object') continue;
    const { email, sms } = raw as Record<string, unknown>;
    if (typeof email === 'boolean') out[event].email = email;
    if (typeof sms === 'boolean') out[event].sms = sms && !EMAIL_ONLY_EVENTS.has(event);
  }
  return out;
}

/**
 * Le corps d'un PUT, réduit à ce qui peut s'écrire. PARTIEL: un événement
 * absent garde sa valeur en base (le piège du point 2 de CLAUDE.md).
 */
export function mergePrefsPatch(stored: unknown, patch: unknown): Partial<NotificationPrefs> {
  const base: Partial<NotificationPrefs> = {};
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
    for (const event of NOTIFY_EVENTS) {
      const raw = (stored as Record<string, unknown>)[event];
      if (raw && typeof raw === 'object') {
        const { email, sms } = raw as Record<string, unknown>;
        base[event] = { email: email === true, sms: sms === true };
      }
    }
  }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return base;
  for (const event of NOTIFY_EVENTS) {
    const raw = (patch as Record<string, unknown>)[event];
    if (!raw || typeof raw !== 'object') continue;
    const { email, sms } = raw as Record<string, unknown>;
    const current = base[event] ?? { email: false, sms: false };
    base[event] = {
      email: typeof email === 'boolean' ? email : current.email,
      sms: typeof sms === 'boolean' ? sms && !EMAIL_ONLY_EVENTS.has(event) : current.sms,
    };
  }
  return base;
}

/**
 * Ce qu'un appel terminé représente pour les préférences. Un rendez-vous FIXÉ
 * est une réservation; demandé sans être fixé, c'est un lead à rappeler.
 */
export function eventForCall(call: { isLead: boolean; bookingRequested: boolean; bookingConfirmed?: boolean }): NotifyEvent {
  if (call.bookingConfirmed) return 'booking';
  if (call.isLead || call.bookingRequested) return 'lead';
  return 'call';
}
