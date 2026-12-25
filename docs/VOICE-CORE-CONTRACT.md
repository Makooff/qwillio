# Contrat du pont `qwillio-voice-core` ↔ backend (`/api/voice-core/*`)

Ce document décrit ce que le worker `qwillio-voice-core` (dépôt séparé) peut
envoyer au pont HTTP de ce dépôt, et ce qu'il reçoit. Il ne couvre que les
**ajouts du 05/12/2026** (pouls, signature, idempotence, usage, débit) et les
règles d'authentification. Les routes métier existantes (`/context`,
`/calls/start`, `/calls/transcript`, `/calls`, `/bookings/*`, `/leads`,
`/knowledge*`, `/caller`) gardent leur forme : chaque ajout est **optionnel**,
un worker qui ne les envoie pas continue de fonctionner à l'identique.

Code : `backend/src/routes/voice-core.routes.ts`,
`backend/src/middleware/voice-core.middleware.ts`,
`backend/src/middleware/rate-limits.ts`.

## 1. Authentification

| En-tête | Obligatoire | Rôle |
|---|---|---|
| `X-Api-Key` | oui | La clé partagée `VOICE_CORE_API_KEY`. Sans elle côté serveur, tout le pont répond `503 voice_core_disabled`. Fausse : `401 invalid_api_key`. |
| `X-VC-Timestamp` | non (voir 2) | Secondes Unix. |
| `X-VC-Signature` | non (voir 2) | HMAC hexadécimal (64 caractères). |

**Démarrage en production** : avec `VOICE_RUNTIME=core` (défaut), le backend
refuse de démarrer sans `VOICE_CORE_API_KEY` (soupape `ALLOW_DEGRADED_BOOT=1`).
`VAPI_WEBHOOK_SECRET` n'est plus exigé qu'avec `VOICE_RUNTIME=vapi`.

## 2. Signature HMAC (optionnelle, puis exigible)

```
message   = timestamp + MÉTHODE + chemin + corps_brut
signature = hex( HMAC-SHA256( clé = VOICE_CORE_API_KEY, message ) )
```

- `timestamp` : la valeur exacte envoyée dans `X-VC-Timestamp`.
- `MÉTHODE` : en majuscules (`GET`, `POST`, `PATCH`).
- `chemin` : le chemin **tel qu'envoyé, chaîne de requête comprise**, par
  exemple `/api/voice-core/bookings/day?clientId=…&date=2026-12-07`.
- `corps_brut` : les **octets exacts** du corps envoyé (vide pour un GET).
  Signer un `json.dumps` puis envoyer un autre `json.dumps` du même objet
  échoue : il faut signer la chaîne qui part sur le fil.
- Concaténation simple, sans séparateur.
- Fenêtre : `|maintenant - timestamp| ≤ 300 s`, sinon `401 signature_expired`.

Comportement serveur :

| `VOICE_CORE_REQUIRE_SIGNATURE` | Requête sans en-têtes | Requête signée juste | Signature fausse ou en-tête seul |
|---|---|---|---|
| absent / autre que `true` | acceptée (clé seule) | acceptée | `401 invalid_signature` |
| `true` | `401 signature_required` | acceptée | `401 invalid_signature` |

Ordre de déploiement : le worker signe toutes ses requêtes, on vérifie qu'aucun
`401 invalid_signature` n'apparaît dans les journaux Render (`[voice-core]
signature refusée`), **puis** on pose `VOICE_CORE_REQUIRE_SIGNATURE=true`.

Exemple Python :

```python
import hmac, hashlib, time, json
body = json.dumps(payload, separators=(",", ":")).encode()
ts = str(int(time.time()))
msg = ts.encode() + b"POST" + b"/api/voice-core/bookings" + body
sig = hmac.new(API_KEY.encode(), msg, hashlib.sha256).hexdigest()
headers = {"X-Api-Key": API_KEY, "X-VC-Timestamp": ts, "X-VC-Signature": sig,
           "Content-Type": "application/json"}
# envoyer EXACTEMENT `body` (data=body), pas json=payload
```

## 3. Idempotence des écritures (`X-Idempotency-Key`)

Honorée sur : `POST /calls`, `POST /bookings`, `PATCH /bookings/:id`,
`POST /bookings/:id/cancel`, `POST /leads`, `POST /knowledge-gaps`.

- Une clé par **intention** (par exemple un UUID généré avant le premier essai
  et réutilisé pour chaque réessai de la même requête). 1 à 200 caractères,
  sinon `400 invalid_idempotency_key`.
- Même clé, même corps, première réponse connue : la **première réponse** est
  rejouée telle quelle, avec l'en-tête `Idempotent-Replayed: true`. Rien n'est
  réécrit.
- Même clé, corps différent : `422 idempotency_key_reused` (défaut du worker).
- Même clé pendant que la première tourne : `409 idempotency_in_flight`, à
  réessayer après un court délai.
- Une réponse `5xx` n'est pas retenue : le réessai suivant est traité.
- La clé est rattachée à la méthode et au chemin.

Limite assumée : mémoire du processus, 10 minutes, 10 000 clés. Un redémarrage
du backend l'efface. Les gardes durables restent en place derrière : l'index
unique (client, jour, heure) des réservations et la boîte durable de fin
d'appel (`room` + `clientId`).

## 4. Pouls du worker : `POST /api/voice-core/heartbeat`

À appeler **toutes les 60 secondes**, sans attendre la réponse dans la boucle
audio. Réponse `204`, sans corps.

Corps (tout est optionnel) :

```json
{ "workerId": "fra-1", "agentName": "inbound-agent-eu", "version": "1.4.2",
  "region": "eu-central", "activeCalls": 2 }
```

- `workerId` (≤ 128 car., défaut `default`) : une ligne par worker dans
  `voice_core_heartbeats`.
- La veille (`jobs/voice-core-heartbeat-watch.ts`) tourne chaque minute en
  production avec `VOICE_RUNTIME=core`. Sans pouls depuis **5 minutes**, elle
  alerte Discord (« WORKER VOIX MUET »), une fois par heure au plus tant que ça
  dure, et annonce la levée au premier pouls suivant.
- Elle ne s'arme qu'après un premier pouls vu (en mémoire ou en base) : un
  worker qui n'envoie pas encore de pouls ne déclenche aucune alerte.

## 5. Usage de fin d'appel : champ `usage` de `POST /calls`

Optionnel. Un champ mal formé est écarté, il ne fait **jamais** refuser l'appel.

```json
"usage": {
  "llmInputTokens": 18234, "llmOutputTokens": 912, "llmCachedTokens": 14000,
  "sttSeconds": 143.2, "ttsChars": 2210,
  "models": { "llm": "gpt-4.1-mini-2025-04-14", "stt": "nova-3", "tts": "sonic-2" }
}
```

- Nombres finis et positifs seulement ; `models.*` ≤ 128 caractères, préfixe
  fournisseur accepté (`deepgram/nova-3`).
- `llmCachedTokens` est un **sous-ensemble** de `llmInputTokens`.
- Écrit dans `client_calls.metadata.usage`, avec `cost` calculé par
  `backend/src/config/core-economics.ts` :
  `{ llmUsd, sttUsd, ttsUsd, totalUsd, partialUsd, unknown }`.
- Un tarif inconnu laisse le poste à `null`, `totalUsd` à `null`, et nomme le
  poste dans `unknown` (`"tts:sonic-2"`). Aucun tarif n'est estimé. Les tarifs
  de synthèse (Cartesia, ElevenLabs) ne sont pas renseignés : ils dépendent du
  forfait de crédits souscrit et doivent être relevés sur la facture.
- LiveKit (gratuit pour l'instant) et le trunk SIP Twilio ne sont pas comptés.

## 6. Canari de la ligne muette

Chaque `POST /calls` **nouveau** (pas un rejeu) dont le `transcript` est vide
ou absent compte comme un appel sans parole. Trois de suite (réglable,
`VOICE_DEAD_CALL_ALERT_STREAK`) déclenchent l'alerte Discord « LIGNE MUETTE »,
levée au premier appel avec une parole. Le worker n'a rien à envoyer de plus ;
il doit seulement **toujours** remonter la fin d'appel, même quand personne n'a
parlé.

## 7. `POST /calls/transcript`

Inchangé, avec une précision : la ligne n'est retenue que si la salle a été
ouverte par `POST /calls/start` sur ce processus (sinon `204`, rien retenu).
Le worker peut joindre `clientId` : s'il ne correspond pas au client de la
salle, la réponse est `403 room_client_mismatch`.

## 7 bis. `POST /calls/recording`

L'audio de l'appel, enregistré par le worker lui-même et remis une fois l'appel
fini : `{ room, clientId, audio }`, `audio` étant un MP3 en base64 (10 Mo de
JSON au plus). `201 { stored: true }`, `200 { stored: false }` si le client
n'enregistre pas ses appels, `400 bad_audio` si ce n'est pas un MP3. Rejouer
remplace l'audio de la même salle. `POST /calls/start` ne demande plus rien à
Twilio : un appel de trunk SIP n'existe dans leur API qu'une fois terminé.

## 8. Débit

Le pont n'est plus soumis au limiteur global par IP (500 requêtes par quart
d'heure), qui renvoyait des `429` au worker dès quelques appels simultanés. Il
a son propre plafond : **6 000 requêtes par minute et par clé API**
(`429 voice_core_rate_limited` au-delà). Les webhooks (`/api/webhooks/*`)
sortent aussi du limiteur global.

## 9. Diagnostic

`npm run voice:core-doctor [-- --email=<contact_email>] [-- --limit=N]`, en
lecture seule : derniers appels du core (cerveau, latences, usage, coût), âge
du pouls, clé du pont du poste, fins d'appel en lettre morte, enregistrements,
numéros résolus par le pont. Il lit l'environnement du poste qui le lance, pas
celui de Render.
