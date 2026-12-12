import { describe, it, expect } from 'vitest';
import { PLAN_MONTHLY_EUR, PLAN_MINUTES, PLAN_OVERAGE_EUR, PLAN_TRIAL_MINUTES, effectivePerMinute, formatMinutes } from './pricing-plans';
import pricingSrc from './Pricing.tsx?raw';
import subscribeSrc from './auth/Subscribe.tsx?raw';
import backendPlans from '../../../../backend/src/config/plans.ts?raw';
import backendSetup from '../../../../backend/src/config/setup-service.ts?raw';
import { SETUP_SERVICE_PRICE_EUR } from './pricing-plans';

/**
 * Le prix effectif à la minute.
 *
 * La page n'affichait que le prix d'abonnement, or c'est le seul chiffre qui ne
 * se compare pas: une offre à 29 € qui contient 50 minutes coûte 0,58 € la
 * minute, presque le double d'un abonnement à 99 € qui en contient 250. Un
 * prospect qui aligne deux grilles prend la moins chère à l'affichage et se
 * trompe, et la comparaison est perdue sans avoir eu lieu.
 */

describe('le prix effectif à la minute', () => {
  it('rend ce que le client paie vraiment, palier par palier', () => {
    expect(effectivePerMinute(99, 500)).toBe(0.2);
    expect(effectivePerMinute(249, 1400)).toBe(0.18);
    expect(effectivePerMinute(599, 3500)).toBe(0.17);
    expect(effectivePerMinute(1290, 8000)).toBe(0.16);
  });

  it('baisse à chaque palier, sinon la grille ne récompense pas le volume', () => {
    /* Un palier supérieur plus cher à la minute que le précédent est une
       erreur de grille, pas un choix: personne ne monterait. */
    const ids = ['solo', 'starter', 'pro', 'enterprise'] as const;
    const prix = ids.map(id => effectivePerMinute(PLAN_MONTHLY_EUR[id], PLAN_MINUTES[id]));
    for (let i = 1; i < prix.length; i++) {
      expect(prix[i], `${ids[i]} coûte plus cher à la minute que ${ids[i - 1]}`).toBeLessThan(prix[i - 1]);
    }
  });

  it('reste sous le tarif de dépassement du même palier', () => {
    /* Sinon dépasser son forfait coûterait MOINS cher que le forfait lui-même,
       et le client rationnel prendrait le palier le plus bas puis dépasserait. */
    const overage = PLAN_OVERAGE_EUR;
    for (const id of ['solo', 'starter', 'pro', 'enterprise'] as const) {
      expect(effectivePerMinute(PLAN_MONTHLY_EUR[id], PLAN_MINUTES[id])).toBeLessThan(overage[id]);
    }
  });

  it("suit la remise annuelle au lieu d'annoncer le tarif mensuel", () => {
    // La vue annuelle applique 20 % de remise: le prix à la minute doit suivre,
    // sinon la page annonce un chiffre que la facture ne portera pas.
    const annuel = Math.round(PLAN_MONTHLY_EUR.solo * 0.8);
    expect(effectivePerMinute(annuel, PLAN_MINUTES.solo))
      .toBeLessThan(effectivePerMinute(PLAN_MONTHLY_EUR.solo, PLAN_MINUTES.solo));
  });

  it('couvre exactement les mêmes paliers dans les deux tables', () => {
    /* Elles étaient recopiées à deux endroits du même fichier, et la page
       Partenaires ne lisait que la première: un prix changé d'un seul côté
       aurait fait citer à l'affiliation un tarif que la page tarifs
       n'affichait pas. */
    expect(Object.keys(PLAN_MONTHLY_EUR)).toEqual(Object.keys(PLAN_MINUTES));
  });
});

describe('une seule source pour les minutes', () => {
  /* Le 24/11/2026 la grille est passée à 500 / 1 400 / 3 500 / 8 000 minutes,
     et la page tarifs (tableau comparatif, texte anglais) comme la page
     d'inscription ont continué d'afficher l'ancienne: 250 / 750 / 2 000 /
     5 000. Un prospect lisait deux volumes différents pour le même prix. */
  const STALE = [/'250'/, /'750'/, /'2 000'/, /'5 000'/, /'2,000'/, /'5,000'/,
    /minutes: 250\b/, /minutes: 750\b/, /minutes: 2000\b/, /minutes: 5000\b/,
    /\b750 (included )?minutes/, /\b1 400 minutes/, /\b3 500 minutes/, /\b8 000 minutes/];

  it("n'écrit aucun volume de minutes à la main dans la page tarifs ni l'inscription", () => {
    for (const [name, src] of [['Pricing.tsx', pricingSrc], ['Subscribe.tsx', subscribeSrc]] as const) {
      for (const re of STALE) expect(src, `${name} contient ${re}`).not.toMatch(re);
    }
  });

  it("suit la grille du backend, minutes incluses et minutes d'essai", () => {
    for (const id of ['solo', 'starter', 'pro', 'enterprise'] as const) {
      const block = backendPlans.split(`${id}: {`)[1]?.split('},')[0] ?? '';
      expect(block, `bloc ${id} introuvable dans plans.ts`).not.toBe('');
      expect(block).toContain(`includedMinutes: ${PLAN_MINUTES[id]},`);
      expect(block).toContain(`trialMinutes: ${PLAN_TRIAL_MINUTES[id]},`);
      expect(block).toContain(`monthlyPriceEur: ${PLAN_MONTHLY_EUR[id]},`);
    }
  });

  it('écrit les milliers à la manière de chaque langue', () => {
    expect(formatMinutes(1400, 'fr')).toBe('1\u00a0400');
    expect(formatMinutes(8000, 'nl')).toBe('8\u00a0000');
    expect(formatMinutes(3500, 'en')).toBe('3,500');
    expect(formatMinutes(500, 'fr')).toBe('500');
  });
});

describe('installation par nos soins', () => {
  it('affiche le même prix que le backend', () => {
    expect(backendSetup).toContain(`export const SETUP_SERVICE_PRICE_EUR = ${SETUP_SERVICE_PRICE_EUR};`);
  });
});
