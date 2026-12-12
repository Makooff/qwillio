/**
 * « Installation par nos soins »: la mise en place faite par l'équipe, vendue
 * UNE fois, à côté de l'abonnement.
 *
 * Le montant vit ICI et nulle part ailleurs côté backend. Le prix Stripe est
 * créé depuis cette valeur et retrouvé par sa clé de recherche
 * (`SETUP_SERVICE_LOOKUP_KEY`), exactement comme les forfaits: jamais un
 * produit créé à la main dans le tableau de bord Stripe (6duodecies).
 * Le front en garde une copie (`frontend/src/pages/v2/pricing-plans.ts`), et un
 * test du front relit ce fichier pour que les deux ne divergent pas.
 *
 * TANT QUE LA VALEUR VAUT 0, L'OFFRE N'EXISTE PAS: pas de case à la caisse,
 * pas de bouton en Facturation, rien sur la page tarifs. Aucun prix n'est
 * inventé à la place du propriétaire.
 */

// TODO(owner): prix de l'installation par nos soins, en euros, prélevé une fois. 0 = offre fermée.
export const SETUP_SERVICE_PRICE_EUR = 0;

export const SETUP_SERVICE_LOOKUP_KEY = 'qwillio_setup_eur';

/** L'offre est-elle ouverte. Une seule lecture, partagée par la caisse et la facturation. */
export function setupServiceOffered(amountEur: number = SETUP_SERVICE_PRICE_EUR): boolean {
  return Number.isFinite(amountEur) && amountEur > 0;
}
