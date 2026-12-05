import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Loader2, Plus, X } from '../icons';
import api from '../../services/api';

/**
 * Les clés d'API du client, section « Développeurs » de la page Intégrations.
 *
 * Les routes existaient (`/my-dashboard/api-keys`) et rien ne les servait: un
 * client Enterprise payait l'API sans pouvoir créer de clé autrement qu'en nous
 * écrivant. Trois gestes, et le serveur décide de chacun:
 * - la liste ne montre jamais la clé, seulement son nom et son usage;
 * - la clé complète n'apparaît qu'UNE fois, à la création, avec de quoi la copier;
 * - la révocation se demande deux fois, inline: une intégration qui l'utilise
 *   cesse de marcher à l'instant.
 */
export interface ApiKeyRow {
  id: string;
  name: string;
  permissions?: string[];
  lastUsedAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
}

type State =
  | { kind: 'loading' }
  | { kind: 'locked'; message: string }
  | { kind: 'error' }
  | { kind: 'ready'; keys: ApiKeyRow[] };

/** Le préfixe de toutes les clés (`qw_…`), suivi de points: la clé elle-même n'est jamais relue. */
export const MASKED_KEY = 'qw_••••••••••••••••';

function fmtDate(v?: string | null): string {
  if (!v) return 'Jamais';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? 'Jamais' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

function serverMessage(e: unknown, fallback: string): string {
  const data = (e as { response?: { data?: { error?: string; message?: string } } })?.response?.data;
  return data?.message || (data?.error && !/^[a-z_]+$/.test(data.error) ? data.error : '') || fallback;
}

export default function ApiKeysSection() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ id: string; name: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/my-dashboard/api-keys');
      setState({ kind: 'ready', keys: Array.isArray(data?.keys) ? data.keys : [] });
    } catch (e: unknown) {
      const res = (e as { response?: { status?: number; data?: { message?: string } } })?.response;
      if (res?.status === 403) {
        setState({ kind: 'locked', message: res.data?.message || "L'API est incluse au forfait Enterprise." });
      } else {
        setState({ kind: 'error' });
      }
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    setCreating(true);
    setProblem(null);
    try {
      const { data } = await api.post('/my-dashboard/api-keys', { name: name.trim() });
      setCreated({ id: data.id, name: data.name, key: data.key });
      setCopied(false);
      setName('');
      await load();
    } catch (e) {
      setProblem(serverMessage(e, "La clé n'a pas pu être créée. Réessayez."));
    } finally {
      setCreating(false);
    }
  };

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.key);
      setCopied(true);
    } catch {
      setProblem('La copie automatique a échoué: sélectionnez la clé et copiez-la à la main.');
    }
  };

  const revoke = async (id: string) => {
    setRevoking(id);
    setProblem(null);
    try {
      await api.delete(`/my-dashboard/api-keys/${id}`);
      setConfirming(null);
      if (created?.id === id) setCreated(null);
      await load();
    } catch (e) {
      setProblem(serverMessage(e, "La clé n'a pas pu être révoquée. Elle reste active, réessayez."));
    } finally {
      setRevoking(null);
    }
  };

  return (
    <section aria-labelledby="dev-title">
      <h2 id="dev-title" className="text-[15px] font-semibold text-[#F5F5F7]">Développeurs</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-[#8B8BA7]">
        Des clés d'API pour lire vos appels, leads et rendez-vous depuis vos propres outils. Une clé
        donne accès aux données de votre compte: gardez-la comme un mot de passe.
      </p>

      {state.kind === 'loading' && (
        <p className="mt-4 flex items-center gap-2 text-[13px] text-[#8B8BA7]" aria-busy="true">
          <Loader2 className="w-4 h-4 animate-spin" /> Chargement des clés
        </p>
      )}
      {state.kind === 'locked' && <p className="mt-4 text-[13px] text-[#8B8BA7]">{state.message}</p>}
      {state.kind === 'error' && (
        <p className="mt-4 text-[13px] text-[#f87171]" role="alert">
          Les clés n'ont pas pu être chargées.{' '}
          <button type="button" onClick={() => { void load(); }} className="underline">Réessayer</button>
        </p>
      )}

      {state.kind === 'ready' && (
        <div className="mt-4 space-y-4">
          {created && (
            <div className="rounded-xl border border-[#4ade80]/25 bg-[#4ade80]/[0.05] p-4" role="status">
              <p className="text-[13px] font-medium text-[#F5F5F7]">Clé « {created.name} » créée</p>
              <p className="mt-1 text-[12px] text-[#8B8BA7]">
                Copiez-la maintenant: elle ne sera plus jamais affichée. Si vous la perdez, révoquez-la et créez-en une autre.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <code className="min-w-0 flex-1 select-all break-all rounded-lg bg-black/30 px-3 py-2 font-mono text-[12px] text-[#F5F5F7]" data-testid="api-key-secret">
                  {created.key}
                </code>
                <button
                  type="button"
                  onClick={() => { void copy(); }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-[12px] text-[#F5F5F7] hover:bg-white/[0.06] active:scale-[0.97] transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copiée' : 'Copier'}
                </button>
              </div>
              <button type="button" onClick={() => setCreated(null)} className="mt-3 text-[12px] text-[#8B8BA7] hover:text-[#F5F5F7] transition-colors">
                J'ai copié la clé
              </button>
            </div>
          )}

          <div className="flex gap-2">
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Nom de la clé (ex. : tableau de bord interne)"
              aria-label="Nom de la nouvelle clé"
              maxLength={120}
              className="min-w-0 flex-1 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[13px] text-[#F5F5F7] placeholder:text-[#6B6B75] focus:outline-none focus:border-white/[0.2] transition-colors"
            />
            <button
              type="button"
              onClick={() => { void create(); }}
              disabled={creating}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#8a6fff] px-3.5 py-2 text-[13px] font-medium text-[#8a6fff] hover:bg-white/[0.06] disabled:opacity-40 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> {creating ? 'Création…' : 'Créer une clé'}
            </button>
          </div>

          {problem && <p className="text-[12px] text-[#f87171]" role="alert">{problem}</p>}

          {state.keys.length === 0 ? (
            <p className="text-[13px] text-[#8B8BA7]">Aucune clé pour le moment.</p>
          ) : (
            <ul className="divide-y divide-white/[0.05] rounded-xl border border-white/[0.07]">
              {state.keys.map(k => (
                <li key={k.id} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-[#F5F5F7]">{k.name}</p>
                      <p className="mt-0.5 text-[11.5px] text-[#8B8BA7]">
                        <span className="font-mono">{MASKED_KEY}</span>
                        {' · '}créée le {fmtDate(k.createdAt)}
                        {' · '}dernière utilisation : {fmtDate(k.lastUsedAt)}
                      </p>
                    </div>
                    {confirming !== k.id && (
                      <button
                        type="button"
                        onClick={() => setConfirming(k.id)}
                        className="shrink-0 rounded-lg px-3 py-1.5 text-[12px] text-[#f87171] hover:bg-red-500/[0.08] transition-colors"
                      >
                        Révoquer
                      </button>
                    )}
                  </div>
                  {confirming === k.id && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-red-500/[0.06] px-3 py-2.5" role="alertdialog" aria-label={`Révoquer la clé ${k.name}`}>
                      <p className="flex-1 text-[12px] text-[#F5F5F7]">
                        Révoquer « {k.name} » ? Tout outil qui l'utilise cessera de fonctionner immédiatement.
                      </p>
                      <button
                        type="button"
                        onClick={() => { void revoke(k.id); }}
                        disabled={revoking === k.id}
                        className="rounded-lg bg-[#ef4444] px-3 py-1.5 text-[12px] font-medium text-white disabled:opacity-50 active:scale-[0.97] transition-colors"
                      >
                        {revoking === k.id ? 'Révocation…' : 'Révoquer définitivement'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirming(null)}
                        aria-label="Annuler la révocation"
                        className="rounded-lg px-2 py-1.5 text-[#8B8BA7] hover:text-[#F5F5F7] transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
