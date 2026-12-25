import { chatBody, TEXT_MODEL } from '../ai/openai-chat';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { realtimeContextService, type ClientVoiceProfile, type CallerHistory } from '../voice/realtime-context.service';
import { buildSystemPrompt } from '../voice/system-prompt';
import { businessMemoryService } from '../voice/business-memory.service';
import { persistCapture } from '../voice/lead-capture-store.service';
import { leadAlertService } from '../voice/lead-alert.service';
import { normalizeLeadPhone } from '../lead-identity';
import { isPlaceholderName, nameProblem } from '../../utils/spelled-name';
import { availableSlots, createWrittenBooking, writtenBookingOpen } from './chat-booking.service';

/**
 * Le réceptionniste ÉCRIT: widget du site, SMS, WhatsApp.
 *
 * UNE base de connaissances et UN agenda avec la voix. Le prompt est celui de
 * l'agent vocal (`buildSystemPrompt`: vouvoiement, champs nommés avant la FAQ,
 * horaires, anti-invention), suivi d'un bloc qui dit le canal et les seuls
 * outils qui existent ici. Le bloc passe APRÈS, parce qu'une consigne de
 * session plus tardive tranche sur la plus ancienne quand elles divergent
 * (parler, épeler, raccrocher n'ont pas de sens par écrit).
 */

export type ChatChannel = 'web' | 'sms' | 'whatsapp';
export type ChatLang = 'fr' | 'nl' | 'en';

export interface LlmToolCall { id: string; name: string; arguments: string }
export type LlmContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } };
export interface LlmMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null | LlmContentPart[];
  tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
}
export interface LlmReply { content: string | null; toolCalls: LlmToolCall[] }
export type ChatLlm = (req: { messages: LlmMessage[]; tools: unknown[] }) => Promise<LlmReply>;

export const MAX_VISITOR_CHARS = 1000;
const MAX_HISTORY = 20;
const MAX_TOOL_ROUNDS = 4;
export const SMS_MAX_CHARS = 320;

const EMPTY_CALLER: CallerHistory = {
  previousCalls: 0,
  lastCallAt: null,
  lastSummary: null,
  knownName: null,
  preferences: [],
  knownEmail: null,
  hasUpcomingBooking: false,
  upcomingBookings: [],
} as unknown as CallerHistory;

function tr(lang: ChatLang, fr: string, nl: string, en: string): string {
  return lang === 'fr' ? fr : lang === 'nl' ? nl : en;
}

export function canBook(profile: ClientVoiceProfile): boolean {
  return writtenBookingOpen(profile);
}

export function writtenChannelBlock(lang: ChatLang, channel: ChatChannel, booking: boolean): string {
  const where = channel === 'web'
    ? tr(lang, 'le chat du site internet', 'de chat op de website', 'the website chat')
    : channel === 'sms'
      ? tr(lang, 'des SMS', 'sms-berichten', 'text messages (SMS)')
      : 'WhatsApp';
  const tools = booking ? 'checkAvailability, bookAppointment, captureLead' : 'captureLead';
  const length = channel === 'web'
    ? tr(lang, 'Deux à quatre phrases courtes au plus.', 'Hooguit twee tot vier korte zinnen.', 'Two to four short sentences at most.')
    : tr(lang, `Une seule réponse de ${SMS_MAX_CHARS} caractères au plus.`, `Eén antwoord van hooguit ${SMS_MAX_CHARS} tekens.`, `One reply of ${SMS_MAX_CHARS} characters at most.`);
  return [
    tr(lang, '## CANAL ÉCRIT (prime sur ce qui précède)', '## SCHRIFTELIJK KANAAL (gaat voor op wat voorafgaat)', '## WRITTEN CHANNEL (overrides what precedes)'),
    tr(lang,
      `Cette conversation se fait par écrit, via ${where}, pas au téléphone. Les consignes sur la voix, l'épellation à voix haute, le clavier, le transfert d'appel et la fin d'appel ne s'appliquent pas.`,
      `Dit gesprek verloopt schriftelijk, via ${where}, niet telefonisch. De regels over stem, hardop spellen, het toetsenbord, doorverbinden en het gesprek beëindigen gelden hier niet.`,
      `This conversation is written, through ${where}, not a phone call. Rules about voice, spelling aloud, the keypad, call transfer and ending the call do not apply.`),
    tr(lang,
      `Les seuls outils disponibles ici sont : ${tools}. Aucun autre n'existe dans ce canal. La base de connaissances est déjà ci-dessus : si la réponse n'y est pas, dites que vous ne savez pas et proposez de prendre les coordonnées avec captureLead.`,
      `De enige beschikbare tools zijn hier: ${tools}. Geen andere bestaan in dit kanaal. De kennisbank staat hierboven: staat het antwoord er niet in, zeg dan dat u het niet weet en bied aan de gegevens te noteren met captureLead.`,
      `The only tools available here are: ${tools}. No other tool exists in this channel. The knowledge base is already above: if the answer is not there, say you do not know and offer to take contact details with captureLead.`),
    tr(lang,
      'Pour déplacer ou annuler un rendez-vous, ou pour parler à quelqu\'un, notez la demande avec captureLead : l\'équipe recontactera la personne. Ne dites jamais qu\'une chose est faite avant le retour de l\'outil.',
      'Om een afspraak te verplaatsen of te annuleren, of om iemand te spreken, noteert u de vraag met captureLead: het team neemt contact op. Zeg nooit dat iets geregeld is voor het antwoord van de tool.',
      'To move or cancel an appointment, or to speak to someone, record the request with captureLead: the team will get back to the person. Never say something is done before the tool has answered.'),
    tr(lang,
      `Texte simple, sans markdown ni lien inventé. ${length}`,
      `Gewone tekst, zonder markdown of verzonnen links. ${length}`,
      `Plain text, no markdown, no invented links. ${length}`),
  ].join('\n');
}

export async function buildChatSystemPrompt(profile: ClientVoiceProfile, channel: ChatChannel, lang: ChatLang): Promise<string> {
  const entries = profile.hasKnowledgeBase
    ? businessMemoryService.promptBlock(await businessMemoryService.all(profile.clientId), lang)
    : '';
  const knowledgeBlock = [profile.knowledgeFields, entries].filter(Boolean).join('\n\n');
  /* Le prompt doit dire la même chose que les outils: la partie RENDEZ-VOUS suit
     ce canal, pas la présence d'un agenda externe. */
  const booking = canBook(profile);
  const base = buildSystemPrompt({ ...profile, language: lang, calendarConnected: booking }, EMPTY_CALLER, knowledgeBlock);
  return `${base}\n\n${writtenChannelBlock(lang, channel, booking)}`;
}

export function chatToolDefinitions(booking: boolean): unknown[] {
  const fn = (name: string, description: string, properties: Record<string, unknown>, required: string[]) =>
    ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
  const lead = fn('captureLead',
    'Record a request for the team (callback, question without an answer, move or cancel request). Ask for a name and a phone number or email first.',
    {
      name: { type: 'string', description: 'First and family name as written by the person.' },
      phone: { type: 'string' },
      email: { type: 'string' },
      reason: { type: 'string', description: 'What the person wants, in one or two sentences.' },
      forPerson: { type: 'string', description: 'Who the message is for, when named.' },
      callbackWhen: { type: 'string', description: 'When to call back, in the person\'s own words.' },
    }, ['reason']);
  if (!booking) return [lead];
  return [
    fn('checkAvailability', 'Free slots for one day. Resolve relative dates against today\'s date first.',
      { date: { type: 'string', description: 'YYYY-MM-DD' } }, ['date']),
    fn('bookAppointment', 'Book a free slot returned by checkAvailability. Requires first and family name and a phone number.',
      {
        date: { type: 'string', description: 'YYYY-MM-DD' },
        time: { type: 'string', description: 'HH:MM, a slot from checkAvailability' },
        name: { type: 'string' },
        phone: { type: 'string' },
        email: { type: 'string' },
        service: { type: 'string' },
      }, ['date', 'time', 'name', 'phone']),
    lead,
  ];
}

export interface ChatToolContext {
  profile: ClientVoiceProfile;
  conversationId: string;
  channel: ChatChannel;
  lang: ChatLang;
  /** Le numéro de l'expéditeur quand le canal le connaît (SMS). */
  knownPhone: string | null;
  leadActivityId: string | null;
  bookingId: string | null;
  /** Aperçu du portail: les créneaux se lisent, rien ne s'écrit. */
  preview?: boolean;
}

function str(v: unknown, max: number): string | null {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
}

function email(v: unknown): string | null {
  const s = str(v, 255);
  return s && /^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(s) ? s.toLowerCase() : null;
}

export async function executeChatTool(name: string, rawArgs: string, ctx: ChatToolContext): Promise<string> {
  let args: Record<string, unknown> = {};
  try { args = JSON.parse(rawArgs || '{}'); } catch { args = {}; }
  const { profile } = ctx;
  const ownNames = [profile.agentName, profile.businessName];

  if (name === 'checkAvailability' && canBook(profile)) {
    const r = await availableSlots(profile, args.date);
    if (!r.ok) {
      if (r.reason === 'bad_date') return 'DATE ILLISIBLE: rappelle avec YYYY-MM-DD.';
      if (r.reason === 'past') return 'DATE PASSEE: rien ne peut etre reserve ce jour-la. Verifie la date du jour.';
      return `FERME ce jour-la${r.closureMessage ? ` (${r.closureMessage})` : ''}. Prochain jour ouvert: ${r.nextOpen ?? 'inconnu'}.`;
    }
    if (r.free.length === 0) return `COMPLET le ${r.day} (ouvert ${r.from}-${r.to}): l'entreprise est OUVERTE, tout est pris. Propose un autre jour.`;
    return `LIBRE le ${r.day} (ouvert ${r.from}-${r.to}): ${r.free.join(', ')}. Propose deux ou trois creneaux, pas la liste entiere. Rien n'est reserve tant que bookAppointment n'a pas repondu RESERVE.`;
  }

  if (ctx.preview && (name === 'bookAppointment' || name === 'captureLead')) {
    return 'APERCU DU PORTAIL: rien n\'est enregistre. Dis que, sur le vrai chat, cette demande serait enregistree a ce moment.';
  }

  if (name === 'bookAppointment' && canBook(profile)) {
    const nom = str(args.name, 120) ?? '';
    const probleme = nameProblem(nom, ownNames);
    if (probleme) return 'RIEN N\'EST RESERVE: il faut le prenom et le nom de famille de la personne. Demande-les.';
    const phone = normalizeLeadPhone(str(args.phone, 40) ?? ctx.knownPhone, profile.country) ?? null;
    if (!phone) return 'RIEN N\'EST RESERVE: il faut un numero de telephone valide. Demande-le.';
    const r = await createWrittenBooking(profile, {
      day: args.date, slot: args.time, name: nom, phone, email: email(args.email), service: str(args.service, 120),
    });
    if (r.ok) {
      ctx.bookingId = r.id;
      return `RESERVE le ${String(args.date)} a ${String(args.time)} pour ${nom}. Tu peux le confirmer.`;
    }
    const why: Record<string, string> = {
      bad_fields: 'date ou heure illisible',
      past: 'date passee',
      closed: 'jour ferme',
      outside_hours: 'heure hors des horaires d\'ouverture',
      slot_taken: 'creneau deja pris',
      failed: 'erreur technique',
    };
    return `RIEN N'EST RESERVE (${why[r.reason]}). Rappelle checkAvailability et propose un autre creneau, ou note la demande avec captureLead.`;
  }

  if (name === 'captureLead') {
    const nomBrut = str(args.name, 120);
    const nom = nomBrut && !isPlaceholderName(nomBrut, ownNames) ? nomBrut : null;
    const phone = normalizeLeadPhone(str(args.phone, 40) ?? ctx.knownPhone, profile.country) ?? null;
    const courriel = email(args.email);
    if (!phone && !courriel) return 'RIEN N\'EST NOTE: il faut un numero de telephone ou une adresse e-mail pour recontacter la personne. Demande-le.';
    const reason = str(args.reason, 500) ?? '';
    const content = {
      source: `chat-${ctx.channel}`,
      vapiCallId: null,
      chatConversationId: ctx.conversationId,
      capturedAt: new Date().toISOString(),
      contact: { name: nom, email: courriel, phone, address: null },
      reason,
      urgency: 'normal',
      forPerson: str(args.forPerson, 40),
      callbackWhen: str(args.callbackWhen, 40),
      language: ctx.lang,
      businessName: profile.businessName,
    };
    const saved = await persistCapture({ clientId: profile.clientId, activityId: ctx.leadActivityId, content });
    ctx.leadActivityId = saved.id;
    if (!saved.updated) {
      void leadAlertService.notify({
        clientId: profile.clientId,
        vapiCallId: `chat:${ctx.conversationId}`,
        lead: { name: nom, email: courriel, phone, reason, urgency: 'normal', forPerson: content.forPerson, callbackWhen: content.callbackWhen },
        callerNumber: phone,
        bookingId: ctx.bookingId,
      }).catch((e) => logger.warn(`[chat] alerte lead non partie: ${(e as Error).message}`));
    }
    return 'NOTE: la demande est transmise a l\'equipe. Tu peux le confirmer.';
  }

  return `OUTIL INDISPONIBLE dans ce canal: ${name}.`;
}

/** Le modèle de repli quand celui de l'environnement est refusé (nom inconnu, pas de vision). */
export const CHAT_FALLBACK_MODEL = TEXT_MODEL;

async function chatCompletion(model: string, messages: LlmMessage[], tools: unknown[]) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
    body: chatBody({ model, messages, tools, temperature: 0.3, max_tokens: 400 }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = await res.json().catch(() => null) as any;
  return { res, data };
}

export const openAiChatLlm: ChatLlm = async ({ messages, tools }) => {
  if (!env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY absent');
  let { res, data } = await chatCompletion(env.VAPI_MODEL, messages, tools);
  /* Un 400 ou un 404 parle du MODÈLE (nom refusé, pas de lecture d'image): un
     second essai sur un modèle sûr sauve la réponse. Un 401 ou un 429 parle de
     la clé ou du crédit, et un second essai ne changerait rien. */
  if ((res.status === 400 || res.status === 404) && env.VAPI_MODEL !== CHAT_FALLBACK_MODEL) {
    logger.warn(`[chat] modèle ${env.VAPI_MODEL} refusé (${res.status}), repli sur ${CHAT_FALLBACK_MODEL}: ${JSON.stringify(data?.error ?? data).slice(0, 300)}`);
    ({ res, data } = await chatCompletion(CHAT_FALLBACK_MODEL, messages, tools));
  }
  if (!res.ok || !data?.choices?.[0]?.message) {
    throw new Error(`OpenAI ${res.status}: ${JSON.stringify(data?.error ?? data)}`);
  }
  const msg = data.choices[0].message;
  return {
    content: typeof msg.content === 'string' ? msg.content : null,
    toolCalls: Array.isArray(msg.tool_calls)
      ? msg.tool_calls.map((c: any) => ({ id: String(c.id), name: String(c.function?.name), arguments: String(c.function?.arguments ?? '{}') }))
      : [],
  };
};

export function fallbackReply(lang: ChatLang): string {
  return tr(lang,
    'Je ne peux pas répondre pour le moment. Laissez votre nom et votre numéro de téléphone, l\'équipe vous recontactera.',
    'Ik kan nu niet antwoorden. Laat uw naam en telefoonnummer achter, het team neemt contact met u op.',
    'I cannot answer right now. Leave your name and phone number and the team will get back to you.');
}

/** Sans markdown, et coupé à la longueur du canal (un SMS long coûte plusieurs SMS). */
export function shapeReply(text: string, channel: ChatChannel): string {
  const plain = text.replace(/\*\*|__|`/g, '').replace(/—/g, ', ').trim();
  if (channel === 'web' || plain.length <= SMS_MAX_CHARS) return plain;
  const cut = plain.slice(0, SMS_MAX_CHARS);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return (end > SMS_MAX_CHARS / 2 ? cut.slice(0, end + 1) : cut.slice(0, SMS_MAX_CHARS - 1) + '…').trim();
}

export interface RespondInput {
  clientId: string;
  conversationId: string;
  channel: ChatChannel;
  lang: ChatLang;
  text: string;
  /** Photo jointe (chat boosté), en data URL. Lue par le modèle, jamais stockée. */
  image?: string;
  knownPhone?: string | null;
  llm?: ChatLlm;
  preview?: boolean;
}

export interface RespondResult { reply: string; leadActivityId: string | null; bookingId: string | null; degraded: boolean }

export async function respond(input: RespondInput): Promise<RespondResult> {
  const llm = input.llm ?? openAiChatLlm;
  const text = input.text.trim().slice(0, MAX_VISITOR_CHARS);
  /* La photo n'est pas conservée: la trace écrite dit qu'il y en avait une. */
  const stored = input.image ? [text, tr(input.lang, '[photo jointe]', '[foto bijgevoegd]', '[photo attached]')].filter(Boolean).join('\n') : text;
  const conv = await prisma.chatConversation.findFirst({
    where: { id: input.conversationId, clientId: input.clientId },
    select: { id: true, leadActivityId: true, bookingId: true },
  });
  if (!conv) throw new Error('conversation inconnue');

  const history = await prisma.chatMessage.findMany({
    where: { conversationId: conv.id, clientId: input.clientId },
    orderBy: { createdAt: 'desc' },
    take: MAX_HISTORY,
    select: { role: true, content: true },
  });
  await prisma.chatMessage.create({ data: { clientId: input.clientId, conversationId: conv.id, role: 'visitor', content: stored } });

  const ctx: ChatToolContext = {
    profile: null as unknown as ClientVoiceProfile,
    conversationId: conv.id,
    channel: input.channel,
    lang: input.lang,
    knownPhone: input.knownPhone ?? null,
    leadActivityId: conv.leadActivityId,
    bookingId: conv.bookingId,
    preview: input.preview === true,
  };

  let reply: string;
  let degraded = false;
  try {
    const profile = await realtimeContextService.getClientProfile(input.clientId);
    if (!profile) throw new Error('profil illisible');
    ctx.profile = profile;
    const messages: LlmMessage[] = [
      { role: 'system', content: await buildChatSystemPrompt(profile, input.channel, input.lang) },
      ...history.reverse().map((m) => ({ role: m.role === 'visitor' ? 'user' as const : 'assistant' as const, content: m.content })),
      input.image
        ? {
            role: 'user',
            content: [
              { type: 'text', text: text || tr(input.lang, '(photo envoyée sans texte)', '(foto zonder tekst)', '(photo sent without text)') },
              { type: 'image_url', image_url: { url: input.image, detail: 'low' } },
            ],
          }
        : { role: 'user', content: text },
    ];
    const tools = chatToolDefinitions(canBook(profile));
    let answer: string | null = null;
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const out = await llm({ messages, tools });
      if (out.toolCalls.length === 0 || round === MAX_TOOL_ROUNDS) {
        answer = out.content;
        break;
      }
      messages.push({
        role: 'assistant',
        content: out.content,
        tool_calls: out.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments } })),
      });
      for (const call of out.toolCalls) {
        const result = await executeChatTool(call.name, call.arguments, ctx);
        messages.push({ role: 'tool', tool_call_id: call.id, content: result });
      }
    }
    if (!answer || !answer.trim()) throw new Error('réponse vide');
    reply = shapeReply(answer, input.channel);
  } catch (error) {
    logger.warn(`[chat] réponse en repli (${input.channel}, ${input.clientId}): ${(error as Error).message}`);
    reply = fallbackReply(input.lang);
    degraded = true;
  }

  await prisma.chatMessage.create({ data: { clientId: input.clientId, conversationId: conv.id, role: 'assistant', content: reply } });
  await prisma.chatConversation.update({
    where: { id: conv.id, clientId: input.clientId },
    data: {
      messageCount: { increment: 2 },
      lastMessageAt: new Date(),
      leadActivityId: ctx.leadActivityId,
      bookingId: ctx.bookingId,
    },
  });
  return { reply, leadActivityId: ctx.leadActivityId, bookingId: ctx.bookingId, degraded };
}
