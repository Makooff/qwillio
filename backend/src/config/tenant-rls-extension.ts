/**
 * EXTENSION PRISMA de la RLS : n'est installée QUE si `TENANT_RLS=enforce`
 * (voir `database.ts`). En `off`, ce fichier n'est jamais appelé.
 *
 * Chaque opération (modèles ET requêtes brutes, d'où le `$allOperations` de haut
 * niveau) part dans une transaction de lot de deux instructions :
 *   SELECT set_config('app.client_id', …, true), set_config('app.rls_bypass', …, true)
 *   <la requête>
 * `true` = SET LOCAL : la valeur meurt avec la transaction, ce qui est la seule forme
 * sûre derrière le pooler Neon en mode transaction (une valeur de session fuirait
 * vers la requête suivante d'un AUTRE client sur la même connexion).
 *
 * `$transaction` est enveloppé à part : le paramétrage est posé UNE fois en tête,
 * et les requêtes du lot ou de la fonction ne se ré-enveloppent pas.
 * Limite connue, écrite au runbook : dans `prisma.$transaction(async tx => …)`, une
 * requête faite sur `prisma` au lieu de `tx` part sur une autre connexion, sans
 * paramétrage, et ne voit rien sous `qwillio_app`. Utiliser `tx`.
 */
import { logger } from './logger';
import {
  currentTenantScope,
  isInPreparedTransaction,
  rlsSettings,
  runInPreparedTransaction,
  RLS_APP_ROLE,
} from './tenant-rls';

type AnyClient = any;

function setConfig(client: AnyClient) {
  const s = rlsSettings(currentTenantScope());
  return client.$executeRaw`SELECT set_config('app.client_id', ${s.clientId}, true), set_config('app.rls_bypass', ${s.bypass}, true)`;
}

export function withTenantRls<C>(inner: C): C {
  const base = inner as AnyClient;
  const extended: AnyClient = base.$extends({
    name: 'tenant-rls',
    query: {
      async $allOperations({ args, query }: { args: any; query: (a: any) => Promise<any> }) {
        if (isInPreparedTransaction()) return query(args);
        const [, result] = await base.$transaction([setConfig(base), query(args)]);
        return result;
      },
    },
  });

  const originalTransaction = extended.$transaction.bind(extended);
  const wrappedTransaction = (arg: any, options?: any) =>
    runInPreparedTransaction(() => {
      if (typeof arg === 'function') {
        return originalTransaction(async (tx: AnyClient) => {
          await setConfig(tx);
          return arg(tx);
        }, options);
      }
      return originalTransaction([setConfig(extended), ...arg], options).then((r: any[]) => r.slice(1));
    });

  return new Proxy(extended, {
    get(target, prop, receiver) {
      if (prop === '$transaction') return wrappedTransaction;
      return Reflect.get(target, prop, receiver);
    },
  }) as C;
}

/**
 * Dit au démarrage si l'application est VRAIMENT filtrée. `enforce` avec le rôle
 * propriétaire est inerte (la RLS ne s'applique pas sans FORCE) : on le crie plutôt
 * que de laisser croire à une protection absente.
 */
export async function reportRlsPosture(client: AnyClient): Promise<void> {
  try {
    const rows: Array<{ role: string; bypass: boolean; superuser: boolean }> = await client.$queryRaw`
      SELECT current_user AS role, rolbypassrls AS bypass, rolsuper AS superuser
      FROM pg_roles WHERE rolname = current_user`;
    const me = rows[0];
    if (!me) return;
    if (me.role !== RLS_APP_ROLE || me.bypass || me.superuser) {
      logger.warn(
        `[rls] TENANT_RLS=enforce mais connecté en ${me.role}` +
          `${me.bypass ? ' (BYPASSRLS)' : ''}${me.superuser ? ' (superuser)' : ''}: ` +
          `la RLS est INERTE. Connecter DATABASE_URL en ${RLS_APP_ROLE} (docs/RLS-RUNBOOK.md).`,
      );
    } else {
      logger.info(`[rls] TENANT_RLS=enforce, connecté en ${RLS_APP_ROLE}: portail client filtré par Postgres.`);
    }
  } catch (error: any) {
    logger.warn(`[rls] contrôle de posture impossible: ${String(error?.message ?? error).slice(0, 200)}`);
  }
}
