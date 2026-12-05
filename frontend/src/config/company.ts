/**
 * L'identité légale de l'éditeur du site, en UN seul endroit.
 *
 * Mentions légales, politique de confidentialité, conditions, page sécurité et
 * DPA lisent ces valeurs. Tant qu'une valeur vaut `null`, les pages l'écrivent
 * honnêtement (« en cours de publication ») au lieu d'inventer un numéro: un
 * faux numéro d'entreprise sur une page légale est pire qu'un champ vide.
 *
 * Chaque `TODO(owner)` est une valeur que seul le propriétaire connaît.
 */

export interface CompanyIdentity {
  /** Dénomination sociale. TODO(owner): confirmer. Le site écrivait « Qwillio LLC ». */
  legalName: string;
  /** Forme juridique (SRL, SA, LLC, personne physique…). TODO(owner). */
  legalForm: string | null;
  /** Numéro d'entreprise BCE (Belgique), format BE0123.456.789. TODO(owner). */
  companyNumber: string | null;
  /** Numéro de TVA, s'il diffère du numéro BCE ou s'il existe. TODO(owner). */
  vatNumber: string | null;
  /** Adresse du siège, sur une ligne. TODO(owner). */
  registeredAddress: string | null;
  /** Responsable de la publication (personne physique). TODO(owner). */
  publicationDirector: string | null;
  /** Adresse de contact générale. Déjà publiée partout sur le site. */
  contactEmail: string;
  /** Adresse pour les demandes RGPD et DPA. TODO(owner): adresse dédiée si elle existe. */
  privacyEmail: string;
  /** Adresse de divulgation responsable des failles. TODO(owner): adresse dédiée si elle existe. */
  securityEmail: string;
}

export const COMPANY: CompanyIdentity = {
  legalName: 'Qwillio LLC', // TODO(owner): confirmer la dénomination exacte
  legalForm: null, // TODO(owner)
  companyNumber: null, // TODO(owner): numéro BCE
  vatNumber: null, // TODO(owner)
  registeredAddress: null, // TODO(owner)
  publicationDirector: null, // TODO(owner)
  contactEmail: 'hello@qwillio.com',
  privacyEmail: 'hello@qwillio.com', // TODO(owner): privacy@ ou dpo@ si créée
  securityEmail: 'hello@qwillio.com', // TODO(owner): security@ si créée
};

/**
 * La région de la base de données Neon. Le dépôt ne permet PAS de la lire
 * (`docs/MIGRATION-UE-RUNBOOK.md`), et un ancien runbook nommait us-east-1.
 * Tant qu'elle vaut `null`, aucune page n'annonce d'hébergement européen des
 * données. TODO(owner): poser la région réelle (ex. 'aws-eu-central-1').
 */
export const DATABASE_REGION: string | null = null;

/** Ce que l'on sait des régions d'hébergement, et d'où on le sait (CLAUDE.md). */
export const HOSTING = {
  /** API: Render, service `qwillio-eu`, Francfort (render.yaml à la racine). */
  api: 'Render, Francfort (Allemagne)',
  /** Média des appels: LiveKit, SIP « Germany 2 », worker à Francfort. */
  voice: 'LiveKit, Allemagne',
  /** Trunk SIP Twilio, région Irlande (config/twilio-trunk.ts). */
  telephony: 'Twilio, Irlande',
  /** Site web statique: Vercel (CDN mondial). */
  website: 'Vercel',
} as const;

export type Lang3 = 'fr' | 'nl' | 'en';
export type Copy = { fr: string; nl: string; en: string };

/**
 * Choisit la langue d'un texte écrit en trois langues. `lang` est aujourd'hui
 * 'fr' | 'en' (le store), le néerlandais arrive dans une vague suivante: le
 * texte NL est déjà écrit, il suffira que le store le propose.
 */
export function pick(copy: Copy, lang: string): string {
  if (lang === 'nl') return copy.nl;
  if (lang === 'en') return copy.en;
  return copy.fr;
}

/** Valeur d'identité, ou la mention honnête de son absence. */
export function orPending(value: string | null, lang: string): string {
  if (value) return value;
  return pick({
    fr: 'en cours de publication',
    nl: 'wordt binnenkort gepubliceerd',
    en: 'being published',
  }, lang);
}
