import { describe, it, expect } from 'vitest';
import { businessTimezone, isValidTimeZone, DEFAULT_CLIENT_TIMEZONE } from '../zoned-time';

describe('clients.timezone', () => {
  it('un fuseau choisi au portail l’emporte sur tout le reste', () => {
    expect(businessTimezone({ timezone: 'Europe/Lisbon', country: 'BE', onboardingData: { timezone: 'Europe/Paris' } })).toBe('Europe/Lisbon');
  });

  it('la valeur par défaut ne déplace pas un client hors d’Europe centrale', () => {
    expect(businessTimezone({ timezone: DEFAULT_CLIENT_TIMEZONE, country: 'US', city: 'New York' })).toBe('America/New_York');
  });

  it('la valeur par défaut reste Bruxelles pour un client belge', () => {
    expect(businessTimezone({ timezone: DEFAULT_CLIENT_TIMEZONE, country: 'BE' })).toBe('Europe/Brussels');
  });

  it('un fuseau illisible est ignoré', () => {
    expect(businessTimezone({ timezone: 'Mars/Olympus', country: 'BE' })).toBe('Europe/Brussels');
    expect(isValidTimeZone('Europe/Brussels')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone(42)).toBe(false);
  });
});
