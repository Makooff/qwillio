/**
 * CONTEXTE DE LOCATAIRE pour la RLS Postgres (défense en profondeur).
 *
 * Voir docs/RLS-RUNBOOK.md. Résumé de la règle :
 * - `TENANT_RLS` absent ou autre chose que `enforce` vaut `off` : rien ne change,
 *   pas de stockage asynchrone, pas de transaction ajoutée, le client Prisma est
 *   strictement celui d'avant.
 * - En `enforce`, chaque requête HTTP part en contexte SYSTÈME (contournement), et
 *   seul `clientMiddleware` resserre la portée au client du jeton. Tout code hors
 *   requête (tâches, scripts) reste système. C'est volontaire : on ferme le portail
 *   client, qui est la surface où une clause `clientId` oubliée fuit, sans risquer
 *   de faire taire une tâche planifiée qui lit légitimement toute la flotte.
 * - On ne fait que RESSERRER. Revenir au système depuis une route resserrée exige
 *   `runAsSystem`, explicite et cherchable.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Request, Response, NextFunction } from 'express';

export type TenantRlsMode = 'off' | 'enforce';

/** Le rôle Postgres non propriétaire que la politique filtre (seul). */
export const RLS_APP_ROLE = 'qwillio_app';

export type TenantScope =
  | { kind: 'system' }
  | { kind: 'tenant'; clientId: string };

interface TenantStore {
  scope: TenantScope;
  /** Vrai pendant un `$transaction` déjà préparé : ses requêtes ne se ré-enveloppent pas. */
  inTransaction: boolean;
}

const SYSTEM: TenantScope = Object.freeze({ kind: 'system' }) as TenantScope;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const storage = new AsyncLocalStorage<TenantStore>();

/** Seule la valeur exacte `enforce` active quoi que ce soit : une faute de frappe éteint. */
export function tenantRlsMode(raw: string | undefined = process.env.TENANT_RLS): TenantRlsMode {
  return (raw ?? '').trim().toLowerCase() === 'enforce' ? 'enforce' : 'off';
}

export function isValidClientId(id: unknown): id is string {
  return typeof id === 'string' && UUID_RE.test(id);
}

/** Hors de tout contexte, on est système : c'est le comportement d'aujourd'hui. */
export function currentTenantScope(): TenantScope {
  return storage.getStore()?.scope ?? SYSTEM;
}

export function isInPreparedTransaction(): boolean {
  return storage.getStore()?.inTransaction === true;
}

/**
 * Ce que la connexion doit porter pour une portée donnée.
 * Un identifiant de client illisible ne retombe JAMAIS sur le contournement : il
 * donne une portée qui ne correspond à aucune ligne (fermé par défaut).
 */
export function rlsSettings(scope: TenantScope): { clientId: string; bypass: 'on' | 'off' } {
  if (scope.kind === 'system') return { clientId: '', bypass: 'on' };
  return { clientId: isValidClientId(scope.clientId) ? scope.clientId.toLowerCase() : '', bypass: 'off' };
}

export function runAsSystem<T>(fn: () => T): T {
  return storage.run({ scope: SYSTEM, inTransaction: false }, fn);
}

export function runWithTenant<T>(clientId: string, fn: () => T): T {
  return storage.run({ scope: { kind: 'tenant', clientId }, inTransaction: false }, fn);
}

/** Même portée, marquée « transaction déjà préparée ». Usage interne à l'extension. */
export function runInPreparedTransaction<T>(fn: () => T): T {
  const scope = currentTenantScope();
  return storage.run({ scope, inTransaction: true }, fn);
}

/**
 * Resserre la requête en cours au client donné. Sans contexte (mode `off`, ou code
 * hors requête), ne fait rien et rend `false` : c'est ce qui garde `off` inerte.
 */
export function narrowToTenant(clientId: string): boolean {
  const store = storage.getStore();
  if (!store) return false;
  store.scope = { kind: 'tenant', clientId };
  return true;
}

/** À monter avant les routes. En `off`, un simple `next()`. */
export function tenantContextMiddleware(mode: TenantRlsMode = tenantRlsMode()) {
  if (mode !== 'enforce') {
    return (_req: Request, _res: Response, next: NextFunction) => next();
  }
  return (_req: Request, _res: Response, next: NextFunction) => {
    storage.run({ scope: SYSTEM, inTransaction: false }, next);
  };
}
