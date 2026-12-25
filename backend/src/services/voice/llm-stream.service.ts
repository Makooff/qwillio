import { chatBody } from '../ai/openai-chat';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { routeIntent, type IntentDecision } from './intent-router';
import { callSessionStore } from './call-session.store';
import { fallbackWatchService } from './fallback-watch.service';
import { moodPromptBlock } from './caller-mood';
import { clockBlock } from './clock';
import { callerHistoryBlock } from './system-prompt';
import { realtimeContextService } from './realtime-context.service';
import { spokenPrefix } from './spoken-prefix';
import type { VoiceLanguage } from './speech-plans';
import { toolRuntimeService } from './tool-runtime.service';
import { fillerFor, isKnownTool } from './voice-tools';

/**
 * Custom-LLM streaming endpoint (closes the Phase 3 loop).
 *
 * Until now the intent router only *measured* deflectable turns: Vapi owned the
 * turn loop, so every utterance reached GPT-4o regardless of what the router
 * decided. Declaring `model.provider: 'custom-llm'` moves that loop here — Vapi
 * calls this service with an OpenAI-shaped chat-completion request and streams
 * whatever we emit straight into the TTS.
 *
 * That buys three things at once:
 *
 *  1. **Latency.** A deflected turn ("mhm", "ok") answers from memory in under
 *     a millisecond instead of a ~400 ms round-trip to OpenAI.
 *  2. **Cost.** A deflected turn replays no prompt at all. A turn that still
 *     needs a model is routed to the cheapest one that can handle it.
 *  3. **Intelligence.** Full GPT-4o is reserved for turns that carry business
 *     intent, so the expensive model is never spent on chit-chat.
 *
 * The trade it makes is real and deliberate: this service is now in the audio
 * path of every turn. It is therefore gated per client (`vapiConfig.customLlm`),
 * and every failure mode falls back to a spoken line rather than silence.
 */

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | null;
  [key: string]: unknown;
}

export interface ChatCompletionRequest {
  model?: string;
  messages: ChatMessage[];
  tools?: unknown[];
  stream?: boolean;
  temperature?: number;
  max_tokens?: number;
  [key: string]: unknown;
}

/**
 * Les SEULS champs qui partent chez OpenAI.
 *
 * La requête de Vapi porte, à côté de `messages` et `tools`, tout ce qui
 * décrit l'appel: `call`, `phoneNumber`, `customer`, `metadata`… Le corps
 * était recopié ENTIER (`...request`), et OpenAI refuse un argument qu'il ne
 * connaît pas: 400 « Unrecognized request argument supplied: call ». Chaque
 * tour tombait donc en phrase de repli (« Pardon, je vous ai mal entendu »,
 * quatre fois de suite, 13/09), et le harnais d'évals ne pouvait pas le voir:
 * il fabrique des requêtes propres. On ne recopie que ce qu'OpenAI lit.
 */
const OPENAI_REQUEST_KEYS = [
  'messages',
  'tools',
  'tool_choice',
  'parallel_tool_calls',
  'temperature',
  'max_tokens',
  'max_completion_tokens',
  'prompt_cache_key',
  'response_format',
] as const;

export function toOpenAiBody(request: ChatCompletionRequest): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const key of OPENAI_REQUEST_KEYS) {
    if (request[key] !== undefined) body[key] = request[key];
  }
  return body;
}

/** What the controller needs to write to the wire. */
export interface StreamHandle {
  write(chunk: string): void;
  end(): void;
}

/**
 * Model tiers. `mini` handles everything conversational; `full` is reserved for
 * turns carrying business intent, where a wrong answer costs a booking.
 */
const TIER = {
  full: () => env.VAPI_MODEL,
  mini: () => env.VOICE_SMALL_MODEL,
};

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
/**
 * OpenAI only caches a prefix once it is long enough to be worth caching.
 * Below this the cache never engages and the bookkeeping is pure overhead.
 */
const MIN_CACHEABLE_PREFIX_CHARS = 4_000;

/**
 * La taille du préfixe qu'OpenAI met en cache: le message système ET les
 * définitions d'outils, qui précèdent la conversation dans ce qu'il hache.
 * Ne mesurer que le message système (jusqu'au 16/09/2026) faisait passer
 * sous le seuil un appel dont les dix outils pèsent à eux seuls plus que le
 * prompt: la clé n'était jamais posée, et le préfixe entier repayé à chaque
 * tour, en jetons ET en délai avant le premier mot.
 */
export function cacheablePrefixChars(request: Pick<ChatCompletionRequest, 'messages' | 'tools'>): number {
  const system = typeof request.messages?.[0]?.content === 'string' ? request.messages[0].content : '';
  let tools = 0;
  if (Array.isArray(request.tools) && request.tools.length) {
    try {
      tools = JSON.stringify(request.tools).length;
    } catch {
      tools = 0;
    }
  }
  return system.length + tools;
}

function sseChunk(id: string, model: string, delta: Record<string, unknown>, finish: string | null): string {
  return `data: ${JSON.stringify({
    id,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta, finish_reason: finish }],
  })}\n\n`;
}

/**
 * Le nom de l'outil de transfert, tel que Vapi le déclare dans la requête.
 *
 * On ne le devine PAS: on le lit dans les outils que Vapi vient d'envoyer. Un
 * client sans numéro de transfert n'a pas cet outil du tout (`voice-tools` le
 * retire, notamment quand le numéro bouclerait sur la réceptionniste), et
 * appeler un outil non déclaré laisserait l'appelant dans le silence — juste
 * après qu'il ait demandé un humain, c'est-à-dire au pire moment possible.
 */
export function findTransferTool(tools: unknown[] | undefined): string | null {
  for (const tool of tools ?? []) {
    const name = (tool as { function?: { name?: unknown }; name?: unknown })?.function?.name
      ?? (tool as { name?: unknown })?.name;
    if (typeof name === 'string' && /transfer/i.test(name)) return name;
  }
  return null;
}

/**
 * Emit a complete assistant turn as SSE without calling any model. Used for
 * deflected turns and for the fallback line.
 */
function emitLocal(stream: StreamHandle, text: string, model: string): void {
  const id = `chatcmpl-local-${Date.now()}`;
  stream.write(sseChunk(id, model, { role: 'assistant', content: text }, null));
  stream.write(sseChunk(id, model, {}, 'stop'));
  stream.write('data: [DONE]\n\n');
  stream.end();
}

/**
 * Émettre un APPEL D'OUTIL, sans modèle.
 *
 * Même forme qu'un modèle OpenAI qui décide d'appeler une fonction: c'est Vapi
 * qui lit ce flux, et il exécute l'outil qu'on nomme comme si son propre modèle
 * l'avait demandé. La différence est qu'ici la décision est déterministe.
 */
function emitToolCall(stream: StreamHandle, name: string, model: string): void {
  const id = `chatcmpl-local-${Date.now()}`;
  stream.write(
    sseChunk(
      id,
      model,
      {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            index: 0,
            id: `call_${Date.now().toString(36)}`,
            type: 'function',
            // Sans argument: la destination appartient au plan de transfert de
            // l'assistant, pas au tour de parole. En inventer une ici ferait
            // composer un numéro qui ne vient pas de la fiche client.
            function: { name, arguments: '{}' },
          },
        ],
      },
      null,
    ),
  );
  stream.write(sseChunk(id, model, {}, 'tool_calls'));
  stream.write('data: [DONE]\n\n');
  stream.end();
}

/**
 * Pull token counts out of the final `usage` chunk of a stream.
 *
 * Returns null for every other chunk, which is the overwhelming majority — the
 * check is a substring test before any JSON parsing so the hot path stays cheap.
 */
export function parseUsageChunk(chunk: string): { input: number; cached: number; output: number } | null {
  if (!chunk.includes('"usage"')) return null;
  for (const line of chunk.split('\n')) {
    if (!line.startsWith('data: ') || line.includes('[DONE]')) continue;
    try {
      const usage = JSON.parse(line.slice(6))?.usage;
      if (!usage) continue;
      return {
        input: usage.prompt_tokens ?? 0,
        cached: usage.prompt_tokens_details?.cached_tokens ?? 0,
        output: usage.completion_tokens ?? 0,
      };
    } catch {
      /* a partial chunk: the counts arrive whole in a later one */
    }
  }
  return null;
}

/** Un appel d'outil en cours d'assemblage, tranche après tranche. */
export interface PendingToolCall {
  id: string;
  name: string;
  args: string;
}

/**
 * LES APPELS D'OUTIL D'UNE TRANCHE, ASSEMBLÉS AU FIL DU FLUX (25/09/2026).
 *
 * OpenAI n'envoie pas un appel d'outil d'un bloc: le nom arrive dans la
 * première tranche, les arguments en morceaux, et `index` est ce qui relie les
 * morceaux d'un même appel quand il y en a plusieurs. D'où l'accumulateur
 * passé en argument plutôt qu'un retour: la fonction est appelée sur chaque
 * tranche et n'a pas de mémoire à elle.
 *
 * Le nom se CONCATÈNE lui aussi, bien qu'il arrive entier en pratique: rien
 * dans le protocole ne le garantit, et concaténer une chaîne vide ne coûte
 * rien alors qu'un nom tronqué ferait exécuter un autre outil.
 */
export function collectToolCallDeltas(chunk: string, into: Map<number, PendingToolCall>): boolean {
  if (!chunk.includes('"tool_calls"')) return false;
  let saw = false;
  for (const line of chunk.split('\n')) {
    if (!line.startsWith('data: ') || line.includes('[DONE]')) continue;
    try {
      const calls = JSON.parse(line.slice(6))?.choices?.[0]?.delta?.tool_calls;
      if (!Array.isArray(calls)) continue;
      for (const c of calls) {
        const i = typeof c.index === 'number' ? c.index : 0;
        const cur = into.get(i) ?? { id: '', name: '', args: '' };
        if (typeof c.id === 'string' && c.id) cur.id = c.id;
        if (typeof c.function?.name === 'string') cur.name += c.function.name;
        if (typeof c.function?.arguments === 'string') cur.args += c.function.arguments;
        into.set(i, cur);
        saw = true;
      }
    } catch {
      /* tranche partielle: le morceau arrive entier dans une suivante */
    }
  }
  return saw;
}

/**
 * Les arguments d'un appel d'outil, ou un objet vide.
 *
 * Un JSON tronqué (flux coupé au milieu des arguments) ne doit pas faire lever
 * le tour: l'outil recevra des arguments vides et répondra ce qu'il répond
 * quand il manque quelque chose, ce qu'il sait déjà faire. Lever ici ferait
 * tomber le tour entier en phrase de repli, ce qui est pire pour l'appelant.
 */
export function toolArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || '{}');
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/**
 * Le nom du modèle tel qu'OpenAI le rend dans chaque tranche du flux
 * (`gpt-4.1-mini-2025-04-14`): c'est le modèle qui a servi, daté, et non celui
 * qu'on a demandé. Un alias (`gpt-4.1-mini`) se résout côté OpenAI, et seule
 * la réponse dit vers quoi.
 */
export function parseModelChunk(chunk: string): string | null {
  if (!chunk.includes('"model"')) return null;
  for (const line of chunk.split('\n')) {
    if (!line.startsWith('data: ') || line.includes('[DONE]')) continue;
    try {
      const model = JSON.parse(line.slice(6))?.model;
      if (typeof model === 'string' && model) return model;
    } catch {
      /* tranche partielle: le nom arrive entier dans une suivante */
    }
  }
  return null;
}

/** Last thing the caller actually said, ignoring tool plumbing. */
function lastUserMessage(messages: ChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'user' && typeof m.content === 'string') return m.content;
  }
  return '';
}

/** How many caller turns have already happened — drives the first-turn rules. */
function callerTurnIndex(messages: ChatMessage[]): number {
  return Math.max(0, messages.filter(m => m.role === 'user').length - 1);
}

class LlmStreamService {
  /**
   * Decide how a turn is answered. Split out from the streaming so the policy
   * is testable without a network.
   */
  plan(request: ChatCompletionRequest, lang: VoiceLanguage) {
    const utterance = lastUserMessage(request.messages || []);
    const decision = routeIntent(utterance, lang, { turnIndex: callerTurnIndex(request.messages || []) });

    // A tool result in flight always needs the model: it has to turn
    // "FREE at 10:00, 11:00" into a sentence.
    const awaitingToolResult = (request.messages || []).some(m => m.role === 'tool');

    if (decision.handledLocally && !awaitingToolResult) {
      return { mode: 'local' as const, decision, model: TIER.mini(), reply: decision.reply, tool: null };
    }

    /* L'appelant a demandé un humain (LEG-3). C'est la seule phrase de l'appel
       où il dit que la machine ne lui suffit pas, et la laisser au jugement du
       modèle la faisait rater une fois sur deux. On appelle donc l'outil
       nous-mêmes.
       Sans outil de transfert déclaré (client sans numéro, ou numéro qui
       boucle), le modèle reprend la main: il sait proposer de prendre un
       message, ce qu'un outil absent ne sait pas faire. Et le tour vaut le
       modèle complet — c'est un appelant qui est en train de partir. */
    const transferTool = findTransferTool(request.tools);
    if (decision.kind === 'human_handoff' && !awaitingToolResult && transferTool) {
      return { mode: 'transfer' as const, decision, model: TIER.mini(), reply: '', tool: transferTool };
    }

    // The expensive model is earned, not defaulted to. It is spent on turns
    // where a wrong answer costs a booking: explicit business intent, a tool
    // result to narrate, or an utterance long enough to be a real request.
    // What is left — short, unmatched, conversational ("is it raining there?",
    // "how are you") — is exactly what the cheap tier is good at.
    const needsFull = awaitingToolResult || decision.businessIntent || decision.wordCount > 5;
    return {
      mode: 'proxy' as const,
      decision,
      model: needsFull ? TIER.full() : TIER.mini(),
      reply: '',
      tool: null,
    };
  }

  /**
   * Handle one chat-completion request from Vapi, writing SSE into `stream`.
   */
  async handle(
    clientId: string,
    vapiCallId: string | null,
    lang: VoiceLanguage,
    request: ChatCompletionRequest,
    stream: StreamHandle,
    /** Le fuseau de l'entreprise, pour dire la date au modèle à chaque tour. */
    timezone: string = 'Europe/Brussels',
    /** Le numéro de l'appelant, lu sur la requête de Vapi: tient après un redémarrage. */
    callerNumber: string | null = null,
    /** 'receptionist' (défaut) ou 'config': l'assistant de config n'est pas un appelant. */
    mode: 'receptionist' | 'config' = 'receptionist',
  ): Promise<void> {
    const started = Date.now();
    callSessionStore.markLatency(vapiCallId, 'llmStart');

    if (mode === 'config') {
      /* L'assistant de CONFIG vocale partage le core LLM maison mais pas le
         routage d'intention: « ok » n'est pas un backchannel à déflecter,
         « je veux un humain » n'est pas un transfert. On va droit au modèle
         complet, sans les blocs d'appel (mémoire, humeur, reprise), qui n'ont
         pas de sens face au gérant. */
      try {
        await this.proxy(request, TIER.full(), stream, vapiCallId, clientId, lang, false);
        callSessionStore.markLatency(vapiCallId, 'llmEnd');
      } catch (error) {
        logger.error(`[VoiceLLM] config proxy failed for ${clientId}: ${(error as Error).message}`);
        emitLocal(stream, this.fallbackLine(lang), TIER.full());
        callSessionStore.markLatency(vapiCallId, 'llmEnd');
      }
      return;
    }

    const plan = this.plan(request, lang);

    if (plan.mode === 'local') {
      callSessionStore.recordDeflection(vapiCallId);
      logger.debug(`[VoiceLLM] deflected (${plan.decision.kind}) for ${clientId} — no model call`);
      // A deflected turn still closes the LLM stage: it is a real turn that
      // took sub-millisecond instead of a round-trip, and omitting it would
      // flatter the median rather than reflect it.
      callSessionStore.markLatency(vapiCallId, 'llmFirstDelta');
      // An empty reply is the correct answer to a backchannel: the caller said
      // "mhm", a human receptionist says nothing and keeps listening.
      emitLocal(stream, plan.reply, plan.model);
      callSessionStore.markLatency(vapiCallId, 'llmEnd');
      return;
    }

    if (plan.mode === 'transfer') {
      /* Le tour est bien un tour: il a coûté un aller-retour de moins, mais il
         se mesure comme les autres, sinon la médiane décrit une conversation
         qui n'a pas eu lieu. */
      callSessionStore.markLatency(vapiCallId, 'llmFirstDelta');
      logger.info(`[VoiceLLM] transfert demandé explicitement par l'appelant (${clientId}) — outil ${plan.tool}`);
      emitToolCall(stream, plan.tool, plan.model);
      callSessionStore.markLatency(vapiCallId, 'llmEnd');
      /* Un outil, pas une phrase: ce tour n'aura pas de son propre. */
      callSessionStore.markLatency(vapiCallId, 'toolTurn');
      return;
    }

    try {
      // Order matters: mood is appended first so it lands after the stable
      // prefix, then the caching hint is attached to the finished request.
      /* La troncature passe en PREMIER, sur la requête brute: elle réécrit un
         message de l'historique, alors que les trois autres n'ajoutent qu'en
         queue. Faite après, elle irait chercher son message d'assistant au
         milieu de blocs qu'on vient d'empiler. */
      /* La date vient AVANT l'humeur et la reprise: la consigne de reprise
         (« ouvre par cette phrase ») doit rester la dernière chose lue. */
      const prepared = this.withCaching(
        this.withRecovery(
          this.withMood(
            this.withClock(
              this.withHistory(this.withHeardOnly(request, vapiCallId, lang), await this.historyBlock(clientId, vapiCallId, callerNumber, lang)),
              lang,
              timezone,
            ),
            vapiCallId,
            lang,
          ),
          vapiCallId,
          lang,
        ),
        vapiCallId,
      );
      await this.proxy(prepared, plan.model, stream, vapiCallId, clientId, lang);
      callSessionStore.markLatency(vapiCallId, 'llmEnd');
      /* Le tour RÉUSSI compte autant que le raté: sans dénominateur il n'y a
         pas de taux, seulement un compteur qui monte pour toujours (TST-8). */
      fallbackWatchService.record(false);
      logger.debug(`[VoiceLLM] ${plan.model} turn for ${clientId} in ${Date.now() - started}ms`);
    } catch (error) {
      const reason = (error as Error).message;
      logger.error(`[VoiceLLM] proxy failed for ${clientId}: ${reason}`);
      /* La phrase de repli est bien choisie: elle ne nomme aucune panne. C'est
         aussi ce qui la rend dangereuse — une flotte dont le modèle est mort
         tient une conversation entière de « pouvez-vous répéter ? » sans
         qu'aucun voyant ne s'allume. Le compteur est ce voyant. */
      fallbackWatchService.record(true, reason);
      callSessionStore.recordLlmFailure(vapiCallId, reason);
      emitLocal(stream, this.fallbackLine(lang), plan.model);
      callSessionStore.markLatency(vapiCallId, 'llmEnd');
    }
  }

  /**
   * Prepare the request for prompt caching (chantier 7).
   *
   * The system prompt is ~1,500 tokens and is replayed on every turn: a
   * twenty-turn call spends ~30,000 input tokens before the conversation
   * itself. OpenAI caches a request's stable *prefix*, so the only thing that
   * matters is that the leading messages are byte-identical from one turn to
   * the next.
   *
   * Two consequences shape the code around this:
   *  - the mood block is appended at the END (see `withMood`), never merged
   *    into the system prompt, because mutating the prefix mid-call would
   *    invalidate the cache on the exact turns it matters most;
   *  - `prompt_cache_key` is pinned to the call so concurrent calls for
   *    different clients do not fight over the same cache slot.
   *
   * The cache is a hint, not a contract: a miss simply costs what it costs
   * today. That is why nothing downstream depends on it having worked.
   */
  private withCaching(request: ChatCompletionRequest, vapiCallId: string | null): ChatCompletionRequest {
    if (cacheablePrefixChars(request) < MIN_CACHEABLE_PREFIX_CHARS) return request;
    return { ...request, prompt_cache_key: vapiCallId ?? undefined };
  }

  /**
   * Append the mood register as a trailing system message.
   *
   * Trailing, not merged into the opening system prompt, for two reasons: the
   * prompt is fixed at call-start and mood is discovered later, and keeping the
   * long prefix byte-identical across turns is what lets it be cached.
   */
  private withMood(request: ChatCompletionRequest, vapiCallId: string | null, lang: VoiceLanguage): ChatCompletionRequest {
    const mood = callSessionStore.get(vapiCallId)?.mood ?? 'neutral';
    const block = moodPromptBlock(mood, lang);
    if (!block) return request;
    return { ...request, messages: [...request.messages, { role: 'system', content: block }] };
  }

  /**
   * La DATE, en message système de queue, à chaque tour.
   *
   * L'assistant enregistré porte un gabarit que Vapi remplit, mais ce chemin
   * n'a pas à dépendre de ce que Vapi en fait: ici, c'est CE backend qui
   * parle au modèle, et la date qu'il connaît est la vraie. En queue, comme
   * l'humeur, pour que le long préfixe reste identique d'un tour à l'autre.
   * Relevé le 12/09/2026: « lundi 17 juin » proposé un vendredi de septembre.
   */
  /**
   * L'HISTORIQUE de l'appelant, à chaque tour (12/09/2026: « il ne reconnaît
   * pas les clients »). Le prompt de l'assistant enregistré est figé à la
   * synchronisation, donc il naît avec un historique vide; c'est ici, sur le
   * chemin custom-LLM, que l'appelant est reconnu. Lu en cache par
   * `getCallerHistory`, donc une lecture par appel, pas par tour. Le numéro
   * vient de la requête de Vapi quand la session en mémoire a disparu.
   */
  private async historyBlock(
    clientId: string,
    vapiCallId: string | null,
    callerNumber: string | null,
    lang: VoiceLanguage,
  ): Promise<string | null> {
    const number = callerNumber ?? callSessionStore.get(vapiCallId)?.callerNumber ?? null;
    if (!number) return null;
    try {
      const history = await realtimeContextService.getCallerHistory(clientId, number);
      return callerHistoryBlock(lang, history);
    } catch (error) {
      logger.warn(`[LLM] historique appelant illisible (${clientId}): ${(error as Error).message}`);
      return null;
    }
  }

  private withHistory(request: ChatCompletionRequest, block: string | null): ChatCompletionRequest {
    if (!block) return request;
    return { ...request, messages: [...request.messages, { role: 'system', content: block }] };
  }

  private withClock(request: ChatCompletionRequest, lang: VoiceLanguage, timezone: string): ChatCompletionRequest {
    /* L'assistant ENREGISTRÉ porte la date sous forme de gabarit Vapi
       (`{{"now" | date: …}}`), que Vapi remplit avant d'appeler OpenAI. Depuis
       qu'il passe par ici (13/09), c'est CE bloc de queue qui dit la date;
       si le gabarit arrivait non rendu, le modèle lirait une ligne de code au
       lieu d'un jour. La ligne est donc retirée quand elle est encore brute. */
    const messages = request.messages.map((m, i) =>
      i === 0 && m.role === 'system' && typeof m.content === 'string' && m.content.includes('{{"now"')
        ? { ...m, content: m.content.split('\n').filter(line => !line.includes('{{"now"')).join('\n') }
        : m,
    );
    return { ...request, messages: [...messages, { role: 'system', content: clockBlock(lang, timezone) }] };
  }

  /**
   * Ouvrir par une excuse quand le tour précédent a été coupé net (TUR-8).
   *
   * Sans ça, l'agent reprend au tour suivant comme si sa phrase tronquée
   * n'avait jamais existé, ce qui est précisément ce qui fait qu'une
   * interruption ressemble à une panne plutôt qu'à une conversation.
   *
   * En message système DE QUEUE, comme l'humeur, et pour la même raison: le
   * long préfixe doit rester identique d'un tour à l'autre pour que le cache
   * de préfixe morde. Et la consigne ne remplace pas la réponse, elle
   * l'ouvre — l'appelant vient de parler, il attend un vrai contenu.
   *
   * Ce que ça ne fait PAS: reprendre l'énoncé là où il s'est arrêté après un
   * FAUX déclenchement (du bruit, sans parole ensuite). Vapi n'expose aucun
   * champ de reprise, et sans parole de l'appelant il n'y a pas de tour de
   * modèle où se raccrocher. C'est le relais d'inactivité qui couvre ce cas.
   */
  private withRecovery(
    request: ChatCompletionRequest,
    vapiCallId: string | null,
    lang: VoiceLanguage,
  ): ChatCompletionRequest {
    const line = callSessionStore.takeRecoveryLine(vapiCallId, lang);
    if (!line) return request;
    const block =
      lang === 'fr'
        ? `Tu as été coupé au milieu de ta phrase. Ouvre ta réponse par « ${line} », puis réponds normalement. Ne reprends pas la phrase interrompue.`
        : lang === 'nl'
          ? `Je werd midden in je zin onderbroken. Begin je antwoord met « ${line} » en antwoord dan normaal. Herhaal de onderbroken zin niet.`
          : `You were cut off mid-sentence. Open your reply with "${line}", then answer normally. Do not repeat the interrupted sentence.`;
    return { ...request, messages: [...request.messages, { role: 'system', content: block }] };
  }

  /**
   * Ramener le dernier énoncé de l'agent à ce que l'appelant a entendu (TUR-9).
   *
   * L'historique arrive de Vapi avec le texte GÉNÉRÉ. Quand le tour précédent
   * a été coupé net, la synthèse s'est arrêtée là où l'appelant a parlé, et le
   * reste n'a jamais été joué. Le laisser dans l'historique fait bâtir toute
   * la suite de l'appel sur des phrases que personne n'a entendues.
   *
   * Deux garde-fous, parce que l'estimation de débit peut se tromper et que
   * Vapi pourrait un jour tronquer de son côté:
   *  - rien n'est touché si l'énoncé estimé entendu couvre déjà l'essentiel du
   *    message (voir `MIN_TRUNCATION_RATIO`), donc une histoire déjà correcte
   *    reste intacte;
   *  - la mesure est consommée, donc la coupe s'applique une fois.
   *
   * Le chemin CLASSIQUE (modèle tenu par Vapi) ne passe pas ici et garde son
   * historique tel quel: on ne le possède pas.
   */
  private withHeardOnly(
    request: ChatCompletionRequest,
    vapiCallId: string | null,
    lang: VoiceLanguage,
  ): ChatCompletionRequest {
    const elapsed = callSessionStore.takeInterruptedSpeechMs(vapiCallId);
    if (elapsed === null) return request;

    const messages = request.messages || [];
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role !== 'assistant' || typeof m.content !== 'string' || !m.content.trim()) continue;
      const heard = spokenPrefix(m.content, elapsed, lang);
      if (!heard.truncated) return request;
      logger.debug(`[VoiceLLM] historique tronqué à ${heard.text.length}/${m.content.length} caractères (coupé à ${elapsed} ms)`);
      const next = [...messages];
      next[i] = { ...m, content: heard.text };
      return { ...request, messages: next };
    }
    return request;
  }

  /**
   * Relay OpenAI's stream through untouched. Deltas are forwarded byte-for-byte
   * so the first token reaches the synthesiser as fast as it would have without
   * this hop.
   */
  /**
   * EXÉCUTER L'OUTIL ICI, ET CONTINUER LA PHRASE (25/09/2026).
   *
   * Sur custom-LLM, le modèle qui demande l'outil c'est nous, et celui qui
   * l'exécute aussi. Vapi ne fait que porter l'aller-retour entre nos deux
   * moitiés, et il le facture cher: 2014 ms par outil comptés en plus de notre
   * exécution, dont 1273 ms entre notre émission et l'arrivée de la requête
   * chez nous, pour 0 ms d'overhead de notre côté (relevé du 24/09). Ce chemin
   * supprime l'aller-retour par construction, pas par réglage.
   *
   * TROIS CHOSES QU'IL NE FAUT PAS DÉFAIRE.
   *
   * 1. LA PHRASE D'ATTENTE PART EN PREMIER. C'est Vapi qui la disait, au vu de
   *    l'appel d'outil qu'il ne voit plus passer. Sans elle, l'appelant entend
   *    un blanc de deux à quatre secondes — le mode d'échec le plus cher d'un
   *    appel, et on l'aurait fabriqué en optimisant la latence. Elle sort de
   *    la MÊME table qu'avant, donc elle décrit ce qui est en cours et jamais
   *    son issue (6sexquadragesies).
   * 2. PAS DE `toolTurn`. Ce marqueur efface les bornes de synthèse du tour
   *    parce que, chez Vapi, le son vient du tour SUIVANT. Ici il vient de
   *    CELUI-CI: la phrase d'attente puis la réponse sortent du même flux.
   *    Le poser rendrait le TTFA non mesurable sur les tours d'outil.
   * 3. PAS DE RÉCURSION. Le second tour repasse `mayInline` à faux, donc un
   *    deuxième appel d'outil repart chez Vapi comme avant. Enchaîner ferait
   *    tenir la ligne pendant N tours de modèle sans qu'aucun son ne parte.
   */
  private async runToolsInline(
    clientId: string,
    request: ChatCompletionRequest,
    model: string,
    stream: StreamHandle,
    vapiCallId: string | null,
    lang: VoiceLanguage,
    calls: PendingToolCall[],
  ): Promise<void> {
    const id = `chatcmpl-inline-${Date.now()}`;
    const filler = fillerFor(calls[0].name, lang, 'start')[0];
    if (filler) stream.write(sseChunk(id, model, { role: 'assistant', content: `${filler} ` }, null));

    /* LA PHRASE RETARDÉE, et elle ne sert pas qu'à meubler. Vapi l'émettait
       après `VOICE_FILLER_DELAY_MS` quand un outil trainait; il ne voit plus
       passer d'outil, donc elle disparaissait avec lui. Or entre notre phrase
       d'attente et le premier jeton du second tour, il peut s'écouler HUIT
       secondes sur un `checkAvailability` lent — huit secondes pendant
       lesquelles aucun octet ne part sur un flux que Vapi tient ouvert. Elle
       remplit les deux rôles: l'appelant entend qu'on est toujours là, et le
       flux ne reste pas muet assez longtemps pour qu'on se demande s'il a été
       coupé. */
    const delayed = fillerFor(calls[0].name, lang, 'delayed')[0];
    const keepAlive = delayed
      ? setTimeout(() => {
          try {
            stream.write(sseChunk(id, model, { content: `${delayed} ` }, null));
          } catch {
            /* le flux a été fermé entre-temps: il n'y a rien à rattraper */
          }
        }, env.VOICE_FILLER_DELAY_MS)
      : null;

    let results;
    try {
      results = await Promise.all(
      calls.map(call =>
        toolRuntimeService.execute(clientId, vapiCallId, {
          toolCallId: call.id || `inline_${call.name}`,
          name: call.name,
          args: toolArgs(call.args),
        }),
      ),
      );
    } finally {
      if (keepAlive) clearTimeout(keepAlive);
    }
    callSessionStore.recordInlineTools(vapiCallId, calls.map(c => c.name));
    logger.info(`[VoiceLLM] outil(s) en ligne pour ${clientId}: ${calls.map(c => c.name).join(', ')}`);

    const followUp: ChatCompletionRequest = {
      ...request,
      messages: [
        ...request.messages,
        {
          role: 'assistant',
          content: null,
          tool_calls: calls.map(call => ({
            id: call.id || `inline_${call.name}`,
            type: 'function',
            function: { name: call.name, arguments: call.args || '{}' },
          })),
        },
        ...results.map(r => ({ role: 'tool' as const, tool_call_id: r.toolCallId, content: r.result })),
      ],
    };

    await this.proxy(followUp, model, stream, vapiCallId, clientId, lang, false);
  }

  private async proxy(
    request: ChatCompletionRequest,
    model: string,
    stream: StreamHandle,
    vapiCallId: string | null,
    clientId: string,
    lang: VoiceLanguage,
    mayInline: boolean = env.VOICE_INLINE_TOOLS,
  ): Promise<void> {
    const controller = new AbortController();
    /* Le plafond sur le PREMIER token, relu à chaque tour et non figé au
       chargement du module: il se règle sans déploiement, et c'est le seul
       garde-fou contre le mode d'échec le plus dommageable d'un appel — le
       silence. Trois secondes sans réponse s'entendent comme une ligne coupée,
       donc le défaut est en dessous. */
    const firstTokenTimer = setTimeout(() => controller.abort(), env.VOICE_FIRST_TOKEN_TIMEOUT_MS);

    let response: Response;
    /* La borne entre NOTRE temps et celui d'OpenAI: tout ce qui précède
       (profil, historique, blocs) se règle ici, tout ce qui suit là-bas. */
    callSessionStore.markLatency(vapiCallId, 'llmRequestSent');
    try {
      response = await fetch(OPENAI_URL, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        // `include_usage` makes OpenAI emit a final chunk carrying token counts
        // including `cached_tokens` — the only way to verify the cache is
        // actually engaging rather than assume it from the config.
        body: chatBody({
          ...toOpenAiBody(request),
          model,
          stream: true,
          stream_options: { include_usage: true },
        }),
      });
    } catch (error) {
      clearTimeout(firstTokenTimer);
      throw error;
    }

    if (!response.ok || !response.body) {
      clearTimeout(firstTokenTimer);
      /* Le corps ENTIER: c'est lui qui nomme l'argument refusé ou le quota
         épuisé. Sans lui, « OpenAI responded 400 » est une devinette
         (6quinvicies: couper la réponse d'une API fabrique une déduction). */
      const why = response.ok ? 'sans corps' : (await response.text().catch(() => '')).replace(/\s+/g, ' ');
      throw new Error(`OpenAI responded ${response.status}: ${why}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let sawFirstChunk = false;
    let served: string | null = null;
    /* L'appel d'outil en cours d'assemblage, et les tranches RETENUES.
       On ne retient que si l'exécution en ligne est permise ET qu'aucun texte
       n'est encore parti: avec le drapeau éteint, chaque octet part quand il
       arrive, exactement comme avant. C'est la garantie que ce chemin ne
       change RIEN tant qu'on ne l'allume pas. */
    const pending = new Map<number, PendingToolCall>();
    const held: string[] = [];
    let holding = false;
    let wroteAnything = false;

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!sawFirstChunk) {
          // First bytes arrived: the turn is alive, the deadline no longer
          // applies to the rest of the completion. This is also the moment the
          // LLM stage closes — everything after is generation, not waiting.
          clearTimeout(firstTokenTimer);
          callSessionStore.markLatency(vapiCallId, 'llmFirstDelta');
          sawFirstChunk = true;
        }
        const text = decoder.decode(value, { stream: true });
        if (!served) {
          served = parseModelChunk(text);
          if (served) {
            callSessionStore.recordModel(vapiCallId, served);
            /* Demandé ET servi, sur la même ligne: c'est la seule trace qui
               tranche « gpt-4.1-mini est-il vraiment utilisé ? » (13/09). Le
               niveau info, parce que les journaux Render ne montrent pas le
               debug, et c'est là que la question se pose. */
            logger.info(`[VoiceLLM] modèle demandé ${model}, servi ${served}`);
          }
        }
        const usage = parseUsageChunk(text);
        if (usage) callSessionStore.recordTokens(vapiCallId, usage);

        /* L'accumulateur tourne TOUJOURS, même sans exécution en ligne: c'est
           lui qui date l'émission, et la date sert au diagnostic quel que soit
           le chemin. */
        const carries = collectToolCallDeltas(text, pending);
        /* `mayInline` porte DEUX choses, et la seconde ne se voit pas d'ici:
           le drapeau de production, et le garde anti-récursion (le second tour
           le reçoit à faux). Le retirer de cette condition ne rend pas
           seulement le chemin actif par défaut — il fait boucler l'exécution
           en ligne sur elle-même, ligne tenue et aucun son qui part. Les deux
           formes fautives ont été réintroduites: elles ne font pas échouer un
           test, elles TUENT le worker. */
        if (carries && !wroteAnything && mayInline) holding = true;
        if (holding) {
          held.push(text);
        } else {
          stream.write(text);
          wroteAnything = true;
          /* APRÈS l'écriture, jamais avant: on date le moment où la tranche
             part vers Vapi, pas celui où on a fini de la lire chez OpenAI. */
          if (carries) callSessionStore.markToolEmitted(vapiCallId);
        }
      }
    } finally {
      clearTimeout(firstTokenTimer);
      reader.releaseLock?.();
    }

    if (!sawFirstChunk) throw new Error('OpenAI stream closed without a token');

    /* LA SECONDE BORNE: le flux d'OpenAI est fini, donc les arguments aussi.
       L'écart avec la première dit ce qu'OpenAI a mis à les ÉCRIRE, et c'est
       ce qui manquait pour savoir si les 1273 ms mesurés le 24/09 sont la
       réaction de Vapi ou notre propre modèle en train de finir sa phrase. */
    if (pending.size > 0) callSessionStore.markToolStreamDone(vapiCallId);

    if (holding) {
      const calls = [...pending.values()].filter(c => c.name);
      if (calls.length > 0 && calls.every(c => isKnownTool(c.name))) {
        try {
          await this.runToolsInline(clientId, request, model, stream, vapiCallId, lang, calls);
          return;
        } catch (error) {
          /* LE CHEMIN NEUF NE DOIT JAMAIS EMPORTER LE TOUR (26/09/2026).
             Premier essai en production: l'appelant a entendu « Pardon, je
             vous écoute » à répétition, c'est-à-dire la phrase de REPLI — le
             tour levait. Le chemin prouvé était pourtant juste à côté,
             inutilisé: les tranches retenues n'attendaient que d'être
             rendues à Vapi.
             C'est la faute de conception, indépendamment de la cause: une
             optimisation qui échoue doit redevenir ce qu'elle optimisait,
             jamais un silence ni une phrase d'excuse. Le pire cas redevient
             « comme avant », et l'erreur est NOMMÉE dans le journal plutôt
             que devinée. */
          logger.error(
            `[VoiceLLM] exécution en ligne tombée pour ${clientId}, on rend la main à Vapi: ${(error as Error).message}`,
          );
          for (const chunk of held) stream.write(chunk);
          callSessionStore.markToolEmitted(vapiCallId);
          stream.end();
          return;
        }
      }
      /* Un outil qui n'est pas des nôtres (`transferCall`, `endCall` agissent
         sur l'APPEL, pas sur des données) ou aucun nom lisible: on rend la
         main à Vapi, exactement comme avant. */
      for (const chunk of held) stream.write(chunk);
      callSessionStore.markToolEmitted(vapiCallId);
    }
    stream.end();
  }

  /**
   * Dite quand le modèle n'a pas répondu. Ne nomme aucune panne — ET N'ACCUSE
   * PLUS L'APPELANT (21/09/2026).
   *
   * Elle disait « Pardon, je vous ai mal entendu. Vous pouvez répéter ? », ce
   * qui affirme une CAUSE: que l'appelant a parlé, et mal. Appel réel, et
   * l'appelant a corrigé lui-même: « Non, je n'ai rien dit. » La vraie cause
   * était notre délai — `VOICE_FIRST_TOKEN_TIMEOUT_MS` a coupé pendant
   * qu'OpenAI réfléchissait (p95 mesuré à 2940 ms sur cet appel).
   *
   * C'est la leçon des phrases d'attente, d'un cran plus haut: une phrase de
   * démarrage ne doit pas annoncer une ISSUE (6sexquadragesies), et une phrase
   * de repli ne doit pas annoncer une CAUSE qu'elle ne connaît pas. Ici le
   * mensonge coûte plus cher qu'un blanc: il fait douter l'appelant de sa
   * propre diction, et il le fait répéter quelque chose qu'il n'a pas dit.
   *
   * La nouvelle forme rend la parole sans rien affirmer, ce qui est vrai dans
   * les DEUX cas — l'appelant a parlé et nous l'avons perdu, ou il n'a rien dit
   * et nous avons été lents. Ne pas la raccourcir jusqu'au silence: l'appelant
   * attend, et un blanc se lit comme une ligne coupée.
   */
  private fallbackLine(lang: VoiceLanguage): string {
    // Le néerlandais aussi: sans lui, un appelant flamand s'entend répondre en
    // anglais au moment précis où quelque chose vient de mal se passer.
    if (lang === 'fr') return 'Pardon, je vous écoute.';
    if (lang === 'nl') return 'Sorry, ik luister.';
    return 'Sorry, go ahead.';
  }
}

export const llmStreamService = new LlmStreamService();
export type { IntentDecision };
