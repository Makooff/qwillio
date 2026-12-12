import { describe, expect, it } from 'vitest';
import { draftFrom, payloadFrom, type Site } from './ClientSites';
import { planAllows } from '../../lib/planCapabilities';
import { PORTAL_NAV } from '../../components/layout/portalNav';
import { portalStrings } from '../../locales/portal';

const site: Site = {
  id: 's1', name: 'Uccle', address: null, timezone: null, weekHours: null,
  transferNumber: null, forwardingType: null, isActive: true, phoneNumbers: [],
};

describe('Sites (Enterprise)', () => {
  it('un champ vide repart en null: le site reprend le réglage du compte', () => {
    const body = payloadFrom({ ...draftFrom(site), name: '  Uccle  ' });
    expect(body).toEqual({
      name: 'Uccle', address: null, transferNumber: null, forwardingType: null, weekHours: null, isActive: true,
    });
  });

  it('les horaires ne partent que si le site a les siens', () => {
    const d = { ...draftFrom(site), ownHours: true };
    expect(payloadFrom(d).weekHours).not.toBeNull();
  });

  it('la capacité est réservée à Enterprise, et le menu la porte', () => {
    expect(planAllows('enterprise', 'multiSite')).toBe(true);
    expect(planAllows('pro', 'multiSite')).toBe(false);
    const entry = PORTAL_NAV.find(e => e.path === '/dashboard/sites');
    expect(entry?.capability).toBe('multiSite');
  });

  it('les libellés existent dans les trois langues', () => {
    const e = (portalStrings as Record<string, { fr: string; nl: string; en: string }>)['nav.sites'];
    expect(e.fr && e.nl && e.en).toBeTruthy();
  });
});
