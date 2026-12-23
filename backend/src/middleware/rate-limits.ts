import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import type { Request } from 'express';

/**
 * Les limiteurs de débit de l'API.
 *
 * POURQUOI LE PONT VOIX SORT DU LIMITEUR GLOBAL. Le limiteur global compte par
 * IP : 500 requêtes par quart d'heure. C'est une borne raisonnable pour un
 * navigateur, et un plafond absurde pour `qwillio-voice-core`, qui parle depuis
 * UNE seule IP (le worker de Francfort) pour TOUS les appels de TOUS les
 * clients : une ligne de transcript par tour de parole, un `/calls/start`, des
 * lectures de créneaux, une fin d'appel. Une poignée d'appels simultanés
 * suffisait à épuiser le quota, et à partir de là chaque requête du worker
 * recevait un 429 : plus de profil au décroché, plus de réservation, plus de
 * fiche d'appel. La panne la plus grave possible, déclenchée par le succès.
 *
 * Les webhooks (`/api/webhooks/*`) sortent du même limiteur pour une raison
 * voisine : leurs émetteurs (Stripe, Twilio, Resend) partagent des plages d'IP
 * entre tous leurs clients et réessaient sur un 429, donc le limiteur ne
 * protège rien et retarde un paiement ou un statut. Chacun de ces points est
 * authentifié par signature, ce qui est la vraie protection.
 */

/** Le chemin COMPLET : monté sous `/api/`, `req.path` a perdu ce préfixe. */
function cheminComplet(req: Request): string {
  return (req.originalUrl || req.url || '').split('?')[0];
}

export function horsLimiteurGlobal(req: Request): boolean {
  const p = cheminComplet(req);
  return p.startsWith('/api/voice-core') || p.startsWith('/api/webhooks');
}

/** 500 requêtes par quart d'heure et par IP, pour tout ce qui n'est pas exempté. */
export function createApiLimiter(opts: { max?: number; windowMs?: number } = {}) {
  return rateLimit({
    windowMs: opts.windowMs ?? 15 * 60 * 1000,
    max: opts.max ?? 500,
    standardHeaders: true,
    legacyHeaders: false,
    skip: horsLimiteurGlobal,
  });
}

/**
 * La clé de comptage du pont : le CONDENSAT de la clé API fournie, jamais la
 * clé elle-même (le magasin du limiteur vit en mémoire, et une Map se retrouve
 * dans un vidage mémoire). Sans clé, l'IP : une requête anonyme sera refusée
 * par `voiceCoreAuth` de toute façon, mais elle ne doit pas pouvoir épuiser le
 * quota du worker légitime en se faisant passer pour lui.
 */
export function cleDuPont(req: Request): string {
  const fournie = (req.header('x-api-key') || '').trim();
  if (fournie) return `k:${crypto.createHash('sha256').update(fournie).digest('hex').slice(0, 32)}`;
  return `ip:${req.ip ?? 'inconnue'}`;
}

/**
 * Généreux à dessein : 6 000 requêtes par minute et par clé. Ce n'est pas une
 * protection contre le worker, qui est à nous, c'est une borne contre une clé
 * qui aurait fuité. Un worker sain en est à quelques dizaines par minute et
 * par appel en cours.
 */
export function createVoiceCoreLimiter(opts: { max?: number; windowMs?: number } = {}) {
  return rateLimit({
    windowMs: opts.windowMs ?? 60 * 1000,
    max: opts.max ?? 6000,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: cleDuPont,
    message: { error: 'voice_core_rate_limited' },
  });
}
