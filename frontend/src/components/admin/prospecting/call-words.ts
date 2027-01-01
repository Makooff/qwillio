/** Ce qu'un appel a appris, et les mots pour le dire. */

export interface CallInsights {
  questions: Array<{ theme: string; text: string }>;
  brakes: string[];
  interest: 'cold' | 'warm' | 'hot' | null;
  better: string | null;
}

/** Les thèmes de `QUESTION_THEMES` (backend, `call-outcomes.ts`), à tenir ensemble. */
export const THEME_LABEL: Record<string, string> = {
  price: 'Le prix', commitment: 'L’engagement, l’essai', setup: 'L’installation', own_number: 'Garder son numéro', robot: 'Un robot au téléphone',
  mistakes: 'Et si elle se trompe', languages: 'Les langues', calendar: 'L’agenda', urgent: 'Les urgences', privacy: 'Les données',
  company: 'Qui est Qwillio', proof: 'Voir une démonstration', other: 'Autre chose',
};
export const INTEREST_LABEL: Record<string, string> = { cold: 'Froid', warm: 'Tiède', hot: 'Très intéressé' };
