import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const { get, put } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock('../../services/api', () => ({ default: { get, put } }));

import SmsAutomationSection from './SmsAutomationSection';

const texts = { fr: 'fr', nl: 'nl', en: 'en' };
const settings = {
  remindersEnabled: true, reminderHour: 18, reviewsEnabled: false, reviewUrl: null, reviewCooldownDays: 90,
  recallEnabled: false, recallWeeks: null, slotOffersEnabled: false, followUpEnabled: false,
};
const payload = {
  settings,
  stats: { days: 30, remindersSent: 0, confirmedBySms: 0, cancelledBySms: 0, reviewsSent: 0, reviewsClicked: 0, recallsSent: 2, slotOffersSent: 0, followUpsSent: 0 },
  cooldownChoices: [30, 90],
  recallWeekChoices: [6, 26],
  recallDefaultWeeks: null,
  hasBusinessPhone: true,
  smsReady: true,
  repliesEnabled: false,
  previews: { reminder: texts, review: texts, recall: texts, slotOffer: texts, followUp: texts },
};

beforeEach(() => { get.mockReset(); put.mockReset(); });
afterEach(cleanup);

describe('les SMS qui remplissent l’agenda', () => {
  it('allume les créneaux libérés par un PUT partiel', async () => {
    get.mockResolvedValue({ data: payload });
    put.mockResolvedValue({ data: { settings: { ...settings, slotOffersEnabled: true } } });
    render(<SmsAutomationSection />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Proposer les créneaux libérés' }));
    expect(put).toHaveBeenCalledWith('/my-dashboard/sms-automation', { slotOffersEnabled: true });
    expect(await screen.findByRole('switch', { name: 'Proposer les créneaux libérés' })).toHaveAttribute('aria-checked', 'true');
  });

  it('dit pourquoi le rappel de retour est refusé sans délai', async () => {
    get.mockResolvedValue({ data: payload });
    put.mockRejectedValue({ response: { data: { error: 'recall_weeks_required' } } });
    render(<SmsAutomationSection />);
    expect(await screen.findByRole('option', { name: 'Choisissez un délai' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Rappel de retour' }));
    expect(await screen.findByText('Choisissez d’abord après combien de semaines relancer.')).toBeInTheDocument();
  });

  it('propose le délai du métier quand il existe', async () => {
    get.mockResolvedValue({ data: { ...payload, recallDefaultWeeks: 26 } });
    render(<SmsAutomationSection />);
    expect(await screen.findByRole('option', { name: 'Défaut de votre métier (26 semaines)' })).toBeInTheDocument();
  });
});
