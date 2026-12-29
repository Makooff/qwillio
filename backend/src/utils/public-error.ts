import { ZodError } from 'zod';
import { logger } from '../config/logger';

/**
 * Le message d'une erreur, tel qu'un NAVIGATEUR a le droit de le lire.
 *
 * Environ 170 routes rendaient `error.message` brut. La plupart du temps c'est
 * une phrase écrite par nous (« Client not found »), et le portail s'appuie
 * dessus; mais la même ligne rendait aussi la requête Prisma avec le nom des
 * tables, l'hôte Neon injoignable ou le corps du refus d'un fournisseur.
 *
 * On ne laisse donc passer que ce qui a la forme d'une phrase à nous: une
 * `Error` simple, sans code système, courte, sur une ligne, sans détail
 * technique. Tout le reste devient une phrase neutre, et le vrai message part
 * au journal: masqué pour l'appelant ne veut pas dire perdu pour nous.
 */
export const NEUTRAL_ERROR = 'Une erreur est survenue. Réessayez dans un instant.';

const TECHNICAL = new RegExp([
  'prisma', 'invocation', 'postgres', 'neon\\.tech', 'database', '\\bsql\\b', 'constraint', 'column',
  'https?://', 'fetch failed', 'socket', 'timeout', 'timed out',
  '\\b[45]\\d\\d\\b', // le statut d'un fournisseur, souvent suivi de son corps
  'api[ _-]?key', 'token=', 'secret', 'cannot read', 'is not (a function|defined|iterable)', 'unexpected token',
  '\\b(sk|rk|pk|whsec|re)_', '[{}<>]', '/(src|dist|node_modules)/',
].join('|'), 'i');
/** En capitales seulement: `ECONNREFUSED`, ou une variable d'environnement. */
const TECHNICAL_UPPERCASE = /\bE[A-Z]{5,}\b|\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/;

function looksTechnical(message: string): boolean {
  // Un code à nous (`email_not_confirmed`) n'est pas un détail technique.
  if (/^[a-z][a-z0-9_]*$/.test(message)) return false;
  return TECHNICAL.test(message) || TECHNICAL_UPPERCASE.test(message);
}

export function publicErrorMessage(error: unknown, fallback: string = NEUTRAL_ERROR): string {
  if (error instanceof ZodError) {
    const first = error.errors[0];
    if (!first) return fallback;
    const path = first.path.join('.');
    return path ? `${path}: ${first.message}` : first.message;
  }
  const e = error as { message?: unknown; code?: unknown; constructor?: unknown } | null | undefined;
  const message = typeof e?.message === 'string' ? e.message : '';
  const plain = !!e && (e.constructor === Error || e.constructor === Object) && e.code === undefined;
  if (plain && message && message.length <= 200 && !message.includes('\n') && !looksTechnical(message)) return message;

  logger.error(`[api] erreur masquée à l'appelant: ${message || String(error)}`, { stack: (error as Error)?.stack });
  return fallback;
}
