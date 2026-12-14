import { useCallback, useEffect, useState } from 'react';
import api from '../../services/api';
import { pro } from '../../styles/pro-theme';
import SlideSheet from '../ui/SlideSheet';
import ConfirmDialog from '../ui/ConfirmDialog';
import { Pill } from '../pro/ProBlocks';
import {
  Phone, Mail, ExternalLink, Trash2, Loader2, Check, Pencil, Clock, CalendarDays, Receipt, StickyNote, RefreshCw,
} from '../icons';

/**
 * La fiche d'un client, côté admin : où il en est, ce qu'il consomme, ce que
 * sa réceptionniste a fait, et les gestes qu'on peut faire sans passer par
 * Stripe. Le forfait, le prix et le statut d'abonnement ne s'éditent PAS ici
 * (ils vivent chez Stripe, voir `admin-client-control.ts`).
 */

export interface ClientOverview {
  client: {
    id: string; businessName: string; businessType?: string; contactName?: string; contactEmail?: string; contactPhone?: string | null;
    address?: string | null; city?: string | null; postalCode?: string | null; country?: string; vatNumber?: string | null;
    planType?: string; subscriptionStatus?: string; monthlyFee: number; setupFee: number;
    stripeCustomerId?: string | null; stripeSubscriptionId?: string | null;
    isTrial?: boolean; trialEndDate?: string | null;
    vapiPhoneNumber?: string | null; phoneSetupState?: string; phoneSetupReason?: string | null;
    transferNumber?: string | null; forwardingStatus?: string | null; forwardingType?: string | null;
    agentName?: string | null; agentLanguage?: string; calendarProvider?: string | null;
    monthlyMinutesQuota?: number | null; onboardingStatus?: string; lastCallDate?: string | null;
    notes?: string | null; createdAt: string; hasLogin: boolean;
  };
  usage: { calls30d: number; leads30d: number; minutesThisMonth: number; minutesQuota: number | null };
  recentCalls: Array<{ id: string; createdAt: string; callerNumber?: string | null; callerName?: string | null; durationSeconds?: number | null; summary?: string | null; isLead: boolean; bookingRequested: boolean }>;
  upcomingBookings: Array<{ id: string; customerName: string; bookingDate: string; bookingTime?: string | null; serviceType?: string | null }>;
  payments: Array<{ id: string; amount: number; status: string; paymentType: string; createdAt: string; failureReason?: string | null }>;
}

export const STATUS: Record<string, { label: string; color: 'ok' | 'warn' | 'bad' | 'neutral' | 'info' }> = {
  active: { label: 'Actif', color: 'ok' },
  trialing: { label: 'Essai', color: 'info' },
  trial_expired: { label: 'Essai fini', color: 'warn' },
  past_due: { label: 'Impayé', color: 'bad' },
  unpaid: { label: 'Impayé', color: 'bad' },
  incomplete: { label: 'Paiement incomplet', color: 'bad' },
  canceled: { label: 'Résilié', color: 'neutral' },
  paused: { label: 'En pause', color: 'neutral' },
};
export const statusOf = (s?: string) => STATUS[s ?? ''] ?? { label: s || 'Inconnu', color: 'neutral' as const };

const LINE: Record<string, string> = {
  none: 'Pas de ligne', shared: 'Ligne partagée', provisioning: 'Dossier en cours', active: 'Ligne dédiée', failed: 'Ligne en échec',
};
const LANG: Record<string, string> = { fr: 'Français', en: 'Anglais', nl: 'Néerlandais' };

const day = (iso?: string | null) => iso ? new Date(iso).toLocaleDateString('fr-BE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const dayTime = (iso: string) => new Date(iso).toLocaleString('fr-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const eur = (n: number) => `${Math.round(n).toLocaleString('fr-BE')} €`;
const tel = (p?: string | null) => (p ? `tel:${p.replace(/[^\d+]/g, '')}` : null);

function Section({ title, icon: Icon, children, action }: { title: string; icon?: typeof Clock; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="py-5" style={{ borderTop: `1px solid ${pro.border}` }}>
      <div className="mb-3 flex items-center gap-2">
        {Icon && <Icon size={14} style={{ color: pro.textTer }} aria-hidden="true" />}
        <h3 className="text-[12px] font-medium uppercase tracking-[0.06em]" style={{ color: pro.textTer }}>{title}</h3>
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </section>
  );
}

function Line({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-[13px]">
      <dt style={{ color: pro.textSec }}>{k}</dt>
      <dd className="min-w-0 text-right break-words" style={{ color: pro.text }}>{v ?? '—'}</dd>
    </div>
  );
}

const smallBtn = 'inline-flex items-center justify-center gap-1.5 h-10 sm:h-8 px-3 rounded-lg text-[12.5px] transition-[transform,background-color] duration-150 active:scale-[0.97] hover:bg-white/[0.07] disabled:opacity-40';
const smallBtnStyle = { background: 'rgba(255,255,255,0.04)', border: `1px solid ${pro.border}`, color: pro.text };
const inputCls = 'w-full h-10 px-3 rounded-lg text-[13.5px] outline-none focus-visible:outline-none focus:border-white/25';
const inputStyle = { background: 'rgba(255,255,255,0.04)', border: `1px solid ${pro.border}`, color: pro.text };

const EDIT_FIELDS: Array<{ key: string; label: string; type?: string }> = [
  { key: 'businessName', label: 'Commerce' },
  { key: 'contactName', label: 'Contact' },
  { key: 'contactPhone', label: 'Téléphone', type: 'tel' },
  { key: 'agentName', label: 'Nom de l’agent' },
  { key: 'address', label: 'Adresse' },
  { key: 'postalCode', label: 'Code postal' },
  { key: 'city', label: 'Ville' },
  { key: 'vatNumber', label: 'TVA' },
  { key: 'monthlyMinutesQuota', label: 'Minutes par mois', type: 'number' },
];

interface Props {
  clientId: string | null;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: () => void;
  notify: (message: string, kind?: 'success' | 'error') => void;
}

export default function ClientSheet({ clientId, onClose, onChanged, onDeleted, notify }: Props) {
  const [data, setData] = useState<ClientOverview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    if (!clientId) return;
    setError('');
    try {
      const { data } = await api.get(`/admin/clients/${clientId}/overview`);
      setData(data);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Fiche indisponible.');
    }
  }, [clientId]);

  useEffect(() => {
    setData(null); setEditing(false); setNote('');
    void load();
  }, [load]);

  const c = data?.client;

  const startEdit = () => {
    if (!c) return;
    const f: Record<string, string> = {};
    for (const { key } of EDIT_FIELDS) {
      const v = (c as any)[key];
      f[key] = v == null ? '' : String(v);
    }
    setForm(f);
    setEditing(true);
  };

  const save = async () => {
    if (!c) return;
    const body: Record<string, unknown> = {};
    for (const { key } of EDIT_FIELDS) {
      const before = (c as any)[key] == null ? '' : String((c as any)[key]);
      if ((form[key] ?? '') !== before) body[key] = key === 'monthlyMinutesQuota' ? (form[key] === '' ? null : Number(form[key])) : form[key];
    }
    if (!Object.keys(body).length) { setEditing(false); return; }
    setBusy('save');
    try {
      await api.patch(`/admin/clients/${c.id}`, body);
      notify('Fiche enregistrée.', 'success');
      setEditing(false);
      await load();
      onChanged();
    } catch (err: any) {
      notify(err?.response?.data?.error || 'Enregistrement impossible.', 'error');
    } finally { setBusy(null); }
  };

  const extend = async (days: number) => {
    if (!c) return;
    setBusy(`trial${days}`);
    try {
      await api.post(`/admin/clients/${c.id}/extend-trial`, { days });
      notify(`Essai prolongé de ${days} jours.`, 'success');
      await load(); onChanged();
    } catch (err: any) {
      notify(err?.response?.data?.error || 'Prolongation impossible.', 'error');
    } finally { setBusy(null); }
  };

  const addNote = async () => {
    if (!c || !note.trim()) return;
    setBusy('note');
    try {
      const { data: out } = await api.post(`/admin/clients/${c.id}/notes`, { note });
      setData(d => d ? { ...d, client: { ...d.client, notes: out.notes } } : d);
      setNote('');
    } catch (err: any) {
      notify(err?.response?.data?.error || 'Note non enregistrée.', 'error');
    } finally { setBusy(null); }
  };

  const retryPayment = async () => {
    if (!c) return;
    setBusy('retry');
    try {
      await api.post(`/clients/${c.id}/retry-payment`);
      notify('Paiement relancé chez Stripe.', 'success');
      await load(); onChanged();
    } catch (err: any) {
      notify(err?.response?.data?.error || 'Relance impossible.', 'error');
    } finally { setBusy(null); }
  };

  const remove = async () => {
    if (!c) return;
    setBusy('delete');
    try {
      await api.delete(`/admin/clients/${c.id}`);
      notify(`${c.businessName} supprimé.`, 'success');
      setConfirmDelete(false);
      onDeleted();
    } catch (err: any) {
      notify(err?.response?.data?.error || 'Suppression impossible.', 'error');
    } finally { setBusy(null); }
  };

  const st = statusOf(c?.subscriptionStatus);
  const trialLeft = c?.trialEndDate ? Math.ceil((new Date(c.trialEndDate).getTime() - Date.now()) / 86_400_000) : null;
  const unpaid = ['past_due', 'unpaid', 'incomplete'].includes(c?.subscriptionStatus ?? '');
  const quota = data?.usage.minutesQuota;
  const used = data?.usage.minutesThisMonth ?? 0;

  return (
    <>
      <SlideSheet
        open={!!clientId}
        onClose={onClose}
        title={c?.businessName || 'Client'}
        subtitle={c ? [c.contactName, c.city].filter(Boolean).join(' · ') || undefined : undefined}
        width="w-[560px]"
      >
        {error ? (
          <div className="py-10 text-center">
            <p className="text-[13.5px]" style={{ color: pro.textSec }}>{error}</p>
            <button type="button" onClick={() => void load()} className={`${smallBtn} mt-3`} style={smallBtnStyle}>
              <RefreshCw size={13} /> Réessayer
            </button>
          </div>
        ) : !c || !data ? (
          <div className="py-16 grid place-items-center"><Loader2 size={20} className="animate-spin" style={{ color: pro.textTer }} /></div>
        ) : (
          <div className="-mt-2">
            {/* Les gestes de tous les jours, en tête. */}
            <div className="flex flex-wrap items-center gap-2 pb-5">
              <Pill color={st.color}>{st.label}</Pill>
              {c.planType && <Pill color="neutral">{c.planType}</Pill>}
              <div className="w-full sm:w-auto sm:ml-auto flex flex-wrap gap-2">
                {tel(c.contactPhone) && <a href={tel(c.contactPhone)!} className={smallBtn} style={smallBtnStyle}><Phone size={13} /> Appeler</a>}
                {c.contactEmail && <a href={`mailto:${c.contactEmail}`} className={smallBtn} style={smallBtnStyle}><Mail size={13} /> Écrire</a>}
                {c.stripeCustomerId && (
                  <a href={`https://dashboard.stripe.com/customers/${c.stripeCustomerId}`} target="_blank" rel="noreferrer" className={smallBtn} style={smallBtnStyle}>
                    <ExternalLink size={13} /> Stripe
                  </a>
                )}
              </div>
            </div>

            {/* Ce qui demande une action passe avant le reste. */}
            {(unpaid || c.phoneSetupState === 'failed' || (trialLeft !== null && trialLeft <= 3 && c.subscriptionStatus !== 'active')) && (
              <div className="mb-5 flex flex-col gap-2 rounded-xl p-3.5" style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${pro.border}` }}>
                {unpaid && (
                  <div className="flex flex-wrap items-center gap-2 text-[13px]" style={{ color: pro.text }}>
                    <span className="flex-1 min-w-[180px]">Paiement en échec chez Stripe.</span>
                    {c.stripeCustomerId && (
                      <button type="button" onClick={retryPayment} disabled={!!busy} className={smallBtn} style={smallBtnStyle}>
                        {busy === 'retry' ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Relancer le paiement
                      </button>
                    )}
                  </div>
                )}
                {c.phoneSetupState === 'failed' && (
                  <p className="text-[13px]" style={{ color: pro.text }}>Ligne en échec{c.phoneSetupReason ? ` : ${c.phoneSetupReason}` : '.'}</p>
                )}
                {trialLeft !== null && trialLeft <= 3 && c.subscriptionStatus !== 'active' && (
                  <p className="text-[13px]" style={{ color: pro.text }}>
                    {trialLeft > 0 ? `L’essai finit dans ${trialLeft} jour${trialLeft > 1 ? 's' : ''}.` : 'L’essai est terminé.'}
                  </p>
                )}
              </div>
            )}

            <Section title="Activité">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { k: 'Appels, 30 j', v: data.usage.calls30d },
                  { k: 'Leads, 30 j', v: data.usage.leads30d },
                  { k: quota ? `Minutes sur ${quota}` : 'Minutes ce mois', v: used },
                ].map(x => (
                  <div key={x.k} className="rounded-xl px-3 py-2.5" style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${pro.border}` }}>
                    <p className="text-[17px] font-semibold tabular-nums" style={{ color: pro.text }}>{x.v}</p>
                    <p className="text-[11.5px] mt-0.5" style={{ color: pro.textTer }}>{x.k}</p>
                  </div>
                ))}
              </div>
              {quota ? (
                <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }} aria-hidden="true">
                  <div className="h-full rounded-full" style={{ width: `${Math.min(100, (used / quota) * 100)}%`, background: used > quota ? pro.bad : pro.text }} />
                </div>
              ) : null}
            </Section>

            <Section title="Abonnement">
              <dl>
                <Line k="Statut" v={st.label} />
                <Line k="Forfait" v={c.planType || '—'} />
                <Line k="Mensuel" v={c.monthlyFee > 0 ? eur(c.monthlyFee) : '—'} />
                {(c.isTrial || c.trialEndDate) && <Line k="Fin d’essai" v={day(c.trialEndDate)} />}
                <Line k="Client depuis" v={day(c.createdAt)} />
                <Line k="Accès au portail" v={c.hasLogin ? 'Compte créé' : 'Pas encore inscrit'} />
              </dl>
              {!c.stripeSubscriptionId && (c.isTrial || c.subscriptionStatus === 'trialing' || c.subscriptionStatus === 'trial_expired') && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {[7, 14].map(d => (
                    <button key={d} type="button" onClick={() => void extend(d)} disabled={!!busy} className={smallBtn} style={smallBtnStyle}>
                      {busy === `trial${d}` ? <Loader2 size={13} className="animate-spin" /> : <Clock size={13} />} Prolonger de {d} jours
                    </button>
                  ))}
                </div>
              )}
              <p className="mt-2 text-[11.5px]" style={{ color: pro.textTer }}>
                Forfait et prix se changent dans Stripe : ce qui est écrit ici doit rester ce qui est prélevé.
              </p>
            </Section>

            <Section title="Réceptionniste">
              <dl>
                <Line k="Ligne" v={`${LINE[c.phoneSetupState ?? 'none'] ?? c.phoneSetupState}${c.vapiPhoneNumber ? ` · ${c.vapiPhoneNumber}` : ''}`} />
                <Line k="Renvoi" v={c.forwardingStatus ? `${c.forwardingStatus}${c.forwardingType ? ` (${c.forwardingType})` : ''}` : 'Non vérifié'} />
                <Line k="Transfert vers" v={c.transferNumber || 'Aucun'} />
                <Line k="Agent" v={[c.agentName, LANG[c.agentLanguage ?? ''] ?? c.agentLanguage].filter(Boolean).join(' · ') || '—'} />
                <Line k="Agenda" v={c.calendarProvider || 'Non connecté'} />
                <Line k="Dernier appel" v={c.lastCallDate ? dayTime(c.lastCallDate) : 'Aucun'} />
              </dl>
            </Section>

            <Section title="Derniers appels" icon={Phone}>
              {data.recentCalls.length === 0 ? (
                <p className="text-[13px]" style={{ color: pro.textSec }}>Aucun appel reçu pour l’instant.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.recentCalls.map(call => (
                    <li key={call.id} className="rounded-xl px-3 py-2.5" style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${pro.border}` }}>
                      <div className="flex items-center gap-2 text-[12px]" style={{ color: pro.textSec }}>
                        <span className="truncate">{call.callerName || call.callerNumber || 'Numéro masqué'}</span>
                        {call.isLead && <Pill color="ok">Lead</Pill>}
                        {call.bookingRequested && <Pill color="info">RDV</Pill>}
                        <span className="ml-auto shrink-0 tabular-nums">{dayTime(call.createdAt)}{call.durationSeconds ? ` · ${Math.round(call.durationSeconds / 60) || 1} min` : ''}</span>
                      </div>
                      {call.summary && <p className="mt-1 text-[13px] leading-snug line-clamp-2" style={{ color: pro.text }}>{call.summary}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Rendez-vous à venir" icon={CalendarDays}>
              {data.upcomingBookings.length === 0 ? (
                <p className="text-[13px]" style={{ color: pro.textSec }}>Aucun rendez-vous à venir.</p>
              ) : (
                <ul className="flex flex-col">
                  {data.upcomingBookings.map(b => (
                    <li key={b.id} className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
                      <span className="truncate" style={{ color: pro.text }}>{b.customerName}{b.serviceType ? ` · ${b.serviceType}` : ''}</span>
                      <span className="shrink-0 tabular-nums" style={{ color: pro.textSec }}>{day(b.bookingDate)}{b.bookingTime ? ` ${b.bookingTime}` : ''}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Paiements" icon={Receipt}>
              {data.payments.length === 0 ? (
                <p className="text-[13px]" style={{ color: pro.textSec }}>Aucun paiement enregistré.</p>
              ) : (
                <ul className="flex flex-col">
                  {data.payments.map(p => (
                    <li key={p.id} className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
                      <span style={{ color: pro.textSec }}>{day(p.createdAt)}</span>
                      <span className="truncate" style={{ color: p.status === 'failed' ? pro.bad : pro.textSec }}>
                        {p.status === 'succeeded' || p.status === 'paid' ? 'Payé' : p.status === 'failed' ? `Échec${p.failureReason ? ` : ${p.failureReason}` : ''}` : p.status}
                      </span>
                      <span className="shrink-0 tabular-nums" style={{ color: pro.text }}>{eur(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Notes" icon={StickyNote}>
              {c.notes ? (
                <p className="mb-3 text-[13px] leading-relaxed whitespace-pre-wrap" style={{ color: pro.text }}>{c.notes}</p>
              ) : (
                <p className="mb-3 text-[13px]" style={{ color: pro.textSec }}>Aucune note.</p>
              )}
              <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void addNote(); }}>
                <label htmlFor="client-note" className="sr-only">Ajouter une note</label>
                <input id="client-note" value={note} onChange={e => setNote(e.target.value)} placeholder="Ajouter une note datée" className={inputCls} style={inputStyle} />
                <button type="submit" disabled={!note.trim() || busy === 'note'} className={smallBtn} style={{ ...smallBtnStyle, height: 40 }}>
                  {busy === 'note' ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Ajouter
                </button>
              </form>
            </Section>

            <Section
              title="Coordonnées"
              icon={Pencil}
              action={!editing ? <button type="button" onClick={startEdit} className={smallBtn} style={smallBtnStyle}>Modifier</button> : null}
            >
              {editing ? (
                <form className="flex flex-col gap-3" onSubmit={e => { e.preventDefault(); void save(); }}>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {EDIT_FIELDS.map(f => (
                      <label key={f.key} className="block">
                        <span className="text-[12px]" style={{ color: pro.textSec }}>{f.label}</span>
                        <input
                          type={f.type ?? 'text'}
                          inputMode={f.type === 'number' ? 'numeric' : undefined}
                          value={form[f.key] ?? ''}
                          onChange={e => setForm(x => ({ ...x, [f.key]: e.target.value }))}
                          className={`${inputCls} mt-1`}
                          style={inputStyle}
                        />
                      </label>
                    ))}
                  </div>
                  <p className="text-[11.5px]" style={{ color: pro.textTer }}>
                    L’e-mail du contact ne se change pas ici : c’est lui qui rattache le client à son compte.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setEditing(false)} className={smallBtn} style={smallBtnStyle}>Annuler</button>
                    <button type="submit" disabled={busy === 'save'} className={smallBtn} style={{ background: '#fff', color: '#0a0a0a' }}>
                      {busy === 'save' && <Loader2 size={13} className="animate-spin" />} Enregistrer
                    </button>
                  </div>
                </form>
              ) : (
                <dl>
                  <Line k="E-mail" v={c.contactEmail} />
                  <Line k="Téléphone" v={c.contactPhone} />
                  <Line k="Adresse" v={[c.address, c.postalCode, c.city].filter(Boolean).join(', ') || '—'} />
                  <Line k="TVA" v={c.vatNumber} />
                  <Line k="Métier" v={c.businessType} />
                </dl>
              )}
            </Section>

            <Section title="Zone sensible">
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className={smallBtn}
                style={{ ...smallBtnStyle, color: pro.bad }}
              >
                <Trash2 size={13} /> Supprimer ce client
              </button>
            </Section>
          </div>
        )}
      </SlideSheet>

      <ConfirmDialog
        open={confirmDelete}
        title={`Supprimer ${c?.businessName ?? 'ce client'} ?`}
        message="Sa fiche, ses appels, ses rendez-vous et son accès au portail sont effacés. L’abonnement Stripe, lui, n’est pas résilié : fais-le dans Stripe d’abord."
        confirmLabel="Supprimer"
        danger
        loading={busy === 'delete'}
        onConfirm={() => void remove()}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
