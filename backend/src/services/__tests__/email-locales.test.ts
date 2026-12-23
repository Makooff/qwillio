import { describe, it, expect, vi, beforeEach } from 'vitest';

/* Chaque envoi au client ou à ses appelants existe en fr, nl et en. Le défaut
   visé: un gabarit qui retombe sur l'anglais (ou le français) quand la langue
   du client est le néerlandais, ce qui était la règle tant que `emailLocale`
   rétrécissait à deux langues. Un rendu néerlandais doit porter `lang="nl"`,
   un mot néerlandais, et aucune des tournures anglaises ou françaises du même
   gabarit. */

const h = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock('../../config/resend', () => ({ resend: { emails: { send: h.send } } }));
vi.mock('../../config/env', () => ({
  env: {
    API_BASE_URL: 'https://api.test',
    FRONTEND_URL: 'https://qwillio.test',
    RESEND_FROM_EMAIL: 'Qwillio <no-reply@qwillio.com>',
    RESEND_REPLY_TO: 'support@qwillio.com',
  },
}));
vi.mock('../../config/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import * as R from '../email-renderers';
import { EmailService } from '../email.service';
import { renderQuotaAlert } from '../quota-alert.service';
import { smsTemplates } from '../sms-templates';
import { buildSms } from '../voice/lead-alert.service';

type L = 'fr' | 'nl' | 'en';
const LANGS: L[] = ['fr', 'nl', 'en'];

/* Des marqueurs propres à chaque langue, qui ne se croisent pas. */
const MARK: Record<L, RegExp> = {
  fr: /\b(Bonjour|Votre|votre|Vous|vous)\b/,
  nl: /\b(Dag|Uw|uw|U|u)\b/,
  en: /\b(Hi|Your|your|You|you)\b/,
};
const FOREIGN: Record<L, RegExp[]> = {
  fr: [/\bHi\b/, /\bYour\b/, /\bDag\b/],
  nl: [/\bHi\b/, /\bYour\b/, /\byour\b/, /\bBonjour\b/, /\bvotre\b/, /\bVotre\b/, /Unsubscribe/, /the AI receptionist/],
  en: [/\bBonjour\b/, /\bvotre\b/, /\bDag\b/, /\buw\b/],
};

function expectLang(text: string, lang: L, html = true) {
  if (html) expect(text).toContain(`<html lang="${lang}">`);
  expect(text).toMatch(MARK[lang]);
  for (const re of FOREIGN[lang]) expect(text).not.toMatch(re);
}

const future = new Date(Date.now() + 7 * 86_400_000);

const renderers: Record<string, (lang: L) => string> = {
  quote: (lang) => R.renderQuoteTemplate({ contactName: 'Jan', businessName: 'Garage Peeters', packageType: 'pro', setupPrice: 0, monthlyPrice: 599, features: ['x'], validUntil: future, paymentLink: 'https://p', lang }),
  followUp1: (lang) => R.renderFollowUpTemplate({ contactName: 'Jan', businessName: 'Garage Peeters', packageName: 'Pro', monthlyPrice: 599, setupPrice: 0, paymentLink: 'https://p', type: 'day1', lang }),
  followUp7: (lang) => R.renderFollowUpTemplate({ contactName: 'Jan', businessName: 'Garage Peeters', packageName: 'Pro', monthlyPrice: 599, setupPrice: 0, paymentLink: 'https://p', type: 'day7', lang }),
  welcome: (lang) => R.renderWelcomeTemplate({ contactName: 'Jan', businessName: 'Garage Peeters', planType: 'pro', vapiPhoneNumber: '+32460000000', dashboardUrl: 'https://d', lang }),
  trialWelcome: (lang) => R.renderTrialWelcomeTemplate({ contactName: 'Jan', businessName: 'Garage Peeters', packageType: 'solo', trialEndDate: future, trialMinutes: 100, lang }),
  trialEnding: (lang) => R.renderTrialEndingTemplate({ contactName: 'Jan', businessName: 'Garage Peeters', packageType: 'solo', daysLeft: 2, trialEndDate: future, paymentLink: 'https://p', monthlyPrice: 99, lang }),
  trialExpired: (lang) => R.renderTrialExpiredTemplate({ contactName: 'Jan', businessName: 'Garage Peeters', packageType: 'solo', paymentLink: 'https://p', monthlyPrice: 99, lang }),
  callback3m: (lang) => R.renderCallback3MonthsTemplate({ contactName: 'Jan', businessName: 'Garage Peeters', lang }),
  bookingReminder: (lang) => R.renderBookingReminderTemplate({ to: 'a@b.c', customerName: 'Jan', businessName: 'Garage Peeters', bookingDate: future, bookingTime: '10:00', serviceType: 'Onderhoud', specialRequests: null, businessPhone: '+3221234567', lang }),
  reschedule: (lang) => R.renderRescheduleTemplate({ to: 'a@b.c', customerName: 'Jan', businessName: 'Garage Peeters', originalDate: future, businessPhone: '+3221234567', lang }),
  passwordReset: (lang) => R.renderPasswordResetTemplate({ firstName: 'Jan', resetUrl: 'https://r', lang }),
  emailChange: (lang) => R.renderEmailChangeTemplate({ firstName: 'Jan', newEmail: 'jan@b.c', confirmUrl: 'https://c', lang }),
};

describe('gabarits e-mail: trois langues, aucun repli', () => {
  for (const [name, render] of Object.entries(renderers)) {
    for (const lang of LANGS) {
      it(`${name} en ${lang}`, () => expectLang(render(lang), lang));
    }
  }

  it('la date d’un rendez-vous suit la locale belge en néerlandais', () => {
    const html = R.renderBookingReminderTemplate({ to: 'a@b.c', customerName: 'Jan', businessName: 'G', bookingDate: new Date('2026-12-07T12:00:00Z'), bookingTime: '10:00', serviceType: 'x', specialRequests: null, businessPhone: '', lang: 'nl' });
    expect(html).toContain('maandag 7 december 2026');
  });
});

describe('EmailService: sujets et corps en ligne, néerlandais compris', () => {
  beforeEach(() => { vi.clearAllMocks(); h.send.mockResolvedValue({ data: { id: 'e1' }, error: null }); });
  const svc = new EmailService();
  const last = () => h.send.mock.calls.at(-1)![0] as { subject: string; html: string };

  const calls: Record<string, (lang: L) => Promise<unknown>> = {
    onboarding: (lang) => svc.sendOnboardingEmail({ to: 'a@b.c', contactName: 'Jan', businessName: 'G', businessType: 'garage', planType: 'basic', isTrial: true, trialEndDate: future, formUrl: 'https://f', dashboardUrl: 'https://d', vapiPhoneNumber: '+32460000000', lang }),
    trialEndInvoice: (lang) => svc.sendTrialEndInvoiceEmail({ to: 'a@b.c', contactName: 'Jan', businessName: 'G', planType: 'solo', packageName: 'Solo', monthlyPrice: 99, setupPrice: 0, paymentLink: 'https://p', dashboardUrl: 'https://d', trialStats: { totalCalls: 3, totalBookings: 1, totalLeads: 2 }, lang }),
    deactivated: (lang) => svc.sendAccountDeactivatedEmail({ to: 'a@b.c', contactName: 'Jan', businessName: 'G', lang }),
    paymentFailed: (lang) => svc.sendPaymentFailedEmail({ to: 'a@b.c', contactName: 'Jan', businessName: 'G', amount: 99, paymentLink: 'https://p', lang }),
    confirmation: (lang) => svc.sendConfirmationEmail({ to: 'a@b.c', name: 'Jan Peeters', confirmUrl: 'https://c', lang }),
    passwordReset: (lang) => svc.sendPasswordResetEmail({ to: 'a@b.c', name: 'Jan', resetUrl: 'https://r', lang }),
    welcome: (lang) => svc.sendWelcomeEmail({ to: 'a@b.c', contactName: 'Jan', businessName: 'G', planType: 'pro', vapiPhoneNumber: '+32460000000', dashboardUrl: 'https://d', lang }),
  };

  for (const [name, call] of Object.entries(calls)) {
    for (const lang of LANGS) {
      it(`${name} en ${lang}`, async () => {
        await call(lang);
        const { html, subject } = last();
        expectLang(html, lang);
        if (lang === 'nl') expect(subject).not.toMatch(/\b(Your|Votre|votre|Welcome|Bienvenue)\b/);
      });
    }
  }

  it('le lien de désinscription suit la langue du courriel', async () => {
    await calls.welcome('nl');
    expect(last().html).toContain('Uitschrijven');
    await calls.welcome('fr');
    expect(last().html).toContain('Se désabonner');
  });
});

describe('alerte de quota', () => {
  const base = { businessName: 'G', contactName: 'Jan', plan: 'Solo', quota: 500, used: 400, upgradeUrl: 'https://u', dashboardUrl: 'https://d', rate: '0,29 €' };
  for (const lang of LANGS) {
    for (const threshold of [80, 100] as const) {
      it(`${threshold} % en ${lang}`, () => {
        const { subject, html } = renderQuotaAlert({ ...base, lang, threshold });
        expectLang(html, lang, false);
        expect(subject.length).toBeGreaterThan(5);
      });
    }
  }
  it('le néerlandais parle de formule et de belminuten', () => {
    const { subject, html } = renderQuotaAlert({ ...base, lang: 'nl', threshold: 80 });
    expect(subject).toContain('belminuten');
    expect(html).toContain('formule');
  });
});

describe('SMS aux appelants et au gérant', () => {
  const booking = { firstName: 'Jan', businessName: 'Garage Peeters', date: new Date('2026-12-07T12:00:00Z'), time: '10:00', service: 'onderhoud' };
  it('confirmation, rappel et absence en néerlandais', () => {
    expect(smsTemplates.bookingConfirm({ ...booking, lang: 'nl' })).toMatch(/^Dag Jan, uw afspraak bij Garage Peeters is bevestigd op maandag 7 december om 10:00/);
    expect(smsTemplates.bookingReminder({ ...booking, lang: 'nl' })).toContain('uw afspraak');
    expect(smsTemplates.bookingNoShow({ ...booking, lang: 'nl', businessPhone: '+3221234567' })).toContain('nieuwe afspraak');
    expect(smsTemplates.weeklyInsights({ businessName: 'G', count: 2, link: 'https://l', lang: 'nl' })).toContain('STOP');
  });
  it('le français et l’anglais restent', () => {
    expect(smsTemplates.bookingConfirm({ ...booking, lang: 'fr' })).toContain('votre rendez-vous');
    expect(smsTemplates.bookingConfirm({ ...booking, lang: 'en' })).toContain('your appointment');
  });
  it('alerte de lead au gérant en néerlandais, sans tiret cadratin', () => {
    const sms = buildSms({ name: 'Jan', reason: 'offerte', urgency: 'normal', phone: '+32470000000' } as never, null, 'nl');
    expect(sms).toContain('Nieuw contact');
    expect(sms).toContain('Terugbellen: +32470000000');
    expect(sms).not.toContain('—');
  });
});
