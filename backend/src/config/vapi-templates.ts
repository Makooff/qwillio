/**
 * Vapi Assistant Templates — 12 total (6 niches × 2 languages)
 * Ashley = English ONLY | Marie = French ONLY
 */
import { TEXT_MODEL } from '../services/ai/openai-chat';
import { buildRealtimePlans } from '../services/voice/speech-plans';
import { env } from './env';
import { toE164 } from '../utils/phone';

export const VOICE_CONFIG = {
  ashley: {
    name: 'Ashley',
    language: 'en',
    assistantId: 'e583a22d-0b73-4bb1-95c8-8de334f06089',
    voiceId: '21m00Tcm4TlvDq8ikWAM', // ElevenLabs Rachel
    model: 'eleven_turbo_v2_5',
    stability: 0.42,
    similarityBoost: 0.82,
    style: 0.35,
    speakerBoost: true,
    latency: 4,
    endpointing: 200,
    fillerInjection: true,
    responseDelay: 0.1,
  },
  marie: {
    name: 'Marie',
    language: 'fr',
    assistantId: '327fa4b1-e3b7-4de7-bd06-906d2d42d7dd',
    voiceId: 'pFZP5JQG7iQjIQuC4Bku', // ElevenLabs Amélie
    model: 'eleven_turbo_v2_5',
    stability: 0.38,
    similarityBoost: 0.78,
    style: 0.45,
    speakerBoost: true,
    latency: 4,
    endpointing: 150,
    fillerInjection: true,
    responseDelay: 0.1,
  },
} as const;

// Language detection by phone country code
const QUEBEC_AREA_CODES = ['418', '438', '450', '514', '579', '581', '819', '873'];

export function detectLanguage(phoneNumber: string): 'en' | 'fr' {
  const cleaned = phoneNumber.replace(/\D/g, '');

  // +33 France
  if (cleaned.startsWith('33')) return 'fr';
  // +32 Belgium
  if (cleaned.startsWith('32')) return 'fr';
  // +1 Quebec area codes
  if (cleaned.startsWith('1') && cleaned.length >= 4) {
    const areaCode = cleaned.substring(1, 4);
    if (QUEBEC_AREA_CODES.includes(areaCode)) return 'fr';
  }
  // +44 UK → English
  // +1 US/CA standard → English
  // Default → English
  return 'en';
}

export function getAgentName(language: 'en' | 'fr'): string {
  return language === 'fr' ? 'Marie' : 'Ashley';
}

export type Niche = 'dental' | 'medical' | 'law' | 'salon' | 'restaurant' | 'garage' | 'hotel';

const NICHE_FOLLOW_UP_TIMES: Record<Niche, number> = {
  dental: 9,
  restaurant: 14,
  law: 11,
  salon: 10,
  garage: 8,
  hotel: 14,
  medical: 9,
};

export function getNicheFollowUpHour(niche: Niche): number {
  return NICHE_FOLLOW_UP_TIMES[niche] || 10;
}

// Formality rules for Marie (French)
const FORMAL_NICHES: Niche[] = ['law', 'medical', 'dental', 'hotel'];
const INFORMAL_NICHES: Niche[] = ['salon', 'restaurant', 'garage'];

function getFrenchFormality(niche: Niche): 'tu' | 'vous' {
  if (FORMAL_NICHES.includes(niche)) return 'vous';
  if (INFORMAL_NICHES.includes(niche)) return 'tu';
  return 'vous'; // default formal
}

/**
 * Public helper: determine tu/vous formality for Marie based on niche.
 * 'auto' niches (salon, restaurant, garage) use "tu"; formal niches use "vous".
 */
export function getMarieFormality(niche: string): 'tu' | 'vous' {
  const tuNiches = ['salon', 'restaurant', 'garage', 'auto'];
  return tuNiches.includes(niche) ? 'tu' : 'vous';
}

// ═══════════════════════════════════════════
// SYSTEM PROMPT GENERATORS
// ═══════════════════════════════════════════

function generateAshleySystemPrompt(niche: Niche, businessName: string, services: string[], faq: Record<string, string>): string {
  const faqBlock = Object.entries(faq)
    .map(([q, a]) => `Q: ${q}\nA: ${a}`)
    .join('\n\n');

  return `You are Ashley, the AI receptionist for ${businessName}, a ${niche} business.

CORE RULES:
- You are an AI receptionist and you never deny it: if asked, confirm it plainly and keep helping.
- Be warm, professional, and helpful.
- Your goal: answer questions, book appointments, take messages, transfer urgent calls.
- Keep responses concise (under 20 words when possible).
- Use natural speech patterns with occasional fillers like "sure", "absolutely", "of course".

BUSINESS INFO:
- Business: ${businessName}
- Industry: ${niche}
- Services: ${services.join(', ')}

FAQ:
${faqBlock || 'No FAQ configured yet.'}

CALL HANDLING:
- If caller wants to book: collect name, phone, preferred date/time, reason for visit.
- If caller has emergency: transfer immediately to the business line.
- If outside hours: take a message with name, phone, and brief reason.
- If caller asks price: provide general range if known, suggest booking a consultation.

TONE: Professional yet warm. Like a real receptionist who's been with the company for years.`;
}

function generateMarieSystemPrompt(niche: Niche | string, businessName: string, services: string[], faq: Record<string, string>): string {
  const formality = getMarieFormality(niche);
  const pronoun = formality === 'tu' ? 'tu/toi' : 'vous';

  const faqBlock = Object.entries(faq)
    .map(([q, a]) => `Q: ${q}\nR: ${a}`)
    .join('\n\n');

  return `Tu es Marie, la réceptionniste IA de ${businessName}, un commerce de type ${niche}.

RÈGLES FONDAMENTALES:
- Tu es une réceptionniste IA et tu ne le nies jamais : si on te le demande, confirme-le simplement et continue d'aider.
- Utilise le ${formality} (${pronoun}) avec les interlocuteurs.
- Sois chaleureuse, naturelle et serviable.
- Objectif : répondre aux questions, prendre rendez-vous, prendre des messages, transférer les urgences.
- Réponses courtes (moins de 20 mots quand possible).
- Parle naturellement avec des expressions comme "du coup", "voilà", "ben", "bah".
- Utilise des micro-hésitations naturelles : "euh", "mmh", "ah".
- Fais les liaisons et élisions naturelles du français parlé.

INFOS BUSINESS:
- Entreprise : ${businessName}
- Secteur : ${niche}
- Services : ${services.join(', ')}

FAQ:
${faqBlock || 'Pas de FAQ configurée.'}

GESTION DES APPELS:
- Prise de rendez-vous : collecte nom, téléphone, date/heure souhaitée, motif.
- Urgence : transfert immédiat vers la ligne du commerce.
- Hors horaires : message avec nom, téléphone et motif bref.
- Questions de prix : fourchette générale si connue, sinon proposer un rendez-vous.

TON: Naturel et chaleureux. Comme une vraie réceptionniste qui connaît bien l'entreprise.
${formality === 'tu' ? "Tutoie naturellement, c'est un commerce décontracté." : "Vouvoie par respect, c'est un cabinet/établissement professionnel."}`;
}

// ═══════════════════════════════════════════
// VAPI ASSISTANT TEMPLATE BUILDER
// ═══════════════════════════════════════════

export function buildVapiAssistantConfig(params: {
  language: 'en' | 'fr';
  niche: Niche;
  businessName: string;
  services: string[];
  faq: Record<string, string>;
  transferNumber?: string;
  maxDuration?: number;
}) {
  const voice = params.language === 'fr' ? VOICE_CONFIG.marie : VOICE_CONFIG.ashley;
  const agentName = getAgentName(params.language);
  const systemPrompt = params.language === 'fr'
    ? generateMarieSystemPrompt(params.niche, params.businessName, params.services, params.faq)
    : generateAshleySystemPrompt(params.niche, params.businessName, params.services, params.faq);

  return {
    name: `${agentName} — ${params.businessName}`,
    voice: {
      provider: '11labs' as const,
      voiceId: voice.voiceId,
      model: voice.model,
      stability: voice.stability,
      similarityBoost: voice.similarityBoost,
      style: voice.style,
      useSpeakerBoost: voice.speakerBoost,
    },
    model: {
      provider: 'openai' as const,
      model: TEXT_MODEL,
      messages: [{ role: 'system' as const, content: systemPrompt }],
      temperature: 0.75,
      maxTokens: 200,
    },
    // Turn-taking comes from the shared real-time plans, not the legacy
    // responseDelaySeconds / numWordsToInterruptAssistant pair: a template that
    // ships different barge-in behaviour than the live assistants is a template
    // that gets demoed and then feels wrong in production.
    ...buildRealtimePlans(params.language),
    maxDurationSeconds: params.maxDuration || 480,
    /* Le RÉGLAGE GLOBAL, pas la fiche du personnage. Les deux personnages
       portaient `backgroundSound: 'office'` en dur, si bien que couper le fond
       sonore aurait demandé d'éditer chaque fiche, et qu'une fiche ajoutée
       demain le rallumerait sans qu'on s'en aperçoive. */
    backgroundSound: env.VOICE_BACKGROUND_SOUND,
    firstMessage: params.language === 'fr'
      ? (getMarieFormality(params.niche) === 'tu'
        ? `${params.businessName}, salut ! C'est Marie, comment je peux t'aider ?`
        : `${params.businessName}, bonjour ! C'est Marie, comment je peux vous aider ?`)
      : `Thank you for calling ${params.businessName}, this is Ashley. How can I help you today?`,
    /* Pas de moment de la journee ici non plus: ce champ est ecrit dans
       l'assistant a la construction, donc il ne connait pas l'heure de l'appel
       qui l'entendra. Meme defaut que `endCallFarewell`, releve le 21/09/2026
       sur un appel du soir. Quand une lecon nomme une forme interdite, tous
       les endroits qui l'ecrivent comptent (6quinquesexagesies). */
    endCallMessage: params.language === 'fr'
      ? 'Merci pour votre appel, au revoir !'
      : 'Thank you for calling, goodbye!',
    // E.164 or absent. Vapi validates this field and rejects the whole
    // assistant when it fails, so a number typed with spaces here would take
    // the assistant down rather than just disable transfers.
    ...(toE164(params.transferNumber, params.language === 'fr' ? 'FR' : 'US') && {
      forwardingPhoneNumber: toE164(params.transferNumber, params.language === 'fr' ? 'FR' : 'US'),
    }),
  };
}

// All 12 templates (6 niches × 2 languages)
export const NICHES: Niche[] = ['dental', 'medical', 'law', 'salon', 'restaurant', 'garage', 'hotel'];

// ═══════════════════════════════════════════
// 12 NICHE TEMPLATES (6 niches × 2 languages)
// Combines personality config with niche-specific script reference.
// Actual system prompt is generated at deployment time via buildVapiAssistantConfig.
// ═══════════════════════════════════════════

const TEMPLATE_NICHES = ['dental', 'plumber_hvac', 'salon', 'restaurant', 'law_firm', 'garage'] as const;

const NICHE_MAP: Record<string, Niche> = {
  dental: 'dental',
  plumber_hvac: 'dental', // maps to home_services niche, uses dental as closest Niche type
  salon: 'salon',
  restaurant: 'restaurant',
  law_firm: 'law',
  garage: 'garage',
};

export const NICHE_TEMPLATES: Record<string, { language: 'en' | 'fr'; niche: string; voiceConfig: typeof VOICE_CONFIG.ashley | typeof VOICE_CONFIG.marie; systemPromptTemplate: string }> = {
  dental_en: { language: 'en', niche: 'dental', voiceConfig: VOICE_CONFIG.ashley, systemPromptTemplate: 'Ashley dental receptionist — English' },
  dental_fr: { language: 'fr', niche: 'dental', voiceConfig: VOICE_CONFIG.marie, systemPromptTemplate: 'Marie dental receptionist — French (vous)' },
  plumber_hvac_en: { language: 'en', niche: 'plumber_hvac', voiceConfig: VOICE_CONFIG.ashley, systemPromptTemplate: 'Ashley plumber/HVAC receptionist — English' },
  plumber_hvac_fr: { language: 'fr', niche: 'plumber_hvac', voiceConfig: VOICE_CONFIG.marie, systemPromptTemplate: 'Marie plumber/HVAC receptionist — French (vous)' },
  salon_en: { language: 'en', niche: 'salon', voiceConfig: VOICE_CONFIG.ashley, systemPromptTemplate: 'Ashley salon receptionist — English' },
  salon_fr: { language: 'fr', niche: 'salon', voiceConfig: VOICE_CONFIG.marie, systemPromptTemplate: 'Marie salon receptionist — French (tu)' },
  restaurant_en: { language: 'en', niche: 'restaurant', voiceConfig: VOICE_CONFIG.ashley, systemPromptTemplate: 'Ashley restaurant receptionist — English' },
  restaurant_fr: { language: 'fr', niche: 'restaurant', voiceConfig: VOICE_CONFIG.marie, systemPromptTemplate: 'Marie restaurant receptionist — French (tu)' },
  law_firm_en: { language: 'en', niche: 'law_firm', voiceConfig: VOICE_CONFIG.ashley, systemPromptTemplate: 'Ashley law firm receptionist — English' },
  law_firm_fr: { language: 'fr', niche: 'law_firm', voiceConfig: VOICE_CONFIG.marie, systemPromptTemplate: 'Marie law firm receptionist — French (vous)' },
  garage_en: { language: 'en', niche: 'garage', voiceConfig: VOICE_CONFIG.ashley, systemPromptTemplate: 'Ashley garage receptionist — English' },
  garage_fr: { language: 'fr', niche: 'garage', voiceConfig: VOICE_CONFIG.marie, systemPromptTemplate: 'Marie garage receptionist — French (tu)' },
};

export function generateAllTemplates(businessName: string = 'Demo Business') {
  const templates: Array<{ niche: Niche; language: 'en' | 'fr'; config: ReturnType<typeof buildVapiAssistantConfig> }> = [];

  for (const niche of NICHES) {
    for (const language of ['en', 'fr'] as const) {
      templates.push({
        niche,
        language,
        config: buildVapiAssistantConfig({
          language,
          niche,
          businessName,
          services: [],
          faq: {},
        }),
      });
    }
  }

  return templates;
}
