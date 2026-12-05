import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CookieConsent from './CookieConsent';
import { openConsentPreferences, readConsent } from '../../lib/consent';
import { useLang } from '../../stores/langStore';

function mount() {
  return render(
    <MemoryRouter>
      <CookieConsent />
    </MemoryRouter>,
  );
}

describe('bandeau de consentement', () => {
  beforeEach(() => {
    localStorage.clear();
    useLang.setState({ lang: 'fr' });
  });

  it('propose refuser et accepter au même niveau, et retient un refus', () => {
    mount();
    expect(screen.getByTestId('cookie-consent')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tout refuser' }));
    expect(screen.queryByTestId('cookie-consent')).toBeNull();
    expect(readConsent()).toMatchObject({ attribution: false, replay: false });
  });

  it('ne réapparaît pas une fois le choix fait, mais se rouvre depuis le pied de page', () => {
    localStorage.setItem('qwillio-consent', JSON.stringify({ attribution: true, replay: false, at: Date.now(), v: 1 }));
    mount();
    expect(screen.queryByTestId('cookie-consent')).toBeNull();
    act(() => openConsentPreferences());
    expect(screen.getByTestId('cookie-consent')).toBeTruthy();
    const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([true, false]);
  });
});
