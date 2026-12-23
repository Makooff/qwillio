import { Router } from 'express';
import type { Response } from 'express';
import rateLimit from 'express-rate-limit';
import { CHARACTERS, isValidCharacterId } from '../config/voice-characters';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { resolveNiche } from '../config/niches';
import { reserveDemoSeconds, DEMO_DAILY_SECONDS } from '../services/demo-quota.service';

/* Appel de démonstration PUBLIC, pour la page d'essai du site.
 *
 * Ce que cette route remplace: `public/demo.html`, une page autonome qui
 * portait la clé Vapi en clair dans son source, un `voiceId` ElevenLabs écrit à
 * la main, et son propre prompt. Elle démontrait donc autre chose que le
 * produit, avec un réglage de voix plus pauvre que celui d'un vrai appel, à
 * l'endroit précis où un prospect juge l'agent.
 *
 * Ici, c'est la réceptionniste VENDUE qui décroche: le prompt vient de
 * `buildSystemPrompt`, le premier message de `firstMessageVariants`, la voix et
 * les plans de parole de `buildVoice` / `buildRealtimePlans`. Les mêmes
 * fonctions qu'un appel réel et que l'essai depuis le tableau de bord. Seul le
 * PROFIL change: celui d'un client qui n'existe pas encore.
 *
 * La surface reste petite et bornée: catalogue uniquement, champs coupés, pas
 * d'outils (aucune réservation ne doit partir d'une démo), durée plafonnée, et
 * un rate-limit par IP parce que chaque appel coûte des minutes.
 */

const demoLimiter = rateLimit({
  windowMs: 60 * 60_000,
  max: 12,
  keyGenerator: (req: any) => req.ip,
  message: { error: 'demo_rate_limited' },
  standardHeaders: true,
  legacyHeaders: false,
});

const router = Router();

/** Coupe et nettoie un champ libre venu du navigateur. */
function field(value: unknown, max: number): string {
  return String(value ?? '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, max);
}

/* Ce que l'agent sait faire, par métier. On se branche sur `resolveNiche`, la
   lecture partagée d'un `businessType`, plutôt que d'écrire une liste de plus:
   le visiteur choisit dans la même nomenclature que les vrais clients. */
const NICHE_HINT: Record<string, { fr: string; en: string }> = {
  restaurant:    { fr: 'réservations, taille du groupe, allergies, horaires de service', en: 'bookings, party size, allergies, service hours' },
  dental:        { fr: 'rendez-vous, urgences dentaires, mutuelles, premier rendez-vous', en: 'appointments, dental emergencies, insurance, first visit' },
  medical:       { fr: 'rendez-vous, urgences, mutuelles, préparation de la consultation', en: 'appointments, emergencies, insurance, visit preparation' },
  salon:         { fr: 'prestations, durée, prix, annulations, disponibilité du jour', en: 'services, duration, price, cancellations, same-day availability' },
  law:           { fr: 'premier rendez-vous, domaine du dossier, urgence, confidentialité', en: 'first consultation, matter type, urgency, confidentiality' },
  real_estate:   { fr: 'visites, type de bien, secteur, budget', en: 'viewings, property type, area, budget' },
  auto:          { fr: 'rendez-vous atelier, marque du véhicule, devis, véhicule de courtoisie', en: 'workshop booking, vehicle make, quotes, courtesy car' },
  home_services: { fr: 'zone couverte, urgence, devis, délai d’intervention', en: 'service area, emergency, quotes, response time' },
  veterinary:    { fr: 'rendez-vous, urgences, animal concerné, rappels de vaccins', en: 'appointments, emergencies, which animal, vaccine reminders' },
  fitness:       { fr: 'horaires des cours, essai, abonnement, coaching', en: 'class times, trial session, membership, coaching' },
  financial:     { fr: 'rendez-vous, pièces à fournir, échéances, honoraires', en: 'appointments, documents needed, deadlines, fees' },
  default:       { fr: 'horaires, prestations, prise de rendez-vous, messages', en: 'hours, services, booking, messages' },
};

/** Les consignes de la démo pour le worker core : le métier, et ce qui n'existe pas derrière. */
export function coreDemoNotes(isFr: boolean, city: string, hint: string): string {
  const lieu = city ? (isFr ? `L'entreprise se trouve à ${city}.` : `The business is located in ${city}.`) : '';
  const contexte = isFr
    ? `Appel d'essai depuis le site de Qwillio : la personne teste la réceptionniste. Comporte-toi exactement comme sur un vrai appel. Sujets courants pour ce métier : ${hint}. Il n'y a ni agenda ni fiche client derrière cette démonstration : rien n'est réservé ni noté, dis-le simplement si on te demande de confirmer. N'invente aucun tarif ni horaire. L'échange est limité à deux minutes : va à l'essentiel.`
    : `Trial call from the Qwillio website: the person is testing the receptionist. Behave exactly as on a real call. Common topics for this trade: ${hint}. There is no calendar and no customer record behind this demo: nothing is booked or noted, say so plainly if asked to confirm. Never invent a price or an opening hour. The call is capped at two minutes: get to the point.`;
  return [lieu, contexte].filter(Boolean).join('\n');
}

router.post('/demo/live-config', demoLimiter, async (req: any, res: Response) => {
  try {
    /* Le quota du jour AVANT tout le reste: inutile de construire un prompt et
       d'interroger le catalogue pour un appel qu'on va refuser. */
    const granted = reserveDemoSeconds(String(req.ip || 'inconnu'));
    if (granted <= 0) {
      return res.status(429).json({
        error: 'demo_daily_quota',
        dailySeconds: DEMO_DAILY_SECONDS,
      });
    }

    const characterId = field(req.body?.characterId, 40);
    // Jamais `custom`: cette voix est clonée et appartient à un client.
    if (!isValidCharacterId(characterId)) return res.status(400).json({ error: 'unknown_character' });
    const character = CHARACTERS[characterId];

    const isFr = String(req.body?.lang || 'fr').toLowerCase() !== 'en';
    const businessName = field(req.body?.businessName, 80) || (isFr ? 'votre entreprise' : 'your business');
    const businessType = field(req.body?.businessType, 60);
    const city = field(req.body?.city, 60);
    // Le prénom est modifiable sur la page: c'est le même geste que dans le
    // tableau de bord, et c'est ce que le visiteur entendra se présenter.
    const agentName = field(req.body?.agentName, 40) || character.name;

    const niche = resolveNiche(businessType);
    const hint = (NICHE_HINT[niche] || NICHE_HINT.default)[isFr ? 'fr' : 'en'];

    // The browser cannot select a different runtime or fall back on missing credentials.
    if (env.VOICE_RUNTIME !== 'vapi') {
      const { issueWebSession } = await import('../services/voice/web-session.service');
      const { coreProfileVoice } = await import('../services/voice/core-profile-voice');
      const session = await issueWebSession({
        mode: 'public-demo',
        maxDurationSeconds: Math.min(granted, 120),
        profile: {
          business: businessName,
          agent: agentName,
          language: isFr ? 'fr' : 'en',
          businessType: businessType || (isFr ? 'entreprise' : 'business'),
          services: [],
          voice: coreProfileVoice({ characterId, language: isFr ? 'fr' : 'en' }),
          /* LE SCÉNARIO DU MÉTIER, et pas seulement la ville. Le chemin Vapi
             ci-dessous a toujours posé ce contexte ; le chemin core n'envoyait
             que « Ville : Liège », donc l'agent ne savait ni qu'il répondait à
             un garage, ni qu'il était en démonstration, ni qu'aucun agenda ne
             le suivait. `coreDemoNotes` est la même consigne, écrite pour le
             worker. */
          notes: coreDemoNotes(isFr, city, hint),
        },
        knowledge: [],
      });
      /* Le navigateur branché sur CoreLiveCall ne lit que ces champs ; la
         durée annoncée est celle accordée par le quota, et c'est le worker
         qui coupe la room à échéance — même si l'onglet est trafiqué. */
      return res.json({
        ...session,
        /* Le prénom ENTENDU : celui que la page a envoyé, pas celui du
           catalogue. Les deux divergeaient dès qu'un visiteur renommait. */
        agentName,
        characterId,
        disclaimer: isFr
          ? 'Démonstration : rien n’est enregistré, aucun rendez-vous ne sera pris, aucun message ne sera envoyé.'
          : 'Demonstration: nothing is recorded, no appointment will be booked, no message will be sent.',
      });
    }

    if (!env.VAPI_PUBLIC_KEY) return res.status(503).json({ error: 'vapi_public_key_missing' });

    const { buildRealtimePlans, buildSpeech, customLlmUrlFor } = await import('../services/voice/speech-plans');
    const { buildSystemPrompt, firstMessageVariants } = await import('../services/voice/system-prompt');

    /* Un profil de DÉMONSTRATION, passé au constructeur de prompt du produit.
     *
     * C'est le point de toute cette route: la démo publique doit faire
     * entendre la réceptionniste qui est vendue, pas une imitation. Elle
     * passe donc par `buildSystemPrompt`, `firstMessageVariants`,
     * `buildVoice` et `buildRealtimePlans`, exactement comme un appel réel et
     * comme l'essai depuis le tableau de bord. Ce qui change ici n'est pas le
     * système, c'est seulement le profil qu'on lui donne: celui d'un client
     * qui n'existe pas encore.
     *
     * Un seul réglage n'est pas négociable:
     * - `bookingEnabled` et `calendarConnected` à faux, et aucun outil: il n'y
     *   a pas d'agenda derrière une démo, et rien ne doit être écrit.
     *
     * La démo passe par le MÊME chemin LLM maison qu'un vrai appel
     * (`customLlmUrl` vers un pseudo-client `demo-fr`/`demo-en`): routage
     * d'intention, étages de modèle, mémoire de l'appelant. Le visiteur
     * entend donc la réceptionniste VENDUE, pas une version appauvrie par un
     * `provider: 'openai'` tenu par Vapi. */
    const profile = {
      clientId: 'demo',
      businessName,
      businessType: businessType || (isFr ? 'entreprise' : 'business'),
      agentName,
      language: (isFr ? 'fr' : 'en') as 'fr' | 'en',
      timezone: 'Europe/Brussels',
      transferNumber: null,
      instructions: city
        ? (isFr ? `L'entreprise se trouve à ${city}.` : `The business is located in ${city}.`)
        : null,
      services: [],
      openingHours: null,
      weekHours: null,
      bookingEnabled: false,
      calendarConnected: false,
      planType: 'starter',
      characterId,
      customVoice: null,
      country: 'BE',
      customLlm: true,
      /* La démo suit le réglage global, jamais un mode par client: le visiteur
         n'en est pas un. C'est aussi ce qui fait qu'elle vend exactement ce
         qu'un nouveau client recevra. */
      voiceMode: 'auto' as const,
      hasKnowledgeBase: false,
      // La démo publique n'a pas de fiche client, donc aucun champ nommé.
      knowledgeFields: '',
      /* La démo n'est pas enregistrée: pas de notice à prononcer, et le
         visiteur entend quand même la divulgation IA — celle-là n'est jamais
         optionnelle. */
      recordCalls: false,
    /* NON, et ce n'est pas un bridage de confort: la démo publique est un coût
       que nous payons sans recette en face. Le parole-à-parole y coûterait dix
       fois plus cher, ouvert à n'importe qui, sans compte à facturer. */
    superagentAllowed: false,
    };

    const caller = {
      previousCalls: 0,
      lastCallAt: null,
      lastSummary: null,
      knownName: null,
      /* Une démo publique n'a pas d'historique : elle ne doit RIEN laisser
         croire sur un appelant. Ces deux champs sont vides par construction,
         pas par oubli. */
      preferences: [],
      knownEmail: null,
      hasUpcomingBooking: false, upcomingBookings: [],
    };

    /* Le même avertissement que l'essai du tableau de bord: se comporter comme
       en vrai, sans jamais confirmer une réservation ferme. Le métier sert de
       repère quand le visiteur n'a rien décrit d'autre. */
    const demoNotice = isFr
      ? `\n\nCONTEXTE: appel d'essai depuis le site de Qwillio, la personne teste l'agent. Comporte-toi exactement comme sur un vrai appel. Sujets courants pour ce metier: ${hint}. Tu n'as ni agenda ni fiche client: tu notes la demande et tu dis que l'equipe confirmera. N'invente aucun tarif ni horaire. L'echange est limite a deux minutes: va a l'essentiel.`
      : `\n\nCONTEXT: trial call from the Qwillio website, the person is testing the agent. Behave exactly as on a real call. Common topics for this trade: ${hint}. You have no calendar and no customer record: note the request and say the team will confirm. Never invent a price or an opening hour. The call is capped at two minutes: get to the point.`;

    const variants = firstMessageVariants(profile, null);

    /* Même source que l'appel réel: la démo vend ce que le client aura, elle
       ne peut donc pas sonner autrement. Aucun outil ici, une démo n'a pas
       d'agenda derrière elle. */
    const { model, voice, speechToSpeech } = buildSpeech({
      lang: isFr ? 'fr' : 'en',
      systemPrompt: buildSystemPrompt(profile, caller) + demoNotice,
      tools: [],
      character,
      /* Même chemin LLM maison qu'un vrai appel: la démo vend ce que le client
         aura, elle ne peut pas sonner plus bête. Le pseudo-client
         `demo-fr`/`demo-en` ne résout rien en base — le contrôleur du webhook
         le traduit en langue sans profil. */
      customLlmUrl: customLlmUrlFor(isFr ? 'demo-fr' : 'demo-en'),
      /* Pas de secours ici non plus. Même raison que l'appel test du portail:
         ils font préparer un second fournisseur avant que la salle réponde, et
         c'est de l'attente devant quelqu'un qui regarde. Mesure relevée sur
         iPhone avant/après ce retrait sur les deux autres appels navigateur:
         création 2,4 s → 1,8 s, liaison 4,3 s → 2,7 s.
         Le prospect est même le lecteur le moins patient des trois: il n'a rien
         investi, et une attente de sept secondes sur la démo se solde par un
         onglet fermé. Les VRAIS appels entrants gardent leurs secours, eux: là,
         une panne de fournisseur coûte un client, pas une démonstration. */
      fallbacks: false,
    });

    res.json({
      provider: 'vapi',
      publicKey: env.VAPI_PUBLIC_KEY,
      assistant: {
        name: `Démo — ${agentName}`,
        model,
        voice,
        firstMessage: variants[Math.floor(Math.random() * variants.length)],
        ...buildRealtimePlans(isFr ? 'fr' : 'en', speechToSpeech, { fallbacks: false }),
        backgroundSound: env.VOICE_BACKGROUND_SOUND,
        /* Ce que ce visiteur a encore droit de consommer aujourd'hui, et non
           une constante: c'est Vapi qui raccroche, donc la borne tient meme si
           le navigateur est trafique ou l'onglet oublie ouvert. */
        maxDurationSeconds: granted,
        silenceTimeoutSeconds: 30,
        endCallFunctionEnabled: true,
      },
    });
  } catch (error: any) {
    logger.error('[DEMO] live-config failed', error);
    res.status(env.VOICE_RUNTIME === 'vapi' ? 500 : 503).json({ error: 'demo_config_failed' });
  }
});

export default router;
