import { prisma } from '../../config/database';
import { toE164 } from '../../utils/sms-e164';
import { phoneKey } from './phone';
import { clampHour, DEFAULT_REMINDER_HOUR } from './schedule';
import { resolveNiche, type NicheId } from '../../config/niches';

export interface SmsAutomationSettingsView {
  remindersEnabled: boolean;
  reminderHour: number;
  reviewsEnabled: boolean;
  reviewUrl: string | null;
  reviewCooldownDays: number;
  recallEnabled: boolean;
  /** Null = le défaut du métier (`RECALL_WEEKS_BY_NICHE`). */
  recallWeeks: number | null;
  slotOffersEnabled: boolean;
  followUpEnabled: boolean;
}

/** Les défauts quand le commerce n'a encore rien réglé: le rappel est inclus et actif, l'avis attend un lien. */
export const DEFAULT_SETTINGS: SmsAutomationSettingsView = {
  remindersEnabled: true,
  reminderHour: DEFAULT_REMINDER_HOUR,
  reviewsEnabled: false,
  reviewUrl: null,
  reviewCooldownDays: 90,
  recallEnabled: false,
  recallWeeks: null,
  slotOffersEnabled: false,
  followUpEnabled: false,
};

/**
 * Le délai habituel avant de revenir, par métier. Un détartrage tous les six
 * mois, une coupe toutes les six semaines, un entretien de chaudière ou de
 * voiture par an. `null` : le métier n'a pas de rythme de retour qu'on puisse
 * deviner (un restaurant, un avocat), le commerce choisit lui-même.
 */
export const RECALL_WEEKS_BY_NICHE: Record<NicheId, number | null> = {
  dental: 26,
  medical: 52,
  salon: 6,
  veterinary: 52,
  auto: 52,
  home_services: 52,
  fitness: 8,
  financial: 52,
  restaurant: null,
  law: null,
  real_estate: null,
  default: null,
};

export const RECALL_WEEK_CHOICES = [4, 6, 8, 12, 26, 52] as const;

/** Les semaines réellement appliquées : le choix du commerce, sinon le défaut de son métier. */
export function effectiveRecallWeeks(prefs: Pick<SmsAutomationSettingsView, 'recallWeeks'>, businessType: string | null | undefined): number | null {
  return prefs.recallWeeks ?? RECALL_WEEKS_BY_NICHE[resolveNiche(businessType)];
}

export const COOLDOWN_CHOICES = [30, 60, 90, 180, 365] as const;

/**
 * Un lien d'avis valable: https, un hôte, pas d'identifiants dans l'URL.
 * On ne restreint PAS à google.com: `g.page` et `maps.app.goo.gl` sont les
 * liens courts que Google donne lui-même au commerçant.
 */
export function validateReviewUrl(raw: unknown): { ok: true; url: string } | { ok: false } {
  if (typeof raw !== 'string') return { ok: false };
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return { ok: false };
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' || !u.hostname.includes('.') || u.username || u.password) return { ok: false };
    return { ok: true, url: u.toString() };
  } catch {
    return { ok: false };
  }
}

export function settingsView(row: Partial<SmsAutomationSettingsView> | null | undefined): SmsAutomationSettingsView {
  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    remindersEnabled: row.remindersEnabled ?? DEFAULT_SETTINGS.remindersEnabled,
    reminderHour: clampHour(row.reminderHour),
    reviewsEnabled: row.reviewsEnabled ?? DEFAULT_SETTINGS.reviewsEnabled,
    reviewUrl: row.reviewUrl ?? null,
    reviewCooldownDays: row.reviewCooldownDays ?? DEFAULT_SETTINGS.reviewCooldownDays,
    recallEnabled: row.recallEnabled ?? DEFAULT_SETTINGS.recallEnabled,
    recallWeeks: row.recallWeeks ?? null,
    slotOffersEnabled: row.slotOffersEnabled ?? DEFAULT_SETTINGS.slotOffersEnabled,
    followUpEnabled: row.followUpEnabled ?? DEFAULT_SETTINGS.followUpEnabled,
  };
}

export async function getSettings(clientId: string): Promise<SmsAutomationSettingsView> {
  const row = await prisma.smsAutomationSettings.findUnique({ where: { clientId } });
  return settingsView(row);
}

export async function settingsFor(clientIds: string[]): Promise<Map<string, SmsAutomationSettingsView>> {
  const rows = clientIds.length
    ? await prisma.smsAutomationSettings.findMany({ where: { clientId: { in: clientIds } } })
    : [];
  const map = new Map<string, SmsAutomationSettingsView>();
  for (const id of clientIds) map.set(id, settingsView(rows.find((r) => r.clientId === id)));
  return map;
}

export type SettingsPatchResult =
  | { ok: true; settings: SmsAutomationSettingsView }
  | {
      ok: false;
      error: 'invalid_review_url' | 'review_url_required' | 'invalid_hour' | 'invalid_cooldown' | 'invalid_recall_weeks' | 'recall_weeks_required';
    };

/** PUT partiel: seules les clés envoyées changent. Activer les avis exige un lien valide. */
export async function updateSettings(clientId: string, body: Record<string, unknown>): Promise<SettingsPatchResult> {
  const current = await getSettings(clientId);
  const next = { ...current };

  if (body.remindersEnabled !== undefined) next.remindersEnabled = body.remindersEnabled === true;
  if (body.reminderHour !== undefined) {
    const n = Number(body.reminderHour);
    if (!Number.isInteger(n) || n < 0 || n > 23) return { ok: false, error: 'invalid_hour' };
    next.reminderHour = n;
  }
  if (body.reviewUrl !== undefined) {
    if (body.reviewUrl === null || body.reviewUrl === '') next.reviewUrl = null;
    else {
      const v = validateReviewUrl(body.reviewUrl);
      if (!v.ok) return { ok: false, error: 'invalid_review_url' };
      next.reviewUrl = v.url;
    }
  }
  if (body.reviewCooldownDays !== undefined) {
    const n = Number(body.reviewCooldownDays);
    if (!(COOLDOWN_CHOICES as readonly number[]).includes(n)) return { ok: false, error: 'invalid_cooldown' };
    next.reviewCooldownDays = n;
  }
  if (body.reviewsEnabled !== undefined) next.reviewsEnabled = body.reviewsEnabled === true;
  if (next.reviewsEnabled && !next.reviewUrl) return { ok: false, error: 'review_url_required' };

  if (body.recallWeeks !== undefined) {
    if (body.recallWeeks === null || body.recallWeeks === '') next.recallWeeks = null;
    else {
      const n = Number(body.recallWeeks);
      if (!(RECALL_WEEK_CHOICES as readonly number[]).includes(n)) return { ok: false, error: 'invalid_recall_weeks' };
      next.recallWeeks = n;
    }
  }
  if (body.recallEnabled !== undefined) next.recallEnabled = body.recallEnabled === true;
  if (body.slotOffersEnabled !== undefined) next.slotOffersEnabled = body.slotOffersEnabled === true;
  if (body.followUpEnabled !== undefined) next.followUpEnabled = body.followUpEnabled === true;
  /* Un métier sans rythme de retour connu (restaurant, avocat) doit choisir un
     délai : allumer le rappel sans délai n'enverrait jamais rien, en silence. */
  if (next.recallEnabled && next.recallWeeks === null) {
    const client = await prisma.client.findUnique({ where: { id: clientId }, select: { businessType: true } });
    if (effectiveRecallWeeks(next, client?.businessType) === null) return { ok: false, error: 'recall_weeks_required' };
  }

  await prisma.smsAutomationSettings.upsert({
    where: { clientId },
    update: next,
    create: { clientId, ...next },
  });
  return { ok: true, settings: next };
}

/** La clé d'opposition d'un numéro: E.164 en chiffres, la forme nationale convertie dans le pays du commerce. */
export function optOutKey(raw: string | null | undefined, country?: string | null): string {
  return phoneKey(toE164(raw ?? '', country) ?? raw);
}

export async function isOptedOut(clientId: string, raw: string | null | undefined, country?: string | null): Promise<boolean> {
  const phone = optOutKey(raw, country);
  if (!phone) return false;
  const row = await prisma.smsOptOut.findUnique({ where: { clientId_phone: { clientId, phone } } });
  return !!row;
}
