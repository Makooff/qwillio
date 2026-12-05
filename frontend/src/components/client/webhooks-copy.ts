/**
 * Les textes de la section Webhooks et de la page de documentation
 * développeurs, à UN endroit pour que la traduction néerlandaise s'ajoute
 * sans toucher aux composants: ajouter une clé `nl` de même forme que `fr`.
 *
 * Le français vouvoie. Les noms d'événements (`booking.created`) restent
 * tels quels dans toutes les langues: ce sont des identifiants d'API.
 */

export const WEBHOOK_EVENT_TYPES = [
  'call.completed',
  'lead.created',
  'booking.created',
  'booking.rescheduled',
  'booking.cancelled',
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

const fr = {
  title: 'Webhooks',
  intro:
    "Recevez un appel HTTPS signé sur votre serveur à chaque appel terminé, lead ou rendez-vous. Chaque envoi raté est retenté jusqu'à six fois sur environ 24 heures.",
  docsLink: 'Documentation développeurs',
  loading: 'Chargement des webhooks',
  loadError: "Les webhooks n'ont pas pu être chargés.",
  retry: 'Réessayer',
  empty: 'Aucun webhook pour le moment.',
  add: 'Ajouter un webhook',
  urlLabel: 'Adresse de votre point de terminaison',
  urlPlaceholder: 'https://exemple.be/webhooks/qwillio',
  descriptionLabel: 'Description (facultatif)',
  descriptionPlaceholder: 'ex. : synchronisation CRM',
  eventsLabel: 'Événements à recevoir',
  save: 'Enregistrer',
  saving: 'Enregistrement…',
  cancel: 'Annuler',
  edit: 'Modifier',
  events: {
    'call.completed': 'Appel terminé',
    'lead.created': 'Nouveau lead',
    'booking.created': 'Rendez-vous pris',
    'booking.rescheduled': 'Rendez-vous déplacé',
    'booking.cancelled': 'Rendez-vous annulé',
  } satisfies Record<WebhookEventType, string>,
  secretTitle: 'Secret de signature',
  secretOnce:
    "Copiez-le maintenant: il ne sera plus affiché. Il sert à vérifier que chaque requête vient bien de Qwillio. Si vous le perdez, renouvelez-le.",
  copy: 'Copier',
  copied: 'Copié',
  copyFailed: 'La copie automatique a échoué: sélectionnez le secret et copiez-le à la main.',
  secretDone: "J'ai copié le secret",
  secretHint: 'Secret',
  rotate: 'Renouveler le secret',
  rotateConfirm: "Renouveler le secret ? L'ancien cesse de fonctionner immédiatement: mettez votre serveur à jour juste après.",
  rotateGo: 'Renouveler',
  enabled: 'Actif',
  disabled: 'Désactivé',
  autoDisabled: 'Désactivé après des échecs répétés. Corrigez votre serveur, puis réactivez-le.',
  enable: 'Réactiver',
  disable: 'Désactiver',
  remove: 'Supprimer',
  removeConfirm: 'Supprimer ce webhook ? Plus aucun événement ne lui sera envoyé.',
  removeGo: 'Supprimer définitivement',
  test: 'Envoyer un test',
  testing: 'Envoi…',
  testOk: (status: number) => `Test reçu (HTTP ${status}).`,
  testFailed: (detail: string) => `Le test a échoué: ${detail}.`,
  lastSuccess: 'Dernier succès',
  never: 'Jamais',
  deliveriesTitle: 'Envois récents',
  deliveriesEmpty: 'Aucun envoi pour le moment.',
  resend: 'Renvoyer',
  resent: 'Renvoi programmé.',
  attempts: (n: number) => (n > 1 ? `${n} essais` : `${n} essai`),
  nextAttempt: 'prochain essai',
  status: {
    pending: 'En attente',
    retrying: 'Nouvel essai prévu',
    succeeded: 'Livré',
    failed: 'Échec',
    cancelled: 'Annulé',
  } as Record<string, string>,
  genericError: 'Une erreur est survenue. Réessayez.',
  lockedFallback: "Les webhooks sont inclus au forfait Enterprise, avec l'API.",
  docs: {
    title: 'Documentation développeurs',
    back: 'Retour aux intégrations',
    intro:
      "L'API Qwillio vous permet de lire vos appels, leads et rendez-vous depuis vos propres outils, et les webhooks vous préviennent en temps réel. L'API et les webhooks sont inclus au forfait Enterprise.",
    specLink: 'Spécification OpenAPI 3.1 (JSON)',
    authTitle: 'Authentification',
    authBody:
      "Créez une clé dans Intégrations, section Développeurs, puis envoyez-la dans l'en-tête X-API-Key (ou Authorization: Bearer). Une clé donne accès aux données de votre compte: gardez-la côté serveur, jamais dans une page web.",
    baseUrl: 'Adresse de base',
    endpointsTitle: 'Points d’accès',
    endpointsCols: { method: 'Méthode', path: 'Chemin', what: 'Ce qu’il renvoie' },
    endpoints: [
      { path: '/me', what: 'Le compte qui porte la clé.' },
      { path: '/calls', what: 'Les appels, du plus récent au plus ancien. Le spam est exclu sauf avec includeSpam=true.' },
      { path: '/leads', what: 'Les appels qualifiés en leads.' },
      { path: '/bookings', what: 'Les rendez-vous, par date croissante.' },
    ],
    paginationBody:
      "Chaque liste accepte limit (1 à 200, 50 par défaut), offset et since (date ISO 8601). La réponse porte data et pagination { total, limit, offset }. Limite: 120 requêtes par minute et par clé, au-delà la réponse est 429.",
    webhooksTitle: 'Webhooks',
    webhooksBody:
      "Pour chaque événement choisi, Qwillio envoie un POST JSON à votre adresse https. Répondez par un code 2xx en moins de 10 secondes. Sinon l'envoi est retenté jusqu'à six fois sur environ 24 heures (1 min, 10 min, 1 h, 6 h, 16 h). Après des échecs répétés, le webhook est désactivé et vous êtes prévenu par courriel.",
    eventsCols: { event: 'Événement', when: 'Quand' },
    eventsWhen: {
      'call.completed': "Un appel est terminé et analysé (hors spam). Contient le résumé et la transcription.",
      'lead.created': 'Un appel terminé a été qualifié en lead.',
      'booking.created': 'Un rendez-vous a été pris, par la réceptionniste ou après l’appel.',
      'booking.rescheduled': 'Un rendez-vous a été déplacé. previous porte l’ancienne date et l’ancienne heure.',
      'booking.cancelled': 'Un rendez-vous a été annulé.',
    } satisfies Record<WebhookEventType, string>,
    envelopeTitle: 'Format d’un événement',
    headersTitle: 'En-têtes',
    headers: [
      { name: 'Qwillio-Signature', what: 't=<horodatage>,v1=<signature HMAC-SHA256>' },
      { name: 'Qwillio-Event', what: 'Le type d’événement, par exemple booking.created.' },
      { name: 'Qwillio-Delivery', what: 'L’identifiant de cet envoi (différent à chaque renvoi).' },
    ],
    verifyTitle: 'Vérifier la signature',
    verifyBody:
      "Calculez un HMAC-SHA256 de « horodatage.corps brut » avec le secret du webhook (whsec_...), et comparez-le à v1 en temps constant. Utilisez le corps BRUT, avant tout analyse JSON: un corps reformaté ne donne plus la même signature. Refusez un horodatage de plus de 5 minutes, pour qu'une requête interceptée ne puisse pas être rejouée.",
    idempotencyTitle: 'Doublons et ordre',
    idempotencyBody:
      "Un même événement peut arriver deux fois (renvoi, nouvel essai) et pas forcément dans l'ordre. Dédoublonnez sur le champ id de l'événement, qui reste le même à chaque essai et à chaque renvoi.",
  },
};

export type WebhooksCopy = typeof fr;

export const WEBHOOKS_COPY: Record<string, WebhooksCopy> = { fr };

export function webhooksCopy(lang?: string): WebhooksCopy {
  return (lang && WEBHOOKS_COPY[lang]) || WEBHOOKS_COPY.fr;
}
