/**
 * Ce qu'une page web dit d'un commerce, et qui appeler d'abord.
 *
 * Fichier PUR : du texte et des faits en entrée, des réponses en sortie. Rien
 * n'est deviné. Un signal absent vaut « pas trouvé », jamais « non », et les
 * raisons affichées à côté d'un score sont celles qui l'ont vraiment fait.
 */

export interface SiteSignals {
  /** SRL, SA, ASBL… tel qu'écrit sur le site. */
  formeJuridique: string | null;
  /** Vrai seulement quand la forme écrite est celle d'une société ou d'une asbl. */
  societe: boolean;
  /** « 0403.170.701 », clé de contrôle vérifiée. */
  numeroEntreprise: string | null;
  depannage24h: boolean;
  recrute: boolean;
  /** Les régies dont la balise est sur le site : il paie déjà pour être appelé. */
  publicite: string[];
  mobileAffiche: boolean;
  formulaire: boolean;
  depuis: number | null;
  outil: string | null;
}

export function emptySignals(): SiteSignals {
  return {
    formeJuridique: null, societe: false, numeroEntreprise: null, depannage24h: false, recrute: false,
    publicite: [], mobileAffiche: false, formulaire: false, depuis: null, outil: null,
  };
}

const LEGAL_CLEAR = /\b(SRL|SPRL|BVBA|SCRL|ASBL|VZW|SARL|SASU|EURL)\b/;
/** « SA », « SC », « BV »… ressemblent à des mots : il faut un numéro juste à côté. */
const LEGAL_SHORT = /\b(SA|NV|SC|BV|SNC|SAS)\b[^A-Za-z0-9]{0,12}(?:TVA|BTW|BCE|KBO|RPM|BE\s?[01]|[01]\d{3}[.\s]?\d{3})/;

/** Le numéro BCE, seulement si sa clé (modulo 97) est juste. */
export function belgianVat(text: string): string | null {
  for (const m of text.matchAll(/(?<![\d.+/])(?:BE[\s.-]?)?([01]\d{3})[\s.]?(\d{3})[\s.]?(\d{3})(?![\d])/g)) {
    const digits = `${m[1]}${m[2]}${m[3]}`;
    const body = Number(digits.slice(0, 8));
    if (97 - (body % 97) === Number(digits.slice(8))) return `${m[1]}.${m[2]}.${m[3]}`;
  }
  return null;
}

const BUILDERS: Array<[RegExp, string]> = [
  [/wp-content|wp-includes/, 'WordPress'], [/wixstatic|wix\.com/, 'Wix'], [/squarespace/, 'Squarespace'],
  [/webflow/, 'Webflow'], [/odoo/, 'Odoo'], [/cdn\.shopify/, 'Shopify'], [/jimdo/, 'Jimdo'], [/joomla/, 'Joomla'],
];

/** Les signaux d'UNE page. `phones` : les numéros déjà lus dessus. */
export function readSignals(html: string, text: string, phones: string[]): SiteSignals {
  const lower = html.toLowerCase();
  const plain = text.toLowerCase();
  const forme = text.match(LEGAL_CLEAR)?.[1] ?? text.match(LEGAL_SHORT)?.[1] ?? null;
  const ads: string[] = [];
  if (/googleadservices|googleads\.g\.doubleclick|['"]aw-\d{6,}/.test(lower)) ads.push('Google Ads');
  if (/fbq\(|connect\.facebook\.net\/[a-z_]+\/fbevents/.test(lower)) ads.push('Facebook');
  const since = plain.match(/(?:depuis|fondée? en|créée? en|sinds)\s+((?:19|20)\d{2})\b/)?.[1];
  return {
    formeJuridique: forme,
    societe: Boolean(forme),
    numeroEntreprise: belgianVat(text),
    depannage24h: /24\s?h?\s?(?:\/|sur)\s?24|24\s?\/\s?7|7\s?j?\s?\/\s?7/.test(plain),
    recrute: /nous recrutons|on recrute|nous engageons|on engage|offres? d['’]emploi|rejoignez (?:notre|l['’])\s?équipe|wij zoeken|vacatures?/.test(plain),
    publicite: ads,
    mobileAffiche: phones.some(p => /^(?:\+32|0032|0)4\d/.test(p.replace(/[\s().-]/g, '').replace(/^\+320/, '+32'))),
    formulaire: /<form[\s>]/.test(lower) && /<textarea/.test(lower),
    depuis: since ? Number(since) : null,
    outil: BUILDERS.find(([re]) => re.test(lower))?.[1] ?? null,
  };
}

/** Plusieurs pages d'un même site : ce que l'une a trouvé, l'autre ne l'efface pas. */
export function mergeSignals(a: SiteSignals, b: SiteSignals): SiteSignals {
  return {
    formeJuridique: a.formeJuridique ?? b.formeJuridique,
    societe: a.societe || b.societe,
    numeroEntreprise: a.numeroEntreprise ?? b.numeroEntreprise,
    depannage24h: a.depannage24h || b.depannage24h,
    recrute: a.recrute || b.recrute,
    publicite: [...new Set([...a.publicite, ...b.publicite])],
    mobileAffiche: a.mobileAffiche || b.mobileAffiche,
    formulaire: a.formulaire || b.formulaire,
    depuis: a.depuis ?? b.depuis,
    outil: a.outil ?? b.outil,
  };
}

// ── Par où commencer la conversation ─────────────────────────────────────────

export interface AngleInput {
  signals: SiteSignals | null;
  booking: string[];
  chat: string[];
  aiVoice: boolean;
  hours: string[];
  reviews: number | null;
  hasSite: boolean;
}

/** Du plus cher pour lui au plus anodin. La première phrase sert d'ouverture. */
export function angles(i: AngleInput): string[] {
  const out: string[] = [];
  if (i.aiVoice) out.push('Le site cite déjà un outil d’IA vocale : vérifier avant de proposer.');
  if (i.signals?.publicite.length) out.push(`Il paie de la publicité (${i.signals.publicite.join(', ')}) : chaque appel raté est un clic déjà payé.`);
  if (i.signals?.depannage24h) out.push('Il annonce du dépannage 24 h/24 : demander qui décroche la nuit et le dimanche.');
  if (i.signals?.recrute) out.push('Il recrute : l’équipe déborde, le téléphone aussi.');
  if (i.hours.length) out.push('Horaires publiés : demander ce que deviennent les appels en dehors.');
  if (i.booking.length) out.push(`Il réserve déjà en ligne (${i.booking.join(', ')}) : parler des appels qui arrivent quand même.`);
  else if (i.hasSite) out.push('Pas de réservation en ligne visible : tout passe par le téléphone.');
  if (i.reviews != null && i.reviews >= 50) out.push(`${i.reviews} avis Google : commerce actif, donc beaucoup d’appels.`);
  if (i.hasSite && !i.chat.length && !i.signals?.formulaire) out.push('Ni chat ni formulaire sur le site : le téléphone est la seule porte.');
  if (!out.length) out.push('Rien trouvé en ligne : partir de ce qu’il vous dit.');
  return out;
}

// ── Qui appeler d'abord ──────────────────────────────────────────────────────

export interface HeatInput {
  niche: string | null;
  rating: number | null;
  reviews: number | null;
  website: boolean;
  signals: SiteSignals | null;
  onlineBooking: boolean;
  aiVoice: boolean;
  callTest: string | null;
  lastVisitAt: Date | null;
  pageVisits: number;
  triedDemo: boolean;
  repliedAt: Date | null;
  status: string;
  hasUpcomingAppointment: boolean;
  /** Opposition, refus, déjà client : plus rien à faire ici. */
  closed: boolean;
  /** Appels passés sans que personne ne décroche. */
  unreachedAttempts: number;
}

/** Un appel raté y coûte le plus : dépannage et immobilier, puis les métiers à rendez-vous. */
const URGENT_NICHES = new Set(['home_services', 'real_estate']);
const BOOKING_NICHES = new Set(['dental', 'medical', 'veterinary', 'salon', 'auto', 'law', 'financial']);

const DAY = 86_400_000;
const ago = (d: Date | null, now: Date) => (d ? (now.getTime() - d.getTime()) / DAY : Infinity);

/** 0 à 100, avec les raisons qui ont pesé, la plus lourde en tête. */
export function prospectHeat(p: HeatInput, now: Date = new Date()): { score: number; reasons: string[] } {
  if (p.closed) return { score: 0, reasons: [] };
  const parts: Array<[number, string | null]> = [];

  const visit = ago(p.lastVisitAt, now);
  if (visit <= 2) parts.push([32, p.pageVisits > 1 ? `A ouvert sa page ${p.pageVisits} fois` : 'Vient d’ouvrir sa page']);
  else if (visit <= 7) parts.push([22, 'A ouvert sa page cette semaine']);
  else if (visit <= 30) parts.push([10, 'A déjà ouvert sa page']);
  if (p.triedDemo) parts.push([16, 'A parlé à la réceptionniste']);
  if (ago(p.repliedAt, now) <= 14) parts.push([30, 'Vous a répondu']);
  if (p.status === 'interested' || p.status === 'hot_lead') parts.push([22, 'S’est dit intéressé']);
  if (p.hasUpcomingAppointment) parts.push([15, 'Rendez-vous prévu']);

  if (p.callTest === 'missed') parts.push([26, 'N’a pas décroché à votre test']);
  else if (p.callTest === 'voicemail') parts.push([24, 'Votre test est tombé sur son répondeur']);
  else if (p.callTest === 'called_back') parts.push([6, 'A rappelé après votre test']);
  else if (p.callTest === 'answered') parts.push([-12, null]);

  const niche = p.niche ?? '';
  if (URGENT_NICHES.has(niche)) parts.push([14, 'Métier où un appel raté part au concurrent']);
  else if (BOOKING_NICHES.has(niche)) parts.push([7, 'Métier à rendez-vous']);
  if (p.signals?.depannage24h) parts.push([10, 'Annonce du dépannage 24 h/24']);
  if (p.signals?.publicite.length) parts.push([9, 'Paie déjà de la publicité']);
  if (p.signals?.recrute) parts.push([5, 'Recrute en ce moment']);
  if (p.signals?.mobileAffiche) parts.push([3, 'Affiche son numéro de mobile']);
  if ((p.reviews ?? 0) >= 50) parts.push([8, `${p.reviews} avis Google`]);
  else if ((p.reviews ?? 0) >= 15) parts.push([4, `${p.reviews} avis Google`]);
  if (p.website && !p.onlineBooking) parts.push([4, 'Pas de réservation en ligne']);

  if (p.aiVoice) parts.push([-25, null]);
  if (p.unreachedAttempts >= 3) parts.push([-12, null]);

  const score = Math.max(0, Math.min(100, parts.reduce((sum, [w]) => sum + w, 0)));
  const reasons = parts
    .filter((x): x is [number, string] => x[0] > 0 && x[1] !== null)
    .sort((a, b) => b[0] - a[0])
    .slice(0, 4)
    .map(([, r]) => r);
  return { score, reasons };
}
