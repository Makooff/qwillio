/**
 * Les dix réceptionnistes vendues sur le site, nommées UNE fois.
 *
 * Le site en présentait dix (Marie, Camille, Nour…) pendant que le parcours de
 * personnalisation du portail proposait « Ashley » par défaut et citait
 * « Sophie » en exemple: un client achetait Marie et retrouvait une inconnue.
 * Le carrousel du site et le portail lisent cette liste.
 */
export interface ReceptionistIdentity {
  id: string;
  name: string;
}

export const RECEPTIONISTS: readonly ReceptionistIdentity[] = [
  { id: 'marie', name: 'Marie' },
  { id: 'camille', name: 'Camille' },
  { id: 'nour', name: 'Nour' },
  { id: 'lucas', name: 'Lucas' },
  { id: 'theo', name: 'Théo' },
  { id: 'hugo', name: 'Hugo' },
  { id: 'lea', name: 'Léa' },
  { id: 'sofia', name: 'Sofia' },
  { id: 'adrien', name: 'Adrien' },
  { id: 'julien', name: 'Julien' },
] as const;

/** Le personnage par défaut, celui que le site présente en premier. */
export const DEFAULT_RECEPTIONIST = RECEPTIONISTS[0];

/** Le prénom d'un personnage, ou celui par défaut pour un identifiant inconnu. */
export function receptionistName(id: string | null | undefined): string {
  return RECEPTIONISTS.find(r => r.id === id)?.name ?? DEFAULT_RECEPTIONIST.name;
}

/** Quelques prénoms à citer en exemple dans un champ, sans en inventer. */
export const RECEPTIONIST_NAME_EXAMPLES = RECEPTIONISTS.slice(0, 3).map(r => r.name).join(', ');
