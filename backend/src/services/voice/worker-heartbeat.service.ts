import { logger } from '../../config/logger';
import { env } from '../../config/env';
import { prisma } from '../../config/database';
import { discordService } from '../discord.service';

/**
 * LE POULS DU WORKER `qwillio-voice-core`.
 *
 * Le canari de la ligne muette (`dead-call-watch`) compte les appels terminés
 * sans une parole. Il a un angle mort, le même que celui qu'il a été écrit
 * pour combler chez son voisin : il se nourrit des fins d'appel. Si le worker
 * est MORT (processus tombé, déploiement raté, agent désinscrit de LiveKit),
 * aucun appel ne se termine chez nous, aucune remontée n'arrive, et la série
 * reste à zéro. L'appelant, lui, tombe sur un SIP qui ne décroche pas. Un
 * canari qui se nourrit du trafic ne signale pas l'absence de trafic, encore.
 *
 * D'où un signal qui ne dépend d'AUCUN appel : le worker bat toutes les 60 s
 * (`POST /api/voice-core/heartbeat`), et sans battement depuis 5 minutes la
 * veille crie sur Discord. Un battement suivant annonce la levée : sans elle,
 * personne ne sait que c'est fini (même règle que `dead-call-watch`).
 *
 * ARMEMENT, et c'est ce qui évite le faux positif du premier jour : la veille
 * ne crie que si un pouls a DÉJÀ été vu, en mémoire depuis le démarrage ou en
 * base (`voice_core_heartbeats`, relue au démarrage). Un worker qui n'envoie
 * pas encore de pouls ne déclenche donc rien ; dès qu'il en a envoyé un, son
 * silence devient une panne. Une alerte qui crie sur un worker sain s'apprend
 * à être ignorée, et c'est alors la vraie qu'on ignore.
 */

/** Sans battement depuis 5 minutes, le worker est tenu pour mort. */
export const HEARTBEAT_STALE_MS = 5 * 60 * 1000;
/** Une panne franche reste une panne : on ne la répète qu'une fois l'heure. */
const REALERT_MS = 60 * 60 * 1000;

export interface HeartbeatInput {
  workerId?: unknown;
  agentName?: unknown;
  version?: unknown;
  region?: unknown;
  activeCalls?: unknown;
}

export interface WorkerBeat {
  workerId: string;
  agentName: string | null;
  version: string | null;
  region: string | null;
  activeCalls: number | null;
  lastSeenAt: number;
}

function court(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

/** Une charge de pouls lue sans jamais lever : un pouls mal formé reste un pouls. */
export function normaliserPouls(input: HeartbeatInput, now: number): WorkerBeat {
  const calls = Number(input.activeCalls);
  return {
    workerId: court(input.workerId, 128) ?? 'default',
    agentName: court(input.agentName, 128),
    version: court(input.version, 64),
    region: court(input.region, 64),
    activeCalls: Number.isFinite(calls) && calls >= 0 ? Math.trunc(calls) : null,
    lastSeenAt: now,
  };
}

export class WorkerHeartbeatService {
  private beats = new Map<string, WorkerBeat>();
  private armed = false;
  private alerting = false;
  private lastAlertAt = 0;
  private downSince: number | null = null;

  /** Un pouls reçu. Ne lève jamais ; l'écriture en base est détachée. */
  record(input: HeartbeatInput, now = Date.now()): WorkerBeat {
    const beat = normaliserPouls(input, now);
    this.beats.set(beat.workerId, beat);
    this.armed = true;

    if (this.alerting) {
      const duree = this.downSince ? Math.round((now - this.downSince) / 60000) : null;
      this.alerting = false;
      this.downSince = null;
      this.announce(
        `✅ Voix: le worker qwillio-voice-core bat de nouveau (${beat.workerId}` +
          `${beat.agentName ? `, ${beat.agentName}` : ''})` +
          `${duree !== null ? ` après environ ${duree} min de silence` : ''}.`,
        'info',
      );
    }

    void prisma.voiceCoreHeartbeat
      .upsert({
        where: { workerId: beat.workerId },
        create: {
          workerId: beat.workerId, agentName: beat.agentName, version: beat.version,
          region: beat.region, activeCalls: beat.activeCalls, lastSeenAt: new Date(now),
        },
        update: {
          agentName: beat.agentName, version: beat.version, region: beat.region,
          activeCalls: beat.activeCalls, lastSeenAt: new Date(now),
        },
      })
      .catch((e: Error) => logger.warn(`[WorkerHeartbeat] pouls non écrit en base: ${e.message}`));
    return beat;
  }

  /**
   * Relit le dernier pouls connu en base, au démarrage. C'est ce qui arme la
   * veille quand le worker battait déjà avant ce déploiement : sans ça, un
   * worker mort pendant un redéploiement du backend ne serait jamais signalé.
   */
  async hydrate(): Promise<void> {
    try {
      const rows = await prisma.voiceCoreHeartbeat.findMany({ orderBy: { lastSeenAt: 'desc' }, take: 20 });
      for (const r of rows) {
        if (this.beats.has(r.workerId)) continue;
        this.beats.set(r.workerId, {
          workerId: r.workerId, agentName: r.agentName, version: r.version, region: r.region,
          activeCalls: r.activeCalls, lastSeenAt: r.lastSeenAt.getTime(),
        });
      }
      if (rows.length > 0) this.armed = true;
    } catch (e) {
      logger.warn(`[WorkerHeartbeat] pouls précédent illisible: ${(e as Error).message}`);
    }
  }

  /** Le plus récent pouls, tous workers confondus. */
  latest(): WorkerBeat | null {
    let best: WorkerBeat | null = null;
    for (const b of this.beats.values()) if (!best || b.lastSeenAt > best.lastSeenAt) best = b;
    return best;
  }

  /**
   * Un tour de veille. Ne crie qu'en production, sur le core, une fois armée.
   * Rend vrai si une alerte vient de partir (pour les tests).
   */
  check(now = Date.now(), opts: { force?: boolean } = {}): boolean {
    if (!opts.force && (env.NODE_ENV !== 'production' || env.VOICE_RUNTIME !== 'core')) return false;
    if (!this.armed) return false;
    const last = this.latest();
    if (!last) return false;
    const age = now - last.lastSeenAt;
    if (age < HEARTBEAT_STALE_MS) return false;
    if (this.alerting && now - this.lastAlertAt < REALERT_MS) return false;

    this.alerting = true;
    this.lastAlertAt = now;
    this.downSince ??= last.lastSeenAt;
    this.announce(
      `🔴 WORKER VOIX MUET: aucun pouls de qwillio-voice-core depuis ${Math.round(age / 60000)} min ` +
        `(dernier: ${last.workerId}${last.agentName ? `, ${last.agentName}` : ''}). ` +
        `Si le worker est tombé, les appels entrants ne sont PAS décrochés, et un renvoi actif ` +
        `fait perdre l'appel au commerce. À vérifier dans l'ordre: le processus du worker tourne-t-il, ` +
        `l'agent \`${env.LIVEKIT_AGENT_NAME}\` est-il enregistré sur LiveKit, puis la clé du pont ` +
        `(VOICE_CORE_API_KEY identique des deux côtés). \`npm run voice:core-doctor\` donne l'âge du pouls.`,
      'error',
    );
    return true;
  }

  summary(now = Date.now()) {
    const last = this.latest();
    return {
      armed: this.armed,
      alerting: this.alerting,
      lastSeenAt: last ? new Date(last.lastSeenAt).toISOString() : null,
      ageMs: last ? now - last.lastSeenAt : null,
      workers: [...this.beats.values()],
    };
  }

  private announce(message: string, level: 'error' | 'info'): void {
    logger[level](`[WorkerHeartbeat] ${message}`);
    void discordService
      .notifyAlerts(message)
      .catch(err => logger.warn(`[WorkerHeartbeat] alerte non transmise: ${(err as Error).message}`));
  }

  /** Point de reprise pour les tests. */
  reset(): void {
    this.beats.clear();
    this.armed = false;
    this.alerting = false;
    this.lastAlertAt = 0;
    this.downSince = null;
  }
}

export const workerHeartbeatService = new WorkerHeartbeatService();
