import { describe, expect, it } from 'vitest';
import source from './Home.tsx?raw';
import receptionist from './Receptionist.tsx?raw';
import signalHero from '../../components/v2/signal/SignalHero.tsx?raw';
import shell from '../../components/v2/PublicShell.tsx?raw';
import footer from '../../components/v2/FooterV2.tsx?raw';

describe('Homepage — original identity with explanatory illustrations', () => {
  it('replaces landscape and screenshots while keeping navigation and demo flows', () => {
    /* le hero « Signal » (18/12/2026) : ciel animé et iPhones 3D, les
       téléphones dessinés restant le repli sans WebGL */
    expect(source).toContain('<SignalHero />');
    expect(signalHero).toContain('<MeshBackdrop />');
    expect(signalHero).toContain('<Phones3D lang={lang}');
    expect(signalHero).toContain('<HeroPhones lang={lang}');
    expect(source).not.toContain('<ProductIllustration kind="overview"');
    expect(source).toContain('<CircularReceptionists lang={lang} />');
    expect(source).not.toContain('HeroDashboardShot');

    expect(source).not.toContain('<HeroPhone3D');
    expect(signalHero).toContain('<TryVoiceButton variant="outline">');
    expect(source).not.toContain('home-marketing.css');
    expect(shell).not.toContain('qm-public-light');
  });
  it('sells the features first and the plans after, each idea once', () => {
    const order = ['<SignalHero />', 'during-heading', '<BeyondCalls', '<CircularReceptionists', '<LaunchSteps', '<SignalPlans />'].map((m) => source.indexOf(m, source.indexOf('return (')));
    expect(order.every((n) => n > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(signalHero).not.toContain('PLAN_MONTHLY_EUR');
  });
  it('leaves the full feature list to the receptionist page', () => {
    for (const s of ['<AgendaSection', '<ChannelsSection', '<FeatureIndex']) {
      expect(source).not.toContain(s);
      expect(receptionist).toContain(s);
    }
  });
  it('omits the trial/card tagline beneath the hero CTA as requested', () => {
    expect(source).not.toContain('7 jours d’essai · Carte bancaire requise');
    expect(source).not.toContain('7-day trial · Card required');
  });
  it('uses concrete guidance instead of defensive infancy copy', () => {
    expect(source).not.toContain('Qwillio est jeune');
    expect(source).not.toContain('faux avis');
    expect(source).not.toContain('Qwillio is young');
    expect(source).toContain('Testez la voix');
  });
  it('names both verified connected calendar providers', () => {
    expect(source).toContain('Google ou Outlook');
    expect(source).toContain('Google or Outlook');
    expect(source).toContain('agenda Google ou Outlook connecté');
  });
  it('localizes footer labels without changing its original tagline', () => {
    expect(footer).toContain("tr('Informations légales', 'Legal', 'Juridisch')");
    expect(footer).toContain("tr('RGPD', 'GDPR', 'AVG')");
    expect(footer).toContain("L'IA qui ne dort jamais.");
  });
});
