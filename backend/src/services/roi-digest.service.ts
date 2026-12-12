import { weeklySummaryService } from './weekly-summary.service';

/**
 * L'ancien « rapport ROI » est remplacé par le récapitulatif hebdomadaire
 * (`weekly-summary.service.ts`), qui ne publie que des chiffres comptés et
 * suit les préférences de chaque membre. Ce nom reste pour les appelants
 * existants (déclenchement manuel de l'admin).
 */
export const roiDigestService = {
  sendAllDigests: () => weeklySummaryService.sendAll().then(() => undefined),
};
