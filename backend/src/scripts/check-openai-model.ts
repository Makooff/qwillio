/**
 * LE MODÈLE RÉPOND-IL À TOUTES NOS FORMES DE DEMANDE ? `npm run ai:check`
 *
 * Quatre petites demandes, une par forme que le produit envoie : texte, JSON,
 * outils, image. Coût négligeable. À lancer là où vit la clé (le shell Render),
 * après un changement de modèle : nos tests vérifient la charge, pas OpenAI.
 * `npm run ai:check -- gpt-4o` essaie un autre nom.
 */
import { env } from '../config/env';
import { chatParams, TEXT_MODEL, type ChatParams } from '../services/ai/openai-chat';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const model = process.argv[2] || TEXT_MODEL;

const FORMS: Record<string, ChatParams> = {
  texte: { messages: [{ role: 'user', content: 'Réponds « ok ».' }], temperature: 0.3, max_tokens: 20 },
  json: { messages: [{ role: 'user', content: 'Rends le JSON {"ok": true}.' }], temperature: 0, max_tokens: 40, response_format: { type: 'json_object' } },
  outils: {
    messages: [{ role: 'user', content: 'Quels créneaux sont libres le 2027-03-02 ?' }], temperature: 0.3, max_tokens: 80, tool_choice: 'auto',
    tools: [{ type: 'function', function: { name: 'creneaux', description: 'Créneaux libres', parameters: { type: 'object', properties: { date: { type: 'string' } }, required: ['date'] } } }],
  },
  image: { messages: [{ role: 'user', content: [{ type: 'text', text: 'Une couleur, un mot.' }, { type: 'image_url', image_url: { url: PIXEL } }] }], temperature: 0, max_tokens: 20 },
};

async function main() {
  if (!env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY absente');
  const results = await Promise.all(Object.entries(FORMS).map(async ([name, form]) => {
    const started = Date.now();
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
      body: JSON.stringify(chatParams({ ...form, model })),
      signal: AbortSignal.timeout(30_000),
    });
    const data = await res.json().catch(() => null) as any;
    const message = data?.choices?.[0]?.message;
    const ok = res.ok && (name === 'outils' ? !!message?.tool_calls?.length : !!message?.content);
    /* L'erreur entière : c'est elle qui nomme le paramètre refusé. */
    console.log(`${ok ? '✅' : '❌'} ${name} · ${Date.now() - started} ms · ${data?.model ?? res.status}${ok ? '' : ` · ${JSON.stringify(data?.error ?? message)}`}`);
    return ok;
  }));
  process.exit(results.every(Boolean) ? 0 : 1);
}

main().catch((e) => { console.error((e as Error).message); process.exit(1); });
