import { TEXT_MODEL } from '../ai/openai-chat';
import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { normalizeNumber } from './phone-allocation.service';

/**
 * Which client an inbound call belongs to (`assistant-request` routing).
 *
 * The receptionist webhook is per-tenant — `/webhooks/vapi/client/:clientId` —
 * but the Vapi phone number carries a single Server URL, so the tenant has to
 * be resolved from the call itself. The dialed number is the only thing that
 * identifies it.
 *
 * That works when a client owns their number. It degrades when several clients
 * share one: nothing in the call distinguishes them. Ce module tranche alors par
 * le plus récemment activé et hurle dans les journaux, parce qu'un appel
 * raccroché est perdu pour de bon là où un mauvais aiguillage se corrige.
 * L'attribution exclusive vit dans `phone-allocation.service.ts`, qui empêche ce
 * cas de se produire pour les clients créés par l'onboarding.
 */

/**
 * Ce qu'une ligne peut redéfinir de l'agent du client.
 *
 * Chaque champ absent veut dire « garde celui du client »: c'est une couche de
 * surcharge et non un second assistant, sinon les deux configurations
 * divergeraient au premier réglage modifié d'un seul côté.
 */
export interface LineAgent {
  label?: string;
  agentName?: string;
  greeting?: string;
  instructions?: string;
  transferNumber?: string;
  characterId?: string;
}

/** Les champs non vides d'une ligne, ou `undefined` si elle ne surcharge rien. */
export function lineAgentOf(line: {
  label?: string | null;
  agentName?: string | null;
  greeting?: string | null;
  instructions?: string | null;
  transferNumber?: string | null;
  characterId?: string | null;
} | undefined | null): LineAgent | undefined {
  if (!line) return undefined;
  const out: LineAgent = {};
  if (line.label) out.label = line.label;
  if (line.agentName) out.agentName = line.agentName;
  if (line.greeting) out.greeting = line.greeting;
  if (line.instructions) out.instructions = line.instructions;
  if (line.transferNumber) out.transferNumber = line.transferNumber;
  if (line.characterId) out.characterId = line.characterId;
  return Object.keys(out).length ? out : undefined;
}

export type InboundResolution =
  | {
      kind: 'resolved';
      clientId: string;
      businessName: string;
      lineLabel?: string;
      /**
       * L'agent propre à la ligne composée, quand elle en a un.
       *
       * Le libellé était déjà calculé ici, puis JETÉ: il n'atteignait jamais le
       * prompt. Un garage avec une ligne atelier et une ligne vente avait donc
       * le même agent sur les deux, et l'agent ne savait même pas laquelle
       * avait sonné. Ce qui est rendu ici descend maintenant jusqu'à
       * `buildAssistantForCall`.
       */
      line?: LineAgent;
      via: 'dialed' | 'diversion';
    }
  | { kind: 'unknown'; dialed: string | null };

/**
 * Le numéro que l'appelant a RÉELLEMENT composé, quand l'appel a été renvoyé.
 *
 * Pourquoi ça compte: aujourd'hui chaque client doit posséder sa propre ligne,
 * parce que le numéro composé est la seule chose qui dise quelle entreprise on
 * appelle. Un client qui renvoie simplement son numéro vers une ligne partagée
 * serait indistinguable de tous les autres qui font pareil. C'est ce qui oblige
 * à acheter, et à faire valider, un numéro par client.
 *
 * Or un renvoi transporte souvent son origine. En SIP c'est l'en-tête
 * `Diversion`, dont la valeur ressemble à
 * `<sip:+3225550011@operateur.be>;reason=unconditional`; côté Twilio le champ
 * s'appelle `ForwardedFrom`. Quand l'un des deux arrive, on tient le numéro du
 * CLIENT, et une seule ligne peut alors servir toute la flotte.
 *
 * Les chemins sont donc cherchés au pluriel, sans en privilégier un: la forme
 * exacte du webhook Vapi n'a pas pu être vérifiée depuis ce poste (docs
 * inaccessibles), et aucun appel entrant réel n'a encore été passé. Ne rien
 * trouver n'est pas une panne: on retombe sur le numéro composé, c'est-à-dire
 * exactement le comportement actuel.
 */
const DIVERSION_KEYS = ['diversion', 'x-original-called-number', 'x-diversion', 'forwardedfrom', 'forwarded-from'];

/** `<sip:+3225550011@host>;reason=…`, `tel:+32…`, ou un numéro nu. */
function numberFromHeader(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const uri = raw.match(/(?:sip|tel):\+?([0-9][0-9.\-() ]{6,})/i);
  const candidate = uri ? uri[1] : raw;
  return normalizeNumber(candidate);
}

/**
 * Cherche un numéro dans les en-têtes, quel que soit le sac qui les porte.
 *
 * Plusieurs sacs possibles, tous parcourus: en-têtes SIP nommés, détails du
 * fournisseur téléphonique, en-têtes personnalisés. Le premier qui rend un
 * numéro exploitable gagne.
 */
function headerNumber(call: any, keys: string[]): string | null {
  const bags: any[] = [
    call.sipHeaders,
    call.customSipHeaders,
    call.phoneCallProviderDetails,
    call.phoneCallProviderDetails?.sipHeaders,
    call.phoneCallProviderDetails?.headers,
  ];

  for (const bag of bags) {
    if (!bag || typeof bag !== 'object') continue;
    for (const [key, value] of Object.entries(bag)) {
      if (!keys.includes(key.toLowerCase())) continue;
      const found = numberFromHeader(value);
      if (found) return found;
    }
  }
  return null;
}

function callOf(event: any): any {
  const call = event?.message?.call ?? event?.call ?? event?.message ?? null;
  return call && typeof call === 'object' ? call : null;
}

export function divertedNumber(event: any): string | null {
  const call = callOf(event);
  if (!call) return null;
  return headerNumber(call, DIVERSION_KEYS);
}

/**
 * QUI appelle, sur un appel renvoyé (REL-11).
 *
 * `divertedNumber` répond à « quel client a été appelé ». Celle-ci répond à
 * l'autre question, et c'est la dangereuse: certains opérateurs remplacent le
 * numéro de l'appelant par celui de la ligne qui renvoie. L'agent voit alors
 * arriver, à chaque appel, le numéro du commerce lui-même.
 *
 * Ce que ça casse n'est pas un confort. Le numéro de l'appelant est la CLÉ de
 * la mémoire d'appelant, du rappel promis, et surtout de l'opposition: un
 * « ne me rappelez jamais » enregistré sous le numéro du commerce mettrait
 * TOUS ses appelants sur liste d'opposition, d'un coup. Un numéro faux est ici
 * pire qu'un numéro absent.
 *
 * D'où la règle: quand le numéro présenté est exactement celui qui a renvoyé,
 * il ne désigne personne. On cherche alors l'appelant dans les en-têtes que
 * les opérateurs utilisent pour le transporter, et si aucun ne le porte, on
 * rend `null` — l'appel se déroule normalement, simplement sans mémoire.
 *
 * `businessPhone` est accepté en second recours pour le cas où l'en-tête de
 * renvoi manque alors que la substitution a bien eu lieu: on connaît par la
 * fiche client le numéro qui renvoie.
 */
const CALLER_KEYS = [
  'p-asserted-identity',
  'remote-party-id',
  'x-original-caller',
  'x-caller-number',
  'x-original-from',
];

export interface CallerIdentity {
  /** Le numéro exploitable, ou `null` s'il ne désigne personne. */
  number: string | null;
  /** D'où il vient: le champ habituel, un en-tête, ou nulle part. */
  source: 'customer' | 'header' | 'none';
  /** Vrai quand le numéro présenté était celui de la ligne qui renvoie. */
  substituted: boolean;
}

export function callerIdentity(event: any, businessPhone?: string | null): CallerIdentity {
  const call = callOf(event);
  const presented = normalizeNumber(call?.customer?.number ?? null);
  if (!presented) return { number: null, source: 'none', substituted: false };

  const forwarder = divertedNumber(event) ?? normalizeNumber(businessPhone ?? null);
  if (!forwarder || presented !== forwarder) {
    return { number: presented, source: 'customer', substituted: false };
  }

  /* Substitution avérée: le numéro présenté EST la ligne qui renvoie. */
  const fromHeader = headerNumber(call, CALLER_KEYS);
  if (fromHeader && fromHeader !== forwarder) {
    return { number: fromHeader, source: 'header', substituted: true };
  }

  /* Dit une fois par appel, et pas en silence: c'est un défaut d'opérateur,
     pas un défaut de code, et il se corrige chez l'opérateur du client. */
  logger.warn(
    `[Inbound] appel renvoyé sans identité d'appelant: le numéro présenté (${presented}) est la ligne qui renvoie. ` +
      'Mémoire d\'appelant et opposition désactivées pour cet appel.',
  );
  return { number: null, source: 'none', substituted: true };
}

/* `normalizeNumber` vient de l'attribution, et non d'une copie locale: l'un
   decide de la PROPRIETE d'une ligne, l'autre de son ROUTAGE. Deux definitions
   qui divergeraient enverraient les appels chez un client qui n'a jamais tenu
   le numero. */

class InboundRoutingService {
  /** Voir la fonction du même nom: exposée ici pour que le webhook n'ait qu'un
      seul point d'entrée sur ce module. */
  divertedNumber(event: unknown): string | null {
    return divertedNumber(event);
  }

  /**
   * Resolve the tenant for a call, from the number that was dialed.
   *
   * Matching is done in memory on normalised digits rather than in SQL: stored
   * numbers are not consistently formatted, and a `LIKE` on a formatted column
   * would miss the ones that are.
   */
  async resolveClient(dialedRaw: unknown, divertedRaw?: unknown): Promise<InboundResolution> {
    /* LE NUMÉRO D'ORIGINE PASSE DEVANT.
     *
     * Sur un appel renvoyé, le numéro composé est le NÔTRE et ne dit rien du
     * client; celui d'origine est le SIEN. Chercher d'abord l'origine, c'est ce
     * qui permettrait à plusieurs clients de renvoyer vers une seule ligne.
     *
     * Le risque, et il est assumé: cet en-tête vient du réseau, pas de nous.
     * Quelqu'un qui saurait en poser un ne pourrait toutefois joindre que la
     * réceptionniste d'un client DÉJÀ enregistré, jamais en inventer une, parce
     * que la résolution ne retient que des numéros connus. À revoir le jour où
     * une ligne partagée sera réellement mise en service. */
    const diverted = normalizeNumber(divertedRaw);
    if (diverted) {
      const viaDiversion = await this.matchNumber(diverted, 'diversion');
      if (viaDiversion.kind === 'resolved') return viaDiversion;
      logger.warn(`[InboundRouting] origine de renvoi ${diverted} inconnue, on retombe sur le numéro composé`);
    }
    return this.matchNumber(normalizeNumber(dialedRaw), 'dialed');
  }

  private async matchNumber(dialed: string | null, via: 'dialed' | 'diversion'): Promise<InboundResolution> {
    if (!dialed) return { kind: 'unknown', dialed: null };

    /* Deux sources, et non plus une: le numéro principal du client, et ses
       lignes supplémentaires (multi-sites). Un client qui n'en a aucune se
       comporte exactement comme avant. */
    const clients = await prisma.client.findMany({
      where: {
        vapiAssistantId: { not: null },
        subscriptionStatus: { in: ['active', 'trialing'] },
        OR: [
          { vapiPhoneNumber: { not: null } },
          { phoneNumbers: { some: { isActive: true } } },
        ],
      },
      select: {
        id: true,
        businessName: true,
        vapiPhoneNumber: true,
        // Servent uniquement à départager un numéro partagé, plus bas.
        activationDate: true,
        createdAt: true,
        phoneNumbers: {
          where: { isActive: true },
          select: {
            number: true, label: true,
            // La surcharge d'agent de CETTE ligne. Tout est nullable: une ligne
            // qui ne règle rien rend exactement l'agent du client.
            agentName: true, greeting: true, instructions: true,
            transferNumber: true, characterId: true,
          },
        },
      },
    });

    /* Un client est retenu si le numéro composé est SON principal ou l'une de
       ses lignes. Le dédoublonnage se fait par client, pas par numéro: deux
       lignes du même client ne doivent pas ressembler à une ambiguïté. */
    const matches = clients.filter(c =>
      normalizeNumber(c.vapiPhoneNumber) === dialed ||
      (c.phoneNumbers ?? []).some(p => normalizeNumber(p.number) === dialed)
    );

    if (matches.length === 1) {
      const c = matches[0];
      /* Quelle LIGNE a sonné, quand ce n'est pas la principale: c'est ce qui
         permet plus tard de dire « Boutique Ixelles, bonjour » plutôt que le
         nom générique de l'entreprise. */
      const line = (c.phoneNumbers ?? []).find(p => normalizeNumber(p.number) === dialed);
      return {
        kind: 'resolved',
        clientId: c.id,
        businessName: c.businessName,
        ...(line?.label ? { lineLabel: line.label } : {}),
        ...(lineAgentOf(line) ? { line: lineAgentOf(line) } : {}),
        via,
      };
    }

    if (matches.length > 1) {
      /* Plusieurs clients vivants sur la même ligne. On refusait de trancher, et
         l'appelant entendait « ligne non configurée »: le deuxième client cassait
         donc aussi le premier. Raccrocher est pourtant le pire des deux maux, un
         appel manqué étant définitif là où un mauvais aiguillage se rattrape.
         On départage par le plus récemment activé, qui est le seul ordre non
         arbitraire disponible, et on crie dans les journaux: c'est une anomalie
         d'exploitation, à corriger en achetant une ligne, pas un cas normal.
         `allocateInboundNumber` empêche désormais cette situation de naître; ce
         bloc ne couvre que les fiches posées à la main ou héritées. */
      const ranked = [...matches].sort((a, b) => {
        const delta =
          (b.activationDate?.getTime() ?? b.createdAt.getTime()) -
          (a.activationDate?.getTime() ?? a.createdAt.getTime());
        /* A dates egales, l'identifiant tranche. Sans ce second critere le
           comparateur rend 0 et l'ordre vient de la base: le MEME appelant
           pouvait tomber sur une entreprise differente d'un appel a l'autre. */
        return delta !== 0 ? delta : a.id.localeCompare(b.id);
      });
      const chosen = ranked[0];
      logger.error(
        `[InboundRouting] ${matches.length} clients partagent ${dialed} ` +
          `(${matches.map(c => c.businessName).join(', ')}). ` +
          `Appel routé vers « ${chosen.businessName} », le plus récemment activé. ` +
          'Donner une ligne propre à chaque client.',
      );
      const line = (chosen.phoneNumbers ?? []).find(p => normalizeNumber(p.number) === dialed);
      return {
        kind: 'resolved',
        clientId: chosen.id,
        businessName: chosen.businessName,
        ...(line?.label ? { lineLabel: line.label } : {}),
        ...(lineAgentOf(line) ? { line: lineAgentOf(line) } : {}),
        via,
      };
    }

    if (via === 'dialed') logger.warn(`[InboundRouting] no active client owns ${dialed}`);
    return { kind: 'unknown', dialed };
  }

  /**
   * What the caller hears when routing fails.
   *
   * Deliberately not silence and not a technical message: someone rang a
   * business and deserves a sentence they can act on. It also does not pretend
   * to be any particular business, because we do not know which one they wanted.
   */
  unroutableAssistant(lang: 'fr' | 'en' = 'fr') {
    const message = lang === 'fr'
      ? "Bonjour, cette ligne n'est pas encore configurée. Merci de rappeler un peu plus tard."
      : 'Hello, this line is not set up yet. Please try again a little later.';

    return {
      name: 'Unrouted line',
      firstMessage: message,
      // Say the line and hang up. No model, no tools: there is nothing to
      // discuss, and keeping the caller on an agent with no business context
      // would only waste their time and our minutes.
      model: {
        provider: 'openai',
        model: TEXT_MODEL,
        maxTokens: 40,
        messages: [{ role: 'system', content: `Say exactly: "${message}" then end the call.` }],
      },
      endCallFunctionEnabled: true,
      endCallMessage: message,
      maxDurationSeconds: 20,
    };
  }
}

export const inboundRoutingService = new InboundRoutingService();
