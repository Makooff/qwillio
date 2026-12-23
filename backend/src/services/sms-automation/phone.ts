import { phoneForms } from '../../utils/phone-forms';

/** Les indicatifs dont la forme nationale commence par un zéro. */
const NATIONAL_ZERO = ['32', '33', '31', '352', '49', '44'];

/** Chiffres seuls, la clé d'un numéro dans `sms_opt_outs` et `review_requests`. */
export function phoneKey(raw: string | null | undefined): string {
  return String(raw ?? '').replace(/\D/g, '');
}

/**
 * Toutes les écritures sous lesquelles un numéro reçu de Twilio (E.164) peut
 * être stocké sur une réservation: chiffres, « + », et la forme NATIONALE
 * (« 0483… ») qu'un appelant belge dicte et que la réservation garde parfois.
 */
export function storedPhoneForms(e164: string): string[] {
  const forms = new Set(phoneForms(e164));
  const digits = phoneKey(e164);
  for (const code of NATIONAL_ZERO) {
    if (digits.startsWith(code) && digits.length > code.length + 6) {
      forms.add(`0${digits.slice(code.length)}`);
      break;
    }
  }
  return Array.from(forms);
}
