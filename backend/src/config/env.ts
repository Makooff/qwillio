import dotenv from 'dotenv';
import path from 'path';
import type { StringValue } from 'ms';
import { validateEnv } from './env-validation';

/* LE .env DU POSTE N'ENTRE PAS DANS LES TESTS (28/09/2026).
 *
 * `dotenv.config` lit le fichier de la machine sur laquelle il tourne. En
 * intégration continue ce fichier n'existe pas, donc la suite est partie d'un
 * environnement vide et tous les tests ont été écrits pour celui-là. Sur un
 * poste de développement il existe — et la même suite, sur le même commit,
 * échouait quatorze fois alors qu'elle était verte en CI.
 *
 * Les défauts ne ressemblaient à rien de commun : un jeton en trop dans une
 * URL custom-LLM (VAPI_WEBHOOK_SECRET posé), un SMS promis à l'appelant
 * (SMS_ENABLED posé), un SMS qui déborde son plafond de segments (FRONTEND_URL
 * plus longue que le défaut), une caisse Stripe qui vérifie un prix que le
 * bouchon n'a jamais créé (STRIPE_PRICE_* posés). Aucun n'est un bug du
 * produit ; tous sont le poste qui parle.
 *
 * Le coût réel est là : une suite rouge pour de mauvaises raisons ne sert plus
 * à rien, et c'est précisément l'outil qui valide chaque changement.
 *
 * `VITEST` n'est posé que par vitest, dans son propre processus. La production
 * et le `ts-node` de développement ne voient aucune différence. */
if (!process.env.VITEST) {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

// ─── Fix deleted VAPI assistant IDs (Render env var has stale value) ───
const DELETED_ASSISTANT_ID = 'd98364c2-8ca4-4efb-af00-8534af00fa06';
const CORRECT_ASSISTANT_ID_EN = 'e583a22d-0b73-4bb1-95c8-8de334f06089';
const CORRECT_ASSISTANT_ID_FR = '327fa4b1-e3b7-4de7-bd06-906d2d42d7dd';

function resolveAssistantId(envVal: string | undefined, correctVal: string): string {
  if (!envVal || envVal === DELETED_ASSISTANT_ID || !/^[0-9a-f]{8}-/.test(envVal)) return correctVal;
  return envVal;
}

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '3000', 10),
  FRONTEND_URL: (process.env.FRONTEND_URL || 'http://localhost:5173,https://frontend-orcin-psi-81.vercel.app').replace(/\\n/g, '').trim(),
  /* Le defaut suit le service EU. Il pointait encore sur Oregon, suspendu
     depuis la migration: si API_BASE_URL n'est pas posee sur Render, toute
     URL absolue fabriquee par le backend menait a un hote mort. */
  API_BASE_URL: process.env.API_BASE_URL || 'https://qwillio-eu.onrender.com',

  DATABASE_URL: process.env.DATABASE_URL!,

  /** Clés des notifications sur téléphone. Vides : déduites de JWT_SECRET (push.service.ts). */
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || '',
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || '',
  JWT_SECRET: process.env.JWT_SECRET || 'change-me-in-production',
  JWT_EXPIRES_IN: (process.env.JWT_EXPIRES_IN || '24h') as StringValue,
  JWT_REFRESH_EXPIRES_IN: (process.env.JWT_REFRESH_EXPIRES_IN || '7d') as StringValue,
  BCRYPT_ROUNDS: parseInt(process.env.BCRYPT_ROUNDS || '12', 10),

  VAPI_PUBLIC_KEY: process.env.VAPI_PUBLIC_KEY || '',
  VAPI_PRIVATE_KEY: process.env.VAPI_PRIVATE_KEY || '',
  VAPI_ASSISTANT_ID: resolveAssistantId(process.env.VAPI_ASSISTANT_ID, CORRECT_ASSISTANT_ID_EN),
  VAPI_ASSISTANT_ID_FR: resolveAssistantId(process.env.VAPI_ASSISTANT_ID_FR, CORRECT_ASSISTANT_ID_FR),
  VAPI_PHONE_NUMBER: process.env.VAPI_PHONE_NUMBER || '',
  VAPI_PHONE_NUMBER_ID: process.env.VAPI_PHONE_NUMBER_ID || '',
  VAPI_BASE_URL: process.env.VAPI_BASE_URL || 'https://api.vapi.ai',
  VAPI_MODEL: process.env.VAPI_MODEL || 'gpt-6-luna',
  VAPI_VOICE_ID: process.env.VAPI_VOICE_ID || '21m00Tcm4TlvDq8ikWAM', // Rachel (ElevenLabs)
  /* L'ancienne voix française par défaut (Amélie, ElevenLabs) est devenue
     superflue : les dix personnages portent désormais chacun leur voix
     Cartesia (`voice-characters.ts`, table `FR`), et Marie y retombe quand ce
     réglage est vide. Il ne sert plus que d'épingle ElevenLabs d'appoint. */
  VAPI_VOICE_ID_FR: process.env.VAPI_VOICE_ID_FR || '',
  // Optional Belgian-accent voice for BE prospects. Empty = fall back to the FR voice.
  VAPI_VOICE_ID_BE: process.env.VAPI_VOICE_ID_BE || '',
  // Optional: direct ElevenLabs key for in-dashboard voice previews (real voice
  // instead of the browser's robotic TTS). Empty = frontend falls back to TTS.
  ELEVENLABS_API_KEY: process.env.ELEVENLABS_API_KEY || '',
  /* Fish Audio, pour AUDITIONNER une autre voix, pas encore pour appeler.
   *
   * Le chemin d'appel passe par Vapi, qui ne connaît pas Fish Audio: l'y
   * brancher demande un endpoint `custom-voice` chez nous, donc un aller-retour
   * de plus DANS le chemin audio. Avant d'en payer le prix, il faut savoir si la
   * voix est meilleure EN FRANÇAIS, et la seule façon de le savoir est de
   * l'entendre. Ces variables servent exactement à ça: les aperçus du tableau
   * de bord, qui sont hors du chemin d'appel.
   *
   * Vide = rien ne change, les aperçus restent sur ElevenLabs. */
  FISH_AUDIO_API_KEY: process.env.FISH_AUDIO_API_KEY || '',
  /** `s2-pro` (payant), `s2.1-pro-free`, ou `s1`. Envoyé dans l'en-tête `model`. */
  FISH_AUDIO_MODEL: process.env.FISH_AUDIO_MODEL || 's2-pro',
  /**
   * Fournisseur des aperçus de voix. `fish` exige `FISH_AUDIO_API_KEY` et une
   * voix Fish pour le personnage écouté: à défaut l'aperçu ÉCHOUE en le disant,
   * il ne retombe pas sur ElevenLabs. Un repli silencieux transformerait
   * l'audition en mensonge — on croirait juger Fish en écoutant ElevenLabs.
   */
  VOICE_PREVIEW_PROVIDER: (process.env.VOICE_PREVIEW_PROVIDER === 'fish' ? 'fish' : '11labs') as '11labs' | 'fish',
  /**
   * Correspondance voix ElevenLabs → voix Fish (`reference_id`), sous la forme
   * `elevenId=fishId,elevenId=fishId`. Les deux catalogues sont étrangers l'un à
   * l'autre: un id ElevenLabs n'a aucun sens chez Fish.
   */
  FISH_AUDIO_VOICES: process.env.FISH_AUDIO_VOICES || '',
  /** Voix Fish utilisée pour tout personnage absent de la table ci-dessus. */
  FISH_AUDIO_DEFAULT_VOICE_ID: process.env.FISH_AUDIO_DEFAULT_VOICE_ID || '',
  VAPI_VOICE_FALLBACK_1: process.env.VAPI_VOICE_FALLBACK_1 || 'MF3mGyEYCl7XYWbV9V6O', // Elli
  VAPI_VOICE_FALLBACK_2: process.env.VAPI_VOICE_FALLBACK_2 || 'EXAVITQu4vr4xnSDxMaL', // Bella
  VAPI_STABILITY: parseFloat(process.env.VAPI_STABILITY || '0.45'),
  VAPI_SIMILARITY_BOOST: parseFloat(process.env.VAPI_SIMILARITY_BOOST || '0.82'),
  VAPI_STYLE: parseFloat(process.env.VAPI_STYLE || '0.35'),
  /**
   * `optimize_streaming_latency` d'ElevenLabs, et c'est un compromis, pas un
   * curseur de vitesse.
   *
   * À 3 et au-dessus, ElevenLabs COUPE le normaliseur de texte. Le modèle
   * reçoit alors le texte brut et doit deviner comment prononcer ce qui n'est
   * pas un mot: « 99 € », « +32 477 », « 14h30 », « Dr », « 1er ». C'est
   * exactement le symptôme rapporté, une voix qui fourche et dit des choses
   * bizarres, et il porte surtout sur les chiffres, dont un accueil
   * téléphonique est plein.
   *
   * On redescend à 2: on garde les optimisations de flux, on récupère le
   * normaliseur. Ça coûte quelques dizaines de millisecondes sur le premier
   * son, et ça évite qu'un prix soit annoncé de travers.
   */
  VAPI_OPTIMIZE_LATENCY: Math.min(2, parseInt(process.env.VAPI_OPTIMIZE_LATENCY || '2', 10)),
  VAPI_INTERRUPTION_THRESHOLD: parseInt(process.env.VAPI_INTERRUPTION_THRESHOLD || '200', 10),
  /**
   * Silence avant que la réceptionniste RACCROCHE.
   *
   * 10 secondes, et c'était trop court au point de ressembler à une panne. Le
   * message d'accueil en prend cinq ou six à lui seul (le prénom, l'entreprise,
   * l'annonce d'IA), et il ne reste alors que quelques secondes à l'appelant
   * pour trouver ses mots. Retour de terrain: « il s'arrête tout seul après
   * avoir dit son prénom et que c'est un assistant IA ».
   *
   * Un vrai standard laisse le temps de chercher une référence ou de faire
   * taire quelqu'un à côté. Trente secondes est ce qui se pratique, et ça reste
   * loin des huit minutes de durée maximale.
   */
  VAPI_SILENCE_TIMEOUT: Math.max(10, parseInt(process.env.VAPI_SILENCE_TIMEOUT || '30', 10)),
  /**
   * Le fond sonore de bureau, joué SOUS la voix.
   *
   * Il était posé en dur à six endroits, et censé rendre la scène crédible. En
   * pratique il fatigue, il masque les fins de mots, et sur un appel NAVIGATEUR
   * sans casque il sort du haut-parleur, revient par le micro, et la
   * réceptionniste s'entend elle-même. Demande explicite du propriétaire de le
   * retirer.
   *
   * 'off' coupe. Les valeurs que Vapi accepte par ailleurs: 'office'.
   */
  VOICE_BACKGROUND_SOUND: process.env.VOICE_BACKGROUND_SOUND || 'off',
  VAPI_MAX_DURATION: parseInt(process.env.VAPI_MAX_DURATION || '480', 10), // 8 minutes
  VAPI_WEBHOOK_SECRET: process.env.VAPI_WEBHOOK_SECRET || '',

  // ─── Real-time voice pipeline ───
  // Every value below trades perceived latency against a failure mode; the
  // defaults are the tuned pair. See services/voice/speech-plans.ts.
  /** Silence (ms) after speech before a final transcript is flushed. */
  VOICE_ENDPOINTING_MS: parseInt(process.env.VOICE_ENDPOINTING_MS || '150', 10),
  /**
   * Plancher avant que l'agent puisse répondre. Le détecteur de fin de tour
   * s'ajoute par-dessus.
   *
   * 0,12 s jusqu'au 12/09/2026, pour la latence. Retour d'un appel réel: « il
   * ne me laisse pas finir quand il y a une petite pause, il parle par-dessus
   * et je le coupe ». Une respiration au milieu d'une phrase fait 300 à 500
   * ms; à 0,12 s l'agent y entre. 0,4 s est le défaut documenté de Vapi, et
   * ce sont 280 ms de plus sur chaque tour. C'est un arbitrage, réglable sans
   * déploiement.
   */
  VOICE_START_WAIT_SECONDS: parseFloat(process.env.VOICE_START_WAIT_SECONDS || '0.4'),

  /**
   * LES MÊMES TROIS SEUILS, POUR LE PAROLE-À-PAROLE, et il en faut trois de
   * plus (17/09/2026).
   *
   * Les seuils ci-dessus ont été posés le 12/09 contre la chaîne CLASSIQUE, et
   * ils portent sa latence dans leur calibrage: une fois la décision prise,
   * cette chaîne met encore 941 ms de modèle et 342 ms de synthèse avant qu'un
   * son ne parte (mesuré, 6quinquinquagesies). Ce délai fait partie de la
   * patience que l'appelant RESSENT, sans figurer dans le seuil.
   *
   * Le parole-à-parole supprime ces deux étapes. À seuil égal, l'agent pose
   * donc sa voix sur celle de l'appelant environ une seconde plus tôt, et le
   * retour est sans ambiguïté: « je dis bonjour et juste après il pose une
   * question alors que j'ai pas fini ma phrase ».
   *
   * C'est le seuil de PONCTUATION qui tient ce cas précis: « Bonjour » est une
   * phrase complète, le transcripteur y met un point, donc 0,4 s s'appliquent
   * et jamais les 1,2 s du seuil sans ponctuation.
   *
   * Les valeurs ci-dessous ne restaurent PAS le ressenti classique — ce serait
   * jeter la réactivité qu'on vient chercher — elles rendent au premier tour
   * de quoi respirer. Ce sont des points de départ, pas des constantes: elles
   * se déplacent depuis Render, sans déploiement, au vu du prochain
   * `voice:audit` (ligne « répliques doublées », qui se lit sur le transcript
   * et non sur le réglage).
   */
  VOICE_REALTIME_START_WAIT_SECONDS: parseFloat(process.env.VOICE_REALTIME_START_WAIT_SECONDS || '0.6') || 0.6,
  VOICE_REALTIME_ENDPOINTING_PUNCTUATION_SECONDS:
    parseFloat(process.env.VOICE_REALTIME_ENDPOINTING_PUNCTUATION_SECONDS || '0.8') || 0.8,
  VOICE_REALTIME_ENDPOINTING_NO_PUNCTUATION_SECONDS:
    parseFloat(process.env.VOICE_REALTIME_ENDPOINTING_NO_PUNCTUATION_SECONDS || '1.5') || 1.5,
  /**
   * Silence après une PONCTUATION avant de répondre. Le transcripteur pose un
   * point sur une respiration, donc 0,1 s faisait répondre au milieu d'une
   * phrase. 0,4 s laisse passer la respiration; une vraie fin de phrase
   * n'attend que ça de plus.
   */
  VOICE_ENDPOINTING_PUNCTUATION_SECONDS: Math.max(
    0.1,
    parseFloat(process.env.VOICE_ENDPOINTING_PUNCTUATION_SECONDS || '0.4') || 0.4,
  ),
  /** Silence SANS ponctuation avant de répondre: la phrase n'est pas finie, on attend plus. */
  VOICE_ENDPOINTING_NO_PUNCTUATION_SECONDS: Math.max(
    0.5,
    parseFloat(process.env.VOICE_ENDPOINTING_NO_PUNCTUATION_SECONDS || '1.2') || 1.2,
  ),
  /**
   * Audio VOISÉ exigé de l'appelant avant de couper la réceptionniste.
   *
   * C'est le seuil de BRUIT, et c'est le déclencheur qui restait ouvert.
   * `VOICE_BARGE_IN_WORDS` a été porté à 2 pour qu'il faille des mots
   * transcrits, mais les deux règles ne sont pas en série: celle-ci coupe
   * toute seule, sur l'énergie, sans passer par le transcripteur. À 0,2 s,
   * une porte, une toux ou une voix à côté suffisaient encore, et le défaut
   * signalé n'a donc pas disparu: « il s'arrête de parler alors que je ne
   * parle pas ».
   *
   * Vapi documente exactement ce curseur pour ce cas: monter `voiceSeconds`
   * « évite les interruptions causées par des bruits de fond, au prix d'un
   * léger retard sur la détection du début de parole ». 0,4 s est le premier
   * palier qui trie une syllabe d'un bruit, et le retard qu'il ajoute ne se
   * paie que sur l'interruption volontaire.
   *
   * À redescendre par variable d'environnement pour un lieu silencieux où
   * l'instantanéité prime.
   */
  VOICE_BARGE_IN_VOICE_SECONDS: parseFloat(process.env.VOICE_BARGE_IN_VOICE_SECONDS || '0.4'),
  /**
   * Le MÊME seuil, mais sur le chemin parole-à-parole, où il travaille seul.
   *
   * Les deux chemins n'ont pas les mêmes défenses et partageaient pourtant un
   * seul réglage. En classique, le bruit est trié DEUX fois: `voiceSeconds` sur
   * l'énergie, puis `numWords` sur les mots transcrits. En parole-à-parole il
   * n'y a pas de transcripteur, donc pas de mots à compter — `numWords` y vaut
   * 0 explicitement — et `voiceSeconds` porte toute la charge à lui seul. À
   * valeur égale, ce chemin est donc franchement moins protégé, ce que la même
   * variable pour les deux rendait invisible.
   *
   * Le défaut ne bouge PAS: monter ce seuil change la charge envoyée à Vapi, et
   * un champ hors bornes fait refuser l'assistant ENTIER, donc toute la flotte
   * (voir 6octies). Le curseur existe pour être monté après un
   * `npm run voice:validate` qui confirme que l'API l'accepte, jamais sur une
   * intuition. Sur un lieu bruyant, c'est la première chose à monter, et elle
   * ne coûte que du délai sur l'interruption volontaire.
   */
  VOICE_REALTIME_BARGE_IN_VOICE_SECONDS: parseFloat(
    process.env.VOICE_REALTIME_BARGE_IN_VOICE_SECONDS
      || process.env.VOICE_BARGE_IN_VOICE_SECONDS
      || '0.4',
  ),
  /**
   * Mots TRANSCRITS exigés avant de couper la réceptionniste.
   *
   * 0 coupe sur la simple activité vocale, sans attendre un mot. C'était le
   * réglage, et il rendait l'interruption instantanée: excellent au calme,
   * intenable ailleurs. Retour de terrain: « elle arrête de parler dès qu'elle
   * entend un peu de bruit ». Une porte, une radio, une conversation à côté
   * valent tous une activité vocale, et la réceptionniste se taisait.
   *
   * 2 mots la font attendre le transcripteur: du BRUIT ne produit pas de mots,
   * une PHRASE en produit. Le prix est de 200 à 300 ms sur l'interruption
   * volontaire, ce qui reste sous le seuil où l'on se sent coupé.
   *
   * Remis à 0 par variable d'environnement si le lieu est silencieux et que
   * l'instantanéité prime.
   */
  VOICE_BARGE_IN_WORDS: Math.max(0, parseInt(process.env.VOICE_BARGE_IN_WORDS || '2', 10) || 0),
  /** Silence the assistant keeps after being interrupted, before speaking again. */
  VOICE_BARGE_IN_BACKOFF_SECONDS: parseFloat(process.env.VOICE_BARGE_IN_BACKOFF_SECONDS || '1.0'),
  /**
   * Les mots qui coupent la parole IMMÉDIATEMENT, sans attendre les deux mots
   * ni le seuil de voix.
   *
   * Réglables sans déploiement, et c'est le point: le complément de
   * `VOICE_BARGE_IN_WORDS`, qui fait attendre deux mots pour trier le bruit,
   * est qu'un « stop ! » monosyllabique passe quand même. Le jour où un métier
   * a son propre mot d'arrêt, il s'ajoute ici plutôt qu'en redéployant.
   * Vide = la liste par défaut du code, jamais une liste vide: sans mot
   * d'arrêt, plus rien ne coupe une réceptionniste lancée.
   */
  VOICE_INTERRUPTION_PHRASES: (process.env.VOICE_INTERRUPTION_PHRASES || '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  /**
   * Les mots qui ne coupent PAS: « mm-hmm », « d'accord », « ja ».
   *
   * Même raison, sens inverse. Une liste trop courte fait taire l'agent au
   * moindre signe d'écoute, ce qui est le défaut le plus caractéristique de la
   * génération précédente.
   */
  VOICE_ACKNOWLEDGEMENT_PHRASES: (process.env.VOICE_ACKNOWLEDGEMENT_PHRASES || '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  /**
   * Le temps qu'on accorde au modèle pour son PREMIER token, avant de parler à
   * sa place.
   *
   * 3,5 s, relevé de 2,5 le 13/09 sur un appel réel: un tour sur quatorze a
   * été coupé (« This operation was aborted », lu au docteur) et l'appelant a
   * entendu « pouvez-vous répéter ? » pour une réponse qui arrivait. Une
   * phrase de repli coûte un tour entier (la redite, puis la vraie réponse),
   * soit bien plus qu'une seconde de silence de plus. Le silence reste le
   * mode d'échec le plus dommageable, d'où un plafond plutôt qu'aucun: au-delà
   * on parle à la place du modèle. Se règle sans déploiement.
   * Au-delà du premier token la limite ne s'applique plus: le tour est vivant.
   */
  VOICE_FIRST_TOKEN_TIMEOUT_MS: Math.max(
    500,
    parseInt(process.env.VOICE_FIRST_TOKEN_TIMEOUT_MS || '3500', 10) || 3500,
  ),
  /**
   * Le silence toléré APRÈS un chiffre avant de considérer le tour fini.
   *
   * Une seconde, et non une demi: quelqu'un qui dicte « zéro deux… cinq cent
   * douze… trente-quatre… » laisse 400 à 900 ms entre ses groupes. À 500 ms on
   * le coupe après le deuxième, et c'est le mode d'échec le plus fréquent et le
   * plus irritant d'un agent de prise de rendez-vous — celui qui oblige à tout
   * redicter, souvent deux fois.
   * Le coût est réel et local: quand l'appelant a VRAIMENT fini sur un chiffre,
   * l'agent attend une demi-seconde de plus. Ça ne vaut que sur les tours qui
   * contiennent des chiffres, et le silence y est le prix de la dictée.
   */
  VOICE_ENDPOINTING_NUMBER_SECONDS: Math.max(
    0.3,
    parseFloat(process.env.VOICE_ENDPOINTING_NUMBER_SECONDS || '1.0') || 1.0,
  ),
  /**
   * Le silence toléré entre deux touches du clavier, avant de traiter la saisie.
   *
   * Trois secondes et non deux (le défaut de Vapi): la bascule clavier n'arrive
   * qu'après deux dictées ratées, donc à un appelant qui a déjà eu du mal. Il
   * cherche ses touches, souvent en tenant le téléphone loin de l'oreille. À
   * deux secondes sa saisie part coupée en deux, et il aura échoué trois fois.
   * Le dièse termine la saisie tout de suite pour qui le connaît, donc les
   * rapides ne paient pas cette seconde.
   */
  VOICE_KEYPAD_TIMEOUT_SECONDS: Math.min(
    10,
    Math.max(0.5, parseFloat(process.env.VOICE_KEYPAD_TIMEOUT_SECONDS || '3') || 3),
  ),
  /**
   * La part de tours en repli à partir de laquelle on alerte (TST-8).
   *
   * 0,2 et non 0,5: à la moitié des tours, la flotte est déjà morte pour
   * l'appelant, et l'alerte n'apprend plus rien. Un cinquième des tours qui
   * répondent « pouvez-vous répéter ? » est en revanche invisible à l'oreille
   * et parfaitement anormal — c'est là que le canari sert.
   * Le seuil ne suffit pas seul: il faut aussi un minimum de tours dans la
   * fenêtre, sinon une nuit calme à deux appels alerte sur un accident.
   */
  VOICE_FALLBACK_ALERT_RATE: Math.min(
    1,
    Math.max(0.01, parseFloat(process.env.VOICE_FALLBACK_ALERT_RATE || '0.2') || 0.2),
  ),
  /**
   * Appels sans une seule parole, d'affilée, avant d'alerter (19/09/2026).
   *
   * Une SÉRIE et non un taux: sur une flotte de deux clients, un taux mettrait
   * des jours à devenir lisible pendant que la ligne est morte. Un appel muet
   * est banal (faux numéro, raccroché immédiat); trois de suite ne se
   * produisent pas par accident, et la série se remet à zéro dès qu'un seul
   * appel aboutit.
   *
   * Trois, pas deux: le 19/09 la panne a duré jusqu'à ce que le propriétaire
   * appelle son propre numéro par hasard, donc le coût d'une alerte tardive
   * dépasse de loin celui d'une fausse. Baisser à 2 rend le canari plus
   * nerveux sans rien casser.
   */
  VOICE_DEAD_CALL_ALERT_STREAK: Math.max(
    2,
    parseInt(process.env.VOICE_DEAD_CALL_ALERT_STREAK || '3', 10) || 3,
  ),
  /**
   * Secondes de sonnerie avant d'abandonner le transfert (REL-6).
   *
   * 20 et non les 60 du défaut de Vapi. Une minute d'attente pendant qu'un
   * mobile sonne dans le vide est une éternité pour l'appelant, et il aura
   * raccroché bien avant: ce qui se perd alors n'est pas un transfert raté,
   * c'est l'appel entier, sans message ni trace. Vingt secondes font quatre
   * sonneries, de quoi décrocher si on le peut.
   */
  VOICE_TRANSFER_RING_SECONDS: Math.min(
    60,
    Math.max(10, parseInt(process.env.VOICE_TRANSFER_RING_SECONDS || '20', 10) || 20),
  ),
  /**
   * Le mode MULTILINGUE du transcripteur (BEL-11), éteint par défaut.
   *
   * À Bruxelles, une phrase passe du français au néerlandais et revient. Un
   * transcripteur épinglé sur `fr` écrit le néerlandais en charabia français,
   * et l'agent répond à côté. Nova-3 sait suivre ce basculement en temps réel
   * entre dix langues, français et néerlandais compris, sans changer de
   * fournisseur ni de tarif — c'est le même Deepgram, le même modèle, un autre
   * réglage de `language`.
   *
   * Pourquoi ce n'est PAS le défaut: un modèle épinglé sur une langue est en
   * général meilleur sur cette langue qu'un modèle multilingue. Basculer toute
   * la flotte améliorerait les appels bruxellois bilingues et pourrait dégrader
   * la majorité, qui est en français pur. Personne ici n'a le chiffre, et le
   * seul moyen de l'avoir est de comparer sur de vrais appels.
   * Ce drapeau existe pour rendre cette comparaison possible sans déploiement.
   *
   * Il emporte le néerlandais avec lui: en mode multi tout le monde passe en
   * nova-3, donc le champ de biasing devient `keyterm` au lieu de `keywords`.
   * `buildVocabularyField` le suit tout seul, il choisit par modèle.
   */
  VOICE_STT_MULTILINGUAL: process.env.VOICE_STT_MULTILINGUAL === '1',
  /** First TTS chunk size — smaller means audio starts sooner. */
  /**
   * Taille du PREMIER morceau de texte envoyé au synthétiseur.
   *
   * 20 caractères faisaient partir le son très tôt, et c'était l'objectif
   * affiché. Le prix, jugé « marginal » dans le commentaire d'origine, ne l'est
   * pas: le synthétiseur reçoit des bouts de phrase sans contexte, donc il ne
   * sait pas où poser l'accent ni comment finir sa courbe. Retour de terrain:
   * « les agents parlent trop haché, articulent trop, sonnent pas naturel ».
   *
   * 60 caractères, c'est à peu près une proposition: assez pour que la phrase
   * ait une forme. Coût: quelques dizaines de millisecondes sur le premier son,
   * une seule fois par tour de parole.
   */
  VOICE_TTS_MIN_CHUNK_CHARS: parseInt(process.env.VOICE_TTS_MIN_CHUNK_CHARS || '60', 10),
  /**
   * Débit de la voix. 1 = le débit naturel du modèle.
   *
   * « Ils sont lents » revient dans les retours. Un cran au-dessus se remarque
   * à peine à l'oreille mais raccourcit chaque phrase; au delà de ~1,15 le
   * modèle Flash commence à manger des syllabes.
   */
  /* 1,0 est la vitesse à laquelle le modèle a été entraîné, et ElevenLabs
     prévient que s'en écarter dégrade la qualité. 1,05 avait été posé contre
     la lenteur; c'est peu, mais ça se paie exactement là où le défaut se
     plaint, sur la netteté des syllabes. Le débit se règle d'abord par la
     longueur des réponses (une à deux phrases par tour), pas en accélérant la
     bande. */
  VOICE_SPEECH_SPEED: Math.min(1.2, Math.max(0.8, parseFloat(process.env.VOICE_SPEECH_SPEED || '1.0') || 1.0)),
  /**
   * Plafond de l'exagération de style d'ElevenLabs.
   *
   * Les personnages portent des valeurs allant jusqu'à 0,7. C'est beaucoup: le
   * style élevé rend la diction théâtrale (le « articule trop » du retour),
   * ajoute de l'instabilité d'un tour à l'autre, et coûte de la latence. On
   * plafonne plutôt que d'éditer chaque personnage, pour qu'un seul réglage
   * décide du rendu de toute la flotte.
   */
  /**
   * Le modèle de synthèse d'ElevenLabs, en mode classique.
   *
   * `eleven_flash_v2_5` est le plus rapide (~75 ms avant le premier octet) et
   * c'est ce qui l'a fait choisir. C'est aussi le moins expressif de la
   * famille: il pose les mots proprement et sans relief, ce qui s'entend comme
   * « ça articule trop ». Les trois curseurs voisins (morceau, vitesse, style)
   * travaillent AUTOUR de ce défaut sans pouvoir le corriger, parce qu'il
   * tient au modèle.
   *
   * `eleven_turbo_v2_5` est le palier au dessus: nettement plus naturel, à
   * 200 à 300 ms de plus sur le premier son, une fois par tour de parole.
   * `eleven_multilingual_v2` est le plus naturel des trois et le plus lent, à
   * réserver à un essai.
   *
   * LE DÉFAUT A CHANGÉ, et il faut savoir pourquoi. Il est resté sur `flash`
   * un tour de plus, au motif que la lenteur avait été signalée une fois et
   * que l'arbitrage se jugeait à l'oreille. Le retour est venu deux fois de
   * suite, sur le même mot: « ça articule encore trop, pas assez naturel ».
   * Un curseur qu'il faut savoir tourner ne corrige rien.
   *
   * `turbo_v2_5` est aussi ce qui rapproche l'appel de l'APERÇU, qui lui a
   * toujours été synthétisé en `multilingual_v2`: la voix auditionnée dans le
   * sélecteur était plus vivante que celle des appels, et personne ne pouvait
   * le voir. Retour arrière: `VOICE_TTS_MODEL=eleven_flash_v2_5`, une variable
   * d'environnement, pas un déploiement.
   */
  VOICE_TTS_MODEL: process.env.VOICE_TTS_MODEL || 'eleven_turbo_v2_5',
  /**
   * Le FOURNISSEUR de synthèse, en mode classique.
   *
   * `11labs` par défaut: tant que rien n'est posé, absolument rien ne change.
   * `cartesia` bascule les appels sur Sonic, plus rapide qu'ElevenLabs Flash
   * et nettement plus humain, avec des respirations et des hésitations que
   * Sonic produit et qu'aucun réglage ElevenLabs ne fabrique.
   *
   * Trois garde-fous, parce qu'une voix ratée sur un appel entrant coûte un
   * client (voir `buildVoice`): une voix CLONÉE reste chez ElevenLabs, c'est
   * là qu'elle existe; un timbre sans correspondance dans `CARTESIA_VOICES`
   * reste chez ElevenLabs plutôt que de sonner faux; et le bloc porte un
   * `fallbackPlan` ElevenLabs si Cartesia ne répond pas.
   */
  VOICE_TTS_PROVIDER: process.env.VOICE_TTS_PROVIDER === 'cartesia' ? 'cartesia' : '11labs',
  /**
   * Le modèle Cartesia. `sonic-3.5` est celui que la documentation de Vapi
   * annonce, français compris.
   *
   * ATTENTION, un désaccord connu: le SDK serveur de Vapi, généré depuis leur
   * définition d'API, ne liste que jusqu'à `sonic-3`. La page de documentation
   * est la plus récente des deux et c'est elle qui fait foi ici, mais un modèle
   * refusé fait rejeter l'assistant ENTIER, pas seulement la voix. Si un appel
   * de test échoue en annonçant un modèle invalide, `sonic-3` est la valeur de
   * repli, et elle est dans les deux listes.
   */
  CARTESIA_MODEL: process.env.CARTESIA_MODEL || 'sonic-3.5',
  /**
   * Le modèle des EXTRAITS de voix (démo du site, choix de la voix au portail).
   * Il suit `VC_TTS_MODEL` du moteur vocal, qui décroche les appels, et pas
   * `CARTESIA_MODEL`, qui ne sert plus que le retour arrière Vapi: sinon on
   * fait écouter un modèle qu'aucun appelant n'entend (relevé le 25/12/2026).
   */
  CARTESIA_PREVIEW_MODEL: process.env.CARTESIA_PREVIEW_MODEL || 'sonic-3.6',
  /**
   * Clé Cartesia, pour les APERÇUS seulement. Sur l'appel, c'est Vapi qui
   * s'adresse à Cartesia avec ses propres clés: la bascule fonctionne sans
   * cette clé, mais le sélecteur de voix auditionnerait alors ElevenLabs en
   * annonçant Cartesia, ce qui est exactement le mensonge qu'on vient de
   * retirer de cet écran.
   */
  CARTESIA_API_KEY: process.env.CARTESIA_API_KEY || '',
  /** Table `voixEleven:voixCartesia,…`. Voir `cartesiaVoiceFor`. */
  CARTESIA_VOICES: process.env.CARTESIA_VOICES || '',
  /** Le timbre servi quand un personnage n'a pas encore de correspondance. */
  CARTESIA_DEFAULT_VOICE_ID: process.env.CARTESIA_DEFAULT_VOICE_ID || '',
  VOICE_TTS_STYLE_CAP: Math.min(1, Math.max(0, parseFloat(process.env.VOICE_TTS_STYLE_CAP || '0.4') || 0.4)),
  /* Parole-à-parole (le mode « voix de ChatGPT »).
   *
   * La chaîne classique transcrit, puis fait écrire un modèle, puis synthétise:
   * trois étapes, trois latences, et une voix qui lit un texte. Le modèle
   * temps réel d'OpenAI prend l'audio et rend l'audio, sans passer par le
   * texte: c'est de là que viennent à la fois le délai le plus court et les
   * intonations, les hésitations, le rire.
   *
   * Mis à 'off' dans Render, tout retombe sur ElevenLabs sans redéploiement:
   * c'est le seul interrupteur à connaître si le rendu déplaît ou si la minute
   * coûte trop cher. */
  /* LE DÉFAUT PASSE À 'off', ET CE N'EST PAS UN CHOIX ESTHÉTIQUE.
   *
   * Avec 'on' et aucune surtaxe posée, `auto` résolvait en TEMPS RÉEL. Or tous
   * les clients sont en `auto`: le temps réel était donc le moteur de tous les
   * appels entrants réels, sans que personne ne l'ait choisi.
   *
   * Et ce moteur ne se connecte pas. Constaté le 25/08 sur l'appel de test,
   * depuis un appareil où le mode classique fonctionne dans la même minute,
   * avec le même micro et le même navigateur: « en direct il ne m'entend pas ».
   * Un moteur qui échoue à s'établir ne peut pas être celui par défaut, et ça
   * explique peut-être pourquoi `fleetMetrics` n'a jamais compté un seul appel
   * abouti.
   *
   * `auto` vaut donc « classique » tant que le temps réel n'a pas réussi un
   * vrai appel. Le choisir explicitement reste possible, c'est ce qui permet de
   * le réparer. Remettre 'on' est un set d'environnement, à faire le jour où il
   * marche. */
  VOICE_SPEECH_TO_SPEECH: (process.env.VOICE_SPEECH_TO_SPEECH || 'off').toLowerCase() !== 'off',
  /**
   * Supplément facturé à la minute pour le mode parole-à-parole, en euros.
   *
   * 0 (défaut) = l'option n'est PAS vendue: rien ne change, `auto` suit le
   * réglage global et aucune facture n'est produite.
   *
   * Dès qu'il est > 0, l'option devient payante, et une conséquence en
   * découle: `auto` cesse de résoudre en temps réel. Sans cela, tous les
   * clients existants — qui sont en `auto` — se retrouveraient facturés d'une
   * option qu'ils n'ont jamais demandée, à la fin du mois, sans avertissement.
   * Poser ce prix est donc l'unique interrupteur: il met l'option en vente ET
   * la rend explicitement choisie.
   */
  VOICE_REALTIME_SURCHARGE_EUR: Math.max(0, parseFloat(process.env.VOICE_REALTIME_SURCHARGE_EUR || '0') || 0),
  /**
   * LE DÉFAUT CHANGE AUSSI, et c'est le premier suspect de la panne ci-dessus.
   *
   * `gpt-realtime-2025-08-28` est un instantané d'août 2025. `.env.example`
   * signalait déjà qu'il avait deux générations de retard, et personne ne l'a
   * jamais bougé. OpenAI a publié `gpt-realtime-2.1` en juillet 2026, avec
   * 25 % de latence p95 en moins et, mot pour mot dans leur note, une
   * meilleure gestion du silence et du bruit et des interruptions plus fiables
   * quand l'utilisateur parle par dessus le modèle: c'est la description
   * littérale des défauts signalés ici depuis une semaine.
   *
   * Un modèle refusé fait échouer l'assistant ENTIER, et la branche temps réel
   * n'a pas de secours. C'est pourquoi ce défaut n'avait pas bougé jusqu'ici.
   * Il bouge maintenant parce que le risque a changé de camp: `auto` ne résout
   * plus en temps réel (voir juste au dessus), donc seul quelqu'un qui le
   * choisit explicitement l'atteint, et ce quelqu'un est en train d'essayer de
   * le réparer.
   *
   * **Deux identifiants refusés ici avant le bon, et la même erreur les deux
   * fois.** `gpt-realtime-2.1` d'abord, lu dans le catalogue d'OpenAI. Puis
   * `gpt-realtime`, DÉDUIT du message d'erreur alors que celui-ci était coupé à
   * 600 caractères. Les deux fois, l'identifiant venait d'ailleurs que de
   * l'intermédiaire qui reçoit la charge.
   *
   * **Le message entier, relevé le 10/09/2026, tranche.** Vapi n'accepte en
   * temps réel que six identifiants, tous DATÉS sauf un:
   * `gpt-4o-realtime-preview-2024-10-01`, `gpt-4o-realtime-preview-2024-12-17`,
   * `gpt-4o-mini-realtime-preview-2024-12-17`, `gpt-realtime-2025-08-28`,
   * `gpt-realtime-mini-2025-12-15`, `gpt-realtime-2`. `gpt-realtime` tout court
   * n'y est pas: c'est le nom du modèle chez OpenAI, pas son identifiant ici.
   *
   * `gpt-realtime-2025-08-28` est le même modèle que celui qu'on visait, sous
   * l'identifiant que l'API accepte. La date épinglée est le prix à payer, et
   * c'est `voice:validate` qui dira le jour où elle sortira du catalogue.
   *
   * `gpt-realtime-mini-2025-12-15` est l'option ÉCONOMIQUE, et l'écart n'est
   * pas marginal: le tableau de bord Vapi annonce 0,060 $ la minute contre
   * 0,645 $ pour `gpt-realtime-2`, soit un facteur dix. Avec
   * `VOICE_REALTIME_SURCHARGE_EUR` à zéro, cet écart est entièrement pour nous.
   * Il se mesure sur de vrais appels avant de se choisir.
   *
   * **La leçon, payée deux fois**: un identifiant de modèle ne se déduit jamais
   * du catalogue du FOURNISSEUR D'ORIGINE, ni d'un libellé d'interface, ni d'un
   * message d'erreur tronqué. Seul l'intermédiaire qui reçoit la charge dit ce
   * qu'il accepte, et il ne le dit qu'à `voice:validate`.
   */
  VOICE_REALTIME_MODEL: process.env.VOICE_REALTIME_MODEL || 'gpt-realtime-2025-08-28',
  /**
   * Envoie-t-on un plan d'interruption en parole-à-parole ?
   *
   * Le SECOND suspect, et il est de moi. La correction du 23/08 avait retiré
   * les deux plans de parole en temps réel, au motif qu'ils comptent des mots
   * sans transcripteur. Je n'en ai remis qu'un, en jugeant que `voiceSeconds`
   * et `backoffSeconds` se mesurent sur l'audio et n'ont besoin de rien. Ce
   * raisonnement est peut-être faux: la seule présence d'un `stopSpeakingPlan`
   * peut faire prendre le tour de parole à l'orchestration de Vapi plutôt qu'à
   * la détection propre du modèle, qui elle est la seule à entendre l'audio.
   *
   * L'interrupteur existe pour que les deux hypothèses se testent SÉPARÉMENT,
   * une variable à la fois, sans redéployer entre les deux essais. Défaut: on
   * garde le comportement actuel, pour ne changer qu'une chose à ce
   * déploiement-ci.
   */
  VOICE_REALTIME_STOP_PLAN: (process.env.VOICE_REALTIME_STOP_PLAN || 'on').toLowerCase() !== 'off',
  /**
   * Envoyer quand même un TRANSCRIPTEUR en parole-à-parole.
   *
   * Le chemin temps réel le retire, et le raisonnement se tient: le modèle
   * entend l'audio lui-même, donc payer une transcription dont plus personne ne
   * lit la sortie fixerait la latence sur elle. Ce raisonnement n'a JAMAIS été
   * vérifié sur un appel réel, et c'est la règle que ce dépôt s'est écrite trois
   * fois (6octovicies, 6quinquetrigesies, 6sexvicies).
   *
   * Ce que quatre appels réels du 17/09/2026 disent, eux: le SEUL où l'appelant
   * a été correctement entendu est celui où le transcripteur était encore là,
   * conservé par accident (l'assistant hybride de 03:51, deux répliques de
   * l'appelant). Les trois suivants, transcripteur retiré, en comptent 1, 1
   * puis 0, et le propriétaire rapporte « il ne m'entend pas ». Le transcript
   * du portail montre en plus la parole de l'AGENT rendue en charabia anglais
   * (« Was that 2 goshola? »), donc rien ne lit correctement l'audio de l'appel.
   *
   * L'ESSAI A TRANCHÉ, et le défaut est passé à `on` (17/09/2026, 08:15).
   * Même client, même assistant, transcripteur remis: 7 répliques de
   * l'assistant et 3 de l'appelant, conversation entière en français, nom
   * épelé, `captureLead` appelé, délai ressenti de 0,0 s en médiane. Premier
   * appel en parole-à-parole qui fait son travail depuis que ce mode existe.
   *
   * Donc le raisonnement d'origine est FAUX sur Vapi: le modèle entend bien
   * l'audio, mais c'est le transcripteur qui fait remonter la parole de
   * l'appelant sur ce chemin. Sans lui l'agent parle dans le vide, et les
   * trois appels muets qui ont précédé s'expliquent d'un coup.
   *
   * `off` reste possible pour rejouer l'ancien comportement, et c'est tout ce
   * à quoi il sert désormais.
   */
  VOICE_REALTIME_TRANSCRIBER: (process.env.VOICE_REALTIME_TRANSCRIBER || 'on').toLowerCase() === 'on',
  /** Cap on a single assistant turn; long completions are long silences. */
  VOICE_MAX_COMPLETION_TOKENS: parseInt(process.env.VOICE_MAX_COMPLETION_TOKENS || '120', 10),
  /**
   * Le MÊME plafond, mais pour le parole-à-parole, et il ne se partage pas.
   *
   * `VOICE_MAX_COMPLETION_TOKENS` vaut 120 et c'est juste: sur le chemin
   * classique la sortie du modèle est du TEXTE, et 120 jetons y font une à deux
   * phrases, exactement la longueur qu'on veut au téléphone. En parole-à-parole
   * la sortie est de l'AUDIO, et un jeton audio ne vaut pas un mot: le même 120
   * ne laisse passer qu'une poignée de mots.
   *
   * Ce que ça donnait, sur trois appels réels d'affilée (17/09/2026):
   * l'assistant ne finissait JAMAIS sa phrase d'accueil — un texte fixe, donc
   * tronqué au même endroit à chaque appel, sans rapport avec le bruit, avec
   * l'appelant ni avec la langue. Transcript: « Dentalics, » puis
   * « receptionist to Sid and Alex, Come up with ». Puis `silence-timed-out`.
   * Posé à 4096, l'accueil passe entier du premier coup. C'est la valeur par
   * défaut ici parce que c'est celle qui a été VÉRIFIÉE sur un appel, pas une
   * valeur ronde choisie parce qu'elle a l'air raisonnable (6quinvicies).
   *
   * Le plancher est là pour que la régression ne puisse pas se reposer: en
   * dessous, la première phrase se fait couper et le mode entier a l'air cassé
   * pour une raison qui ne se lit nulle part. La longueur des tours, en
   * parole-à-parole, se tient par le prompt (« une à deux phrases par tour »),
   * pas par un plafond de jetons qui coupe au milieu d'un mot.
   */
  VOICE_REALTIME_MAX_TOKENS: Math.max(
    256,
    parseInt(process.env.VOICE_REALTIME_MAX_TOKENS || '4096', 10) || 4096,
  ),
  /** How long a running tool waits before the second filler line fires. */
  VOICE_FILLER_DELAY_MS: parseInt(process.env.VOICE_FILLER_DELAY_MS || '1200', 10),
  /** Vapi-side tool timeout; the runtime's own ceiling is lower. */
  VOICE_TOOL_TIMEOUT_SECONDS: parseInt(process.env.VOICE_TOOL_TIMEOUT_SECONDS || '8', 10),
  /**
   * EXÉCUTER LES OUTILS DANS NOTRE PROPRE FLUX, sans les faire faire à Vapi.
   *
   * Sur custom-LLM, le modèle qui demande l'outil c'est nous, et celui qui
   * l'exécute aussi: Vapi ne fait que porter l'aller-retour entre nos deux
   * moitiés. Mesuré le 24/09 sur un appel réel: 2014 ms par outil comptés en
   * plus de notre exécution, dont 1273 ms entre notre émission et l'arrivée de
   * la requête chez nous, et 0 ms d'overhead de notre côté.
   *
   * DÉFAUT À FAUX, et c'est délibéré: ce chemin réécrit la mécanique de tous
   * les tours d'outil de la flotte dédiée. Il s'allume pour un appel de test,
   * se lit à l'audit, et le défaut ne bascule qu'après. Une panne ici ne
   * dégraderait pas un appel, elle l'emporterait.
   *
   * Ne concerne QUE les sept outils de données (`KNOWN_TOOLS`). `transferCall`
   * et `endCall` agissent sur l'appel lui-même et restent chez Vapi: les
   * exécuter ici ne voudrait rien dire.
   */
  VOICE_INLINE_TOOLS: process.env.VOICE_INLINE_TOOLS === 'true',
  /** Client profile cache TTL. Invalidated explicitly on config changes. */
  VOICE_CONTEXT_TTL_MS: parseInt(process.env.VOICE_CONTEXT_TTL_MS || '300000', 10),
  /** Cheap tier for conversational turns that still need a model. */
  VOICE_SMALL_MODEL: process.env.VOICE_SMALL_MODEL || 'gpt-6-luna',
  /**
   * Assistant acknowledgements emitted while the caller is still talking.
   * Off makes the agent read as a machine even at perfect latency; too eager
   * makes it read as interrupting. The two delays below are the throttle.
   */
  VOICE_BACKCHANNEL_ENABLED: process.env.VOICE_BACKCHANNEL_ENABLED !== 'false',
  /** Caller must talk this long before the first acknowledgement. */
  VOICE_BACKCHANNEL_START_DELAY_SECONDS: parseFloat(process.env.VOICE_BACKCHANNEL_START_DELAY_SECONDS || '2.5'),
  /** Minimum gap between two acknowledgements. Lower sounds like a parrot. */
  VOICE_BACKCHANNEL_FREQUENCY_SECONDS: parseFloat(process.env.VOICE_BACKCHANNEL_FREQUENCY_SECONDS || '4'),
  /**
   * Silence avant que l'agent demande si l'appelant est toujours là. Distinct
   * de VAPI_SILENCE_TIMEOUT, qui est l'échéance du raccroché.
   *
   * Quatre secondes relançaient quelqu'un qui réfléchissait encore: un silence
   * de quatre secondes est NORMAL au téléphone, on y cherche un papier. Huit
   * laissent respirer, et il en reste largement avant le raccroché.
   */
  /* 10 s et non 8: « Vous m'entendez ? » est tombé sur un appelant qui
     réfléchissait à une question (12/09/2026). Une hésitation humaine tient
     dans dix secondes; une ligne coupée se voit toujours après. */
  VOICE_IDLE_NUDGE_SECONDS: parseFloat(process.env.VOICE_IDLE_NUDGE_SECONDS || '10'),
  /** How many times to nudge before letting the silence timeout end the call. */
  VOICE_IDLE_NUDGE_COUNT: parseInt(process.env.VOICE_IDLE_NUDGE_COUNT || '2', 10),
  /* Conformité au décroché.
   *
   * L'AI Act (art. 50, applicable depuis le 02/08/2026) impose d'annoncer que
   * l'appelant parle à une IA; le RGPD (et l'art. 314bis en Belgique) impose
   * d'annoncer l'enregistrement avant qu'il ait lieu. Le premier message porte
   * donc les deux, et « off » n'existe que pour un déploiement hors UE — le
   * laisser actif est le seul réglage conforme sur le marché visé. */
  VOICE_COMPLIANCE_GREETING: (process.env.VOICE_COMPLIANCE_GREETING || 'on').toLowerCase() !== 'off',
  /* Le détecteur de fin de tour pour le FRANÇAIS.
   *
   * `vapi` est le choix documenté (le modèle LiveKit historique était
   * anglophone, voir speech-plans.ts). LiveKit a depuis publié un modèle de
   * tour multilingue: ce réglage permet de l'essayer sur de vrais appels sans
   * redéploiement, et de revenir en un set d'env si le français y perd. */
  VOICE_FR_ENDPOINTING_PROVIDER: (process.env.VOICE_FR_ENDPOINTING_PROVIDER === 'livekit' ? 'livekit' : 'vapi') as 'vapi' | 'livekit',
  /* Fallbacks fournisseurs (STT et LLM), VIDES par défaut.
   *
   * Un champ que Vapi ne reconnaît pas rejette l'assistant ENTIER — l'appel
   * test ET les vrais appels (déjà vécu avec backchannelPlan). Ces deux
   * variables ne doivent donc être posées qu'après validation sur un appel
   * réel. Vides, le comportement actuel est inchangé au bit près. */
  /** Ex: 'gpt-4o-mini' — modèles de secours du même provider, ordre de préférence. */
  VOICE_LLM_FALLBACK_MODELS: (process.env.VOICE_LLM_FALLBACK_MODELS || '')
    .split(',').map(s => s.trim()).filter(Boolean),
  /** Ex: 'google' — transcripteur de secours si Deepgram tombe. */
  VOICE_STT_FALLBACK_PROVIDER: process.env.VOICE_STT_FALLBACK_PROVIDER || '',
  /* Achat automatique d'un numéro entrant à l'onboarding quand la ligne
   * partagée est prise. '1' strict, comme ALLOW_DEGRADED_BOOT: chaque
   * activation ACHÈTE un numéro Twilio facturé au compte — c'est une décision
   * d'exploitation, jamais un défaut de code. */
  PHONE_AUTO_PROVISION: process.env.PHONE_AUTO_PROVISION || '',
  /** Indicatif souhaité pour l'achat (dépend du pays du compte Twilio). */
  PHONE_PROVISION_AREA_CODE: process.env.PHONE_PROVISION_AREA_CODE || '',
  /* Le dossier réglementaire belge approuvé, et l'adresse qui lui est liée.
   * Ouverts UNE fois au nom de Qwillio, ils couvrent tout le lot: c'est ce qui
   * permet d'acheter dix numéros d'un coup sans rien demander à un client.
   * Sans eux, l'achat d'un numéro belge est refusé par Twilio. */
  TWILIO_BE_BUNDLE_SID: process.env.TWILIO_BE_BUNDLE_SID || '',
  TWILIO_BE_ADDRESS_SID: process.env.TWILIO_BE_ADDRESS_SID || '',
  /* Le trunk Elastic SIP qui achemine les numéros du stock vers LiveKit, `TK...`.
   *
   * C'est la pièce qui remplace l'import Vapi : un numéro acheté y est rattaché,
   * et c'est ce rattachement — pas une ligne en base — qui fait qu'un appel
   * entrant quitte Twilio en direction du cœur vocal.
   *
   * Vide, l'achat continue de fonctionner mais range les numéros SANS
   * acheminement : le stock refusera ensuite de les attribuer, ce qui est le
   * bon comportement — mieux vaut un client sans numéro qu'un client avec un
   * numéro muet. */
  TWILIO_SIP_TRUNK_SID: process.env.TWILIO_SIP_TRUNK_SID || '',
  /* La RÉGION Twilio du trunk: `ie1` (Irlande), `au1`, `de1`… Vide = us1.
   *
   * Twilio le dit sans détour: « IP Access Control Lists, Credential Lists,
   * and phone number associations are also Region-specific. When configuring
   * your SIP Trunk in a given Region, create these related resources and
   * settings in the same Region. »
   *
   * Un trunk créé en Irlande n'existe donc PAS pour l'API par défaut, qui
   * répond « Invalid SIP Trunk SID provided » en rendant le SID qu'on vient de
   * lui donner — un message qui accuse la valeur alors que le problème est
   * l'adresse à laquelle on la pose. Deux heures perdues garanties sans cette
   * variable. */
  TWILIO_TRUNK_REGION: process.env.TWILIO_TRUNK_REGION || '',
  /* L'EDGE du trunk: `dublin` pour `ie1`, `sydney` pour `au1`, `frankfurt`
   * pour `de1`. Vide = laisser Twilio choisir.
   *
   * Sans lui, le SDK fabrique `trunking.ie1.twilio.com` — un nom qui EXISTE
   * dans le DNS mais dont le certificat ne couvre que `console.ie1…`, d'où un
   * échec TLS qui ressemble à une panne réseau. L'hôte réel de l'API de
   * trunking irlandaise est `trunking.dublin.ie1.twilio.com`, et le SDK ne le
   * compose qu'avec la région ET l'edge. */
  TWILIO_TRUNK_EDGE: process.env.TWILIO_TRUNK_EDGE || '',
  /* La cle API REGIONALE du trunk, et son secret.
   *
   * L'auth token du compte est un identifiant us1: l'hote regional le refuse
   * par un 401 « Authenticate », sans dire que c'est la region qui coince.
   * Une cle creee dans la region est le seul identifiant qu'il accepte.
   *
   * Vides quand TWILIO_TRUNK_REGION est vide: sans region, l'API par defaut
   * repond a l'auth token et il n'y a pas de cle a faire vivre. */
  TWILIO_TRUNK_KEY_SID: process.env.TWILIO_TRUNK_KEY_SID || '',
  TWILIO_TRUNK_KEY_SECRET: process.env.TWILIO_TRUNK_KEY_SECRET || '',
  /* En-dessous de ce nombre de numéros libres, le stock est signalé comme bas.
   * Il ne déclenche AUCUN achat: racheter une fournée reste une décision
   * d'exploitation, comme PHONE_AUTO_PROVISION. */
  PHONE_STOCK_LOW_THRESHOLD: Number(process.env.PHONE_STOCK_LOW_THRESHOLD || 3),
  /**
   * Custom-LLM path for every client. ON by default: it is what makes the
   * intent router actually skip the model instead of only counting the turns it
   * could have skipped, and what routes easy turns to the cheap tier.
   *
   * The cost is that this service sits in the audio path of every turn, so a
   * cold instance is an audible silence. That is mitigated externally by
   * pinging GET /ping every 5 minutes. Set this to "false" to fall straight
   * back to Vapi's own OpenAI path — no redeploy of the assistants needed, the
   * next call picks it up.
   */
  VOICE_CUSTOM_LLM_DEFAULT: process.env.VOICE_CUSTOM_LLM_DEFAULT !== 'false',
  /**
   * Épingler l'accueil PRÉ-ENREGISTRÉ (une URL audio) comme première phrase
   * de l'assistant enregistré, à la place du texte que Vapi synthétise.
   *
   * OFF par défaut, et ce n'est pas de la prudence: le 12/09/2026, les deux
   * premiers appels entrants reçus par un assistant portant cette URL se sont
   * terminés en `silence-timed-out`, personne n'ayant rien entendu. Le
   * mécanisme (LAT-7, 10/09) n'avait jamais été exercé sur un vrai appel: les
   * lignes d'accueil n'existaient pas tant qu'ElevenLabs refusait la clé, et
   * elles sont apparues avec la clé Cartesia, quelques minutes avant ces deux
   * appels. Le texte, lui, est le chemin prouvé. On rallume quand un appel
   * réel aura été entendu avec l'URL, pas avant.
   */
  VOICE_GREETING_PINNED: process.env.VOICE_GREETING_PINNED === 'true',
  /**
   * Semantic search over the knowledge base. The lexical score answers a small
   * base correctly and for free, so embeddings only engage above the threshold:
   * a client with a dozen FAQ entries must not pay a round-trip on a turn the
   * caller is waiting through.
   */
  VOICE_EMBEDDING_ENABLED: process.env.VOICE_EMBEDDING_ENABLED !== 'false',
  VOICE_EMBEDDING_MIN_ENTRIES: parseInt(process.env.VOICE_EMBEDDING_MIN_ENTRIES || '25', 10),
  /** Changing this re-embeds the base rather than mixing two vector spaces. */
  VOICE_EMBEDDING_MODEL: process.env.VOICE_EMBEDDING_MODEL || 'text-embedding-3-small',
  /** Optional shared cache. Absent = per-process in-memory cache. */
  REDIS_URL: process.env.REDIS_URL || '',

  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY || '',
  STRIPE_PUBLISHABLE_KEY: process.env.STRIPE_PUBLISHABLE_KEY || '',
  STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET || '',
  /* Configuration du portail de facturation (`bpc_…`). Vide = configuration
     par défaut du compte Stripe, ce qui suffit tant qu'il n'y en a qu'une.
     La poser épingle explicitement CELLE qu'on a réglée, pour qu'une seconde
     configuration créée plus tard ne change pas le portail sans qu'on le
     sache. ⚠️ L'identifiant appartient à un MODE: un `bpc_` de test avec une
     clé live échoue. */
  STRIPE_PORTAL_CONFIGURATION_ID: process.env.STRIPE_PORTAL_CONFIGURATION_ID || '',
  /* Calcul automatique de la TVA par Stripe Tax, à la caisse et sur les
     abonnements créés par le code. ÉTEINT par défaut: l'allumer avant d'avoir
     enregistré Qwillio dans Stripe (Tax > Registrations, Belgique) fait
     refuser chaque caisse. La collecte du numéro de TVA et de l'adresse de
     facturation, elle, est toujours active (`services/stripe-tax.ts`). */
  STRIPE_TAX_ENABLED: process.env.STRIPE_TAX_ENABLED === 'true',
  STRIPE_LINK_BASIC: process.env.STRIPE_LINK_BASIC || '',
  STRIPE_LINK_PRO: process.env.STRIPE_LINK_PRO || '',
  STRIPE_LINK_ENTERPRISE: process.env.STRIPE_LINK_ENTERPRISE || '',
  STRIPE_PRICE_SOLO_MONTHLY: process.env.STRIPE_PRICE_SOLO_MONTHLY || '',
  STRIPE_PRICE_BASIC_SETUP: process.env.STRIPE_PRICE_BASIC_SETUP || '',
  STRIPE_PRICE_BASIC_MONTHLY: process.env.STRIPE_PRICE_BASIC_MONTHLY || '',
  STRIPE_PRICE_PRO_SETUP: process.env.STRIPE_PRICE_PRO_SETUP || '',
  STRIPE_PRICE_PRO_MONTHLY: process.env.STRIPE_PRICE_PRO_MONTHLY || '',
  STRIPE_PRICE_ENTERPRISE_SETUP: process.env.STRIPE_PRICE_ENTERPRISE_SETUP || '',
  STRIPE_PRICE_ENTERPRISE_MONTHLY: process.env.STRIPE_PRICE_ENTERPRISE_MONTHLY || '',

  // Agent AI modules (+$197/mo each, manual Stripe setup required)
  STRIPE_PRICE_MARKETING_AI: process.env.STRIPE_PRICE_MARKETING_AI || '',
  STRIPE_PRICE_REPUTATION_AI: process.env.STRIPE_PRICE_REPUTATION_AI || '',
  STRIPE_PRICE_SCHEDULING_AI: process.env.STRIPE_PRICE_SCHEDULING_AI || '',
  STRIPE_PRICE_SUPPORT_AI: process.env.STRIPE_PRICE_SUPPORT_AI || '',
  STRIPE_PRICE_CRM_AI: process.env.STRIPE_PRICE_CRM_AI || '',
  STRIPE_PRICE_DOCUMENT_AI: process.env.STRIPE_PRICE_DOCUMENT_AI || '',
  STRIPE_PRICE_LOCAL_SEO_AI: process.env.STRIPE_PRICE_LOCAL_SEO_AI || '',
  STRIPE_PRICE_LEAD_GEN_AI: process.env.STRIPE_PRICE_LEAD_GEN_AI || '',
  STRIPE_PRICE_ANALYTICS_AI: process.env.STRIPE_PRICE_ANALYTICS_AI || '',
  // Bundle all 13 modules — $1497/mo (saves $1064/mo)
  STRIPE_PRICE_ALL_AGENTS_BUNDLE: process.env.STRIPE_PRICE_ALL_AGENTS_BUNDLE || '',

  RESEND_API_KEY: process.env.RESEND_API_KEY || '',
  // Endpoint signing secret (whsec_...), not the API key. Missing = webhook 503.
  RESEND_WEBHOOK_SECRET: process.env.RESEND_WEBHOOK_SECRET || '',
  /* Soupape de secours: fait redescendre en avertissements les manques qui
     refusent normalement le démarrage en production, pour qu'un oubli ne puisse
     pas bloquer un déploiement d'urgence. À ne pas laisser posée. */
  ALLOW_DEGRADED_BOOT: process.env.ALLOW_DEGRADED_BOOT || '',
  RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL || 'Qwillio <hello@qwillio.com>',
  RESEND_FROM_NAME: process.env.RESEND_FROM_NAME || 'Qwillio',
  RESEND_REPLY_TO: process.env.RESEND_REPLY_TO || 'support@qwillio.com',

  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',
  GOOGLE_OAUTH_REDIRECT_URI: process.env.GOOGLE_OAUTH_REDIRECT_URI || 'https://qwillio.com/dashboard/receptionist',
  GOOGLE_PLACES_API_KEY: process.env.GOOGLE_PLACES_API_KEY || '',

  DISCORD_WEBHOOK_URL: process.env.DISCORD_WEBHOOK_URL || '',

  // Twilio (SMS + Phone Validation + WhatsApp)
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID || '',
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN || '',
  TWILIO_API_KEY_SID: process.env.TWILIO_API_KEY_SID || '',
  TWILIO_API_KEY_SECRET: process.env.TWILIO_API_KEY_SECRET || '',
  TWILIO_PHONE_NUMBER: process.env.TWILIO_PHONE_NUMBER || '',
  /**
   * Le service de messagerie (`MG…`) par lequel les SMS partent.
   *
   * Sans lui, on envoie avec un `from` nu, et un numéro mobile belge refuse
   * alors chaque envoi : « 'From' phone number routing configuration is
   * incorrect [Twilio 21663] ». C'est ce qui a fait échouer 15 SMS entre le
   * 30/09 et le 05/10, y compris pendant des appels par ailleurs réussis.
   *
   * Vide par défaut : le comportement d'avant est conservé tant que la
   * variable n'est pas posée, donc rien ne casse si on la retire.
   */
  TWILIO_MESSAGING_SERVICE_SID: process.env.TWILIO_MESSAGING_SERVICE_SID || '',
  TWILIO_WHATSAPP_NUMBER: process.env.TWILIO_WHATSAPP_NUMBER,
  /**
   * Les MODÈLES WhatsApp approuvés, par type de message.
   *
   * Hors d'une fenêtre de 24 h ouverte par le destinataire, WhatsApp n'accepte
   * pas de texte libre: il faut un modèle pré-approuvé par Meta, envoyé par son
   * identifiant de contenu (`HX…`). Or nos messages sont presque tous
   * business-initiated: une confirmation de rendez-vous part juste après un
   * APPEL, et l'appelant n'a jamais écrit sur WhatsApp.
   *
   * D'où cette table plutôt qu'un simple interrupteur: un type sans modèle
   * approuvé ne peut PAS partir sur WhatsApp, et le savoir avant d'essayer est
   * ce qui permet de retomber sur le SMS au lieu de perdre le message.
   *
   * Forme: {"booking_confirmed":"HX…","call_notification":"HX…"}
   * Une valeur illisible vaut table vide: aucun envoi WhatsApp, que du SMS.
   */
  WHATSAPP_TEMPLATE_SIDS: (() => {
    const raw = process.env.WHATSAPP_TEMPLATE_SIDS;
    if (!raw) return {} as Record<string, string>;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.trim()) out[k] = v.trim();
      }
      return out;
    } catch {
      return {} as Record<string, string>;
    }
  })(),
  SMS_ENABLED: process.env.SMS_ENABLED === 'true',
  // Le rappel demande « 1 = confirmer, 2 = annuler » seulement quand les réponses
  // nous ARRIVENT: le numéro d'envoi (ou le service de messagerie) doit pointer
  // son SMS entrant sur /api/webhooks/twilio/sms. Sans ça, un « 2 » ne ferait rien.
  SMS_REMINDER_REPLIES: process.env.SMS_REMINDER_REPLIES === 'true',
  /* L'essai SANS carte (`services/trial-no-card.service.ts`). Éteint par défaut:
     l'inscription passe alors par la caisse Stripe, comme avant. */
  TRIAL_NO_CARD: process.env.TRIAL_NO_CARD === 'true',
  // Production ALWAYS verifies inbound Twilio signatures. This flag only enables
  // the same enforcement locally in development/test; false never disables production checks.
  TWILIO_VALIDATE_WEBHOOKS: process.env.TWILIO_VALIDATE_WEBHOOKS === 'true',

  // Master switch for the outbound prospection machinery (Google Places / Apify /
  // LinkedIn scraping, Twilio phone validation, outbound calling). Off by default
  // so a paused/unbilled account never hammers those paid APIs. Set 'true' in
  // Render to resume prospection.
  PROSPECTION_ENABLED: process.env.PROSPECTION_ENABLED === 'true',
  // Whether this process owns the scheduled jobs. Defaults to true so a
  // single-service deployment keeps behaving exactly as before; the split
  // is opted into by setting RUN_JOBS=false on the web service and true on
  // a dedicated worker, so a deploy of the API no longer kills jobs in flight.
  RUN_JOBS: process.env.RUN_JOBS !== 'false',
  CALLS_PER_DAY: parseInt(process.env.CALLS_PER_DAY || '50', 10),
  AUTOMATION_START_HOUR: parseInt(process.env.AUTOMATION_START_HOUR || '9', 10),
  AUTOMATION_END_HOUR: parseInt(process.env.AUTOMATION_END_HOUR || '19', 10),
  AUTOMATION_DAYS: (process.env.AUTOMATION_DAYS || '1,2,3,4,5').split(',').map(Number),
  CALL_INTERVAL_MINUTES: parseInt(process.env.CALL_INTERVAL_MINUTES || '5', 10),
  PROSPECTION_DAILY_QUOTA: parseInt(process.env.PROSPECTION_DAILY_QUOTA || '100', 10),
  PROSPECTION_RADIUS_METERS: parseInt(process.env.PROSPECTION_RADIUS_METERS || '5000', 10),
  PROSPECTION_CITIES: (process.env.PROSPECTION_CITIES || 'New York,Los Angeles,Chicago,Houston,Miami,San Francisco').split(','),

  SENTRY_DSN: process.env.SENTRY_DSN || '',

  TZ: process.env.TZ || 'Europe/Brussels',

  // ─── LiveKit (navigateur signé, qwillioWeb) ──────────────
  /**
   * URL du SFU LiveKit, réservée aux sessions navigateur (`qwillioWeb`).
   * Uniquement `wss://…`: le client n'accepte PAS d'URL arbitraire (aucune
   * configuration navigateur ne peut rediriger l'appel vers un autre hôte),
   * et `ws://` refuserait de toute façon la connexion sécurisée exigée par
   * les navigateurs modernes. Vide = refus explicite de session (503).
   * Seul VOICE_RUNTIME=vapi autorise le retour arrière historique.
   */
  LIVEKIT_URL: (process.env.LIVEKIT_URL || '').trim(),
  LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY || '',
  LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET || '',
  /** Nom du worker d'agent dispatché dans la room (roomConfig.agents). */
  LIVEKIT_AGENT_NAME: process.env.LIVEKIT_AGENT_NAME || 'inbound-agent-eu',
  /**
   * Moteur d'exécution de la voix. `core` (défaut) = le worker
   * qwillio-voice-core répond, sur SIP comme en navigateur signé ; `vapi` =
   * retour arrière explicite vers l'assistant Vapi historique (les
   * identifiants d'assistant existants sont conservés pour ce repli).
   * Toute autre valeur est un démarrage refusé : un faute de frappe ne doit
   * pas basculer silencieusement la flotte d'un moteur à l'autre.
   */
  VOICE_RUNTIME: (() => {
    const raw = (process.env.VOICE_RUNTIME || 'core').trim().toLowerCase();
    if (raw !== 'core' && raw !== 'vapi') {
      throw new Error(`Invalid VOICE_RUNTIME: ${JSON.stringify(process.env.VOICE_RUNTIME)}. Expected 'core' or 'vapi'.`);
    }
    return raw;
  })() as 'core' | 'vapi',
  /** Clé partagée du pont /api/voice-core/*. Lue ici pour la validation de
   *  démarrage ; le portier la relit à chaque requête (voice-core.middleware). */
  VOICE_CORE_API_KEY: (process.env.VOICE_CORE_API_KEY || '').trim(),

  // ─── Apify (Google Maps scraping) ────────────────────────
  APIFY_API_KEY: process.env.APIFY_API_KEY || '',
  APIFY_ACTOR_ID: process.env.APIFY_ACTOR_ID || 'compass~crawler-google-places',

  // ─── Claude API (script self-learning) ───────────────────
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '',
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',

  // ─── Discord multi-channel webhooks ──────────────────────
  DISCORD_WEBHOOK_CALLS: process.env.DISCORD_WEBHOOK_CALLS || '',
  DISCORD_WEBHOOK_LEADS: process.env.DISCORD_WEBHOOK_LEADS || '',
  DISCORD_WEBHOOK_SYSTEM: process.env.DISCORD_WEBHOOK_SYSTEM || '',
  DISCORD_WEBHOOK_ALERTS: process.env.DISCORD_WEBHOOK_ALERTS || '',
  // Dedicated errors channel (channel id 1458455361337167983 on the guild).
  // Falls back to DISCORD_WEBHOOK_ALERTS then DISCORD_WEBHOOK_URL if unset.
  DISCORD_WEBHOOK_ERRORS: process.env.DISCORD_WEBHOOK_ERRORS || '',

  // ─── Demo links (used in follow-up SMS/email) ────────────
  DEMO_LINK_EN: process.env.DEMO_LINK_EN || 'https://qwillio.com/demo',
  DEMO_LINK_FR: process.env.DEMO_LINK_FR || 'https://qwillio.com/demo-fr',

  // ─── Prospecting engine config ───────────────────────────
  MIN_PRIORITY_SCORE: parseInt(process.env.MIN_PRIORITY_SCORE || '10', 10),

  // ─── Admin access control ─────────────────────────────────
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || 'makho.off@gmail.com',
  ADMIN_SECRET: process.env.ADMIN_SECRET || '',
  // Password used to seed/reset the admin accounts on boot. No source-level
  // default: if unset, the seed is skipped and existing passwords are kept.
  ADMIN_SEED_PASSWORD: (process.env.ADMIN_SEED_PASSWORD || '').trim(),

  // ─── Traces OpenTelemetry (TST-7) ─────────────────────────
  /**
   * Point de collecte OTLP/HTTP. VIDE = instrumentation éteinte, et le SDK
   * n'est même pas chargé.
   *
   * Ce n'est pas une prudence de principe: sans collecteur, un exportateur
   * actif accumule un lot qu'il n'arrive pas à livrer et réessaie, sur un
   * service qui redéploie plusieurs fois par jour. Un défaut « localhost:4318 »
   * ferait exactement ça, en silence, chez tous ceux qui n'ont rien demandé.
   */
  OTEL_EXPORTER_OTLP_ENDPOINT: (process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '').trim(),
  /** `a=b,c=d`, la forme que la spécification donne, pour la clé du collecteur. */
  OTEL_EXPORTER_OTLP_HEADERS: process.env.OTEL_EXPORTER_OTLP_HEADERS || '',
  OTEL_SERVICE_NAME: process.env.OTEL_SERVICE_NAME || 'qwillio-backend',

  // ─── LinkedIn Outreach ────────────────────────────────────
  LINKEDIN_COOKIES: process.env.LINKEDIN_COOKIES || '', // JSON string of LinkedIn session cookies
  LINKEDIN_DAILY_LIMIT: parseInt(process.env.LINKEDIN_DAILY_LIMIT || '15', 10), // max connections/day
};

// ─── Boot-time validation ─────────────────────────────────
// Fail fast in production on missing/forgeable secrets; warn on money-critical
// keys that would otherwise fail silently. No-op in dev/test.
{
  const { errors, warnings } = validateEnv(env);
  for (const w of warnings) console.warn(`[env] WARNING: ${w}`);
  if (errors.length > 0) {
    console.error('[env] FATAL — refusing to boot:\n  - ' + errors.join('\n  - '));
    throw new Error('Invalid environment configuration. See errors above.');
  }
}
