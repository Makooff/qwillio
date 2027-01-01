import { prisma } from '../config/database';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { detectTimezone } from '../config/scheduling';
import { safeFetchText } from '../utils/safe-fetch';
import { refreshHeat } from './prospecting/heat.service';
import { angles as siteAngles, mergeSignals, readSignals, type SiteSignals } from './prospecting/signals';

/**
 * L'entrée d'un nouveau contact par l'agent : le fondateur colle un mail
 * (« bonjour, je suis kiné à Wavre… »), l'agent crée la fiche puis fait les
 * recherches qu'il aurait faites à la main (le site, la fiche Google).
 *
 * Trois règles :
 * 1. Pas de doublon. Une fiche qui a déjà ce mail, ce numéro, ce site ou ce
 *    nom est COMPLÉTÉE, jamais recopiée : deux fiches pour un même commerce,
 *    c'est deux relances pour une même personne.
 * 2. Une recherche ne remplace jamais ce qu'un humain a saisi. Elle remplit les
 *    champs VIDES et range le reste dans `enrichedData.research`.
 * 3. Ce qu'un site dit est une DONNÉE, rendue au modèle dans un résultat
 *    d'outil. Elle ne peut rien déclencher : un envoi reste une demande du
 *    fondateur, vérifiée par `outreachService`.
 */

export interface IntakeContext {
  activity: { tool: string; label: string; ok: boolean; prospectId?: string }[];
}

const fn = (name: string, description: string, properties: Record<string, any> = {}, required: string[] = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
});

export const INTAKE_TOOLS = [
  fn('create_prospect',
    'Ajoute un nouveau contact à la base (ex. un mail reçu d’un commerçant). Vérifie les doublons : si la fiche existe, elle est complétée (champs vides seulement) au lieu d’être recopiée.',
    {
      businessName: { type: 'string', description: 'Le nom du commerce. À défaut, « Prénom Nom (métier) ».' },
      contactName: { type: 'string' },
      email: { type: 'string' },
      phone: { type: 'string' },
      website: { type: 'string' },
      city: { type: 'string' },
      country: { type: 'string', enum: ['BE', 'FR', 'LU', 'CH'], description: 'Par défaut BE.' },
      niche: { type: 'string', description: 'Le métier, en un ou deux mots (ex. « kiné », « garage »).' },
      note: { type: 'string', description: 'Ce qu’il demande ou ce qu’on sait de lui, en une ou deux phrases.' },
      source: { type: 'string', description: 'D’où vient le contact (ex. « mail entrant », « salon », « recommandation »).' },
      interestLevel: { type: 'number', description: '0 à 10. Quelqu’un qui nous écrit de lui-même : 7 ou plus.' },
    },
    ['businessName']),
  fn('research_prospect',
    'Fait les recherches sur un prospect : lit son site (ou le domaine de son mail pro) et sa fiche Google, remplit les champs vides et rend ce qu’on a trouvé (activité, contacts, réservation en ligne, avis, horaires, angles d’approche).',
    { prospectId: { type: 'string' } },
    ['prospectId']),
];

export const INTAKE_TOOL_NAMES = new Set(INTAKE_TOOLS.map(t => t.function.name));

// ── Utilitaires ──────────────────────────────────────────────────────────────

function str(value: unknown, max = 200): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Les boîtes grand public : leur domaine ne dit rien du commerce. */
const FREEMAIL = new Set([
  'gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.fr', 'hotmail.be', 'outlook.com', 'outlook.fr', 'outlook.be',
  'live.com', 'live.be', 'live.fr', 'msn.com', 'yahoo.com', 'yahoo.fr', 'yahoo.be', 'icloud.com', 'me.com', 'mac.com',
  'skynet.be', 'telenet.be', 'proximus.be', 'voo.be', 'scarlet.be', 'orange.fr', 'free.fr', 'sfr.fr', 'laposte.net',
  'wanadoo.fr', 'gmx.com', 'gmx.fr', 'gmx.net', 'protonmail.com', 'proton.me', 'aol.com', 'bluewin.ch', 'pt.lu',
]);

/** Le site d'un commerce, lisible ou null : « dupont.be » devient https://dupont.be. */
export function normaliseWebsite(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (!/\./.test(url.hostname)) return null;
    return `${url.protocol}//${url.hostname}${url.pathname === '/' ? '' : url.pathname}`;
  } catch {
    return null;
  }
}

/** Le site qu'un mail pro laisse deviner, ou null pour une boîte grand public. */
export function websiteFromEmail(email: string | null | undefined): string | null {
  const domain = (email || '').split('@')[1]?.toLowerCase().trim();
  if (!domain || FREEMAIL.has(domain)) return null;
  return `https://${domain}`;
}

function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return null; }
}

/** Les chiffres d'un numéro, sans indicatif ni zéro de tête, pour comparer. */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length >= 8 ? digits.slice(-8) : null;
}

function datedLine(text: string, now = new Date()): string {
  return `[${now.toISOString().slice(0, 10)}] ${text}`;
}

// ── Création ─────────────────────────────────────────────────────────────────

type FoundProspect = {
  id: string; businessName: string; contactName: string | null; email: string | null; phone: string | null;
  website: string | null; city: string | null; niche: string | null; notes: string | null; interestLevel: number | null;
};

const PROSPECT_FIELDS = {
  id: true, businessName: true, contactName: true, email: true, phone: true,
  website: true, city: true, niche: true, notes: true, interestLevel: true,
} as const;

/** La fiche qui désigne déjà ce contact, s'il y en a une. */
export async function findDuplicate(input: { businessName?: string; email?: string | null; phone?: string | null; website?: string | null }): Promise<FoundProspect | null> {
  const or: any[] = [];
  if (input.email) or.push({ email: { equals: input.email, mode: 'insensitive' } });
  const host = hostOf(input.website);
  if (host) or.push({ website: { contains: host, mode: 'insensitive' } });
  if (input.businessName) or.push({ businessName: { equals: input.businessName, mode: 'insensitive' } });
  const key = phoneKey(input.phone);
  if (key) or.push({ phone: { contains: key.slice(-6) } });
  if (!or.length) return null;
  const rows = await prisma.prospect.findMany({ where: { OR: or }, select: PROSPECT_FIELDS, take: 10 });
  // Le numéro se compare sur ses huit derniers chiffres : « +32 475 12 34 56 »
  // et « 0475123456 » sont le même. La requête ne filtre que grossièrement.
  return rows.find(r =>
    (input.email && r.email?.toLowerCase() === input.email.toLowerCase())
    || (host && hostOf(r.website) === host)
    || (input.businessName && r.businessName.toLowerCase() === input.businessName.toLowerCase())
    || (key && phoneKey(r.phone) === key),
  ) ?? null;
}

/** Crée la fiche, ou complète celle qui existe déjà. Partagé par l'agent et le formulaire « Ajouter ». */
export async function createProspect(a: any, ctx: IntakeContext) {
  const businessName = str(a.businessName, 300);
  if (!businessName) return { ok: false, error: 'Il me faut au moins un nom (commerce ou personne).' };
  const email = str(a.email, 255).toLowerCase() || null;
  if (email && !EMAIL_RE.test(email)) return { ok: false, error: 'E-mail illisible.' };
  const phone = str(a.phone, 50) || null;
  const website = normaliseWebsite(str(a.website, 400)) ?? websiteFromEmail(email);
  const contactName = str(a.contactName, 200) || null;
  const city = str(a.city, 100) || null;
  const niche = str(a.niche, 100).toLowerCase() || null;
  const country = ['BE', 'FR', 'LU', 'CH'].includes(a.country) ? a.country : 'BE';
  const source = str(a.source, 80) || 'ajouté par l’agent';
  const note = str(a.note, 1000);
  const interest = a.interestLevel == null ? null : Math.min(10, Math.max(0, Math.round(Number(a.interestLevel)) || 0));
  const noteLine = datedLine(`Source : ${source}.${note ? ` ${note}` : ''}`);

  const existing = await findDuplicate({ businessName, email, phone, website });
  if (existing) {
    // Compléter, jamais écraser : ce qu'un humain a saisi garde la main.
    const fill: Record<string, unknown> = {};
    const candidates = { contactName, email, phone, website, city, niche } as const;
    for (const [k, v] of Object.entries(candidates)) if (v && !(existing as any)[k]) fill[k] = v;
    if (interest != null && existing.interestLevel == null) fill.interestLevel = interest;
    fill.notes = [existing.notes?.trim(), noteLine].filter(Boolean).join('\n');
    await prisma.prospect.update({ where: { id: existing.id }, data: fill });
    ctx.activity.push({ tool: 'create_prospect', label: `${existing.businessName} existait déjà, fiche complétée`, ok: true, prospectId: existing.id });
    return {
      ok: true,
      dejaExistant: true,
      prospectId: existing.id,
      commerce: existing.businessName,
      champsCompletes: Object.keys(fill).filter(k => k !== 'notes'),
    };
  }

  const created = await prisma.prospect.create({
    data: {
      businessName,
      businessType: niche || 'autre',
      niche,
      contactName,
      email,
      phone,
      website,
      city,
      country,
      timezone: detectTimezone(city, country),
      status: 'new',
      interestLevel: interest,
      notes: noteLine,
      lastContactDate: new Date(),
    },
    select: { id: true, businessName: true },
  });
  ctx.activity.push({ tool: 'create_prospect', label: `Fiche ${created.businessName} créée`, ok: true, prospectId: created.id });
  return { ok: true, dejaExistant: false, prospectId: created.id, commerce: created.businessName, site: website };
}

// ── Recherche ────────────────────────────────────────────────────────────────

const BOOKING_SIGNALS: Record<string, string> = {
  calendly: 'Calendly', doctolib: 'Doctolib', booksy: 'Booksy', planity: 'Planity', treatwell: 'Treatwell',
  salonized: 'Salonized', acuity: 'Acuity', mindbody: 'Mindbody', simplybook: 'SimplyBook', resengo: 'Resengo',
  zenchef: 'Zenchef', thefork: 'TheFork', 'cal.com': 'Cal.com', rendezvous: 'prise de RDV en ligne', 'prendre-rdv': 'prise de RDV en ligne',
};
const CHAT_SIGNALS: Record<string, string> = {
  'tawk.to': 'Tawk.to', intercom: 'Intercom', crisp: 'Crisp', livechat: 'LiveChat', drift: 'Drift', freshchat: 'Freshchat', 'wa.me/': 'WhatsApp',
};
const AI_VOICE_SIGNALS = ['vapi', 'bland.ai', 'air.ai', 'synthflow', 'retell', 'qwillio'];

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, '\'')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function metaContent(html: string, key: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]*>`, 'i');
  const tag = html.match(re)?.[0];
  const content = tag?.match(/content=["']([^"']*)["']/i)?.[1];
  return content ? decodeEntities(content).trim().slice(0, 300) : null;
}

export interface SiteFindings {
  url: string;
  titre: string | null;
  description: string | null;
  extrait: string;
  emails: string[];
  telephones: string[];
  reseaux: string[];
  reservationEnLigne: string[];
  chat: string[];
  dejaUneIaVocale: boolean;
  pageContact: string | null;
  /** Les autres pages qui valent une lecture : mentions légales, à propos, emploi. */
  autresPages: string[];
  signaux: SiteSignals;
}

/** Ce qu'une page d'accueil dit du commerce, sans rien exécuter. */
export function readSite(html: string, url: string): SiteFindings {
  const lower = html.toLowerCase();
  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  const text = decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/\s+/g, ' ').trim();

  const emails = new Set<string>();
  for (const m of html.matchAll(/mailto:([^"'?\s>]+)/gi)) emails.add(decodeURIComponent(m[1]).toLowerCase());
  for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    const e = m[0].toLowerCase();
    if (!/\.(png|jpe?g|webp|gif|svg)$/.test(e) && !e.includes('sentry') && !e.includes('example')) emails.add(e);
  }
  const phones = new Set<string>();
  for (const m of html.matchAll(/tel:([+\d\s().-]{8,24})/gi)) phones.add(m[1].replace(/\s+/g, ' ').trim());

  const socials = new Set<string>();
  for (const m of html.matchAll(/https?:\/\/(?:www\.)?(facebook|instagram|linkedin|tiktok)\.com\/[^"'\s<>)]+/gi)) {
    const link = m[0].replace(/[\\/]+$/, '');
    if (!/sharer|share\?|\/plugins\/|\/tr\?|intent/i.test(link)) socials.add(link);
  }

  const host = hostOf(url);
  const firstLink = (match: RegExp): string | null => {
    for (const m of html.matchAll(/href=["']([^"'#]+)["']/gi)) {
      if (!match.test(m[1]) || /\.(pdf|jpe?g|png|webp|svg|css|js)(\?|$)/i.test(m[1])) continue;
      try {
        const abs = new URL(m[1], url);
        if (hostOf(abs.toString()) === host && /^https?:$/.test(abs.protocol)) return abs.toString();
      } catch { /* lien illisible */ }
    }
    return null;
  };
  const contactPage = firstLink(/contact/i);
  /* La forme juridique et le numéro d'entreprise vivent presque toujours dans
     les mentions légales, jamais sur l'accueil. */
  const others = [firstLink(/mentions|legal|privacy|confidentialit|conditions|voorwaarden/i), firstLink(/a-propos|apropos|qui-sommes|about|over-ons|entreprise/i)]
    .filter((v): v is string => Boolean(v) && v !== contactPage && v !== url);

  return {
    url,
    titre: title ? decodeEntities(title).trim().slice(0, 200) : null,
    description: metaContent(html, 'description') ?? metaContent(html, 'og:description'),
    extrait: text.slice(0, 1500),
    emails: [...emails].slice(0, 5),
    telephones: [...phones].slice(0, 5),
    reseaux: [...socials].slice(0, 5),
    reservationEnLigne: [...new Set(Object.entries(BOOKING_SIGNALS).filter(([k]) => lower.includes(k)).map(([, v]) => v))],
    chat: [...new Set(Object.entries(CHAT_SIGNALS).filter(([k]) => lower.includes(k)).map(([, v]) => v))],
    dejaUneIaVocale: AI_VOICE_SIGNALS.some(s => lower.includes(s) && s !== 'qwillio'),
    pageContact: contactPage,
    autresPages: [...new Set(others)],
    signaux: readSignals(html, text, [...phones]),
  };
}

export interface PlaceFindings {
  nom: string;
  adresse: string | null;
  telephone: string | null;
  site: string | null;
  note: number | null;
  avis: number | null;
  horaires: string[];
  ouvert: string | null;
  lienMaps: string | null;
  placeId: string;
  types: string[];
  correspond: boolean;
}

function tokens(s: string): Set<string> {
  return new Set(
    s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2),
  );
}

/** Le résultat Google désigne-t-il bien ce commerce ? Un mot en commun suffit, aucun ne suffit pas. */
export function sameBusiness(a: string, b: string): boolean {
  const ta = tokens(a);
  for (const w of tokens(b)) if (ta.has(w)) return true;
  return false;
}

export interface ResearchDeps {
  fetchPage: (url: string) => Promise<{ url: string; status: number; body: string }>;
  fetchJson: (url: string) => Promise<any>;
  placesKey: string;
}

export const defaultResearchDeps: ResearchDeps = {
  fetchPage: url => safeFetchText(url, { timeoutMs: 8_000, maxBytes: 1_000_000 }),
  fetchJson: async url => (await fetch(url, { signal: AbortSignal.timeout(8_000) })).json(),
  get placesKey() { return env.GOOGLE_PLACES_API_KEY; },
};

const PLACE_FIELDS = 'place_id,name,formatted_address,international_phone_number,website,rating,user_ratings_total,opening_hours,types,url,business_status';

/** La fiche complète d'un lieu Google, ou null si Google ne la rend pas. */
export async function placeDetails(placeId: string, name: string, deps: ResearchDeps, fallback?: any): Promise<PlaceFindings | null> {
  if (!deps.placesKey || !placeId) return null;
  const key = encodeURIComponent(deps.placesKey);
  const details = await deps.fetchJson(
    `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(placeId)}&fields=${PLACE_FIELDS}&language=fr&key=${key}`,
  );
  const r = details?.result ?? fallback;
  if (!r?.name) return null;
  return {
    nom: r.name,
    adresse: r.formatted_address ?? null,
    telephone: r.international_phone_number ?? null,
    site: r.website ?? null,
    note: typeof r.rating === 'number' ? r.rating : null,
    avis: typeof r.user_ratings_total === 'number' ? r.user_ratings_total : null,
    horaires: Array.isArray(r.opening_hours?.weekday_text) ? r.opening_hours.weekday_text.slice(0, 7) : [],
    ouvert: r.business_status ?? null,
    lienMaps: r.url ?? null,
    placeId: r.place_id ?? placeId,
    types: Array.isArray(r.types) ? r.types.slice(0, 6) : [],
    correspond: sameBusiness(name, r.name || ''),
  };
}

async function searchPlace(query: string, name: string, deps: ResearchDeps): Promise<PlaceFindings | null> {
  if (!deps.placesKey) return null;
  const key = encodeURIComponent(deps.placesKey);
  const search = await deps.fetchJson(
    `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(query)}&language=fr&key=${key}`,
  );
  const first = search?.results?.[0];
  if (!first?.place_id) return null;
  return placeDetails(first.place_id, name, deps, first);
}

// ── Recherche Google par NOM ─────────────────────────────────────────────────
// La page Prospection ne cherche que dans les fiches déjà en base, et la
// recherche Google Maps en lot part d'un métier et d'une commune : un commerce
// connu par son nom (« RENOBIM ») n'était trouvable par aucun des deux.

export interface PlaceCandidate {
  placeId: string;
  nom: string;
  adresse: string | null;
  note: number | null;
  avis: number | null;
  ferme: boolean;
}

export const LOOKUP_MAX = 6;

/** Ce que Google Maps trouve pour ce nom, sans rien écrire. */
export async function lookupPlaces(query: string, deps: ResearchDeps = defaultResearchDeps): Promise<{ ok: true; candidats: PlaceCandidate[] } | { ok: false; error: string }> {
  const q = query.trim().slice(0, 200);
  if (q.length < 2) return { ok: false, error: 'Tapez au moins deux caractères.' };
  if (!deps.placesKey) return { ok: false, error: 'Recherche Google indisponible (GOOGLE_PLACES_API_KEY absente).' };
  const key = encodeURIComponent(deps.placesKey);
  const data = await deps.fetchJson(
    `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(q)}&language=fr&region=be&key=${key}`,
  );
  if (data?.status && data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
    return { ok: false, error: `Google a refusé la recherche (${data.status}${data.error_message ? ` : ${data.error_message}` : ''}).` };
  }
  const results: any[] = Array.isArray(data?.results) ? data.results : [];
  return {
    ok: true,
    candidats: results.filter(r => r?.place_id && r?.name).slice(0, LOOKUP_MAX).map(r => ({
      placeId: r.place_id,
      nom: r.name,
      adresse: r.formatted_address ?? null,
      note: typeof r.rating === 'number' ? r.rating : null,
      avis: typeof r.user_ratings_total === 'number' ? r.user_ratings_total : null,
      ferme: r.business_status === 'CLOSED_PERMANENTLY',
    })),
  };
}

const COUNTRY_NAMES: Record<string, string> = {
  belgique: 'BE', belgium: 'BE', belgie: 'BE', 'belgië': 'BE', france: 'FR', luxembourg: 'LU', suisse: 'CH', switzerland: 'CH',
};

/** « Rue X 1, 1000 Bruxelles, Belgique » → commune et pays. */
export function placeLocality(address: string | null): { city: string | null; country: string | null } {
  if (!address) return { city: null, country: null };
  const parts = address.split(',').map(s => s.trim()).filter(Boolean);
  const last = parts[parts.length - 1]?.toLowerCase() ?? '';
  const country = COUNTRY_NAMES[last] ?? null;
  for (let i = parts.length - 1; i >= 0; i--) {
    const m = parts[i].match(/^(?:[A-Z]-)?\d{4,5}\s+(.+)$/);
    if (m) return { city: m[1].trim().slice(0, 100), country };
  }
  return { city: null, country };
}

/** Crée (ou complète) la fiche d'un commerce choisi parmi les résultats Google. */
export async function addProspectFromPlace(placeId: string, ctx: IntakeContext, deps: ResearchDeps = defaultResearchDeps) {
  if (!placeId || typeof placeId !== 'string' || placeId.length > 300) return { ok: false as const, error: 'Fiche Google illisible.' };
  if (!deps.placesKey) return { ok: false as const, error: 'Recherche Google indisponible (GOOGLE_PLACES_API_KEY absente).' };
  const place = await placeDetails(placeId, '', deps);
  if (!place) return { ok: false as const, error: 'Google ne rend plus cette fiche.' };
  const { city, country } = placeLocality(place.adresse);
  const out: any = await createProspect({
    businessName: place.nom,
    phone: place.telephone,
    website: place.site,
    city,
    country,
    source: 'Google Maps (recherche par nom)',
  }, ctx);
  if (!out.ok) return out;

  // Champs Google : remplir ce qui est vide, jamais écraser.
  const current = await prisma.prospect.findUnique({
    where: { id: out.prospectId },
    select: { address: true, googleRating: true, googleReviewsCount: true, googlePlaceId: true },
  }).catch(() => null);
  if (current) {
    const fill: Record<string, unknown> = {};
    if (!current.address && place.adresse) fill.address = place.adresse;
    if (current.googleRating == null && place.note != null) fill.googleRating = place.note;
    if (current.googleReviewsCount == null && place.avis != null) fill.googleReviewsCount = place.avis;
    if (place.types.length) fill.googleTypes = place.types;
    if (Object.keys(fill).length) await prisma.prospect.update({ where: { id: out.prospectId }, data: fill as any }).catch(() => undefined);
    // Identifiant unique : un autre prospect peut déjà le porter.
    if (!current.googlePlaceId) {
      await prisma.prospect.update({ where: { id: out.prospectId }, data: { googlePlaceId: place.placeId } }).catch(() => undefined);
    }
  }
  return { ...out, telephone: place.telephone };
}

/** Les accroches qu'un appel ou un mail peut prendre, tirées de ce qui a été trouvé. */
function angles(site: SiteFindings | null, place: PlaceFindings | null): string[] {
  return siteAngles({
    signals: site?.signaux ?? null,
    booking: site?.reservationEnLigne ?? [],
    chat: site?.chat ?? [],
    aiVoice: site?.dejaUneIaVocale ?? false,
    hours: place?.horaires ?? [],
    reviews: place?.avis ?? null,
    hasSite: Boolean(site),
  });
}

export interface ResearchOptions {
  /**
   * `false` : ne lit que le site, gratuit. Le traitement en lot passe par là :
   * deux appels Google par fiche, sur des centaines de fiches, finiraient en
   * facture pour des données que la recherche Google Maps a déjà rendues.
   */
  places?: boolean;
}

export async function researchProspect(prospectId: string, ctx: IntakeContext, deps: ResearchDeps = defaultResearchDeps, options: ResearchOptions = {}) {
  const p = await prisma.prospect.findUnique({
    where: { id: prospectId },
    select: {
      id: true, businessName: true, email: true, phone: true, website: true, city: true, address: true,
      googlePlaceId: true, googleRating: true, googleReviewsCount: true, enrichedData: true, niche: true,
    },
  }).catch(() => null);
  if (!p) return { ok: false, error: 'Fiche introuvable.' };

  const problems: string[] = [];

  // 1. Le site : celui de la fiche, sinon celui que le mail pro laisse deviner.
  let site: SiteFindings | null = null;
  const siteUrl = p.website || websiteFromEmail(p.email);
  if (siteUrl) {
    try {
      const page = await deps.fetchPage(siteUrl);
      if (page.status >= 400) problems.push(`Le site répond ${page.status}.`);
      else {
        site = readSite(page.body, page.url);
        // La page contact porte souvent le mail et le numéro, les mentions
        // légales la forme juridique et le numéro d'entreprise. Trois pages de
        // plus au maximum : on lit un site, on ne l'aspire pas.
        const more = [site.pageContact, ...site.autresPages].filter((v): v is string => Boolean(v)).slice(0, 3);
        for (const link of more) {
          const next = await deps.fetchPage(link).catch(() => null);
          if (!next || next.status >= 400) continue;
          const extra = readSite(next.body, next.url);
          site.emails = [...new Set([...site.emails, ...extra.emails])].slice(0, 5);
          site.telephones = [...new Set([...site.telephones, ...extra.telephones])].slice(0, 5);
          site.reservationEnLigne = [...new Set([...site.reservationEnLigne, ...extra.reservationEnLigne])];
          site.chat = [...new Set([...site.chat, ...extra.chat])];
          site.signaux = mergeSignals(site.signaux, extra.signaux);
        }
      }
    } catch (err) {
      problems.push(`Site illisible (${(err as Error).message || 'erreur'}).`);
    }
  } else {
    problems.push('Pas de site connu, et le mail est une boîte grand public.');
  }

  // 2. Google : par le nom et la ville, sauf si la fiche le porte déjà.
  const previous = p.enrichedData && typeof p.enrichedData === 'object' && !Array.isArray(p.enrichedData) ? p.enrichedData as Record<string, unknown> : {};
  const known = (previous.research as { google?: PlaceFindings | null } | undefined)?.google ?? null;
  let place: PlaceFindings | null = known;
  if (options.places === false) {
    // Lecture du site seulement.
  } else if (deps.placesKey) {
    try {
      place = await searchPlace([p.businessName, p.city].filter(Boolean).join(' '), p.businessName, deps) ?? known;
      if (!place) problems.push('Aucune fiche Google trouvée.');
    } catch (err) {
      problems.push(`Recherche Google en échec (${(err as Error).message || 'erreur'}).`);
    }
  } else {
    problems.push('Recherche Google indisponible (GOOGLE_PLACES_API_KEY absente).');
  }

  // 3. Remplir les champs VIDES, rien d'autre. Google seulement s'il désigne bien ce commerce.
  const fill: Record<string, unknown> = {};
  const trusted = place?.correspond ? place : null;
  if (!p.website && (site?.url || trusted?.site)) fill.website = site ? siteUrl : trusted!.site;
  if (!p.email && site?.emails[0]) fill.email = site.emails[0];
  if (!p.phone && (trusted?.telephone || site?.telephones[0])) fill.phone = trusted?.telephone || site!.telephones[0];
  if (!p.address && trusted?.adresse) fill.address = trusted.adresse;
  if (trusted) {
    if (p.googleRating == null && trusted.note != null) fill.googleRating = trusted.note;
    if (p.googleReviewsCount == null && trusted.avis != null) fill.googleReviewsCount = trusted.avis;
    if (trusted.types.length) fill.googleTypes = trusted.types;
  }
  const research = {
    at: new Date().toISOString(),
    site: site ? { ...site, extrait: site.extrait.slice(0, 600) } : null,
    google: place,
    angles: angles(site, place),
  };
  fill.enrichedData = { ...previous, research };
  fill.enrichedAt = new Date();

  try {
    await prisma.prospect.update({ where: { id: p.id }, data: fill as any });
  } catch (err) {
    logger.warn(`[Copilot] research_prospect: écriture refusée pour ${p.id}: ${(err as Error).message}`);
    return { ok: false, error: 'La fiche n’a pas pu être mise à jour.' };
  }
  // La fiche Google à part : l'identifiant est unique, un autre prospect peut déjà le porter.
  if (trusted && !p.googlePlaceId) {
    await prisma.prospect.update({ where: { id: p.id }, data: { googlePlaceId: trusted.placeId } }).catch(() => undefined);
  }

  await refreshHeat(p.id);

  const completed = Object.keys(fill).filter(k => !['enrichedData', 'enrichedAt', 'googleTypes'].includes(k));
  ctx.activity.push({
    tool: 'research_prospect',
    label: `Recherches faites sur ${p.businessName}${completed.length ? ` (${completed.length} champ${completed.length > 1 ? 's' : ''} complété${completed.length > 1 ? 's' : ''})` : ''}`,
    ok: true,
    prospectId: p.id,
  });

  return {
    ok: true,
    commerce: p.businessName,
    champsCompletes: completed,
    site,
    google: place,
    googleRetenu: Boolean(trusted),
    angles: research.angles,
    aSavoir: problems,
  };
}

export async function runIntakeTool(name: string, args: any, ctx: IntakeContext): Promise<unknown> {
  const a = args && typeof args === 'object' ? args : {};
  if (name === 'create_prospect') return createProspect(a, ctx);
  if (name === 'research_prospect') return researchProspect(str(a.prospectId, 64), ctx);
  return undefined;
}
