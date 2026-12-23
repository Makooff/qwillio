import { logger } from '../config/logger';
import { workerHeartbeatService } from '../services/voice/worker-heartbeat.service';

/**
 * La veille du pouls du worker: un tour par minute, `unref` pour ne jamais
 * retenir le processus. Le service décide seul s'il doit crier (production,
 * VOICE_RUNTIME=core, veille armée): ce job ne fait que lui donner l'heure.
 */
const TICK_MS = 60 * 1000;
let timer: NodeJS.Timeout | null = null;

export function startVoiceCoreHeartbeatWatch(): void {
  if (timer) return;
  void workerHeartbeatService.hydrate();
  timer = setInterval(() => {
    try {
      workerHeartbeatService.check();
    } catch (e) {
      logger.warn(`[WorkerHeartbeat] tour de veille échoué: ${(e as Error).message}`);
    }
  }, TICK_MS);
  timer.unref?.();
}

export function stopVoiceCoreHeartbeatWatch(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
