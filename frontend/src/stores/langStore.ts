import { create } from 'zustand';
import type { Lang, TranslationKey } from '../i18n';
import { t as translate } from '../i18n';
import { htmlLangOf, isPrefixedLocale } from '../lib/locale';

interface LangState {
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** Follows the URL prefix without storing it as the visitor's choice. */
  adoptLang: (lang: Lang) => void;
  t: (key: TranslationKey) => string;
}

/**
 * Les fuseaux où l'on est servi en français.
 *
 * C'est notre géolocalisation, et le mot mérite d'être précisé: pas le GPS.
 * Demander la position réelle ouvre une invite du navigateur, qu'un visiteur
 * refuse à juste titre quand il vient seulement lire une page — et il faudrait
 * l'avoir obtenue AVANT le premier rendu, ce qui est impossible. Le fuseau
 * horaire, lui, est déjà là, connu instantanément, sans permission ni requête.
 *
 * Il est aussi plus juste que ce qu'on utilisait. `navigator.language` décrit
 * la langue du TÉLÉPHONE, pas le pays: un Bruxellois dont l'iPhone est en
 * anglais — cas courant — recevait un site anglais alors qu'il est exactement
 * le client visé. Le fuseau dit où il se trouve, ce qui est la question posée.
 */
const FRENCH_ZONES = new Set([
  'Europe/Brussels', 'Europe/Paris', 'Europe/Luxembourg', 'Europe/Monaco',
  'Europe/Zurich', 'Europe/Vaduz',
  // Le Québec: francophone, et le produit y est vendable tel quel.
  'America/Montreal', 'America/Toronto',
]);

function detectLang(): Lang {
  // Une adresse /fr/... ou /nl/... dit la langue de la page, et elle prime:
  // un lien partagé doit ouvrir la page dans la langue où il a été copié.
  try {
    const seg = window.location.pathname.split('/')[1];
    if (isPrefixedLocale(seg)) return seg;
  } catch { /* hors navigateur */ }

  // Un choix explicite l'emporte toujours: le sélecteur de la barre du site
  // écrit ici, et rien de ce qui est deviné ne doit le contredire ensuite.
  try {
    const saved = localStorage.getItem('qwillio-lang');
    if (saved === 'fr' || saved === 'en' || saved === 'nl') return saved;
  } catch { /* navigateur restreint: on devine, c'est tout */ }

  // Le fuseau ne sépare pas Gand de Liège (tous deux Europe/Brussels): seule la
  // langue de l'appareil dit le néerlandais. Un appareil en néerlandais est un
  // signal assez fort pour passer avant le fuseau.
  try {
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
    if (langs.some((l) => l?.toLowerCase().startsWith('nl'))) return 'nl';
  } catch { /* navigator restreint */ }

  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone && FRENCH_ZONES.has(zone)) return 'fr';
    /* Tout le reste de l'Europe francophone ou limitrophe qu'on n'a pas
       listée: on ne devine pas au-delà, sinon on servirait du français à
       Berlin. */
    if (zone && zone.startsWith('Africa/') && /Abidjan|Dakar|Bamako|Ouagadougou|Niamey|Lome|Cotonou|Libreville|Brazzaville|Kinshasa|Tunis|Algiers|Casablanca/.test(zone)) {
      return 'fr';
    }
  } catch { /* Intl absent: on retombe sur la langue du navigateur */ }

  // Dernier recours, et seulement là: la langue de l'appareil.
  return navigator.language?.startsWith('en') ? 'en' : 'fr';
}

function syncHtmlLang(lang: Lang) {
  try { document.documentElement.lang = htmlLangOf(lang); } catch { /* hors navigateur */ }
}

const initialLang = detectLang();
syncHtmlLang(initialLang);

export const useLang = create<LangState>((set, get) => ({
  lang: initialLang,
  setLang: (lang: Lang) => {
    try { localStorage.setItem('qwillio-lang', lang); } catch { /* navigateur restreint */ }
    syncHtmlLang(lang);
    set({ lang });
  },
  adoptLang: (lang: Lang) => {
    if (get().lang === lang) return;
    syncHtmlLang(lang);
    set({ lang });
  },
  t: (key: TranslationKey) => translate(key, get().lang),
}));
