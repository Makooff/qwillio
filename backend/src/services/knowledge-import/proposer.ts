import { env } from '../../config/env';
import { logger } from '../../config/logger';
import type { KnowledgePreset } from '../../config/knowledge-presets';

/**
 * Propose, à partir du site ou d'un document du client, des valeurs pour ses
 * champs nommés, des lignes de services et tarifs, et des questions-réponses.
 *
 * PROPOSE seulement: rien n'est enregistré ici. Le gérant relit chaque ligne,
 * la corrige ou la rejette, et c'est le PUT partiel de la page Réceptionniste
 * qui écrit ce qu'il a gardé.
 *
 * La règle qui compte: aucune invention. Le modèle doit citer l'extrait exact
 * d'où vient chaque proposition, et `keepGrounded` jette tout ce dont l'extrait
 * ne figure pas mot pour mot dans la source, ou dont un chiffre (prix, heure,
 * durée) n'est pas dans l'extrait. Une page qui ne dit rien ne produit rien.
 */

export interface SourceText { url: string; text: string }
export interface FieldProposal { id: string; label: string; value: string; quote: string; sourceUrl: string }
export interface ItemProposal { category: string; name: string; price: string; quote: string; sourceUrl: string }
export interface FaqProposal { q: string; a: string; quote: string; sourceUrl: string }
export interface Proposals { fields: FieldProposal[]; items: ItemProposal[]; faq: FaqProposal[] }

export type Completer = (system: string, user: string) => Promise<string>;

const CHAT_URL = 'https://api.openai.com/v1/chat/completions';
const MODEL = 'gpt-4o-mini';
const MAX_PROMPT_CHARS = 60_000;
export const GENERIC_ITEM_CATEGORIES = ['service', 'menu', 'tarif', 'produit', 'prestation', 'autre'];

export function normalizeForMatch(s: string): string {
  return s.toLowerCase()
    .replace(/[’‘`´]/g, "'").replace(/[“”«»]/g, '"').replace(/[‐-―]/g, '-')
    .replace(/ /g, ' ').replace(/\s*\|\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

function digitsGroups(s: string): string[] {
  return (s.match(/\d+(?:[.,]\d+)?/g) || []).map(d => d.replace(',', '.'));
}

/** Chaque nombre de `value` doit se lire dans `quote`: c'est ce qui arrête un prix inventé. */
export function numbersBacked(value: string, quote: string): boolean {
  const inQuote = new Set(digitsGroups(quote).flatMap(d => [d, d.replace(/\.0+$/, ''), d.split('.')[0]]));
  return digitsGroups(value).every(d => inQuote.has(d) || inQuote.has(d.replace(/\.0+$/, '')));
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function keepGrounded(raw: any, sources: SourceText[], preset: KnowledgePreset): Proposals {
  const normalized = sources.map(s => ({ url: s.url, text: normalizeForMatch(s.text) }));
  const locate = (quote: string, claimed: string): string | null => {
    const q = normalizeForMatch(quote);
    if (q.length < 6) return null;
    const own = normalized.find(s => s.url === claimed);
    if (own?.text.includes(q)) return own.url;
    return normalized.find(s => s.text.includes(q))?.url ?? null;
  };
  const fieldsById = new Map(preset.fields.map(f => [f.id, f]));
  const categories = preset.itemCategories.length ? preset.itemCategories.map(c => c.v) : GENERIC_ITEM_CATEGORIES;

  const fields: FieldProposal[] = [];
  for (const f of Array.isArray(raw?.fields) ? raw.fields : []) {
    const id = str(f?.id, 60);
    const value = str(f?.value, 600);
    const quote = str(f?.quote, 500);
    const field = fieldsById.get(id);
    if (!field || !value || fields.some(x => x.id === id)) continue;
    const url = locate(quote, str(f?.sourceUrl, 500));
    if (!url || !numbersBacked(value, quote)) continue;
    fields.push({ id, label: field.label, value, quote, sourceUrl: url });
  }

  const items: ItemProposal[] = [];
  for (const it of Array.isArray(raw?.items) ? raw.items : []) {
    const name = str(it?.name, 200);
    const quote = str(it?.quote, 500);
    if (!name) continue;
    const url = locate(quote, str(it?.sourceUrl, 500));
    if (!url || !normalizeForMatch(quote).includes(normalizeForMatch(name).slice(0, 12))) continue;
    let price = str(it?.price, 60);
    if (price && !numbersBacked(price, quote)) price = '';
    const category = categories.includes(str(it?.category, 40)) ? str(it?.category, 40) : categories[categories.length - 1];
    if (items.some(x => normalizeForMatch(x.name) === normalizeForMatch(name))) continue;
    items.push({ category, name, price, quote, sourceUrl: url });
    if (items.length >= 60) break;
  }

  const faq: FaqProposal[] = [];
  for (const e of Array.isArray(raw?.faq) ? raw.faq : []) {
    const q = str(e?.q, 300);
    const a = str(e?.a, 800);
    const quote = str(e?.quote, 600);
    if (!q || !a) continue;
    const url = locate(quote, str(e?.sourceUrl, 500));
    if (!url || !numbersBacked(a, quote)) continue;
    if (faq.some(x => normalizeForMatch(x.q) === normalizeForMatch(q))) continue;
    faq.push({ q, a, quote, sourceUrl: url });
    if (faq.length >= 15) break;
  }
  return { fields, items, faq };
}

function systemPrompt(preset: KnowledgePreset): string {
  const fields = preset.fields.map(f => `- ${f.id}: ${f.label}`).join('\n');
  const cats = (preset.itemCategories.length ? preset.itemCategories.map(c => c.v) : GENERIC_ITEM_CATEGORIES).join(', ');
  return `Tu lis les pages d'une entreprise pour préparer ce que sa réceptionniste téléphonique doit savoir.

Réponds UNIQUEMENT en JSON: {"fields":[{"id","value","quote","sourceUrl"}],"items":[{"category","name","price","quote","sourceUrl"}],"faq":[{"q","a","quote","sourceUrl"}]}

Champs possibles (id: libellé):
${fields}

Règles absolues:
- "quote" est un extrait COPIÉ MOT POUR MOT de la source, qui prouve la valeur. Sans extrait exact, ne propose rien.
- N'invente jamais une valeur, un prix, un horaire, une politique ou une question. Si la source ne le dit pas, omets-le.
- "value" et "a" reprennent ce que dit l'extrait, sans rien ajouter. Garde la langue de la source.
- "items": les prestations, produits ou plats avec leur prix tel qu'écrit ("45 €", "sur devis"); "price" vide si aucun prix n'est écrit. "category" est l'une de: ${cats}.
- "faq": uniquement des questions-réponses que la source écrit elle-même, ou dont la réponse figure telle quelle dans la source.
- "sourceUrl" est l'URL de la section d'où vient l'extrait.
- Ignore les mentions légales, cookies, menus de navigation et coordonnées de l'hébergeur.`;
}

export function buildSourceBlock(sources: SourceText[]): string {
  let out = '';
  for (const s of sources) {
    const block = `=== SOURCE: ${s.url} ===\n${s.text}\n\n`;
    if (out.length + block.length > MAX_PROMPT_CHARS) {
      out += block.slice(0, Math.max(0, MAX_PROMPT_CHARS - out.length));
      break;
    }
    out += block;
  }
  return out;
}

export const openAiCompleter: Completer = async (system, user) => {
  if (!env.OPENAI_API_KEY) throw new Error('extraction_unavailable');
  const res = await fetch(CHAT_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL, temperature: 0, max_tokens: 4000, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
    signal: AbortSignal.timeout(90_000),
  });
  const data: any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`openai ${res.status}: ${String(data?.error?.message || '').slice(0, 200)}`);
  return String(data?.choices?.[0]?.message?.content || '{}');
};

export async function proposeKnowledge(
  sources: SourceText[], preset: KnowledgePreset, complete: Completer = openAiCompleter,
): Promise<Proposals> {
  if (sources.length === 0) return { fields: [], items: [], faq: [] };
  const content = await complete(systemPrompt(preset), buildSourceBlock(sources));
  let raw: unknown;
  try { raw = JSON.parse(content); } catch {
    logger.warn('[KnowledgeImport] model returned non-JSON');
    return { fields: [], items: [], faq: [] };
  }
  return keepGrounded(raw, sources, preset);
}

/**
 * Le texte d'un PDF, recopié par le modèle (Chat Completions accepte un PDF en
 * `file_data`). C'est ce texte qui sert ensuite de source au contrôle « mot pour
 * mot »: une transcription est la seule étape où le modèle lit le PDF.
 */
export async function transcribePdf(file: Buffer, fileName: string): Promise<string> {
  if (!env.OPENAI_API_KEY) throw new Error('extraction_unavailable');
  const res = await fetch(CHAT_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL, temperature: 0, max_tokens: 8000,
      messages: [
        { role: 'system', content: 'Recopie le texte du document tel quel, ligne par ligne, sans résumer, sans corriger, sans rien ajouter. Les tableaux: une ligne par rangée, cellules séparées par " | ".' },
        { role: 'user', content: [
          { type: 'file', file: { filename: fileName.slice(0, 120) || 'document.pdf', file_data: `data:application/pdf;base64,${file.toString('base64')}` } },
          { type: 'text', text: 'Recopie ce document.' },
        ] },
      ],
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const data: any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`openai ${res.status}: ${String(data?.error?.message || '').slice(0, 200)}`);
  return String(data?.choices?.[0]?.message?.content || '');
}
