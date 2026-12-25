/**
 * LE SEUL ENDROIT QUI NOMME UN MODÈLE DE TEXTE OPENAI, et qui écrit le corps
 * d'une demande à `/v1/chat/completions` (25/12/2026).
 *
 * Vingt-quatre fichiers écrivaient chacun leur modèle, et OpenAI en arrête
 * quatre le 14/01/2027 : l'analyse des appels, le chat, l'assistant de
 * configuration et la lecture des grilles de prix seraient tombés le même jour,
 * en silence pour la plupart.
 *
 * Deux choses vivent ici :
 *  - `liveModel` : un nom arrêté est remplacé À SA DATE. Une variable posée sur
 *    Render (`VAPI_MODEL=gpt-4.1-mini`) garde donc son choix jusqu'au dernier
 *    jour, puis bascule sans déploiement.
 *  - `chatBody` : les modèles à raisonnement n'ont pas les mêmes paramètres.
 *    `max_tokens` y devient `max_completion_tokens`, et les outils n'y sont
 *    acceptés dans Chat Completions qu'avec `reasoning_effort: "none"`.
 *    Température : permise seulement avec cet effort-là.
 *
 * Source : developers.openai.com/api/docs/deprecations et la page du modèle,
 * lues le 25/12/2026.
 */
import { logger } from '../../config/logger';

/** Le remplaçant qu'OpenAI nomme pour les quatre modèles arrêtés. Texte, images, outils. */
export const TEXT_MODEL = 'gpt-6-luna';

const JANUARY_14 = Date.UTC(2027, 0, 14);
/** Nom exact ou daté (`gpt-4o-2024-11-20`), jamais les variantes audio, qui ont leur propre date. */
const RETIRED: Array<{ name: RegExp; from: number }> = [
  { name: /^gpt-4\.1-nano(-\d{4}-\d{2}-\d{2})?$/, from: 0 },
  { name: /^gpt-4o(-mini)?(-\d{4}-\d{2}-\d{2})?$/, from: JANUARY_14 },
  { name: /^gpt-4\.1(-mini)?(-\d{4}-\d{2}-\d{2})?$/, from: JANUARY_14 },
];

const warned = new Set<string>();

export function liveModel(model: string, now: number = Date.now()): string {
  const name = model.trim();
  if (!RETIRED.some(r => r.name.test(name) && now >= r.from)) return name;
  if (!warned.has(name)) {
    warned.add(name);
    logger.warn(`[OpenAI] ${name} est arrêté chez OpenAI, remplacé par ${TEXT_MODEL}. Corrige la variable d'environnement qui le nomme encore.`);
  }
  return TEXT_MODEL;
}

/** Familles qui raisonnent : autres paramètres. */
export function isReasoningModel(model: string): boolean {
  return /^(gpt-[5-9](?:[.-]|$)|o[1-9](?:[.-]|$))/i.test(model);
}

export interface ChatParams {
  /** Absent : le modèle du produit. */
  model?: string;
  messages?: unknown;
  temperature?: number;
  max_tokens?: number;
  [key: string]: unknown;
}

export function chatParams(params: ChatParams, now?: number): Record<string, unknown> {
  const { model: asked, max_tokens, temperature, ...rest } = params;
  const model = liveModel(asked || TEXT_MODEL, now);
  if (!isReasoningModel(model)) {
    return {
      model, ...rest,
      ...(temperature !== undefined ? { temperature } : {}),
      ...(max_tokens !== undefined ? { max_tokens } : {}),
    };
  }
  const effort = rest.reasoning_effort ?? 'none';
  return {
    model, ...rest,
    reasoning_effort: effort,
    ...(effort === 'none' && temperature !== undefined ? { temperature } : {}),
    ...(max_tokens !== undefined && rest.max_completion_tokens === undefined ? { max_completion_tokens: max_tokens } : {}),
  };
}

/** Le corps, prêt à partir. */
export function chatBody(params: ChatParams): string {
  return JSON.stringify(chatParams(params));
}
