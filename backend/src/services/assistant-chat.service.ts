// Conversational assistant for the client dashboard: the client can chat (text
// or voice via the browser) with their receptionist's "manager" to get info,
// configure the agent, and complete onboarding. Backed by OpenAI function
// calling — the model can read and update the client's config through the same
// validated writer the settings form uses (client-config.service).

import { chatBody } from './ai/openai-chat';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { env } from '../config/env';
import { listCharacters, resolveCharacter } from '../config/voice-characters';
import { applyConfigPatch, buildVapiConfigPatch, type VapiConfigPatch } from './client-config.service';
import { clientLocale, type ClientLocale } from '../utils/client-locale';

/** Le nom de la langue tel qu'on le dit au modèle. */
const LANGUAGE_NAME: Record<ClientLocale, string> = { fr: 'French', en: 'English', nl: 'Dutch' };

/**
 * La règle anti-mélange, posée EN TÊTE de chaque prompt.
 *
 * « Great! If you need any changes... Bonne journée! » dans une seule phrase,
 * relevé le 11/09/2026. Une consigne de langue enfouie au milieu d'un prompt se
 * fait recouvrir par l'exemple le plus proche, et le modèle reflète alors la
 * langue de son interlocuteur au lieu de celle du client. Elle passe donc
 * devant, et elle interdit le mélange explicitement: répondre « dans la bonne
 * langue » n'exclut pas, pour un modèle, d'y glisser une formule d'une autre.
 */
function languageRule(lang: string): string {
  return `Write EVERY reply entirely in ${lang}. Never mix languages inside a reply, `
    + `not even for a greeting or a closing formula. If the owner writes to you in `
    + `another language, keep answering in ${lang}.`;
}


export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type ChatMode = 'config' | 'onboarding' | 'receptionist';

export interface ChatResult {
  reply: string;
  configChanged: boolean;
  config: Record<string, any>;
  /** Onboarding mode only: the assistant considers first-time setup finished. */
  completed: boolean;
}

const MAX_TOOL_ROUNDS = 4;

/**
 * Ce que l'assistant vient de FAIRE, dit à part de ce qu'il RÉPOND.
 *
 * Le chat racontait ses actions dans sa propre phrase, ou ne les racontait pas:
 * « c'est noté » ne dit pas ce qui a été noté, et un enregistrement silencieux
 * ne se distingue pas d'un enregistrement raté. Le gérant relisait donc ses
 * réglages pour vérifier, ce qui annule l'intérêt de parler à un assistant.
 *
 * Machine-lisible, jamais rédigé ici: le libellé appartient à l'écran, qui
 * connaît la langue de la page. Une phrase française fabriquée côté serveur
 * s'afficherait telle quelle à un client anglophone.
 */
export interface ChatActivity {
  /** Le nom de l'outil, tel que le modèle l'a appelé. */
  tool: string;
  /** Les champs réellement écrits, pour `update_config`. */
  fields?: string[];
  /** Le nombre d'éléments, pour les outils qui lisent une liste. */
  count?: number;
  /** Faux quand l'outil a refusé: l'écran doit pouvoir le dire. */
  ok?: boolean;
}

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_config',
      description: 'Read the current receptionist configuration (hours, services/items, FAQ, personality, character).',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_config',
      description: 'Update one or more receptionist settings. Only include fields you want to change.',
      parameters: {
        type: 'object',
        properties: {
          faq: { type: 'string', description: 'Free-text FAQ / knowledge the receptionist should know.' },
          personalityNotes: { type: 'string', description: 'Free-text tone/behavior refinement.' },
          personalityPreset: {
            type: 'string',
            enum: ['warm', 'professional', 'casual', 'energetic', 'luxury', 'caring'],
            description: 'Personality tone preset.',
          },
          characterId: {
            type: 'string',
            description: 'Receptionist character id (voice + persona). Use list_characters to see valid ids.',
          },
          hours: {
            type: 'object',
            description: 'Weekly opening hours object, e.g. { "monday": { "open": true, "from": "09:00", "to": "18:00" } }.',
          },
          transferNumber: {
            type: 'string',
            description: 'Phone number, in international format, that calls are transferred to when a caller needs a human.',
          },
          items: {
            type: 'array',
            description: 'Services / menu / price list.',
            items: {
              type: 'object',
              properties: {
                category: { type: 'string' },
                name: { type: 'string' },
                price: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_characters',
      description: 'List the available receptionist characters (id, name, language, personality) the client can pick.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_knowledge_gaps',
      description:
        'List the questions real callers asked that the receptionist could not answer, most-asked first. Use this when the owner asks what the agent is missing, and at the start of a config conversation when you have nothing else pressing.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'answer_knowledge_gap',
      description:
        "Save the owner's answer to one of those questions. It becomes a knowledge-base entry the receptionist serves on the next call, and the question stops being asked. Call it as soon as the owner has given a usable answer, never with an answer you invented.",
      parameters: {
        type: 'object',
        properties: {
          gapId: { type: 'string', description: 'The id from list_knowledge_gaps.' },
          answer: { type: 'string', description: "The owner's answer, in their own words, as the receptionist should say it." },
        },
        required: ['gapId', 'answer'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'complete_onboarding',
      description:
        'Call this ONLY in onboarding mode, once the essentials are covered (character/voice, opening hours, services, and either a transfer number or an explicit refusal). It opens the dashboard for the owner. Never call it to skip ahead.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
];

/**
 * Yields the payload of each `data:` line of an SSE body.
 *
 * Le point délicat n'est pas le format, c'est le DÉCOUPAGE: un chunk réseau ne
 * s'aligne sur rien, il coupe volontiers un événement en deux et en apporte
 * trois à la fois. On garde donc le reliquat entre deux chunks et on ne traite
 * que ce qui est terminé par un saut de ligne. Découper naïvement chunk par
 * chunk produit du JSON tronqué, une exception par-ci par-là, et des mots
 * manquants dans la réponse.
 */
export async function* readSseEvents(body: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
  const rest = buffer.trim();
  if (rest.startsWith('data:')) yield rest.slice(5).trim();
}

export class AssistantChatService {
  /**
   * Non-streaming call, kept for every caller that wants one object back.
   *
   * It DELEGATES to the streaming path with a no-op sink rather than keeping a
   * second copy of the tool loop: two loops would have drifted apart the first
   * time a tool was added on one side only.
   */
  async chat(clientId: string, messages: ChatMessage[], mode: ChatMode = 'config'): Promise<ChatResult> {
    return this.chatStream(clientId, messages, mode, () => { /* discarded */ });
  }

  /**
   * Same conversation, delivered token by token.
   *
   * The typed assistant used to wait for the whole answer before showing
   * anything: several seconds of spinner on a reply that starts arriving after
   * a few hundred milliseconds. `onDelta` is called with each fragment as it
   * comes, so the page can write it as it is spoken.
   */
  async chatStream(
    clientId: string,
    messages: ChatMessage[],
    mode: ChatMode = 'config',
    onDelta: (text: string) => void = () => { /* noop */ },
    onActivity: (activity: ChatActivity) => void = () => { /* noop */ },
  ): Promise<ChatResult> {
    /* Le texte part AUSSI sur le flux, pas seulement dans la valeur de retour.
       Le flux est le seul canal que l'écran lit: une phrase rendue ici sans
       être émise arrivait au navigateur comme zéro fragment, et l'écran
       affichait « je n'ai pas compris » — une clé manquante maquillée en faute
       du gérant. */
    if (!env.OPENAI_API_KEY) {
      const indisponible = "L'assistant conversationnel n'est pas encore configuré (clé OpenAI manquante).";
      onDelta(indisponible);
      return { reply: indisponible, configChanged: false, config: {}, completed: false };
    }

    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: {
        businessName: true, businessType: true, agentLanguage: true, country: true,
        transferNumber: true, vapiConfig: true, vapiPhoneNumber: true,
      },
    });
    if (!client) throw new Error('Client not found');

    let config = (client.vapiConfig as any) || {};
    let configChanged = false;
    let completed = false;

    /* UNE seule règle de langue, partagée avec les e-mails et l'agent vocal.
       Celle qui vivait ici mettait le PAYS au-dessus du réglage, donc un
       commerce bruxellois qui avait choisi le néerlandais était servi en
       français. Et elle était binaire, donc le néerlandais n'existait pas du
       tout sur cet écran. */
    const locale = clientLocale(client);

    const convo: any[] = [
      { role: 'system', content: this.systemPrompt(client, locale, mode) },
      ...messages.slice(-16).map(m => ({ role: m.role, content: m.content })),
    ];

    /* Ce qui est VRAIMENT parti sur le fil. L'écran ne juge pas la réponse sur
       la valeur de retour, qu'il ne voit jamais, mais sur les fragments reçus:
       tout texte décidé ici et non émis est un texte perdu. */
    let emitted = false;
    const emit = (text: string) => { if (text) { emitted = true; onDelta(text); } };

    let reply = '';
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const msg = await this.streamOpenAI(convo, mode, emit);
      /* `null` veut dire que le fournisseur a refusé ou n'a pas répondu: clé
         invalide, quota épuisé, panne. Si rien n'a encore été dit, c'est une
         PANNE et elle doit se voir — l'erreur voyage dans le flux et l'écran
         l'annonce comme telle. Si une phrase est déjà partie, on la garde et on
         s'arrête là plutôt que de contredire ce que le gérant vient de lire. */
      if (!msg) {
        if (!emitted) throw new Error('assistant_unavailable');
        break;
      }
      convo.push(msg);

      const toolCalls = msg.tool_calls || [];
      /* Le texte de CHAQUE tour compte, pas seulement celui du dernier.
         L'ancienne boucle ne retenait que le tour sans appel d'outil: une
         phrase dite avant un `update_config` était perdue de la réponse
         rendue. Maintenant qu'elle est déjà partie sur le fil, la jeter
         laisserait le rendu et le flux en désaccord. */
      if (msg.content) reply += (reply ? '\n' : '') + msg.content;
      if (!toolCalls.length) break;

      for (const call of toolCalls) {
        // Only onboarding mode may declare itself finished, so a chat in config
        // mode can never talk its way past the sign-up gate.
        if (call.function?.name === 'complete_onboarding') {
          if (mode === 'onboarding') completed = true;
          convo.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify({ ok: completed }) });
          onActivity({ tool: 'complete_onboarding', ok: completed });
          continue;
        }
        const { output, changed } = await this.runTool(clientId, call, () => config, (c) => { config = c; });
        if (changed) configChanged = true;
        convo.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(output) });
        /* Émis APRÈS l'exécution, jamais avant: une action annoncée puis
           refusée est pire que pas d'annonce du tout. */
        onActivity(summariseTool(call.function?.name, output));
      }
    }

    /* Un tour qui n'a produit que des appels d'outils ne dit rien: l'action a
       bien eu lieu, la phrase manque. Le repli la fournit — et il part sur le
       flux, sinon l'écran compte zéro fragment et conclut, à tort, qu'il n'a
       pas compris. */
    const fallback = { fr: "D'accord.", en: 'Okay.', nl: 'Goed.' }[locale];
    const finalReply = reply || fallback;
    if (!emitted) emit(finalReply);
    return { reply: finalReply, configChanged, config, completed };
  }

  private async runTool(
    clientId: string,
    call: any,
    getConfig: () => Record<string, any>,
    setConfig: (c: Record<string, any>) => void,
  ): Promise<{ output: any; changed: boolean }> {
    const name = call.function?.name;
    let args: any = {};
    try { args = JSON.parse(call.function?.arguments || '{}'); } catch { /* ignore */ }

    if (name === 'get_config') {
      const c = getConfig();
      return {
        output: {
          characterId: c.characterId ?? null,
          personalityPreset: c.personalityPreset ?? null,
          personalityNotes: c.personalityNotes ?? null,
          faq: c.faq ?? null,
          hours: c.hours ?? null,
          items: c.items ?? [],
        },
        changed: false,
      };
    }
    if (name === 'list_characters') {
      return {
        output: listCharacters().map(ch => ({
          id: ch.id, name: ch.name, accent: ch.accent,
          gender: ch.gender, personality: ch.personaKey, tagline: ch.taglineFr,
        })),
        changed: false,
      };
    }
    if (name === 'list_knowledge_gaps') {
      const { knowledgeGapService } = await import('./voice/knowledge-gap.service');
      const gaps = await knowledgeGapService.open(clientId, 10);
      return {
        output: gaps.map(g => ({ id: g.id, question: g.question, timesAsked: g.askedCount })),
        changed: false,
      };
    }
    if (name === 'answer_knowledge_gap') {
      const { knowledgeGapService } = await import('./voice/knowledge-gap.service');
      /* Le `clientId` vient du jeton et l'identifiant de la question du modèle.
         Le service refuse une question qui n'appartient pas à ce client: un
         identifiant halluciné ne peut donc pas écrire chez quelqu'un d'autre,
         il ne trouve rien. */
      const result = await knowledgeGapService.answer({
        clientId,
        gapId: String(args.gapId ?? ''),
        answer: String(args.answer ?? ''),
      });
      return {
        output: result.ok ? { ok: true } : { ok: false, reason: result.reason },
        /* `changed: false` volontairement: rien de `vapiConfig` n'a bougé, et
           le déclarer changé ferait réécrire l'assistant pour une entrée que la
           recherche sert déjà. */
        changed: false,
      };
    }
    if (name === 'update_config') {
      const patch: VapiConfigPatch = {
        faq: args.faq,
        personalityNotes: args.personalityNotes,
        personalityPreset: args.personalityPreset,
        characterId: args.characterId,
        hours: args.hours,
        items: args.items,
      };
      // Validate what actually changed before persisting (drops invalid values).
      const validated = buildVapiConfigPatch(getConfig(), patch);
      const next = await applyConfigPatch(clientId, patch);
      setConfig(next);

      // The transfer number is a Client column, not part of the vapiConfig blob,
      // so it needs its own write. Kept loose on purpose: onboarding callers
      // type numbers in every format, and a rejected number would stall the
      // conversation. E.164 normalisation happens when the call is placed.
      const applied = this.diffKeys(validated, patch);
      if (typeof args.transferNumber === 'string' && args.transferNumber.trim()) {
        await prisma.client.update({
          where: { id: clientId },
          data: { transferNumber: args.transferNumber.trim().slice(0, 32) },
        });
        applied.push('transferNumber');
      }
      return { output: { ok: true, applied }, changed: true };
    }
    return { output: { error: `unknown tool ${name}` }, changed: false };
  }

  private diffKeys(_validated: Record<string, any>, patch: VapiConfigPatch): string[] {
    return Object.keys(patch).filter(k => (patch as any)[k] !== undefined);
  }

  private systemPrompt(client: any, locale: ClientLocale, mode: ChatMode): string {
    const lang = LANGUAGE_NAME[locale];
    const cfg = (client.vapiConfig as any) || {};

    // Receptionist mode: roleplay the client's actual AI receptionist so the
    // owner can test how it answers callers. No config changes here.
    if (mode === 'receptionist') {
      const character = resolveCharacter({
        characterId: cfg.characterId,
        isFrench: locale === 'fr',
        country: client.country,
        customVoice: cfg.customVoice,
      });
      const items = Array.isArray(cfg.items) ? cfg.items.slice(0, 40)
        .map((i: any) => `- ${i.name}${i.price ? ` (${i.price})` : ''}`).join('\n') : '';
      return [
        languageRule(lang),
        `You are ${character.name}, the AI phone receptionist for "${client.businessName}" (${client.businessType || 'business'}).`,
        `This is a TEST conversation: the business owner is playing a caller to hear how you answer. Behave exactly as you would on a real call. Spoken and natural, one short turn at a time.`,
        cfg.faq ? `Business knowledge:\n${String(cfg.faq).slice(0, 2000)}` : '',
        items ? `Services / prices:\n${items}` : '',
        cfg.personalityNotes ? `Tone notes: ${String(cfg.personalityNotes).slice(0, 500)}` : '',
        client.transferNumber ? `You can offer to transfer to a human if asked.` : '',
        `Never invent prices or facts you don't have — take a message instead. Do not mention that you are a test or an AI language model.`,
      ].filter(Boolean).join('\n');
    }

    const base = [
      languageRule(lang),
      `You are the setup assistant for Qwillio, an AI phone receptionist for small businesses.`,
      `You are helping the owner of "${client.businessName}" (${client.businessType || 'business'}) configure and understand their AI receptionist. Keep it concise and friendly.`,
      `You can answer questions about how the receptionist works, and change settings on the owner's behalf using the tools.`,
      `When the owner asks to change something (hours, services/prices, FAQ, personality, or which character/voice answers), call update_config. Confirm what you changed in plain language.`,
      `Never invent prices, phone numbers, or business facts — ask the owner. Keep answers short unless asked for detail.`,
      client.vapiPhoneNumber ? `Their AI phone number is ${client.vapiPhoneNumber}.` : `Their AI phone number is not provisioned yet.`,
      client.transferNumber ? `Calls can transfer to ${client.transferNumber}.` : `No human transfer number is set yet.`,
    ];

    if (mode === 'onboarding') {
      base.push(
        `ONBOARDING MODE: proactively guide the owner through first-time setup. Check what's missing — a chosen character/voice, opening hours, services & prices, FAQ, a transfer number — and walk them through it ONE step at a time, asking a single clear question each turn. Apply each answer with update_config as you go, then move to the next missing piece. Celebrate progress briefly.`,
        /* Une liste de dix voix n'est pas une question, c'est un mur: l'owner
           doit lire dix libellés pour répondre à « laquelle ». Trois options
           tiennent dans une phrase et se comparent d'un coup d'œil, et le
           reste existe toujours pour qui demande. */
        `NEVER list more than THREE options in one turn, even when the catalogue holds more. Name three that fit what the owner just said, in one short sentence each, and add that others exist if none suits. The same rule applies to hours, plans and anything else with many possible values.`,
      );
    } else {
      base.push(
        `CONFIG MODE: the owner already knows their setup; just make the changes they ask for and answer questions. Don't run a full onboarding unless asked.`,
      );
    }

    /* L'agent qui vient DEMANDER ce qu'il ne sait pas.
       C'est la moitié qui manquait à la boucle: l'appel recueille la question
       d'un vrai appelant, mais personne ne la posait au gérant. Elle ne se pose
       qu'une fois par conversation et seulement quand rien d'autre n'est en
       cours: un assistant qui ramène ses lacunes à chaque tour se fait fermer,
       et la question suivante ne sera jamais lue. */
    base.push(
      [
        'LEARNING — the questions callers asked and you could not answer:',
        '- Once per conversation, when the owner has nothing else in progress, call list_knowledge_gaps and raise the MOST-ASKED one, in one sentence, saying how many callers asked it.',
        '- Ask it as a question, never as a task list: one gap at a time, and drop the subject if the owner moves on.',
        '- The moment their answer is usable, call answer_knowledge_gap. It becomes an entry the receptionist serves on the next call.',
        '- Never invent the answer, and never save a guess. An invented opening time is a promise the business has to honour.',
        '- If the owner says the question does not concern them, leave it: only they can decide it is noise.',
      ].join('\n'),
    );

    // Completeness rule. Without it the assistant happily saves "breakfast"
    // with no price and no hours, and the receptionist then tells a caller
    // about a service it cannot describe — worse than not having the entry.
    base.push(
      [
        'COMPLETENESS — applies to every change:',
        '- A service or product needs a NAME and a PRICE. If the owner gives only the name ("add that we do breakfast"), ask for the price before saving. Ask for the serving hours too when the thing only exists at certain times.',
        '- One question per turn, never a checklist. Ask for the most important missing field first.',
        '- Do not guess a price, a schedule, a phone number or any business fact. An invented price is a promise the business has to honour.',
        '- Once you have what you need, call update_config immediately, then say in one sentence what you saved.',
        '- If the owner explicitly refuses to give a missing field, save what you have and tell them plainly what the receptionist will not be able to answer.',
        '- Put the change in the right place: a sellable thing goes in items (with its category), an opening/closing time goes in hours, a question callers ask goes in faq, a tone instruction goes in personalityNotes. Never dump everything into faq.',
      ].join('\n'),
    );
    return base.join('\n');
  }

  /**
   * The configuration prompt, exposed for the voice path.
   *
   * Same instructions as the typed assistant so the two agree: an owner who
   * configures by voice and then reopens the chat must not meet a different
   * assistant with different rules.
   */
  voiceConfigPrompt(client: any): string {
    /* La langue ne se passe plus en argument: elle se lit sur le client, comme
       partout ailleurs. Un appelant qui décidait lui-même était un huitième
       endroit où la règle pouvait diverger. */
    return this.systemPrompt(client, clientLocale(client), 'config');
  }

  /**
   * One round, streamed, reassembled into the message object the tool loop
   * already knew how to read.
   *
   * Two things arrive in pieces and have to be put back together differently.
   * The text is simply concatenated, and forwarded as it comes. The tool calls
   * arrive as fragments keyed by `index`: the id and the name land on the first
   * fragment, the JSON arguments in as many pieces as the model felt like. They
   * are accumulated per index, never per position in the array, because the
   * fragments of two calls interleave.
   */
  private async streamOpenAI(
    messages: any[],
    mode: ChatMode,
    onDelta: (text: string) => void,
  ): Promise<any | null> {
    try {
      // Receptionist (test) mode is a pure roleplay — no config tools.
      const useTools = mode !== 'receptionist';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${env.OPENAI_API_KEY}` },
        body: chatBody({
          messages,
          ...(useTools ? { tools: TOOLS, tool_choice: 'auto' } : {}),
          temperature: mode === 'receptionist' ? 0.7 : 0.4,
          max_tokens: 500,
          stream: true,
        }),
      });
      if (!res.ok || !res.body) {
        logger.error(`[AssistantChat] OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}`);
        return null;
      }

      let content = '';
      const calls = new Map<number, { id: string; type: 'function'; function: { name: string; arguments: string } }>();

      for await (const event of readSseEvents(res.body as any)) {
        if (event === '[DONE]') break;
        let payload: any;
        try { payload = JSON.parse(event); } catch { continue; }
        const delta = payload.choices?.[0]?.delta;
        if (!delta) continue;

        if (typeof delta.content === 'string' && delta.content) {
          content += delta.content;
          onDelta(delta.content);
        }
        for (const part of delta.tool_calls || []) {
          const idx = part.index ?? 0;
          const acc = calls.get(idx)
            || { id: '', type: 'function' as const, function: { name: '', arguments: '' } };
          if (part.id) acc.id = part.id;
          if (part.function?.name) acc.function.name = part.function.name;
          if (part.function?.arguments) acc.function.arguments += part.function.arguments;
          calls.set(idx, acc);
        }
      }

      const toolCalls = [...calls.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => c);
      return {
        role: 'assistant',
        content: content || null,
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      };
    } catch (err) {
      logger.error('[AssistantChat] OpenAI call failed:', err);
      return null;
    }
  }
}

/**
 * Ce qu'un outil a fait, réduit à ce qui se montre.
 *
 * Exportée pour être testable seule: c'est la fonction qui décide si le gérant
 * lit « horaires enregistrés » ou « c'est noté », et elle ne devrait pas
 * demander une conversation entière pour être vérifiée.
 *
 * La sortie d'un outil est produite par ce fichier, jamais par le modèle: les
 * champs lus ici existent parce que `runTool` les écrit. Un `output` d'une
 * forme inattendue rend une activité sans détail plutôt qu'une erreur, parce
 * qu'une confirmation est un supplément et ne doit pas casser une réponse.
 */
export function summariseTool(tool: string | undefined, output: unknown): ChatActivity {
  const name = tool || 'unknown';
  const body = (output ?? {}) as Record<string, unknown>;

  if (name === 'update_config') {
    const fields = Array.isArray(body.applied) ? (body.applied as string[]) : [];
    return { tool: name, fields, ok: body.ok !== false };
  }
  if (name === 'answer_knowledge_gap') {
    return { tool: name, ok: body.ok === true };
  }
  if (Array.isArray(output)) {
    // `list_characters` et `list_knowledge_gaps` rendent un tableau nu.
    return { tool: name, count: output.length, ok: true };
  }
  return { tool: name, ok: true };
}

export const assistantChatService = new AssistantChatService();
