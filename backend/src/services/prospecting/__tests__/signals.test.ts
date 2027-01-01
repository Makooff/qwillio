import { describe, expect, it } from 'vitest';
import { angles, belgianVat, emptySignals, mergeSignals, prospectHeat, readSignals, type HeatInput } from '../signals';

const NOW = new Date('2027-01-05T10:00:00Z');

describe('readSignals', () => {
  it('lit la forme juridique, le numéro d’entreprise et le dépannage 24 h', () => {
    const s = readSignals(
      '<a href="tel:+32475123456">0475 12 34 56</a><script src="https://www.googleadservices.com/x"></script>',
      'Chauffage Martin SRL, TVA BE 0403.170.701. Dépannage 24h/24 et 7j/7. Depuis 1998.',
      ['+32475123456'],
    );
    expect(s).toMatchObject({
      formeJuridique: 'SRL', societe: true, numeroEntreprise: '0403.170.701',
      depannage24h: true, publicite: ['Google Ads'], mobileAffiche: true, depuis: 1998,
    });
  });

  it('ne prend pas le possessif « sa » pour une société anonyme', () => {
    const s = readSignals('', 'Le garage et sa clientèle. SA clientèle fidèle.', []);
    expect(s.formeJuridique).toBeNull();
    expect(s.societe).toBe(false);
  });

  it('accepte « SA » collé à un numéro d’entreprise', () => {
    expect(readSignals('', 'Immo Dupont SA - BCE 0403.170.701', []).formeJuridique).toBe('SA');
  });

  it('refuse un numéro dont la clé de contrôle est fausse', () => {
    expect(belgianVat('BE 0403.170.702')).toBeNull();
    expect(belgianVat('0403170701')).toBe('0403.170.701');
    expect(belgianVat('Tél. 0475.123.456')).toBeNull();
  });

  it('repère une entreprise qui recrute, et pas le mot « jobs » au hasard', () => {
    expect(readSignals('', 'Nous recrutons un plombier (H/F)', []).recrute).toBe(true);
    expect(readSignals('', 'Nos jobs de peinture sont garantis', []).recrute).toBe(false);
  });
});

describe('mergeSignals', () => {
  it('garde ce que chaque page a trouvé', () => {
    const home = { ...emptySignals(), publicite: ['Google Ads'], depannage24h: true };
    const legal = { ...emptySignals(), formeJuridique: 'SRL', societe: true, numeroEntreprise: '0403.170.701' };
    expect(mergeSignals(home, legal)).toMatchObject({ depannage24h: true, societe: true, publicite: ['Google Ads'], numeroEntreprise: '0403.170.701' });
  });
});

const base: HeatInput = {
  niche: 'home_services', rating: 4.6, reviews: 80, website: true, signals: null, onlineBooking: false,
  aiVoice: false, callTest: null, lastVisitAt: null, pageVisits: 0, triedDemo: false, repliedAt: null,
  status: 'new', hasUpcomingAppointment: false, closed: false, unreachedAttempts: 0,
};

describe('prospectHeat', () => {
  it('met en tête celui qui n’a pas décroché et qui vient d’ouvrir sa page', () => {
    const cold = prospectHeat(base, NOW);
    const hot = prospectHeat({ ...base, callTest: 'missed', lastVisitAt: new Date('2027-01-05T09:00:00Z'), pageVisits: 2 }, NOW);
    expect(hot.score).toBeGreaterThan(cold.score + 40);
    expect(hot.reasons[0]).toMatch(/ouvert sa page/);
    expect(hot.reasons).toContain('N’a pas décroché à votre test');
  });

  it('une visite ancienne pèse moins qu’une visite du jour', () => {
    const today = prospectHeat({ ...base, lastVisitAt: new Date('2027-01-05T09:00:00Z'), pageVisits: 1 }, NOW).score;
    const old = prospectHeat({ ...base, lastVisitAt: new Date('2026-12-20T09:00:00Z'), pageVisits: 1 }, NOW).score;
    expect(today).toBeGreaterThan(old);
    expect(old).toBeGreaterThan(prospectHeat(base, NOW).score);
  });

  it('vaut zéro pour une fiche close, quoi qu’elle ait fait', () => {
    expect(prospectHeat({ ...base, closed: true, callTest: 'missed', lastVisitAt: NOW, pageVisits: 9 }, NOW)).toEqual({ score: 0, reasons: [] });
  });

  it('reste entre 0 et 100, et ne donne que quatre raisons', () => {
    const all = prospectHeat({
      ...base, callTest: 'missed', lastVisitAt: NOW, pageVisits: 5, triedDemo: true, repliedAt: NOW, status: 'interested',
      signals: { ...emptySignals(), depannage24h: true, recrute: true, publicite: ['Google Ads'], mobileAffiche: true },
    }, NOW);
    expect(all.score).toBe(100);
    expect(all.reasons).toHaveLength(4);
    expect(prospectHeat({ ...base, niche: 'hotel', reviews: 0, aiVoice: true, callTest: 'answered', unreachedAttempts: 5 }, NOW).score).toBe(0);
  });
});

describe('angles', () => {
  it('commence par ce qui coûte de l’argent au commerce', () => {
    const list = angles({
      signals: { ...emptySignals(), publicite: ['Google Ads'], depannage24h: true, recrute: true },
      booking: [], chat: [], aiVoice: false, hours: ['lundi: 09:00 – 18:00'], reviews: 120, hasSite: true,
    });
    expect(list[0]).toMatch(/publicité/);
    expect(list.join(' ')).toMatch(/24 h/);
    expect(list.join('')).not.toMatch(/—/);
  });

  it('dit qu’il n’y a rien plutôt que d’inventer', () => {
    expect(angles({ signals: null, booking: [], chat: [], aiVoice: false, hours: [], reviews: null, hasSite: false }))
      .toEqual(['Rien trouvé en ligne : partir de ce qu’il vous dit.']);
  });
});
