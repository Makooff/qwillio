import { prisma } from '../../config/database';
import { logger } from '../../config/logger';
import { smsService } from '../sms.service';
import { emailService } from '../email.service';
import type { VoiceLanguage } from './speech-plans';
import { clientLocale } from '../../utils/client-locale';

/**
 * Prévenir le gérant qu'un appel vient de produire un lead.
 *
 * Le trou que ce module bouche est le plus grave qu'on ait trouvé, et il n'est
 * pas subtil: `captureLead` écrivait l'activité CRM, écrivait la mémoire de
 * l'appelant, puis rendait la main **sans prévenir qui que ce soit**. Le champ
 * `urgency` était relevé pendant l'appel et jamais relu nulle part. Le seul
 * message temps réel du chemin vocal partait au TRANSFERT, donc jamais quand
 * l'agent avait fait son travail tout seul.
 *
 * Concrètement, le gérant l'apprenait au digest HEBDOMADAIRE. « L'IA répond
 * quand vous n'êtes pas là » ne vaut rien si vous l'apprenez six jours plus
 * tard, et c'est la promesse de base du produit, pas une option.
 *
 * ── Pourquoi à la FIN de l'appel, et non pendant ────────────────────────────
 *
 * `captureLead` s'exécute pendant que l'appelant attend une réponse: c'est le
 * chemin critique, et y ajouter un envoi de SMS le rallongerait pour tout le
 * monde. Surtout, le lead n'est pas encore complet à cet instant, l'agent
 * continue de le remplir. Et un gérant qui rappellerait dans la seconde
 * tomberait sur un appelant encore en ligne avec l'IA.
 *
 * « Immédiat » veut donc dire quelques secondes après le raccroché, pas
 * pendant. Le rapport de fin d'appel porte un lead complet, et il est hors du
 * chemin critique.
 *
 * ── Ce que ce module ne fait jamais ─────────────────────────────────────────
 *
 * Il ne peut pas faire échouer la fin d'appel. Une alerte est un supplément:
 * perdre un SMS coûte un rappel tardif, perdre le rapport de fin d'appel coûte
 * la transcription, l'analyse, la mémoire et la facturation de l'appel.
 */

export type LeadAlertThreshold = 'all' | 'urgent' | 'none';

export interface LeadForAlert {
  name: string | null;
  email: string | null;
  /** Le numéro où RAPPELER, dicté par l'appelant quand il en a donné un. */
  phone?: string | null;
  reason: string;
  urgency: string;
  /**
   * POUR QUI le message est pris (20/09/2026).
   *
   * « Je voudrais parler a Marie »: une receptionniste humaine note le
   * destinataire, et c'est ce qui rend le message utilisable. Dans un commerce
   * a trois personnes, un message sans destinataire oblige le gerant a
   * rappeler pour demander a qui il s'adresse.
   */
  forPerson?: string | null;
  /**
   * QUAND rappeler, tel que l'appelant l'a dit (« apres 17h », « demain
   * matin »). Note en clair et jamais interprete en date: « demain » depend du
   * moment ou le gerant lit, et une date fabriquee ici serait une date que
   * personne n'a dite (6octoquadragesies).
   */
  callbackWhen?: string | null;
}

/**
 * Faut-il prévenir, à ce seuil, pour ce degré d'urgence.
 *
 * Pure et exportée: c'est la règle que le client règle depuis son portail, et
 * elle doit pouvoir être vérifiée sans monter un appel entier.
 */
/**
 * Le seuil décide des alertes INFORMATIVES. Il ne décide pas d'une PROMESSE.
 *
 * ## Le défaut, relevé sur un vrai appel le 11/09/2026
 *
 * « il me dit qu'il va faire passer le message, mais je n'ai pas reçu de
 * message. » Exact, et ce n'était pas un bug d'envoi: le seuil vaut `urgent`
 * par défaut, la demande n'était pas urgente, et l'alerte a été écartée en
 * silence. L'agent avait promis, le système n'a pas tenu.
 *
 * Deux réglages indépendants pouvaient donc se contredire: le prompt promet un
 * rappel dans TOUS les cas où il ne peut pas servir l'appelant, et le seuil
 * n'envoyait que les urgences. La contradiction ne se voyait nulle part, sauf
 * de l'appelant qui attend un rappel qui ne vient pas.
 *
 * ## Ce qui distingue une promesse d'une information
 *
 * Un rendez-vous PRIS, c'est un appelant servi: il repart avec ce qu'il venait
 * chercher, et le SMS au gérant n'est qu'un agrément. C'est là que le seuil a
 * un sens, et c'est ce qui évite « un message à chaque appel ».
 *
 * Un message PRIS sans rendez-vous, c'est une promesse faite de vive voix à
 * quelqu'un. Elle se tient quelle que soit l'urgence, parce que l'urgence est
 * jugée par nous et la promesse a été entendue par lui.
 *
 * ## Pourquoi `none` reste souverain
 *
 * `none` est un choix explicite du gérant, pas un défaut subi. Le forcer serait
 * décider à sa place. Mais le silence devient alors un mensonge de l'agent, et
 * c'est pour ça que l'appelant est prévenu ailleurs: voir le journal du
 * service, qui nomme ce cas au lieu de l'écarter sans un mot.
 */
export function shouldAlert(
  threshold: LeadAlertThreshold,
  urgency: string,
  promised = false,
): boolean {
  if (threshold === 'none') return false;
  if (promised) return true;
  if (threshold === 'all') return true;
  return urgency === 'high';
}

/** Le seuil du client, avec son défaut. Voir `client-config.service`. */
export function thresholdOf(config: unknown): LeadAlertThreshold {
  const raw = (config as { leadAlert?: string } | null)?.leadAlert;
  return raw === 'all' || raw === 'none' ? raw : 'urgent';
}

/**
 * Le texte du SMS.
 *
 * Court et dans cet ordre précis: qui, pourquoi, comment rappeler. Un gérant
 * lit cette notification sur un écran verrouillé, entre deux clients, et ce
 * qu'il doit pouvoir faire sans déverrouiller c'est décider si ça attend.
 */
export function buildSms(lead: LeadForAlert, callerNumber: string | null, lang: VoiceLanguage): string {
  const pick = (fr: string, nl: string, en: string) => (lang === 'fr' ? fr : lang === 'nl' ? nl : en);
  // Pas de traduction: « URGENT » se lit dans les trois langues, et un ternaire
  // qui rendrait la même chaîne des deux côtés se lirait comme un oubli.
  const urgent = lead.urgency === 'high' ? 'URGENT - ' : '';
  const who = lead.name || pick('Appelant', 'Beller', 'Caller');
  const why = lead.reason ? `${lang === 'fr' ? ' :' : ':'} ${lead.reason}` : '';
  /* Le numéro DICTÉ d'abord, l'identifiant d'appelant ensuite. Quand l'appelant
     en donne un autre, c'est là qu'il veut être rappelé: le rappeler sur la
     ligne d'où il téléphonait est précisément ce qu'il vient de corriger. */
  const rappel = lead.phone || callerNumber;
  const back = rappel ? pick(`\nRappeler : ${rappel}`, `\nTerugbellen: ${rappel}`, `\nCall back: ${rappel}`) : '';
  const head = pick('Nouveau contact', 'Nieuw contact', 'New lead');
  /* Borné à 320 caractères, soit deux segments SMS, et c'est le MOTIF qui se
     coupe, jamais le numéro.
     Le commentaire d'origine le promettait déjà; le code faisait l'inverse. Il
     concaténait tout et coupait la fin, or le numéro EST la fin: un motif
     bavard emportait donc exactement la seule partie inutilisable si elle est
     coupée. Un gérant recevait « Nouveau contact, Marie : je voudrais un
     rendez-vous pour... » et pas une chiffre pour rappeler.
     On réserve donc la place du numéro d'abord, et le motif prend ce qui
     reste. */
  /* POUR QUI, et QUAND rappeler: deux faits courts qui changent ce que le
     gerant peut faire du message, donc places avec le numero dans la partie
     RESERVEE, jamais dans le motif qui se fait couper. */
  const pour = lead.forPerson ? pick(`\nPour : ${lead.forPerson}`, `\nVoor: ${lead.forPerson}`, `\nFor: ${lead.forPerson}`) : '';
  const quand = lead.callbackWhen ? pick(`\nQuand : ${lead.callbackWhen}`, `\nWanneer: ${lead.callbackWhen}`, `\nWhen: ${lead.callbackWhen}`) : '';
  const fixe = `${urgent}${head} - ${who}`;
  const place = 320 - fixe.length - back.length - pour.length - quand.length;
  const motif = why.length > place ? `${why.slice(0, Math.max(0, place - 1))}…` : why;
  return `${fixe}${place > 0 ? motif : ''}${pour}${quand}${back}`.slice(0, 320);
}

/**
 * Les appels déjà signalés.
 *
 * Vapi peut délivrer un rapport de fin d'appel plus d'une fois, et deux SMS
 * pour un seul appelant font douter du produit plus qu'ils n'informent. En
 * mémoire, une heure: un doublon arrive dans la minute, pas le lendemain.
 */
const alerted = new Map<string, number>();
const DEDUP_TTL_MS = 60 * 60 * 1000;

function alreadySent(callId: string): boolean {
  const now = Date.now();
  for (const [id, at] of alerted) if (now - at > DEDUP_TTL_MS) alerted.delete(id);
  if (alerted.has(callId)) return true;
  alerted.set(callId, now);
  return false;
}

/**
 * Le nom et le motif viennent de l'APPELANT, via le modèle.
 *
 * Insérés tels quels dans l'email, ils y injecteraient du HTML: un appelant qui
 * dicte son nom peut dire ce qu'il veut, et le modèle le recopie fidèlement.
 * Le SMS n'a pas ce problème, l'email si.
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

class LeadAlertService {
  /**
   * Prévient le gérant, sur tous ses canaux à la fois.
   *
   * Trois canaux et non un: le SMS se perd dans une notification balayée,
   * l'email survit à la journée, et le canal d'équipe touche quelqu'un d'autre
   * que le patron. Aucun n'est fiable seul, et aucun ne coûte assez cher pour
   * qu'on choisisse.
   */
  async notify(input: {
    clientId: string;
    vapiCallId: string | null;
    lead: LeadForAlert | null;
    callerNumber: string | null;
    /** Le rendez-vous pris, quand il y en a un. Son ABSENCE vaut promesse. */
    bookingId?: string | null;
  }): Promise<{ sent: boolean; why?: string }> {
    const { clientId, vapiCallId, lead, callerNumber } = input;
    if (!lead) return { sent: false, why: 'no_lead' };
    if (vapiCallId && alreadySent(vapiCallId)) return { sent: false, why: 'duplicate' };

    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: {
        businessName: true,
        transferNumber: true,
        contactPhone: true,
        contactEmail: true,
        agentLanguage: true,
        vapiConfig: true,
      },
    });
    if (!client) return { sent: false, why: 'unknown_client' };

    const threshold = thresholdOf(client.vapiConfig);
    /* Sans rendez-vous, l'agent a dit à l'appelant qu'on le rappellerait: la
       promesse passe avant le seuil. Avec rendez-vous, l'appelant est servi et
       le seuil reprend la main. */
    const promised = !input.bookingId;
    if (!shouldAlert(threshold, lead.urgency, promised)) {
      if (promised) {
        /* Le gérant a choisi `none`, c'est son droit, mais l'agent vient de
           promettre un rappel à quelqu'un et personne ne le saura. On le dit
           ici plutôt que de l'écarter sans un mot. */
        logger.warn(
          `[Lead] promesse de rappel NON transmise pour ${clientId} (appel ${vapiCallId}): ` +
            `le seuil d'alerte est « none ». L'appelant attend un rappel que rien n'annonce.`,
        );
      }
      return { sent: false, why: `below_threshold_${threshold}` };
    }

    /* La règle PARTAGÉE, pas une huitième copie écrite à la main. */
    const lang: VoiceLanguage = clientLocale(client);
    const body = buildSms(lead, callerNumber, lang);

    /* `transferNumber` d'abord: c'est la ligne où un humain décroche, alors que
       `contactPhone` est le contact du COMPTE, qui peut être un comptable. */
    const phone = client.transferNumber || client.contactPhone;

    await Promise.allSettled([
      phone
        ? smsService.sendSMS(phone, body, { clientId, messageType: 'lead_alert' })
        : Promise.resolve(),
      client.contactEmail
        ? emailService.send({
            to: client.contactEmail,
            subject: body.split('\n')[0],
            /* Le rappel du RÉGLAGE, et pas seulement l'alerte.
               `emailService.send` ajoute un lien de désabonnement global à tout
               ce qu'il envoie. Sur une alerte que le gérant a lui-même demandée,
               c'est le mauvais bouton: il coupe tout au lieu de baisser le
               seuil, et il ne revient pas dessus. Nommer le bon endroit juste
               au-dessus évite ce clic. */
            html:
              `<p>${escapeHtml(body).replace(/\n/g, '<br>')}</p>`
              + '<p style="color:#777;font-size:12px">Pour recevoir moins d\'alertes, '
              + 'changez le seuil dans Paramètres, section Notifications.</p>',
          })
        : Promise.resolve(),
      this.postToTeamChannel(clientId, body),
    ]);

    logger.info(`[LeadAlert] ${clientId}: ${lead.urgency} — prévenu (seuil ${threshold})`);
    return { sent: true };
  }

  /**
   * Le canal d'équipe, quand le client en a branché un.
   *
   * Réutilise l'intégration Slack déjà connectée plutôt que d'en demander une
   * seconde: le client a collé cette URL une fois, il n'a pas à la recoller
   * pour recevoir la même information plus vite.
   */
  private async postToTeamChannel(clientId: string, text: string): Promise<void> {
    try {
      const integration = await prisma.crmIntegration.findFirst({
        where: { clientId, provider: 'slack', syncStatus: 'connected' },
        select: { config: true },
      });
      const url = (integration?.config as { webhookUrl?: string } | null)?.webhookUrl;
      if (!url) return;

      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(5_000),
      });
    } catch (error) {
      // Le canal d'équipe est le moins critique des trois: son échec ne doit
      // pas empêcher de consigner que le SMS et l'email sont partis.
      logger.warn(`[LeadAlert] canal d'équipe injoignable pour ${clientId}: ${(error as Error).message}`);
    }
  }
}

export const leadAlertService = new LeadAlertService();
