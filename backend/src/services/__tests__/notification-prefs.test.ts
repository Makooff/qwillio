import { describe, it, expect } from 'vitest';
import { defaultPrefs, resolvePrefs, mergePrefsPatch, eventForCall, NOTIFY_EVENTS } from '../notification-prefs';

describe('notification-prefs', () => {
  it("le propriétaire sans réglage reçoit ce qu'il recevait déjà", () => {
    const p = defaultPrefs(true, null);
    expect(p.lead).toEqual({ email: true, sms: true });
    expect(p.call).toEqual({ email: true, sms: true });
    expect(p.quota80).toEqual({ email: true, sms: false });
    expect(p.weeklySummary).toEqual({ email: true, sms: false });
  });

  it('les anciens interrupteurs du compte sont relus', () => {
    const p = defaultPrefs(true, { notifSms: false, notifWeekly: false, notifLeads: false, notifQuota: false });
    expect(p.lead).toEqual({ email: true, sms: false });
    expect(p.call).toEqual({ email: false, sms: false });
    expect(p.weeklySummary.email).toBe(false);
    expect(p.quota100.email).toBe(false);
  });

  it('un collègue invité ne reçoit rien par défaut', () => {
    const p = defaultPrefs(false);
    for (const e of NOTIFY_EVENTS) expect(p[e]).toEqual({ email: false, sms: false });
  });

  it('le stocké prime, les clés inconnues et le SMS du récapitulatif sont ignorés', () => {
    const p = resolvePrefs({ lead: { email: false }, weeklySummary: { sms: true }, bogus: { email: true } }, true);
    expect(p.lead).toEqual({ email: false, sms: true });
    expect(p.weeklySummary.sms).toBe(false);
  });

  it('le patch est partiel: un événement absent garde sa valeur', () => {
    const merged = mergePrefsPatch({ lead: { email: true, sms: true }, booking: { email: true, sms: false } }, { booking: { sms: true } });
    expect(merged.lead).toEqual({ email: true, sms: true });
    expect(merged.booking).toEqual({ email: true, sms: true });
  });

  it("classe l'appel: réservation fixée, lead, ou appel ordinaire", () => {
    expect(eventForCall({ isLead: false, bookingRequested: true, bookingConfirmed: true })).toBe('booking');
    expect(eventForCall({ isLead: false, bookingRequested: true })).toBe('lead');
    expect(eventForCall({ isLead: true, bookingRequested: false })).toBe('lead');
    expect(eventForCall({ isLead: false, bookingRequested: false })).toBe('call');
  });
});
