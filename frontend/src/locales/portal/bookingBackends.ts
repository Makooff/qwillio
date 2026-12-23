import type { PortalDict } from './index';

/** Calendly et Cal.com sur la page Intégrations. */
export const bookingBackends = {
  'bb.eventType': { fr: 'Type de rendez-vous réservé par l’agent', nl: 'Soort afspraak die de agent boekt', en: 'Appointment type the agent books' },
  'bb.eventTypeSaved': { fr: 'Type de rendez-vous enregistré.', nl: 'Soort afspraak opgeslagen.', en: 'Appointment type saved.' },
  'bb.calcomKeyPh': { fr: 'cal_live_...', nl: 'cal_live_...', en: 'cal_live_...' },
  'bb.calcomKeyHint': { fr: 'Créez une clé dans Cal.com : Réglages, Développeur, Clés d’API.', nl: 'Maak een sleutel aan in Cal.com: Instellingen, Ontwikkelaar, API-sleutels.', en: 'Create a key in Cal.com: Settings, Developer, API keys.' },
  'bb.calendlyConnected': { fr: 'Calendly est connecté. L’agent réserve désormais dans Calendly.', nl: 'Calendly is gekoppeld. De agent boekt voortaan in Calendly.', en: 'Calendly is connected. The agent now books in Calendly.' },
  'bb.calendlyFailed': { fr: "La connexion à Calendly n'a pas abouti.", nl: 'Het koppelen met Calendly is niet gelukt.', en: 'The Calendly connection did not go through.' },
  'bb.notConfigured': { fr: "La connexion Calendly n'est pas encore ouverte sur Qwillio.", nl: 'De Calendly-koppeling is nog niet beschikbaar op Qwillio.', en: 'The Calendly connection is not open on Qwillio yet.' },
  'bb.invalidKey': { fr: 'Cal.com a refusé cette clé.', nl: 'Cal.com heeft deze sleutel geweigerd.', en: 'Cal.com refused this key.' },
  'bb.noEventType': { fr: 'Aucun type de rendez-vous actif dans votre compte. Créez-en un, puis reconnectez.', nl: 'Geen actieve afspraaksoort in uw account. Maak er een aan en koppel opnieuw.', en: 'No active appointment type in your account. Create one, then reconnect.' },
  'bb.replaces': { fr: 'Remplace Google Agenda et Outlook pour les rendez-vous pris par l’agent.', nl: 'Vervangt Google Agenda en Outlook voor afspraken die de agent boekt.', en: 'Replaces Google Calendar and Outlook for appointments the agent books.' },
} satisfies PortalDict;
