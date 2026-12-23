import { describe, it, expect } from 'vitest';
import { parseLocationInput, overlayLocation, closedReason, isUuid } from '../client-location.service';
import { planAllows, lowestPlanFor } from '../../config/plan-features';

const HOURS = {
  monday: { open: true, from: '08:00', to: '12:00' },
  tuesday: { open: false, from: '09:00', to: '18:00' },
};
const BASE = {
  businessName: 'Garage Martin',
  timezone: 'Europe/Brussels',
  transferNumber: '+32470000001',
  forwardingType: 'all',
  weekHours: { monday: { open: true, from: '09:00', to: '18:00' } },
  openingHours: 'lundi 09:00-18:00',
  language: 'fr',
};
const SITE = {
  id: '22222222-2222-4222-8222-222222222222', name: 'Atelier Ixelles', address: 'Rue X 1, 1050 Ixelles',
  timezone: null, weekHours: null, transferNumber: null, forwardingType: null,
};

describe('multi-sites: le droit est Enterprise seul', () => {
  it('Enterprise ouvre, Pro et les autres non', () => {
    expect(planAllows('enterprise', 'multiSite')).toBe(true);
    for (const p of ['solo', 'starter', 'pro', '', null]) expect(planAllows(p as any, 'multiSite')).toBe(false);
    expect(lowestPlanFor('multiSite')).toBe('enterprise');
  });
});

describe('parseLocationInput', () => {
  it('exige un nom à la création, pas à la mise à jour partielle', () => {
    expect(parseLocationInput({}, true)).toEqual({ ok: false, error: 'name_required' });
    expect(parseLocationInput({ address: 'A' }, false)).toEqual({ ok: true, data: { address: 'A' } });
  });
  it('refuse un fuseau, des horaires ou un numéro illisibles', () => {
    expect(parseLocationInput({ name: 'A', timezone: 'Mars/Olympus' }, true)).toMatchObject({ error: 'invalid_timezone' });
    expect(parseLocationInput({ name: 'A', weekHours: { monday: 'oui' } }, true)).toMatchObject({ error: 'invalid_hours' });
    expect(parseLocationInput({ name: 'A', transferNumber: '123' }, true)).toMatchObject({ error: 'invalid_transfer_number' });
  });
  it('lit les horaires par LA lecture du dépôt, et null efface', () => {
    const r = parseLocationInput({ name: ' A ', weekHours: HOURS, timezone: 'Europe/Brussels' }, true);
    expect(r).toMatchObject({ ok: true, data: { name: 'A', weekHours: HOURS, timezone: 'Europe/Brussels' } });
    expect(parseLocationInput({ weekHours: null, transferNumber: '' }, false))
      .toEqual({ ok: true, data: { weekHours: null, transferNumber: null } });
  });
  it('isUuid ne laisse passer que des identifiants', () => {
    expect(isUuid(SITE.id)).toBe(true);
    expect(isUuid("1' OR 1=1")).toBe(false);
  });
});

describe('overlayLocation: un champ vide du site garde celui du client', () => {
  it('site sans réglage propre: horaires, fuseau et transfert du client', () => {
    const o = overlayLocation(BASE, SITE);
    expect(o).toMatchObject({
      locationName: 'Atelier Ixelles', locationAddress: 'Rue X 1, 1050 Ixelles',
      timezone: 'Europe/Brussels', weekHours: BASE.weekHours, openingHours: BASE.openingHours,
      transferNumber: BASE.transferNumber, forwardingType: 'all',
    });
  });
  it('site réglé: ses horaires (et leur forme parlée), son fuseau, son transfert', () => {
    const o = overlayLocation(BASE, { ...SITE, weekHours: HOURS, timezone: 'Europe/Paris', transferNumber: '+32470000002', forwardingType: 'busy' });
    expect(o.weekHours).toEqual(HOURS);
    expect(o.openingHours).toBe('lundi 08:00-12:00, mardi fermé');
    expect(o.timezone).toBe('Europe/Paris');
    expect(o.transferNumber).toBe('+32470000002');
    expect(o.forwardingType).toBe('busy');
  });
});

describe('closedReason: les horaires du site, dans son fuseau', () => {
  const site = { ...SITE, weekHours: HOURS };
  it('jour fermé, hors fenêtre, puis dans la fenêtre', () => {
    expect(closedReason(site, '2026-12-15', '09:00', 'Europe/Brussels')).toEqual({ error: 'location_closed' });
    expect(closedReason(site, '2026-12-14', '13:00', 'Europe/Brussels'))
      .toEqual({ error: 'outside_hours', window: { from: '08:00', to: '12:00' } });
    expect(closedReason(site, '2026-12-14', '08:30', 'Europe/Brussels')).toBeNull();
  });
  it('un site sans horaires propres ne juge rien', () => {
    expect(closedReason(SITE, '2026-12-15', '09:00', 'Europe/Brussels')).toBeNull();
  });
});

import { clientBookingsWhere, clientCallsWhere } from '../client-dashboard.service';

describe('filtre par site au portail: toujours sous le clientId du jeton', () => {
  it('appels et leads', () => {
    expect(clientCallsWhere('c1', { locationId: SITE.id })).toMatchObject({ clientId: 'c1', locationId: SITE.id });
    expect(clientCallsWhere('c1', {})).not.toHaveProperty('locationId');
  });
  it('rendez-vous, plage comprise', () => {
    const range = { from: new Date('2026-12-01'), to: new Date('2026-12-31') };
    expect(clientBookingsWhere('c1', true, range, undefined, SITE.id)).toMatchObject({ clientId: 'c1', locationId: SITE.id });
    expect(clientBookingsWhere('c1', true, range)).not.toHaveProperty('locationId');
  });
});
