import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../services/api';
import { pro } from '../styles/pro-theme';
import { PageHeader, Card, GhostBtn, IconBtn, Pill } from '../components/pro/ProBlocks';
import { RefreshCw, Search, Plus, X, Loader2, ChevronRight } from '../components/icons';
import Modal from '../components/ui/Modal';
import ToastContainer from '../components/ui/Toast';
import { useToast } from '../hooks/useToast';
import ClientSheet, { statusOf } from '../components/admin/ClientSheet';

/**
 * Les clients, côté admin. Une liste qu'on filtre par état (ce qui demande une
 * action d'abord), une recherche serveur (nom, contact, e-mail, ville, numéro),
 * et la fiche complète au clic. Téléphone : une ligne par client, lisible au
 * pouce. Ordinateur : des colonnes, pour comparer d'un coup d'œil.
 */

export interface ClientRow {
  id: string; businessName: string; contactName?: string; contactEmail?: string; contactPhone?: string | null;
  city?: string | null; planType?: string; subscriptionStatus?: string; monthlyFee: number;
  trialEndDate?: string | null; phoneSetupState?: string; vapiPhoneNumber?: string | null;
  lastCallDate?: string | null; createdAt: string; calls30d: number;
}

const FILTERS: Array<{ value: string; label: string; match: (c: ClientRow) => boolean }> = [
  { value: 'all', label: 'Tous', match: () => true },
  { value: 'active', label: 'Actifs', match: c => c.subscriptionStatus === 'active' },
  { value: 'trialing', label: 'Essais', match: c => c.subscriptionStatus === 'trialing' || c.subscriptionStatus === 'trial_expired' },
  { value: 'issue', label: 'À traiter', match: c => ['past_due', 'unpaid', 'incomplete'].includes(c.subscriptionStatus ?? '') || c.phoneSetupState === 'failed' },
  { value: 'canceled', label: 'Résiliés', match: c => c.subscriptionStatus === 'canceled' },
];

const PLAN_OPTIONS = [
  { key: 'solo', label: 'Solo, 99 €/mois' },
  { key: 'starter', label: 'Starter, 249 €/mois' },
  { key: 'pro', label: 'Pro, 599 €/mois' },
  { key: 'enterprise', label: 'Enterprise, 1290 €/mois' },
];

const EMPTY_FORM = {
  businessName: '', contactName: '', contactEmail: '',
  contactPhone: '', city: '', businessType: '', planType: 'starter',
};

const eur = (n: number) => `${Math.round(n).toLocaleString('fr-BE')} €`;
const initials = (name: string) => (name || '?').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const ago = (iso?: string | null) => {
  if (!iso) return 'jamais';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? 'aujourd’hui' : d === 1 ? 'hier' : `il y a ${d} j`;
};
const fieldCls = 'w-full h-10 px-3 rounded-lg text-[13.5px] outline-none focus-visible:outline-none focus:border-white/25 mt-1';
const fieldStyle = { background: 'rgba(255,255,255,0.04)', border: `1px solid ${pro.border}`, color: pro.text };

export default function Clients() {
  const [items, setItems] = useState<ClientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filter, setFilter] = useState('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const { toasts, add: toast, remove } = useToast();

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(q.trim()), 250);
    return () => window.clearTimeout(id);
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/admin/clients', { params: debounced ? { search: debounced } : {} });
      setItems(Array.isArray(data) ? data : []);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [debounced]);

  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map(f => [f.value, items.filter(f.match).length])), [items]);
  const shown = useMemo(() => items.filter(FILTERS.find(f => f.value === filter)!.match), [items, filter]);
  const mrr = useMemo(() => items.filter(c => c.subscriptionStatus === 'active').reduce((s, c) => s + (c.monthlyFee || 0), 0), [items]);

  const submitNewClient = async () => {
    setFormError('');
    if (!form.businessName.trim() || !form.contactEmail.trim()) {
      setFormError('Le nom du commerce et l’e-mail sont obligatoires.');
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.post('/admin/clients', form);
      setCreating(false);
      setForm(EMPTY_FORM);
      toast(`${form.businessName} ajouté.`);
      await load();
      if (data?.clientId) setOpenId(data.clientId);
    } catch (err: any) {
      setFormError(err?.response?.status === 409 ? 'Un client existe déjà avec cet e-mail.' : err?.response?.data?.error || 'La création a échoué.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-[1200px]">
      <ToastContainer toasts={toasts} remove={remove} />

      <PageHeader
        title="Clients"
        subtitle={loading && !items.length ? 'Chargement…' : `${counts.active ?? 0} actif${(counts.active ?? 0) > 1 ? 's' : ''} · ${eur(mrr)} par mois`}
        right={
          <>
            <IconBtn onClick={() => void load()} title="Actualiser">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </IconBtn>
            <GhostBtn onClick={() => { setForm(EMPTY_FORM); setFormError(''); setCreating(true); }}>
              <Plus size={13} /> <span className="sr-only sm:not-sr-only">Nouveau client</span>
            </GhostBtn>
          </>
        }
      />

      <div className="relative">
        <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: pro.textTer }} />
        <input
          type="search"
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Nom, contact, e-mail, ville ou numéro"
          aria-label="Rechercher un client"
          enterKeyHint="search"
          className="w-full h-12 pl-11 pr-11 rounded-2xl text-[14.5px] outline-none focus-visible:outline-none focus:border-white/25 [&::-webkit-search-cancel-button]:appearance-none"
          style={{ background: pro.panel, color: pro.text, border: `1px solid ${pro.border}` }}
        />
        {q && (
          <button onClick={() => setQ('')} aria-label="Effacer" className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 grid place-items-center" style={{ color: pro.textTer }}>
            <X size={15} />
          </button>
        )}
      </div>

      {/* Les états, comme des onglets : « À traiter » est celui qu'on ouvre le matin. */}
      <div className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto [scrollbar-width:none]">
        <div className="flex gap-1.5 w-max" role="tablist" aria-label="Filtrer par état">
          {FILTERS.map(f => {
            const active = filter === f.value;
            return (
              <button
                key={f.value}
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.value)}
                className="h-9 px-3.5 rounded-xl text-[12.5px] font-medium whitespace-nowrap transition-colors"
                style={{
                  background: active ? pro.text : 'rgba(255,255,255,0.03)',
                  color: active ? '#0B0B0D' : pro.textSec,
                  border: `1px solid ${active ? pro.text : pro.border}`,
                }}
              >
                {f.label}
                <span className="ml-1.5 tabular-nums" style={{ opacity: 0.6 }}>{counts[f.value] ?? 0}</span>
              </button>
            );
          })}
        </div>
      </div>

      <Card>
        {loading && !items.length ? (
          <div className="py-20 grid place-items-center"><Loader2 size={20} className="animate-spin" style={{ color: pro.textTer }} /></div>
        ) : failed ? (
          <div className="py-16 text-center">
            <p className="text-[14px]" style={{ color: pro.textSec }}>La liste n’a pas pu être chargée.</p>
            <button onClick={() => void load()} className="mt-3 text-[13px]" style={{ color: pro.text }}>Réessayer</button>
          </div>
        ) : shown.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-[14px]" style={{ color: pro.textSec }}>
              {debounced ? `Aucun client pour « ${debounced} ».` : filter === 'issue' ? 'Rien à traiter. Tout tourne.' : 'Aucun client ici.'}
            </p>
          </div>
        ) : (
          <>
            {/* En-têtes de colonnes : ordinateur seulement. */}
            <div
              className="hidden lg:grid grid-cols-[minmax(0,2.2fr)_110px_110px_90px_110px_100px_24px] gap-4 px-5 py-2.5 text-[11.5px] font-medium uppercase tracking-[0.06em]"
              style={{ color: pro.textTer, borderBottom: `1px solid ${pro.border}` }}
            >
              <span>Client</span><span>État</span><span>Forfait</span><span className="text-right">Appels 30 j</span><span>Dernier appel</span><span className="text-right">Mensuel</span><span />
            </div>
            <ul>
              {shown.map(c => {
                const st = statusOf(c.subscriptionStatus);
                return (
                  <li key={c.id} style={{ borderBottom: `1px solid ${pro.border}` }} className="last:border-0">
                    <button
                      type="button"
                      onClick={() => setOpenId(c.id)}
                      aria-label={`Ouvrir la fiche de ${c.businessName}`}
                      className="w-full text-left px-4 lg:px-5 py-3.5 transition-colors hover:bg-white/[0.03] active:bg-white/[0.05]
                                 flex items-center gap-3 lg:grid lg:grid-cols-[minmax(0,2.2fr)_110px_110px_90px_110px_100px_24px] lg:gap-4"
                    >
                      <span className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="w-10 h-10 shrink-0 grid place-items-center rounded-xl text-[13px] font-semibold"
                              style={{ background: 'rgba(255,255,255,0.06)', color: pro.text }} aria-hidden="true">
                          {initials(c.businessName)}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[14px] font-medium truncate" style={{ color: pro.text }}>{c.businessName}</span>
                          <span className="block text-[12px] truncate" style={{ color: pro.textTer }}>
                            {/* Sur téléphone, la ligne porte ce que les colonnes portent ailleurs. */}
                            <span className="lg:hidden">{[st.label, `${c.calls30d} appels`, c.city].filter(Boolean).join(' · ')}</span>
                            <span className="hidden lg:inline">{[c.contactName, c.city].filter(Boolean).join(' · ') || c.contactEmail}</span>
                          </span>
                        </span>
                      </span>
                      <span className="hidden lg:block"><Pill color={st.color}>{st.label}</Pill></span>
                      <span className="hidden lg:block text-[13px] capitalize" style={{ color: pro.textSec }}>{c.planType || '—'}</span>
                      <span className="hidden lg:block text-[13px] text-right tabular-nums" style={{ color: pro.text }}>{c.calls30d}</span>
                      <span className="hidden lg:block text-[13px]" style={{ color: pro.textSec }}>{ago(c.lastCallDate)}</span>
                      <span className="shrink-0 text-[13px] text-right tabular-nums" style={{ color: pro.text }}>{c.monthlyFee > 0 ? eur(c.monthlyFee) : '—'}</span>
                      <ChevronRight size={16} className="shrink-0" style={{ color: pro.textTer }} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      <ClientSheet
        clientId={openId}
        onClose={() => setOpenId(null)}
        onChanged={() => void load()}
        onDeleted={() => { setOpenId(null); void load(); }}
        notify={(m, k) => toast(m, k ?? 'success')}
      />

      {/* Créer un client à la main : le fondateur signe au téléphone, bien avant que le client ne crée son accès. */}
      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="Nouveau client"
        subtitle="Le compte peut exister avant que le client ne s’inscrive."
        footer={
          <div className="flex items-center justify-end gap-2">
            <GhostBtn onClick={() => setCreating(false)}>Annuler</GhostBtn>
            <button
              onClick={submitNewClient}
              disabled={saving}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-xl text-[12.5px] font-medium transition-[transform,opacity] active:scale-[0.97] disabled:opacity-40"
              style={{ background: '#fff', color: '#0a0a0a' }}
            >
              {saving && <Loader2 size={13} className="animate-spin" />} Créer le client
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {formError && <p role="alert" className="text-[13px]" style={{ color: pro.bad }}>{formError}</p>}
          <label className="block">
            <span className="text-[12px]" style={{ color: pro.textSec }}>Commerce *</span>
            <input className={fieldCls} style={fieldStyle} value={form.businessName} onChange={e => setForm({ ...form, businessName: e.target.value })} placeholder="Fiduciaire Dupont" />
          </label>
          <label className="block">
            <span className="text-[12px]" style={{ color: pro.textSec }}>E-mail du contact *</span>
            <input type="email" className={fieldCls} style={fieldStyle} value={form.contactEmail} onChange={e => setForm({ ...form, contactEmail: e.target.value })} placeholder="contact@exemple.be" />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[12px]" style={{ color: pro.textSec }}>Nom du contact</span>
              <input className={fieldCls} style={fieldStyle} value={form.contactName} onChange={e => setForm({ ...form, contactName: e.target.value })} />
            </label>
            <label className="block">
              <span className="text-[12px]" style={{ color: pro.textSec }}>Téléphone</span>
              <input type="tel" className={fieldCls} style={fieldStyle} value={form.contactPhone} onChange={e => setForm({ ...form, contactPhone: e.target.value })} placeholder="+32 470 12 34 56" />
            </label>
            <label className="block">
              <span className="text-[12px]" style={{ color: pro.textSec }}>Ville</span>
              <input className={fieldCls} style={fieldStyle} value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} />
            </label>
            <label className="block">
              <span className="text-[12px]" style={{ color: pro.textSec }}>Forfait</span>
              <select className={fieldCls} style={fieldStyle} value={form.planType} onChange={e => setForm({ ...form, planType: e.target.value })}>
                {PLAN_OPTIONS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
            </label>
          </div>
        </div>
      </Modal>
    </div>
  );
}
