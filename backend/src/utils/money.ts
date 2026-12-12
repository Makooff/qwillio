/**
 * Un montant en euros, écrit comme un client belge le lit.
 *
 * Les e-mails de devis et de facturation affichaient « 599 $ » et « $599 »:
 * un reste du lancement nord-américain, alors que Stripe prélève en EUR
 * (`config/plans.ts`, `assertPriceMatchesPlan`). Le montant annoncé et le
 * montant prélevé doivent porter la même devise.
 *
 * `fr-BE` pour le français ET pour l'anglais: la virgule décimale et le symbole
 * après le nombre sont la convention du marché servi, pas de la langue du
 * message. Intl sépare milliers et symbole par des espaces insécables, ce qui
 * empêche « € » de passer seul à la ligne. Les centimes ne s'affichent que s'ils existent (« 599 € », mais
 * « 0,29 € »), pour ne pas écrire « 599,00 € » dans un e-mail commercial.
 */
export function formatEur(amount: number): string {
  const value = Number.isFinite(amount) ? amount : 0;
  const hasCents = Math.round(value * 100) % 100 !== 0;
  return new Intl.NumberFormat('fr-BE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(value);
}
