/**
 * Ce qu'une réponse SMS veut dire, pour le routeur des rappels.
 *
 * STRICT à dessein: seul un message fait d'UN mot reconnu est lu. « Oui merci,
 * et vous avez un parking ? » n'est pas une confirmation, c'est une question,
 * et elle appartient à l'autre gestionnaire (réponses automatiques du chat).
 * Le routeur ne réclame que ce qui est sans ambiguïté.
 */
export type ReminderReply = 'confirm' | 'cancel';
export type OptKeyword = 'stop' | 'start';

const CONFIRM = new Set(['1', 'oui', 'ja', 'yes', 'ok', 'confirme', 'confirmer', 'bevestig', 'bevestigen', 'confirm']);
const CANCEL = new Set(['2', 'non', 'nee', 'no', 'annule', 'annuler', 'annuleer', 'annuleren', 'cancel']);
const STOP = new Set(['stop', 'arret', 'arreter', 'stopp', 'stoppen', 'uitschrijven', 'unsubscribe', 'stopall']);
const START = new Set(['start', 'unstop']);

/** Minuscules, sans accents ni ponctuation autour: « OUI ! », « Non. », « ja » */
export function normaliseReply(body: unknown): string {
  return String(body ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function parseReminderReply(body: unknown): ReminderReply | null {
  const word = normaliseReply(body);
  if (!word || word.includes(' ')) return null;
  if (CONFIRM.has(word)) return 'confirm';
  if (CANCEL.has(word)) return 'cancel';
  return null;
}

export function parseOptKeyword(body: unknown): OptKeyword | null {
  const word = normaliseReply(body);
  if (STOP.has(word)) return 'stop';
  if (START.has(word)) return 'start';
  return null;
}
