/*
 * Referral link capture.
 *
 * A visitor arriving on ?ref=CODE has the code kept, and it is sent once when
 * they finish onboarding. Attribution is then fixed server-side for good, so a
 * stale code cannot reassign an existing customer later.
 *
 * Keeping the code on the device for 90 days is a tracker, so it needs consent
 * (lib/consent.ts, category `attribution`). Until the visitor accepts, the code
 * lives in memory only: it still works for a sign-up in the same visit, and is
 * written to storage the moment consent is given. A refusal leaves nothing.
 */

import { hasConsent, onConsentChange } from './consent';

const KEY = 'qwillio-ref';
export const REFERRAL_WINDOW_DAYS = 90;

interface StoredRef {
  code: string;
  at: number;
}

/** Code seen this visit, not yet persisted (no consent yet). */
let pending: StoredRef | null = null;

function persist(ref: StoredRef): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(ref));
  } catch {
    /* private mode / storage disabled: referrals are optional */
  }
}

/** Reads ?ref= off the current URL and keeps it. Call once on app start. */
export function captureReferral(search: string = window.location.search): void {
  try {
    const code = new URLSearchParams(search).get('ref');
    if (!code) return;
    const clean = code.trim().toUpperCase().slice(0, 32);
    if (!/^[A-Z0-9]{4,32}$/.test(clean)) return;
    // First link wins: someone already attributed keeps their referrer.
    if (getReferral()) return;
    const ref: StoredRef = { code: clean, at: Date.now() };
    if (hasConsent('attribution')) persist(ref);
    else pending = ref;
  } catch {
    /* referrals are optional */
  }
}

/**
 * Writes a pending code once consent arrives, erases the stored one when it is
 * withdrawn. Call once on app start, after captureReferral().
 */
export function bindReferralToConsent(): () => void {
  return onConsentChange((state) => {
    if (state.attribution) {
      if (pending) persist(pending);
      pending = null;
    } else {
      // Withdrawal: the code stays usable this visit, nothing remains on the device.
      try {
        const raw = localStorage.getItem(KEY);
        if (raw && !pending) pending = JSON.parse(raw) as StoredRef;
        localStorage.removeItem(KEY);
      } catch {
        /* ignore */
      }
    }
  });
}

/** The kept code, or null when absent or older than the attribution window. */
export function getReferral(): string | null {
  if (pending) return pending.code;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredRef;
    if (!parsed?.code) return null;
    const ageDays = (Date.now() - parsed.at) / 86_400_000;
    if (ageDays > REFERRAL_WINDOW_DAYS) {
      localStorage.removeItem(KEY);
      return null;
    }
    return parsed.code;
  } catch {
    return null;
  }
}

/** Clears the code once it has been attributed. */
export function clearReferral(): void {
  pending = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
