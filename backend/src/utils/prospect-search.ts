import { Prisma } from '@prisma/client';
import { CITIES_COORDINATES } from './constants';

/**
 * La recherche directe de Prospection : UNE case, et ce qu'on y tape est lu.
 *
 * « dentiste uccle » → métier dentaire + commune Uccle ; « 0483 62 09 80 » →
 * un numéro, quelle que soit son écriture en base (« +32 483… », « 0483… ») ;
 * le reste → un nom, un contact, un e-mail. Chaque mot doit trouver sa place
 * (ET entre les mots), pour que « garage namur » ne rende pas tous les garages
 * de Belgique plus tout Namur.
 *
 * Une commune ou un métier reconnu reste AUSSI cherché dans le nom et
 * l'adresse : « Namur Dental » est un nom avant d'être une ville, et une
 * reconnaissance ne doit jamais faire disparaître une fiche qu'un mot simple
 * aurait trouvée.
 */

export const NICHE_LABELS: Record<string, string> = {
  financial: 'Comptable / Fiduciaire',
  home_services: 'Services à domicile',
  dental: 'Dentaire',
  medical: 'Médical',
  law: 'Avocat / Notaire',
  auto: 'Garage auto',
  salon: 'Coiffure / Beauté',
  real_estate: 'Immobilier',
  restaurant: 'Restaurant',
  veterinary: 'Vétérinaire',
  fitness: 'Sport / Fitness',
  cleaning: 'Nettoyage',
};

/** Mots (sans accents, en minuscules) qui désignent un métier. */
const NICHE_WORDS: Record<string, string[]> = {
  dental: ['dentiste', 'dentistes', 'dentaire', 'dentist', 'orthodontiste', 'ortho'],
  financial: ['comptable', 'comptables', 'fiduciaire', 'fiduciaires', 'expert-comptable', 'comptabilite', 'assurance', 'assurances', 'courtier'],
  home_services: ['plombier', 'plombiers', 'electricien', 'electriciens', 'chauffagiste', 'serrurier', 'couvreur', 'toiture', 'chauffage'],
  medical: ['medecin', 'medecins', 'docteur', 'kine', 'kinesitherapeute', 'kinesitherapie', 'osteopathe', 'osteo', 'medical', 'generaliste'],
  law: ['avocat', 'avocats', 'notaire', 'notaires', 'juriste'],
  auto: ['garage', 'garages', 'garagiste', 'carrosserie', 'carrossier', 'mecanicien', 'pneus'],
  salon: ['coiffeur', 'coiffeurs', 'coiffeuse', 'coiffure', 'barbier', 'beaute', 'esthetique', 'estheticienne', 'onglerie'],
  real_estate: ['immobilier', 'immobiliere', 'immo', 'agence-immobiliere'],
  restaurant: ['restaurant', 'restaurants', 'resto', 'brasserie', 'pizzeria', 'traiteur'],
  veterinary: ['veterinaire', 'veterinaires', 'veto'],
  fitness: ['fitness', 'gym', 'salle-de-sport', 'coach', 'yoga', 'crossfit'],
  cleaning: ['nettoyage', 'menage'],
};

export const fold = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’]/g, "'").trim();

const WORD_TO_NICHE = new Map<string, string>();
for (const [niche, words] of Object.entries(NICHE_WORDS)) for (const w of words) WORD_TO_NICHE.set(w, niche);

/** Les communes connues de BE et FR : ce sont aussi celles qu'on peut faire chercher sur Google Maps. */
const CITIES = Object.entries(CITIES_COORDINATES)
  .filter(([, v]) => v.country === 'BE' || v.country === 'FR')
  .map(([name, v]) => ({ name, country: v.country as 'BE' | 'FR', key: fold(name).replace(/[-\s]+/g, ' ') }))
  .sort((a, b) => b.key.length - a.key.length);

export interface ParsedSearch {
  /** Mots qui restent à chercher dans le nom, le contact, l'e-mail. */
  terms: string[];
  city: { name: string; country: 'BE' | 'FR'; typed: string } | null;
  niche: { key: string; label: string; typed: string } | null;
  /** Chiffres d'un numéro, quand la saisie en est un. */
  phoneDigits: string | null;
}

export function parseProspectSearch(input: string): ParsedSearch {
  const raw = (input ?? '').trim().slice(0, 120);
  const empty: ParsedSearch = { terms: [], city: null, niche: null, phoneDigits: null };
  if (!raw) return empty;

  // Un numéro : surtout des chiffres, au moins six.
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 6 && /^[\d\s+().\/-]+$/.test(raw)) return { ...empty, phoneDigits: digits };

  // Les mots tels que tapés (accents compris, pour la base) et leur forme pliée (pour reconnaître).
  const original = raw.split(/\s+/).filter(Boolean);
  const folded = original.map(w => fold(w));
  const used = new Array(original.length).fill(false);

  let city: ParsedSearch['city'] = null;
  outer: for (const c of CITIES) {
    const parts = c.key.split(' ');
    for (let i = 0; i + parts.length <= folded.length; i++) {
      const window = folded.slice(i, i + parts.length).join(' ').replace(/-/g, ' ');
      const flat = folded.slice(i, i + 1).join('').replace(/-/g, ' ');
      if (window === c.key || (parts.length > 1 && flat === c.key)) {
        const n = flat === c.key ? 1 : parts.length;
        for (let k = i; k < i + n; k++) used[k] = true;
        city = { name: c.name, country: c.country, typed: original.slice(i, i + n).join(' ') };
        break outer;
      }
    }
  }

  let niche: ParsedSearch['niche'] = null;
  const terms: string[] = [];
  original.forEach((word, i) => {
    if (used[i]) return;
    const key = !niche ? WORD_TO_NICHE.get(folded[i]) : undefined;
    if (key) niche = { key, label: NICHE_LABELS[key] ?? key, typed: word };
    else if (word.length >= 2 || /\d/.test(word)) terms.push(word);
  });
  return { terms, city, niche, phoneDigits: null };
}

/** Les formes d'un numéro qu'on cherche dans les chiffres stockés. */
export function phonePatterns(digits: string): string[] {
  const forms = new Set([digits]);
  if (digits.startsWith('00')) forms.add(digits.slice(2));
  if (digits.startsWith('0') && !digits.startsWith('00')) forms.add(digits.slice(1));
  for (const cc of ['32', '33', '352', '41']) if (digits.startsWith(cc) && digits.length > 8) forms.add(digits.slice(cc.length));
  return [...forms].filter(f => f.length >= 6).map(f => `%${f}%`);
}

const textOr = (word: string, fields: Array<'businessName' | 'contactName' | 'email' | 'city' | 'address' | 'phone'>): Prisma.ProspectWhereInput =>
  ({ OR: fields.map(f => ({ [f]: { contains: word, mode: 'insensitive' } })) });

/**
 * Construit le WHERE. `phoneIds` : les fiches dont le numéro, réduit à ses
 * chiffres, contient la saisie (lu à part par SQL, Prisma ne sait pas
 * retirer les espaces d'une colonne).
 */
export function prospectSearchWhere(p: ParsedSearch, phoneIds: string[] = []): Prisma.ProspectWhereInput | null {
  if (p.phoneDigits) return { id: { in: phoneIds } };
  const and: Prisma.ProspectWhereInput[] = [];
  if (p.city) {
    and.push({ OR: [
      { city: { contains: p.city.name, mode: 'insensitive' } },
      { city: { contains: p.city.typed, mode: 'insensitive' } },
      { address: { contains: p.city.name, mode: 'insensitive' } },
      { businessName: { contains: p.city.typed, mode: 'insensitive' } },
    ] });
  }
  if (p.niche) {
    and.push({ OR: [
      { niche: p.niche.key },
      { businessType: { contains: p.niche.typed, mode: 'insensitive' } },
      { businessName: { contains: p.niche.typed, mode: 'insensitive' } },
    ] });
  }
  for (const t of p.terms) and.push(textOr(t, ['businessName', 'contactName', 'email', 'city', 'address', 'phone']));
  return and.length ? { AND: and } : null;
}
