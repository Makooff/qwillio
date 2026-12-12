/**
 * LES LANGUES QUE LA RÉCEPTIONNISTE PARLE À L'APPELANT.
 *
 * `clientLocale` reste LA langue du client (portail, e-mails, résumés, et la
 * langue principale de l'agent). Ce module ne la remplace pas : il dit, en
 * plus, quelles AUTRES langues l'agent peut prendre quand un appelant les
 * parle. À Bruxelles, un client flamand appelle un commerce francophone sur
 * la même ligne, et un agent qui ne répond qu'en français le perd.
 *
 * Deux réglages, rangés dans `vapiConfig` (fusionné, jamais remplacé) :
 *
 *   callerLanguages  sous-ensemble de fr / nl / en. Défaut : [clientLocale].
 *   autoLanguage     bascule automatique. Défaut : FAUX, donc rien ne change
 *                    tant que le client ne l'a pas allumé.
 *
 * La langue principale est TOUJOURS dans la liste, en tête : c'est celle de
 * l'accueil, et un client ne peut pas retirer la langue de son propre portail
 * de son agent sans changer la langue elle-même (Paramètres).
 */
import { clientLocale, type ClientLocale } from './client-locale';

export const CALLER_LANGUAGES: readonly ClientLocale[] = ['fr', 'nl', 'en'];

export interface CallerLanguageSettings {
  /** La langue principale, en tête de `languages`. */
  primary: ClientLocale;
  /** Langues proposées, sans doublon, la principale d'abord. */
  languages: ClientLocale[];
  /** Bascule automatique EFFECTIVE : demandée ET au moins deux langues. */
  auto: boolean;
}

function isLocale(v: unknown): v is ClientLocale {
  return typeof v === 'string' && (CALLER_LANGUAGES as readonly string[]).includes(v);
}

/** Valide la forme envoyée par le portail. `null` = invalide. */
export function parseCallerLanguages(raw: unknown): ClientLocale[] | null {
  if (!Array.isArray(raw) || raw.length > CALLER_LANGUAGES.length) return null;
  if (!raw.every(isLocale)) return null;
  return [...new Set(raw)];
}

/**
 * LA lecture des deux réglages. Une valeur illisible retombe sur le défaut
 * (la seule langue du client, pas de bascule) plutôt que de décider en
 * silence d'une langue que personne n'a choisie.
 */
export function callerLanguageSettings(client: {
  agentLanguage?: string | null;
  country?: string | null;
  vapiConfig?: unknown;
}): CallerLanguageSettings {
  const primary = clientLocale(client);
  const cfg = (client.vapiConfig && typeof client.vapiConfig === 'object'
    ? client.vapiConfig : {}) as Record<string, unknown>;
  const chosen = parseCallerLanguages(cfg.callerLanguages) ?? [];
  const languages = [primary, ...chosen.filter((l) => l !== primary)];
  return { primary, languages, auto: cfg.autoLanguage === true && languages.length >= 2 };
}

/** Le nom de la variable d'environnement du worker qui porte la voix de cette langue. */
export function workerVoiceKey(lang: ClientLocale): string {
  return `VC_TTS_VOICE_${lang.toUpperCase()}`;
}

/**
 * La phrase d'ouverture COURTE par langue, utilisée par le worker pour
 * l'accueil bilingue (« Bonjour, … / Goedendag, … »). Un client peut la
 * remplacer par langue (`vapiConfig.languageOpeners.nl`) ; sinon elle est
 * composée ici, une seule fois, pour que le worker ne réécrive pas les mêmes
 * phrases en Python.
 */
export function languageOpener(lang: ClientLocale, business: string, custom?: unknown): string {
  const own = custom && typeof custom === 'object' ? (custom as Record<string, unknown>)[lang] : undefined;
  if (typeof own === 'string' && own.trim()) return own.trim().slice(0, 200);
  const name = (business || '').trim();
  if (lang === 'nl') return name ? `Goedendag, ${name}.` : 'Goedendag.';
  if (lang === 'en') return name ? `Hello, ${name}.` : 'Hello.';
  return name ? `Bonjour, ${name}.` : 'Bonjour.';
}

/** Une langue reçue du worker en fin d'appel, ou `null` si ce n'en est pas une. */
export function asCallerLanguage(raw: unknown): ClientLocale | null {
  const m = /^(fr|nl|en)(?:-[a-z]{2})?$/.exec(String(raw ?? '').trim().toLowerCase());
  return m ? (m[1] as ClientLocale) : null;
}

/** Le bloc `callerLanguages` du profil au décroché. Vit ici pour que la règle reste testable sans le routeur. */
export function callerLanguagesPayload(
  profil: {
    language: ClientLocale; businessName: string; callerLanguages?: ClientLocale[];
    autoLanguage?: boolean; languageOpeners?: Record<string, string> | null;
  },
  greetingLigne: string | null,
) {
  const liste = profil.callerLanguages?.length ? profil.callerLanguages : [profil.language];
  return {
    auto: profil.autoLanguage === true && liste.length >= 2,
    primary: profil.language,
    languages: liste.map((code) => ({
      code,
      /* L'accueil propre à la ligne est écrit dans la langue PRINCIPALE : il
         ne vaut que pour elle. Les autres langues partent de l'ouverture. */
      greeting: code === profil.language ? greetingLigne : null,
      opener: languageOpener(code, profil.businessName, profil.languageOpeners),
      voiceKey: workerVoiceKey(code),
      promptLanguage: code,
    })),
  };
}
