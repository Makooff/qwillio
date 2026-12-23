/**
 * Le consentement aux traceurs non essentiels.
 *
 * Deux usages en dépendent, et seulement deux, parce que ce sont les deux que
 * le site pose réellement:
 *   - `attribution`: le code de parrainage (?ref=) gardé 90 jours sur l'appareil
 *     pour attribuer un client à son apporteur (lib/referral.ts);
 *   - `replay`: l'enregistrement masqué de la session par Sentry quand une
 *     erreur survient (lib/sentry.ts).
 *
 * Le rapport d'erreur SANS rejeu reste actif sans consentement: c'est un
 * intérêt légitime (savoir que la page casse), il ne suit pas le visiteur.
 * Thème, langue et jeton de connexion sont essentiels et ne passent pas ici.
 *
 * Le choix vit dans localStorage, pas dans un cookie: il n'a rien à faire sur
 * chaque requête envoyée au serveur.
 */

export type ConsentCategory = 'attribution' | 'replay';

export interface ConsentState {
  attribution: boolean;
  replay: boolean;
  /** Horodatage du choix, pour pouvoir le redemander après 13 mois. */
  at: number;
  v: 1;
}

const KEY = 'qwillio-consent';
/** La CNIL et l'APD recommandent de redemander au plus tard après 13 mois. */
const MAX_AGE_DAYS = 395;
const CHANGE_EVENT = 'qwillio:consent-change';
const OPEN_EVENT = 'qwillio:consent-open';

export function readConsent(): ConsentState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ConsentState>;
    if (parsed?.v !== 1 || typeof parsed.at !== 'number') return null;
    if ((Date.now() - parsed.at) / 86_400_000 > MAX_AGE_DAYS) return null;
    return {
      attribution: parsed.attribution === true,
      replay: parsed.replay === true,
      at: parsed.at,
      v: 1,
    };
  } catch {
    return null;
  }
}

/** Vrai seulement si le visiteur a explicitement accepté cette catégorie. */
export function hasConsent(category: ConsentCategory): boolean {
  return readConsent()?.[category] === true;
}

export function saveConsent(choice: { attribution: boolean; replay: boolean }): ConsentState {
  const state: ConsentState = { ...choice, at: Date.now(), v: 1 };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* stockage indisponible: le choix vaut pour la page en cours */
  }
  try {
    window.dispatchEvent(new CustomEvent<ConsentState>(CHANGE_EVENT, { detail: state }));
  } catch {
    /* environnement sans window */
  }
  return state;
}

export function onConsentChange(listener: (state: ConsentState) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<ConsentState>).detail);
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}

/** Rouvre le bandeau (lien « Préférences cookies » du pied de page). */
export function openConsentPreferences(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function onConsentOpen(listener: () => void): () => void {
  window.addEventListener(OPEN_EVENT, listener);
  return () => window.removeEventListener(OPEN_EVENT, listener);
}
