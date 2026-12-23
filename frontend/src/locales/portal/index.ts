/**
 * Les textes du portail client, en fr, nl et en.
 *
 * Ce n'est pas un second système de langue: la langue est celle de
 * `useLang` (le même magasin que le site, le même sélecteur, la même clé de
 * stockage) et chaque entrée a la forme de `i18n.ts`, `{ fr, en }`, plus `nl`.
 * Les textes vivent ici, découpés par écran, pour deux raisons: le portail en
 * compte plusieurs centaines, et le site public est traduit en parallèle dans
 * `i18n.ts`, qu'il vaut mieux ne pas faire grossir des deux côtés à la fois.
 *
 * `nl` est OBLIGATOIRE dans le type: une entrée sans néerlandais ne compile
 * pas, et un test vérifie en plus qu'aucune n'est vide.
 *
 * Néerlandais: le « u » de politesse, le vocabulaire de Flandre (afspraak,
 * formule, oproep, gsm), sans tournure de brochure.
 */
import { useMemo } from 'react';
import { useLang } from '../../stores/langStore';
import { nav } from './nav';
import { account } from './account';
import { security } from './security';
import { team } from './team';
import { invitation } from './invitation';
import { common } from './common';
import { misc } from './misc';
import { crm } from './crm';
import { accountSettings } from './accountSettings';
import { setupGuide } from './setupGuide';
import { support } from './support';
import { integrations } from './integrations';
import { receptionist } from './receptionist';
import { billing } from './billing';
import { bookings } from './bookings';
import { leads } from './leads';
import { widgets } from './widgets';
import { calls } from './calls';
import { overview } from './overview';
import { smsAutomation } from './smsAutomation';
import { sites } from './sites';
import { notify } from './notify';
import { chat } from './chat';
import { knowledgeImport } from './knowledgeImport';
import { bookingBackends } from './bookingBackends';

export type PortalLang = 'fr' | 'nl' | 'en';
export type PortalEntry = { fr: string; nl: string; en: string };
export type PortalDict = Record<string, PortalEntry>;

export const PORTAL_LOCALE: Record<PortalLang, string> = { fr: 'fr-BE', nl: 'nl-BE', en: 'en-GB' };

export const portalStrings = {
  ...common,
  ...nav,
  ...account,
  ...security,
  ...team,
  ...notify,
  ...invitation,
  ...overview,
  ...calls,
  ...widgets,
  ...leads,
  ...bookings,
  ...billing,
  ...receptionist,
  ...integrations,
  ...support,
  ...setupGuide,
  ...accountSettings,
  ...crm,
  ...misc,
  ...smsAutomation,
  ...sites,
  ...chat,
  ...knowledgeImport,
  ...bookingBackends,
} satisfies PortalDict;

export type PortalKey = keyof typeof portalStrings;
export type PortalVars = Record<string, string | number>;

export function portalLang(raw: unknown): PortalLang {
  return raw === 'nl' || raw === 'en' ? raw : raw === 'fr' ? 'fr' : 'fr';
}

/** `{name}` est remplacé par `vars.name`; une variable absente reste visible. */
export function pt(key: PortalKey, lang: PortalLang, vars?: PortalVars): string {
  const entry: PortalEntry = portalStrings[key];
  const text = entry[lang] || entry.fr;
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

export interface PortalI18n {
  lang: PortalLang;
  locale: string;
  t: (key: PortalKey, vars?: PortalVars) => string;
  /** Une valeur par langue, pour ce qui n'est pas un libellé (tableaux, listes). */
  pick: <T>(v: Record<PortalLang, T>) => T;
  date: (d: Date | string | number, opts?: Intl.DateTimeFormatOptions) => string;
  time: (d: Date | string | number) => string;
  number: (n: number, opts?: Intl.NumberFormatOptions) => string;
  eur: (n: number, fractionDigits?: number) => string;
}

export function portalI18n(lang: PortalLang): PortalI18n {
  const locale = PORTAL_LOCALE[lang];
  const toDate = (d: Date | string | number) => (d instanceof Date ? d : new Date(d));
  return {
    lang,
    locale,
    t: (key, vars) => pt(key, lang, vars),
    pick: (v) => v[lang],
    date: (d, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => toDate(d).toLocaleDateString(locale, opts),
    time: (d) => toDate(d).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
    number: (n, opts) => new Intl.NumberFormat(locale, opts).format(n),
    eur: (n, fractionDigits = 2) =>
      new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }).format(n),
  };
}

export function usePortalT(): PortalI18n {
  const raw = useLang((s) => s.lang);
  const lang = portalLang(raw);
  return useMemo(() => portalI18n(lang), [lang]);
}
