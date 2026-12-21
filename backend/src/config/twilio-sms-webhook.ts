import { env } from './env';

/**
 * OÙ TWILIO ENVOIE LES SMS REÇUS SUR NOS NUMÉROS (21/12/2026).
 *
 * Les achats (`phone:buy`) et les rattachements (`phone:adopt`) réglaient la
 * VOIX (le trunk SIP vers LiveKit) et jamais le SMS. Un numéro sans adresse
 * SMS reçoit le message et ne le transmet à personne: pas d'erreur, pas de
 * réponse. Trois choses en dépendent et restaient donc mortes en silence: la
 * conversation SMS avec l'IA (`sms-auto-reply.service.ts`), les réponses
 * « 1 / 2 » aux rappels de rendez-vous et STOP.
 *
 * L'adresse se dérive de `API_BASE_URL`, la même base que les autres
 * webhooks: la signature Twilio est vérifiée contre l'URL publique, donc une
 * adresse écrite à la main sur un autre hôte ferait refuser chaque SMS.
 */
export const INBOUND_SMS_PATH = '/api/webhooks/twilio/sms';

export function inboundSmsUrl(base: string = env.API_BASE_URL): string {
  return `${base.replace(/\/+$/, '')}${INBOUND_SMS_PATH}`;
}

/** Les champs à poser sur un IncomingPhoneNumber Twilio. */
export function smsWebhookFields(base?: string) {
  return { smsUrl: inboundSmsUrl(base), smsMethod: 'POST' as const };
}

export interface NumberSmsState {
  phoneNumber: string;
  smsUrl?: string | null;
  smsMethod?: string | null;
  capabilities?: { sms?: boolean } | null;
}

export type SmsWebhookVerdict = 'ok' | 'set' | 'replace' | 'foreign' | 'no-sms';

/**
 * Ce qu'il faut faire d'un numéro.
 *
 * - `set`: aucune adresse, ou la page de démonstration de Twilio (son défaut).
 * - `replace`: notre route sur un AUTRE hôte (l'ancien service d'Oregon), ou
 *   la bonne adresse en GET: Twilio signerait une requête que la route POST
 *   ne reçoit pas.
 * - `foreign`: une adresse qui n'est pas la nôtre. Laissée en place: elle sert
 *   peut-être autre chose, et la remplacer couperait ce service sans bruit.
 */
export function smsWebhookVerdict(n: NumberSmsState, base?: string): SmsWebhookVerdict {
  if (n.capabilities && n.capabilities.sms === false) return 'no-sms';
  const want = inboundSmsUrl(base);
  const url = (n.smsUrl ?? '').trim();
  if (url === want) return (n.smsMethod ?? 'POST').toUpperCase() === 'POST' ? 'ok' : 'replace';
  if (!url || /^https?:\/\/demo\.twilio\.com\//i.test(url)) return 'set';
  if (url.replace(/\/+$/, '').endsWith(INBOUND_SMS_PATH)) return 'replace';
  return 'foreign';
}
