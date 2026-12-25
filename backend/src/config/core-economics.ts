/**
 * LE COÛT D'UN APPEL SUR `qwillio-voice-core`, calculé depuis l'usage RÉEL que
 * le worker remonte en fin d'appel (`usage`, voir docs/VOICE-CORE-CONTRACT.md).
 *
 * POURQUOI UN FICHIER À PART DE `voice-economics.ts`. Celui-là raisonne en
 * dollars PAR MINUTE, à densité conversationnelle supposée, pour la chaîne
 * Vapi. Le core remonte des UNITÉS (jetons, secondes transcrites, caractères
 * synthétisés) : le coût se mesure alors appel par appel, sans supposer la
 * densité. CLAUDE.md le dit : le coût à la minute du core n'a pas été
 * remesuré, et l'ancien chiffre ne doit pas servir à fixer un prix.
 *
 * LA RÈGLE, et elle n'a pas d'exception : chaque tarif porte sa SOURCE, et un
 * tarif inconnu rend `null`, jamais une estimation. Un total qui additionne un
 * poste inconnu n'est PAS rendu (`totalUsd: null`, le poste est nommé dans
 * `unknown`) : un chiffre partiel présenté comme un total coûte plus cher que
 * pas de chiffre (6quinvicies appliqué à l'argent). `partialUsd` porte la
 * somme des postes connus, sous ce nom-là.
 *
 * Ce qui n'est PAS compté ici, et pourquoi : LiveKit (gratuit pour le moment,
 * CLAUDE.md, à ajouter le jour où il ne l'est plus) et le trunk SIP Twilio
 * (facturé à la minute de ligne, pas à l'usage remonté par le worker : son
 * tarif SIP depuis l'Irlande n'a pas été relevé).
 */

export interface UnitRate {
  /** Dollars par unité (jeton, seconde, caractère). */
  usd: number;
  source: string;
}

export interface LlmRate {
  input: UnitRate;
  output: UnitRate;
  /** Jetons d'entrée servis depuis le cache de préfixe. */
  cachedInput: UnitRate;
}

const OPENAI = 'OpenAI API pricing (openai.com/api/pricing), tarif public par million de jetons, relevé 2025; à revérifier avant de fixer un prix';
const OPENAI_LUNA = 'developers.openai.com/api/docs/models/gpt-6-luna, tarif standard, relevé le 25/12/2026';
const perM = (usdPerMillion: number, source: string): UnitRate => ({ usd: usdPerMillion / 1_000_000, source });

/** Modèles de texte. Clé = préfixe du nom servi (le nom servi est souvent daté). */
export const LLM_RATES: Record<string, LlmRate> = {
  'gpt-4.1-mini': { input: perM(0.40, OPENAI), cachedInput: perM(0.10, OPENAI), output: perM(1.60, OPENAI) },
  'gpt-4.1-nano': { input: perM(0.10, OPENAI), cachedInput: perM(0.025, OPENAI), output: perM(0.40, OPENAI) },
  'gpt-6-luna': { input: perM(0.10, OPENAI_LUNA), cachedInput: perM(0.01, OPENAI_LUNA), output: perM(0.50, OPENAI_LUNA) },
  'gpt-4o-mini': { input: perM(0.15, OPENAI), cachedInput: perM(0.075, OPENAI), output: perM(0.60, OPENAI) },
};

/** Transcription, au PAR SECONDE d'audio transcrit. */
export const STT_RATES: Record<string, UnitRate> = {
  /* Même source que `voice-economics.ts` (RATES.transcription), ramenée à la
     seconde : un seul relevé pour deux usages. */
  'nova-3': { usd: 0.0077 / 60, source: 'Deepgram Nova-3, flux, 0,0077 $/min (même relevé que voice-economics.ts)' },
};

/**
 * Synthèse, au caractère. VIDE À DESSEIN : Cartesia et ElevenLabs facturent
 * par forfait de crédits, et le prix effectif d'un caractère dépend du forfait
 * souscrit, que ce dépôt ne connaît pas. Ajouter une ligne ici exige le prix
 * relevé sur la facture du compte, avec sa date.
 */
export const TTS_RATES: Record<string, UnitRate> = {};

export interface CoreUsage {
  llmInputTokens?: number;
  llmOutputTokens?: number;
  llmCachedTokens?: number;
  sttSeconds?: number;
  ttsChars?: number;
  models?: { llm?: string; stt?: string; tts?: string };
}

export interface CoreCost {
  llmUsd: number | null;
  sttUsd: number | null;
  ttsUsd: number | null;
  /** Null dès qu'un poste UTILISÉ a un tarif inconnu. */
  totalUsd: number | null;
  /** Somme des seuls postes connus. Jamais à présenter comme le coût de l'appel. */
  partialUsd: number;
  /** Les postes utilisés dont le tarif manque, nommés (`tts:sonic-2`). */
  unknown: string[];
}

/** `openai/gpt-4.1-mini-2025-04-14` → `gpt-4.1-mini-2025-04-14`, minuscules. */
function nomNu(model: string | undefined): string {
  const m = String(model ?? '').trim().toLowerCase();
  return m.includes('/') ? m.slice(m.lastIndexOf('/') + 1) : m;
}

/**
 * Le tarif d'un nom servi, par PRÉFIXE et au plus long : `gpt-4.1-mini` ne doit
 * pas tomber sur une clé `gpt-4.1` (6quinquagesies, même piège).
 */
export function rateFor<T>(table: Record<string, T>, model: string | undefined): T | null {
  const nom = nomNu(model);
  if (!nom) return null;
  let best: string | null = null;
  for (const key of Object.keys(table)) {
    if ((nom === key || nom.startsWith(`${key}-`)) && (!best || key.length > best.length)) best = key;
  }
  return best ? table[best] : null;
}

const n = (v: number | undefined): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

export function coreCallCost(usage: CoreUsage): CoreCost {
  const unknown: string[] = [];
  const models = usage.models ?? {};

  const entree = n(usage.llmInputTokens);
  const cache = Math.min(n(usage.llmCachedTokens), entree);
  const sortie = n(usage.llmOutputTokens);
  let llmUsd: number | null = 0;
  if (entree + sortie > 0) {
    const r = rateFor(LLM_RATES, models.llm);
    if (r) llmUsd = (entree - cache) * r.input.usd + cache * r.cachedInput.usd + sortie * r.output.usd;
    else { llmUsd = null; unknown.push(`llm:${models.llm || 'modèle non nommé'}`); }
  }

  let sttUsd: number | null = 0;
  if (n(usage.sttSeconds) > 0) {
    const r = rateFor(STT_RATES, models.stt);
    if (r) sttUsd = n(usage.sttSeconds) * r.usd;
    else { sttUsd = null; unknown.push(`stt:${models.stt || 'modèle non nommé'}`); }
  }

  let ttsUsd: number | null = 0;
  if (n(usage.ttsChars) > 0) {
    const r = rateFor(TTS_RATES, models.tts);
    if (r) ttsUsd = n(usage.ttsChars) * r.usd;
    else { ttsUsd = null; unknown.push(`tts:${models.tts || 'modèle non nommé'}`); }
  }

  const parts = [llmUsd, sttUsd, ttsUsd];
  const partialUsd = parts.reduce<number>((t, p) => t + (p ?? 0), 0);
  return {
    llmUsd, sttUsd, ttsUsd,
    totalUsd: unknown.length ? null : partialUsd,
    partialUsd,
    unknown,
  };
}
