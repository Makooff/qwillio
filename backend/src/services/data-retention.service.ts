import { phoneForms } from '../utils/phone-forms';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { twilioRecordingService, sidDepuisUrl } from './voice/twilio-recording.service';
import { callRecordingService, ownRecordingId } from './voice/call-recording.service';
import { env } from '../config/env';

/**
 * Rétention et purge des données d'appel (roadmap 2.2).
 *
 * La politique de confidentialité publiée promet 90 jours sur les
 * enregistrements et transcripts; jusqu'ici aucun job ne l'appliquait — les
 * données s'accumulaient sans fin, en contradiction avec la promesse. Ce
 * service est ce qui rend la politique vraie.
 *
 * Principe: on ne supprime pas les LIGNES d'appel, on en efface le CONTENU
 * personnel (transcript, enregistrement, identité de l'appelant). La ligne
 * reste pour la facturation et les statistiques (durée, coût, statut), qui ne
 * portent aucune donnée personnelle de l'appelant. `CallerMemory`, qui n'est
 * QUE du personnel, est supprimée entièrement.
 *
 * L'enregistrement audio vit chez Vapi, pas chez nous: effacer l'URL sans
 * effacer l'objet distant serait une purge de façade. On appelle donc
 * DELETE /call/{id} chez Vapi (best-effort, plafonné par run) avant de vider
 * la ligne locale.
 */

/** La durée promise par la politique de confidentialité. */
export const DEFAULT_RETENTION_DAYS = 90;
/** Plancher: en dessous, le client se prive de l'historique « qualité ». */
export const MIN_RETENTION_DAYS = 30;
/** Plafond: 5 ans, la durée « preuve » (prescription contractuelle). */
export const MAX_RETENTION_DAYS = 1825;
/** Suppressions Vapi par run — un run quotidien rattrape vite un backlog. */
const VAPI_DELETE_MAX_PER_RUN = 500;

export function resolveRetentionDays(retentionDays: number | null | undefined): number {
  if (typeof retentionDays !== 'number' || !Number.isFinite(retentionDays)) {
    return DEFAULT_RETENTION_DAYS;
  }
  return Math.min(MAX_RETENTION_DAYS, Math.max(MIN_RETENTION_DAYS, Math.round(retentionDays)));
}

export function cutoffFor(days: number, now: Date = new Date()): Date {
  return new Date(now.getTime() - days * 86_400_000);
}

/**
 * La date limite d'un appel qu'on enregistre à l'instant (LEG-4).
 *
 * Posée à l'ÉCRITURE et non recalculée à chaque purge: un enregistrement doit
 * porter son échéance, sinon « jusqu'à quand gardez-vous cet appel » n'a pas de
 * réponse vérifiable. C'est ce que la CNIL demande de pouvoir montrer, et une
 * date recalculée depuis un réglage qui a pu changer entre-temps ne le montre
 * pas.
 */
export function retainUntilFor(retentionDays: number | null | undefined, now: Date = new Date()): Date {
  return new Date(now.getTime() + resolveRetentionDays(retentionDays) * 86_400_000);
}

/**
 * « Cet appel est-il échu ? », dans le langage de Prisma.
 *
 * Deux termes, et l'effacement part au PREMIER des deux. La date posée à
 * l'écriture empêche un client de PROLONGER ce qui est déjà enregistré en
 * rallongeant son réglage; le calcul courant lui permet de le RACCOURCIR. Les
 * deux vont dans le sens de l'appelant, ce qui est le seul sens qui compte ici.
 * Les lignes antérieures à la colonne n'ont pas de date: seul le calcul les
 * régit, et il suffit.
 */
function expired(cutoff: Date, now: Date) {
  return { OR: [{ createdAt: { lt: cutoff } }, { retainUntil: { lte: now } }] };
}

/** Les champs de ClientCall qui portent du personnel appelant. */
const CLIENT_CALL_ERASURE = {
  transcript: null,
  summary: null,
  recordingUrl: null,
  callerNumber: null,
  callerName: null,
  nameCollected: null,
  emailCollected: null,
  phoneCollected: null,
  bookingDetails: null,
} as const;

export interface PurgeReport {
  clients: number;
  clientCallsPurged: number;
  callerMemoriesDeleted: number;
  /** Lignes BLOQUÉES vidées de leur personnel, opposition conservée. */
  callerMemoriesAnonymised: number;
  vapiDeletions: number;
  vapiDeletionFailures: number;
  outboundCallsPurged: number;
  prospectTranscriptsPurged: number;
  /** Conversations écrites (widget, SMS) échues, messages compris. */
  chatConversationsPurged: number;
}

class DataRetentionService {
  /**
   * Purge quotidienne. Idempotente par construction: une ligne déjà purgée ne
   * matche plus les filtres « contenu non nul ».
   */
  async purgeExpiredCallData(now: Date = new Date()): Promise<PurgeReport> {
    const report: PurgeReport = {
      clients: 0,
      clientCallsPurged: 0,
      callerMemoriesDeleted: 0,
      callerMemoriesAnonymised: 0,
      vapiDeletions: 0,
      vapiDeletionFailures: 0,
      outboundCallsPurged: 0,
      prospectTranscriptsPurged: 0,
      chatConversationsPurged: 0,
    };

    const clients = await prisma.client.findMany({
      select: { id: true, retentionDays: true, businessName: true },
    });
    let vapiBudget = VAPI_DELETE_MAX_PER_RUN;

    for (const client of clients) {
      const cutoff = cutoffFor(resolveRetentionDays(client.retentionDays), now);

      // 1. L'audio chez Vapi d'abord: si la suppression distante échoue, la
      //    ligne locale garde son URL et sera retentée demain.
      if (vapiBudget > 0) {
        const withRecordings = await prisma.clientCall.findMany({
          where: { clientId: client.id, ...expired(cutoff, now), recordingUrl: { not: null } },
          select: { id: true, vapiCallId: true, recordingUrl: true },
          take: vapiBudget,
        });
        for (const call of withRecordings) {
          const ok = await this.supprimerLAudio(client.id, call.recordingUrl, call.vapiCallId);
          if (ok) {
            // Purge locale immédiate: si le processus meurt entre les deux,
            // la ligne garde son URL et sera revisitée demain — un DELETE
            // Vapi rejoué répond 404, traité comme un succès.
            await prisma.clientCall.update({ where: { id: call.id }, data: CLIENT_CALL_ERASURE });
            report.vapiDeletions += 1;
            report.clientCallsPurged += 1;
          } else {
            report.vapiDeletionFailures += 1;
          }
          vapiBudget -= 1;
        }
      }

      // 2. Le contenu local sans audio distant. Une URL Twilio est suffisante
      //    pour supprimer l'audio, même sans vapiCallId : ne jamais l'effacer
      //    ici comme « orpheline » sans confirmation distante.
      const purged = await prisma.clientCall.updateMany({
        where: {
          clientId: client.id,
          /* `AND` explicite: l'échéance et la forme de la ligne portent chacune
             leur propre `OR`, et les fondre en un seul effacerait des appels
             non échus. */
          AND: [
            expired(cutoff, now),
            {
              OR: [
                { recordingUrl: null, transcript: { not: null } },
                { recordingUrl: null, callerNumber: { not: null } },
                { recordingUrl: null, callerName: { not: null } },
                { recordingUrl: null, nameCollected: { not: null } },
                { recordingUrl: null, emailCollected: { not: null } },
                { recordingUrl: null, summary: { not: null } },
              ],
            },
          ],
        },
        data: CLIENT_CALL_ERASURE,
      });
      report.clientCallsPurged += purged.count;

      /* 3. La mémoire d'appelant.
       *
       * En DEUX temps, et la distinction n'est pas cosmétique.
       *
       * Une ligne ordinaire n'est QUE du personnel: elle se supprime.
       *
       * Une ligne BLOQUÉE, elle, porte une opposition — « ne me rappelez
       * jamais ». La supprimer rendrait l'appelant rappelable, ce qui est
       * l'inverse exact de ce qu'il a demandé: c'était le comportement, et une
       * opposition vieille de trois mois disparaissait toute seule. Le RGPD
       * demande d'ailleurs de CONSERVER une liste d'opposition, précisément
       * pour pouvoir l'honorer.
       * On garde donc le strict nécessaire pour ne pas le rappeler (le numéro
       * et le drapeau) et on efface tout le reste: nom, courriel, portrait,
       * préférences, dernier résumé.
       *
       * Le filtre de date lit `createdAt` quand `lastCallAt` est absent. Une
       * ligne créée par `block()` n'a JAMAIS de `lastCallAt`, et en SQL un NULL
       * ne matche aucune comparaison: sans ce repli, ces lignes n'étaient
       * jamais échues, donc jamais nettoyées. */
      const memoryExpired = {
        OR: [{ lastCallAt: { lt: cutoff } }, { lastCallAt: null, createdAt: { lt: cutoff } }],
      };

      const memories = await prisma.callerMemory.deleteMany({
        where: { clientId: client.id, isBlocked: false, ...memoryExpired },
      });
      report.callerMemoriesDeleted += memories.count;

      /* `AND` explicite: l'échéance et « il reste quelque chose à effacer »
         portent chacune leur `OR`, et les fondre en un seul viderait des
         lignes non échues. Même piège que la requête d'appels ci-dessus.
         Le second `OR` est ce qui rend la purge idempotente: une ligne déjà
         vidée ne matche plus, donc le rapport ne la recompte pas chaque jour. */
      const anonymised = await prisma.callerMemory.updateMany({
        where: {
          clientId: client.id,
          isBlocked: true,
          AND: [
            memoryExpired,
            {
              OR: [
                { knownName: { not: null } },
                { email: { not: null } },
                { profileSummary: { not: null } },
                { lastSummary: { not: null } },
                { facts: { not: Prisma.DbNull } },
              ],
            },
          ],
        },
        data: {
          knownName: null,
          email: null,
          profileSummary: null,
          lastSummary: null,
          lastOutcome: null,
          facts: Prisma.DbNull,
          preferences: [],
        },
      });
      report.callerMemoriesAnonymised += anonymised.count;

      /* 4. Les conversations écrites, à la même rétention que les appels. Les
         messages partent avec (cascade). Une opposition STOP n'est pas ici:
         elle vit dans `sms_opt_outs`, qui n'expire pas. Un échec ne bloque
         pas la purge des appels, déjà faite. */
      try {
        const chats = await prisma.chatConversation.deleteMany({
          where: { clientId: client.id, lastMessageAt: { lt: cutoff } },
        });
        report.chatConversationsPurged += chats.count;
      } catch (error) {
        logger.warn(`[Retention] conversations écrites non purgées (${client.id}): ${(error as Error).message}`);
      }
      /* 5. Un audio dont la fiche n'a jamais été écrite : plus rien ne le
         désigne, il part donc à la même échéance que les appels. */
      try {
        await prisma.callRecording.deleteMany({ where: { clientId: client.id, createdAt: { lt: cutoff } } });
      } catch (error) {
        logger.warn(`[Retention] audios non purgés (${client.id}): ${(error as Error).message}`);
      }
      report.clients += 1;
    }

    // 4. Monde outbound (les données de prospection de Qwillio lui-même),
    //    à la rétention par défaut.
    const defaultCutoff = cutoffFor(DEFAULT_RETENTION_DAYS, now);
    const outbound = await prisma.call.updateMany({
      where: { createdAt: { lt: defaultCutoff }, OR: [{ transcript: { not: null } }, { recordingUrl: { not: null } }] },
      data: { transcript: null, recordingUrl: null },
    });
    report.outboundCallsPurged = outbound.count;

    const prospects = await prisma.prospect.updateMany({
      where: { lastCallDate: { lt: defaultCutoff }, callTranscript: { not: null } },
      data: { callTranscript: null },
    });
    report.prospectTranscriptsPurged = prospects.count;

    logger.info(
      `[Retention] purge — ${report.clientCallsPurged} appels client, ` +
        `${report.callerMemoriesDeleted} mémoires (+${report.callerMemoriesAnonymised} oppositions vidées), ` +
        `${report.vapiDeletions} audios Vapi ` +
        `(${report.vapiDeletionFailures} échecs), ${report.outboundCallsPurged} appels outbound, ` +
        `${report.prospectTranscriptsPurged} transcripts prospects, ` +
        `${report.chatConversationsPurged} conversations écrites`
    );
    return report;
  }

  /**
   * Effacement à la demande d'UN appelant chez UN client (droit du sujet de
   * données — l'appelant, pas le titulaire du compte). Toujours scopé
   * clientId: le même numéro chez un autre client est un autre dossier.
   */
  async eraseCaller(
    clientId: string,
    callerNumber: string,
  ): Promise<{ calls: number; memoryDeleted: boolean; optOutKept: boolean }> {
    /* Le même numéro est stocké tantôt en chiffres, tantôt en E.164 avec
       « + » (phone-forms). Un effacement qui n'en vise qu'une écriture
       laisse l'autre en place, ce qui n'est pas un effacement. */
    const forms = phoneForms(callerNumber);
    const calls = await prisma.clientCall.findMany({
      where: { clientId, callerNumber: { in: forms } },
      select: { id: true, vapiCallId: true, recordingUrl: true },
    });

    for (const call of calls) {
      if (call.recordingUrl) {
        const deleted = await this.supprimerLAudio(clientId, call.recordingUrl, call.vapiCallId);
        if (!deleted) throw new Error('Suppression audio distante incomplète, données conservées pour réessai.');
      }
    }

    /* Un audio reçu mais pas encore relié à sa fiche s'efface aussi. */
    const rooms = calls.map(c => c.vapiCallId).filter((r): r is string => Boolean(r));
    if (rooms.length) {
      await prisma.callRecording.deleteMany({ where: { clientId, room: { in: rooms } } });
      /* Et le message qu'il a laissé, que l'agent a noté à part. */
      for (let i = 0; i < rooms.length; i += 100) {
        await prisma.agentCrmActivity.deleteMany({
          where: {
            clientId, type: 'lead_capture',
            OR: rooms.slice(i, i + 100).map(room => ({ content: { path: ['vapiCallId'], equals: room } })),
          },
        });
      }
    }

    const updated = await prisma.clientCall.updateMany({
      where: { clientId, callerNumber: { in: forms } },
      data: CLIENT_CALL_ERASURE,
    });

    /* Une OPPOSITION survit à l'effacement, et c'est dans l'intérêt de la
       personne qui le demande.
       Supprimer la ligne entière effacerait le « ne me rappelez jamais » avec
       le reste, et l'appelant redeviendrait rappelable: il aurait exercé un
       droit et récolté exactement ce qu'il refusait. On garde donc le strict
       minimum pour ne pas le rappeler — son numéro et le drapeau — et on efface
       tout le reste. Un numéro sur une liste d'opposition ne peut lui nuire:
       il ne sert qu'à ne pas l'appeler.
       Sans opposition, la ligne n'est QUE du personnel: elle disparaît. */
    const memories = await prisma.callerMemory.findMany({
      where: { clientId, callerNumber: { in: forms } },
      select: { callerNumber: true, isBlocked: true },
    });

    let memoryDeleted = false;
    let optOutKept = false;
    for (const memory of memories) {
      if (memory.isBlocked) {
        await prisma.callerMemory.update({
          where: { clientId_callerNumber: { clientId, callerNumber: memory.callerNumber } },
          data: {
            knownName: null,
            email: null,
            profileSummary: null,
            lastSummary: null,
            lastOutcome: null,
            facts: Prisma.DbNull,
            preferences: [],
          },
        });
        optOutKept = true;
      } else {
        const deleted = await prisma.callerMemory.deleteMany({
          where: { clientId, callerNumber: memory.callerNumber },
        });
        if (deleted.count > 0) memoryDeleted = true;
      }
    }

    logger.info(
      `[Retention] caller erased for client ${clientId}: ${updated.count} calls, ` +
        `memory=${memoryDeleted}${optOutKept ? ', opposition conservée' : ''}`,
    );
    return { calls: updated.count, memoryDeleted, optOutKept };
  }

  /** DELETE /call/{id} chez Vapi. Best-effort: un échec sera retenté demain. */
  /**
   * Efface l'audio LÀ OÙ IL EST, ce qui n'est plus toujours chez Vapi.
   *
   * Depuis `voice-core`, l'enregistrement est celui de Twilio et `vapiCallId`
   * ne porte plus un identifiant Vapi mais le nom de la salle LiveKit. Envoyer
   * ce nom à Vapi rend un 404 — que cette classe traite en succès, à raison,
   * puisqu'un audio absent est l'objectif. Le résultat serait donc le pire des
   * deux mondes: la ligne locale perdrait son URL, la purge se déclarerait
   * satisfaite, et l'audio resterait chez Twilio pour toujours, hors de portée
   * de toute purge future puisque plus rien ne pointerait dessus.
   *
   * L'URL tranche sans ambiguïté: une adresse `…twilio.com/…/Recordings/RE…`
   * porte son SID ET sa région. Les transmettre ensemble évite de purger
   * l'ancienne ressource US1 sur IE1 (un faux succès 404 laisserait l'audio).
   */
  private async supprimerLAudio(clientId: string, recordingUrl: string | null, vapiCallId: string | null): Promise<boolean> {
    const ownId = ownRecordingId(recordingUrl);
    if (ownId) return callRecordingService.remove(clientId, ownId);
    const sidTwilio = sidDepuisUrl(recordingUrl);
    if (sidTwilio) return twilioRecordingService.supprimer(sidTwilio, recordingUrl!);
    if (vapiCallId) return this.deleteVapiCall(vapiCallId);
    return false;
  }

  private async deleteVapiCall(vapiCallId: string): Promise<boolean> {
    if (!env.VAPI_PRIVATE_KEY) return false;
    try {
      const res = await fetch(`${env.VAPI_BASE_URL}/call/${vapiCallId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${env.VAPI_PRIVATE_KEY}` },
      });
      // 404: l'appel n'existe déjà plus chez Vapi — l'objectif est atteint.
      return res.ok || res.status === 404;
    } catch (err) {
      logger.warn(`[Retention] Vapi delete failed for ${vapiCallId}: ${(err as Error).message}`);
      return false;
    }
  }
}

export const dataRetentionService = new DataRetentionService();
