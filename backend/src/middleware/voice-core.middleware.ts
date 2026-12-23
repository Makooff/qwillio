import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { logger } from '../config/logger';

/**
 * Le portier du pont `voice-core`.
 *
 * POURQUOI PAS `apiKeyAuth`. La clé publique existante identifie UN CLIENT —
 * elle résout le compte depuis le propriétaire de la clé et exige le forfait
 * Enterprise. `voice-core` fait l'inverse : c'est un service interne, il
 * n'appartient à aucun client, et il doit pouvoir lire le profil de N'IMPORTE
 * lequel à partir du numéro appelé. Lui donner une clé client reviendrait à
 * créer un compte fantôme avec accès à tous les autres — précisément ce qu'on
 * ne veut pas d'une clé qui vit dans les variables d'environnement d'un
 * worker.
 *
 * Donc : un secret partagé, un seul, qui n'ouvre QUE ces deux routes.
 *
 * FERMÉ PAR DÉFAUT, et c'est le point important. Sans `VOICE_CORE_API_KEY`,
 * les routes répondent 503 et rien n'est lisible. Le contraire — ouvrir quand
 * la variable manque — est la faute classique : elle ne se voit jamais en
 * développement, où la variable est toujours là, et elle expose le profil de
 * tous les clients le jour d'un déploiement où elle manque.
 */

function egalesEnTempsConstant(a: string, b: string): boolean {
  /* On compare les CONDENSATS, pas les chaînes : `timingSafeEqual` exige deux
     tampons de même longueur, et lui passer les clés brutes ferait fuiter la
     longueur du secret par la levée d'exception. */
  const x = crypto.createHash('sha256').update(a).digest();
  const y = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(x, y);
}

export function voiceCoreAuth(req: Request, res: Response, next: NextFunction) {
  const attendue = (process.env.VOICE_CORE_API_KEY || '').trim();
  if (!attendue) {
    logger.warn('[voice-core] VOICE_CORE_API_KEY absente — le pont reste fermé');
    return res.status(503).json({
      error: 'voice_core_disabled',
      message: 'VOICE_CORE_API_KEY is not configured on this server.',
    });
  }

  const fournie = (req.header('x-api-key') || '').trim();
  if (!fournie || !egalesEnTempsConstant(fournie, attendue)) {
    return res.status(401).json({ error: 'invalid_api_key' });
  }
  next();
}

/* ══════════════════════════════════════════════════════════════════════════
   LA SIGNATURE DES REQUÊTES DU WORKER (contrat : docs/VOICE-CORE-CONTRACT.md)

   La clé partagée seule prouve QUI parle, pas QUOI : une requête interceptée
   (journal de proxy, trace d'erreur) se rejoue telle quelle, et un corps se
   modifie sans que la clé change. La signature lie la clé au CONTENU et à
   l'INSTANT :

     X-VC-Timestamp : secondes Unix
     X-VC-Signature : hex(HMAC-SHA256(VOICE_CORE_API_KEY,
                        timestamp + MÉTHODE + chemin + corps brut))

   `chemin` est le chemin tel qu'envoyé, requête comprise
   (`/api/voice-core/bookings/day?clientId=…&date=…`), et `corps brut` les
   octets exacts reçus (vide pour un GET). Fenêtre de 5 minutes autour de
   l'heure du serveur.

   NON CASSANT, et c'est voulu : le worker déployé ne signe pas encore. Sans
   `VOICE_CORE_REQUIRE_SIGNATURE=true`, une requête SANS en-têtes passe (la
   clé suffit, comme avant), mais une requête AVEC en-têtes est vérifiée, et
   une signature fausse est refusée : un worker qui signe mal doit le
   découvrir avant qu'on rende la signature obligatoire, pas le jour même.
   ══════════════════════════════════════════════════════════════════════════ */

export const SIGNATURE_WINDOW_SECONDS = 5 * 60;

type AvecCorpsBrut = Request & { rawBody?: Buffer };

/**
 * Le parseur JSON du pont, qui garde les octets reçus : la signature porte sur
 * eux, et un `JSON.stringify` du corps parsé ne les reproduit pas (espaces,
 * ordre des clés, échappements). Monté AVANT le parseur global dans server.ts,
 * qui saute ensuite un corps déjà lu.
 */
export const voiceCoreJson = express.json({
  limit: '10mb',
  verify: (req, _res, buf) => {
    (req as unknown as AvecCorpsBrut).rawBody = Buffer.from(buf);
  },
});

export function signerRequete(
  cle: string, timestamp: string, methode: string, chemin: string, corps: Buffer | string,
): string {
  return crypto
    .createHmac('sha256', cle)
    .update(timestamp)
    .update(methode.toUpperCase())
    .update(chemin)
    .update(typeof corps === 'string' ? Buffer.from(corps, 'utf8') : corps)
    .digest('hex');
}

export function voiceCoreSignature(req: Request, res: Response, next: NextFunction) {
  const cle = (process.env.VOICE_CORE_API_KEY || '').trim();
  const exigee = (process.env.VOICE_CORE_REQUIRE_SIGNATURE || '').trim().toLowerCase() === 'true';
  const ts = req.header('x-vc-timestamp');
  const sig = req.header('x-vc-signature');

  if (!ts && !sig) {
    if (exigee) return res.status(401).json({ error: 'signature_required' });
    return next();
  }
  if (!cle) return res.status(503).json({ error: 'voice_core_disabled' });
  if (!ts || !sig || !/^\d{1,12}$/.test(ts) || !/^[0-9a-f]{64}$/i.test(sig)) {
    return res.status(401).json({ error: 'invalid_signature' });
  }
  const ecart = Math.abs(Math.floor(Date.now() / 1000) - Number(ts));
  if (ecart > SIGNATURE_WINDOW_SECONDS) {
    return res.status(401).json({ error: 'signature_expired' });
  }

  /* Le corps brut. Absent : soit la requête n'en a pas (GET), soit un parseur
     sans capture l'a lu avant nous, et on ne sait alors plus quels octets ont
     été signés : on refuse plutôt que de vérifier une reconstitution. */
  let corps: Buffer | null = (req as AvecCorpsBrut).rawBody ?? null;
  if (!corps) {
    const longueur = Number(req.header('content-length') || 0);
    if (!longueur && !req.header('transfer-encoding')) corps = Buffer.alloc(0);
  }
  if (!corps) return res.status(401).json({ error: 'signature_unverifiable' });

  const attendue = Buffer.from(signerRequete(cle, ts, req.method, req.originalUrl, corps), 'hex');
  const fournie = Buffer.from(sig.toLowerCase(), 'hex');
  if (fournie.length !== attendue.length || !crypto.timingSafeEqual(fournie, attendue)) {
    logger.warn(`[voice-core] signature refusée: ${req.method} ${req.path}`);
    return res.status(401).json({ error: 'invalid_signature' });
  }
  next();
}

/* ══════════════════════════════════════════════════════════════════════════
   L'IDEMPOTENCE DES ÉCRITURES (en-tête X-Idempotency-Key)

   Le worker réessaie une requête dont il n'a pas reçu la réponse (coupure à
   2 ou 10 s, réseau). Sans garde, le second essai d'une réservation qui
   avait abouti crée un second rendez-vous, ou se heurte à l'index unique et
   répond « créneau pris » à un appelant dont le créneau est justement à lui.
   Avec la clé, le second essai rend la PREMIÈRE réponse, mot pour mot.

   - même clé, même corps, réponse connue : la réponse est rejouée
     (en-tête `Idempotent-Replayed: true`) ;
   - même clé, AUTRE corps : 422 `idempotency_key_reused`, c'est un défaut
     du worker, et rejouer la réponse d'une autre demande serait mentir ;
   - même clé pendant que la première tourne : 409 `idempotency_in_flight`,
     à réessayer ;
   - une réponse 5xx n'est PAS retenue : l'essai suivant doit pouvoir réussir.

   EN MÉMOIRE ET BORNÉ (10 minutes, 10 000 clés) : c'est une garde contre le
   réessai immédiat, pas une garantie durable. Un redémarrage du backend
   l'efface ; la réservation garde alors son index unique en base, et la fin
   d'appel sa boîte durable, qui sont idempotentes par construction.
   ══════════════════════════════════════════════════════════════════════════ */

const IDEMPOTENCE_TTL_MS = 10 * 60 * 1000;
const IDEMPOTENCE_MAX = 10_000;

interface EntreeIdem {
  empreinte: string;
  etat: 'en_cours' | 'fait';
  status?: number;
  corps?: unknown;
  expire: number;
}

export function createIdempotency(opts: { ttlMs?: number; max?: number } = {}) {
  const ttl = opts.ttlMs ?? IDEMPOTENCE_TTL_MS;
  const max = opts.max ?? IDEMPOTENCE_MAX;
  const entrees = new Map<string, EntreeIdem>();

  function purger(now: number) {
    for (const [k, e] of entrees) if (e.expire <= now) entrees.delete(k);
    while (entrees.size >= max) {
      const plusVieille = entrees.keys().next().value;
      if (plusVieille === undefined) break;
      entrees.delete(plusVieille);
    }
  }

  return function idempotence(req: Request, res: Response, next: NextFunction) {
    const brute = req.header('x-idempotency-key');
    if (brute === undefined) return next();
    const cleIdem = brute.trim();
    if (!cleIdem || cleIdem.length > 200) return res.status(400).json({ error: 'invalid_idempotency_key' });

    const now = Date.now();
    purger(now);
    const cle = `${req.method} ${req.baseUrl}${req.path} ${cleIdem}`;
    const corpsBrut = (req as AvecCorpsBrut).rawBody;
    const empreinte = crypto
      .createHash('sha256')
      .update(corpsBrut ?? Buffer.from(JSON.stringify(req.body ?? null)))
      .digest('hex');

    const existante = entrees.get(cle);
    if (existante) {
      if (existante.empreinte !== empreinte) return res.status(422).json({ error: 'idempotency_key_reused' });
      if (existante.etat === 'en_cours') return res.status(409).json({ error: 'idempotency_in_flight' });
      res.setHeader('Idempotent-Replayed', 'true');
      if (existante.corps === undefined) return res.status(existante.status ?? 200).end();
      return res.status(existante.status ?? 200).json(existante.corps);
    }

    const entree: EntreeIdem = { empreinte, etat: 'en_cours', expire: now + ttl };
    entrees.set(cle, entree);

    const jsonOrigine = res.json.bind(res);
    res.json = (corps: unknown) => {
      entree.corps = corps;
      return jsonOrigine(corps);
    };
    let fini = false;
    const conclure = () => {
      if (fini) return;
      fini = true;
      /* Une connexion coupée avant la réponse, ou un 5xx : rien n'est retenu,
         le réessai doit pouvoir passer. */
      if (res.statusCode >= 500 || !res.writableFinished) {
        entrees.delete(cle);
        return;
      }
      entree.etat = 'fait';
      entree.status = res.statusCode;
      entree.expire = Date.now() + ttl;
    };
    res.on('finish', conclure);
    res.on('close', conclure);
    next();
  };
}

export const voiceCoreIdempotency = createIdempotency();
