import type Stripe from 'stripe';

/**
 * TVA à la caisse Stripe: ce que chaque session et chaque abonnement créé par
 * le code doit porter, en UN endroit.
 *
 * Deux caisses existent (inscription, changement d'offre) plus un abonnement
 * créé à la main (conversion d'essai). Écrire ces paramètres trois fois les
 * ferait diverger en moins d'un mois (CLAUDE.md, 6vicies): une caisse qui
 * collecte le numéro de TVA et une autre qui l'oublie produisent deux factures
 * de forme différente pour le même client.
 *
 * Ce qui est TOUJOURS posé, Stripe Tax activé ou non:
 *  - `billing_address_collection: 'required'`: une facture B2B belge porte
 *    l'adresse du client, et Stripe Tax ne peut rien calculer sans elle.
 *  - `tax_id_collection`: le client saisit son numéro de TVA à la caisse,
 *    Stripe le range sur le Customer en `eu_vat`, et chaque facture suivante le
 *    reprend. C'est le même type que la route Paramètres
 *    (`client-dashboard.controller.ts`), qui retire les `eu_vat` avant d'en
 *    poser un: les deux chemins restent donc d'accord.
 *
 * Ce qui attend le propriétaire: `automatic_tax`, derrière
 * `STRIPE_TAX_ENABLED`. Activer le calcul automatique sans avoir enregistré
 * Qwillio auprès de Stripe Tax (Tableau de bord > Tax > Registrations) fait
 * REFUSER la caisse: Stripe ne sait pas quelle TVA appliquer. Le défaut est
 * donc éteint, et c'est un choix: une inscription refusée en production est
 * pire qu'une facture sans ligne de TVA, qui se régularise.
 */
export interface CheckoutTaxOptions {
  /** La session vise un Customer existant (`customer: cus_…`). */
  existingCustomer: boolean;
  /** `env.STRIPE_TAX_ENABLED`, passé explicitement pour rester testable. */
  taxEnabled: boolean;
}

export function checkoutTaxParams(
  opts: CheckoutTaxOptions,
): Pick<
  Stripe.Checkout.SessionCreateParams,
  'billing_address_collection' | 'tax_id_collection' | 'automatic_tax' | 'customer_update'
> {
  return {
    billing_address_collection: 'required',
    tax_id_collection: { enabled: true },
    ...(opts.taxEnabled ? { automatic_tax: { enabled: true } } : {}),
    /* Sur un Customer EXISTANT, Stripe exige l'autorisation d'écrire le nom et
       l'adresse saisis à la caisse dès que la collecte du numéro de TVA (nom)
       ou le calcul automatique (adresse) est demandé; sans elle la session est
       refusée. Interdit en revanche sans `customer`: d'où la condition. */
    ...(opts.existingCustomer ? { customer_update: { address: 'auto', name: 'auto' } } : {}),
  };
}

/**
 * Le même calcul sur un abonnement créé HORS caisse (conversion d'essai).
 * Le Customer y vient d'une caisse qui a exigé l'adresse, donc Stripe Tax a
 * de quoi calculer. Rien n'est posé quand le calcul est éteint: Stripe
 * recommande de ne transmettre `automatic_tax` que pour le changer.
 */
export function subscriptionTaxParams(
  taxEnabled: boolean,
): Pick<Stripe.SubscriptionCreateParams, 'automatic_tax'> {
  return taxEnabled ? { automatic_tax: { enabled: true } } : {};
}

/**
 * Le numéro de TVA saisi à la caisse, sous la forme que garde `Client.vatNumber`
 * (compacte, majuscules). `null` quand il n'y en a pas: l'appelant n'écrit
 * alors RIEN, pour ne jamais effacer un numéro déjà saisi dans Paramètres.
 */
export function vatNumberFromSession(session: any): string | null {
  const ids: Array<{ type?: string; value?: string }> = session?.customer_details?.tax_ids ?? [];
  const vat = ids.find((t) => t?.type === 'eu_vat' && typeof t.value === 'string' && t.value);
  if (!vat?.value) return null;
  const compact = vat.value.replace(/[\s.-]/g, '').toUpperCase();
  return /^[A-Z]{2}[A-Z0-9]{2,13}$/.test(compact) ? compact : null;
}
