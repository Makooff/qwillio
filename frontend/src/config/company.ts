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
  /**
   * Le nom sous lequel Qwillio se présente. Aucune entreprise n'est encore
   * inscrite (01/01/2027) : « Qwillio LLC » désignait une société qui n'existe
   * pas. TODO(owner): le nom inscrit à la BCE, dès l'inscription faite.
   */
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
  legalName: 'Qwillio', // TODO(owner): le nom inscrit à la BCE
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
 * La région de la base de données Neon, lue par le propriétaire dans la
 * console Neon (projet `qwillio-eu`, « AWS Europe Central 1 (Frankfurt) ») et
 * confirmée sur la `DATABASE_URL` de Render (`eu-central-1`) le 16/12/2026.
 * La même chaîne sert les trois langues, et `trust.ts` y lit `eu-` pour
 * classer le transfert : remettre `null` retire toute promesse européenne.
 */
export const DATABASE_REGION: string | null = 'Frankfurt (AWS eu-central-1)';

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

/**
 * Page de statut publique (disponibilité en direct), si elle existe.
 * TODO(owner): poser l'URL (ex. 'https://status.qwillio.com') le jour où une
 * page de statut tourne vraiment. Tant qu'elle vaut `null`, le centre de
 * confiance dit qu'il n'y en a pas et renvoie aux e-mails d'incident du SLA.
 */
export const STATUS_URL: string | null = null;

/**
 * Expiration de `public/.well-known/security.txt` (la RFC 9116 impose le champ
 * `Expires`, à moins d'un an). TODO(owner): relire le fichier et repousser
 * cette date avant qu'elle tombe; un test vérifie que les deux concordent.
 */
export const SECURITY_TXT_EXPIRES = '2027-12-01T00:00:00.000Z';

/**
 * Tribunaux compétents pour les litiges entre entreprises (conditions, art. 12).
 * TODO(owner): l'arrondissement judiciaire du siège (ex. « Bruxelles »), une
 * fois le siège belge connu. Tant qu'il vaut `null`, les conditions renvoient
 * aux tribunaux de l'arrondissement du siège de Qwillio, sans le nommer.
 */
export const COURT_DISTRICT: string | null = null;

/**
 * Les prix affichés s'entendent-ils hors TVA ? Le code ne le dit pas: la TVA
 * n'est calculée par Stripe que si `STRIPE_TAX_ENABLED` vaut vrai sur Render.
 * TODO(owner): `true` si les prix sont hors TVA (usuel en B2B), `false` s'ils
 * sont TVA comprise. Tant que `null`, les conditions renvoient à la facture.
 */
export const PRICES_EXCLUDE_VAT: boolean | null = null;
