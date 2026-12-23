/**
 * Les prix et ce qu'ils achètent, séparés de la page qui les affiche.
 *
 * Sortis de `Pricing.tsx` parce qu'ils sont des DONNÉES: les y laisser rendait
 * impossible de les vérifier sans monter la page entière, et donc GSAP, le
 * ScrollTrigger et un DOM. Un argument commercial qu'on ne peut pas tester est
 * un argument qu'on finit par ne plus tester.
 */

export const PLAN_MONTHLY_EUR = { solo: 99, starter: 249, pro: 599, enterprise: 1290 } as const;

/**
 * Les minutes incluses, à côté des prix et pour la même raison.
 *
 * Le prix d'abonnement seul ne se compare pas: une offre à 29 € qui contient
 * 50 minutes coûte 0,58 € la minute, presque le double d'un abonnement à 99 €
 * qui en contient 250. Les deux tables sont indissociables, et les séparer
 * ferait de nouveau afficher un prix sans dire ce qu'il achète.
 */
export const PLAN_MINUTES = { solo: 500, starter: 1400, pro: 3500, enterprise: 8000 } as const;

/** Le dépassement, par palier. Doit rester AU-DESSUS du prix effectif. */
export const PLAN_OVERAGE_EUR = { solo: 0.29, starter: 0.25, pro: 0.22, enterprise: 0.20 } as const;

/**
 * Le prix réellement payé par minute incluse, arrondi au centime.
 *
 * Pure et exportée pour être vérifiable: c'est l'argument commercial de la
 * page, et une erreur d'arrondi y coûte plus qu'un défaut d'affichage.
 */
export function effectivePerMinute(monthlyPrice: number, minutes: number): number {
  return Math.round((monthlyPrice / minutes) * 100) / 100;
}

/**
 * Les minutes offertes pendant l'essai de 7 jours, par palier.
 *
 * Recopie de `trialMinutes` dans `backend/src/config/plans.ts` (le front ne
 * peut pas importer le back). C'est ce que le courriel de bienvenue annonce:
 * la page d'inscription doit dire le même chiffre. `pricing-plans.test.ts`
 * relit le fichier du backend et tombe si les deux divergent.
 */
export const PLAN_TRIAL_MINUTES = { solo: 60, starter: 120, pro: 250, enterprise: 500 } as const;

export const TRIAL_DAYS = 7;

/**
 * « Installation par nos soins », prix unique en euros. Copie de
 * `backend/src/config/setup-service.ts` (le front ne peut pas importer le
 * back), relue par `pricing-plans.test.ts`. 0 = offre fermée: rien ne
 * s'affiche, ni sur la page tarifs, ni à l'inscription, ni en Facturation.
 */
// TODO(owner): même valeur que SETUP_SERVICE_PRICE_EUR côté backend.
export const SETUP_SERVICE_PRICE_EUR: number = 0;

/** L'essai sans carte, allumé côté front par `VITE_TRIAL_NO_CARD=true` (le backend a son `TRIAL_NO_CARD`). */
export const TRIAL_NO_CARD_UI = import.meta.env.VITE_TRIAL_NO_CARD === 'true';

export type PlanId = keyof typeof PLAN_MONTHLY_EUR;

/**
 * Un nombre de minutes écrit pour un humain: « 1 400 » en français et en
 * néerlandais (espace insécable), « 1,400 » en anglais. Une seule fonction pour
 * que la page tarifs et l'inscription n'écrivent jamais le même nombre de deux
 * façons.
 */
export function formatMinutes(n: number, lang: string): string {
  if (lang === 'en') return n.toLocaleString('en-US');
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
