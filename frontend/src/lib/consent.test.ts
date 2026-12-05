import { beforeEach, describe, expect, it } from 'vitest';
import { hasConsent, readConsent, saveConsent } from './consent';
import { bindReferralToConsent, captureReferral, clearReferral, getReferral } from './referral';

describe('consentement aux traceurs', () => {
  beforeEach(() => {
    localStorage.clear();
    clearReferral();
  });

  it('ne vaut rien tant que le visiteur n’a pas choisi', () => {
    expect(readConsent()).toBeNull();
    expect(hasConsent('attribution')).toBe(false);
    expect(hasConsent('replay')).toBe(false);
  });

  it('retient un choix partiel', () => {
    saveConsent({ attribution: true, replay: false });
    expect(hasConsent('attribution')).toBe(true);
    expect(hasConsent('replay')).toBe(false);
  });

  it('redemande après 13 mois', () => {
    localStorage.setItem('qwillio-consent', JSON.stringify({ attribution: true, replay: true, at: Date.now() - 400 * 86_400_000, v: 1 }));
    expect(readConsent()).toBeNull();
  });
});

describe('le code de parrainage attend le consentement', () => {
  beforeEach(() => {
    localStorage.clear();
    clearReferral();
  });

  it('reste en mémoire sans rien écrire sur l’appareil avant accord', () => {
    captureReferral('?ref=ABCD1234');
    expect(getReferral()).toBe('ABCD1234');
    expect(localStorage.getItem('qwillio-ref')).toBeNull();
  });

  it('s’écrit au moment où le visiteur accepte, et s’efface s’il retire son accord', () => {
    const unbind = bindReferralToConsent();
    captureReferral('?ref=ABCD1234');
    saveConsent({ attribution: true, replay: false });
    expect(localStorage.getItem('qwillio-ref')).toContain('ABCD1234');
    saveConsent({ attribution: false, replay: false });
    expect(localStorage.getItem('qwillio-ref')).toBeNull();
    expect(getReferral()).toBe('ABCD1234');
    unbind();
  });

  it('s’écrit directement quand l’accord existe déjà', () => {
    saveConsent({ attribution: true, replay: true });
    captureReferral('?ref=WXYZ9876');
    expect(localStorage.getItem('qwillio-ref')).toContain('WXYZ9876');
  });
});
