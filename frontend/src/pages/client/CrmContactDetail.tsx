import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import api from '../../services/api';
import PageHeader from '../../components/dashboard/PageHeader';
import { usePortalT, type PortalKey } from '../../locales/portal';
import {
  ArrowLeft, Phone, Mail, MapPin, Globe, Star, Edit2,
  Phone as PhoneIcon, Mail as MailIcon, FileText, TrendingUp, MessageSquare,
  Calendar, Clock, CheckCircle, AlertCircle, Zap
} from '../../components/icons';

type TabKey = 'overview' | 'calls' | 'emails' | 'deals' | 'notes' | 'timeline';
type ActivityType = 'call' | 'email' | 'note' | 'deal_update' | 'sms';

interface ContactEnrichment {
  employees?: string;
  industry?: string;
  annualRevenue?: string;
  timezone?: string;
}

interface Contact {
  id: string;
  name: string;
  email: string;
  phone: string;
  status: string;
  leadScore: number;
  company: string;
  tags: string[];
  address: string;
  website: string;
  rating: number;
  createdAt: string;
  lastActivity: string;
  suggestedAction: string;
  enrichment: ContactEnrichment;
  notes: string;
}

interface TimelineEntry {
  id: string;
  type: ActivityType;
  description: string;
  timestamp: string;
  date: string;
}

interface Deal {
  id: string;
  title: string;
  value: number;
  stage: string;
  probability: number;
  closeDate: string;
}

const FALLBACK_CONTACT: Contact = {
  id: '?', name: '', email: '', phone: '',
  status: 'prospect', leadScore: 0, company: '', tags: [],
  address: '', website: '', rating: 0, createdAt: '', lastActivity: '',
  suggestedAction: '', enrichment: {}, notes: '',
};

const TYPE_CONFIG: Record<ActivityType, { icon: React.ElementType; bg: string; iconColor: string; label: PortalKey }> = {
  call:        { icon: PhoneIcon,    bg: 'bg-portal-raise',    iconColor: 'text-portal-ink',    label: 'crm.type.call' },
  email:       { icon: MailIcon,     bg: 'bg-portal-raise',  iconColor: 'text-portal-ink',  label: 'crm.type.email' },
  note:        { icon: FileText,     bg: 'bg-amber-400/[0.12]', iconColor: 'text-amber-300',  label: 'crm.type.note' },
  deal_update: { icon: TrendingUp,   bg: 'bg-emerald-400/[0.12]', iconColor: 'text-emerald-300', label: 'crm.type.update' },
  sms:         { icon: MessageSquare,bg: 'bg-sky-400/[0.12]',  iconColor: 'text-sky-300',  label: 'crm.type.sms' },
};

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  active:   { bg: 'bg-emerald-400/[0.12]', text: 'text-emerald-300' },
  prospect: { bg: 'bg-portal-raise',    text: 'text-portal-ink' },
  client:   { bg: 'bg-emerald-400/[0.12]',  text: 'text-emerald-300' },
  inactive: { bg: 'bg-portal-raise',   text: 'text-portal-sec' },
  lost:     { bg: 'bg-red-400/[0.12]',     text: 'text-red-300' },
};

/* Les clés de statut et d'étape sont celles de l'API. Elles s'affichaient
   telles quelles, en capitales: « PROSPECT », « QUALIFIED ». */
const STATUS_KEYS = new Set(['active', 'prospect', 'client', 'inactive', 'lost', 'new', 'qualified', 'appointment']);
const STAGE_KEYS = new Set(['new', 'qualified', 'appointment', 'client', 'inactive', 'lost']);

const STAGE_COLORS: Record<string, string> = {
  new: '#38BDF8', qualified: '#F5F5F7', appointment: '#f59e0b', client: '#22C55E', inactive: '#6b7280', lost: '#EF4444',
};

const TABS: TabKey[] = ['overview', 'calls', 'emails', 'deals', 'notes', 'timeline'];

/**
 * La fiche telle que la route la renvoie, traduite vers la forme que cet ecran
 * affiche deja.
 *
 * Les champs sans equivalent en base (note, site, enrichissement, action
 * suggeree) restent VIDES plutot que remplis d'a-peu-pres: le rendu les cache
 * quand ils le sont, et une fiche muette vaut mieux qu'une fiche qui invente.
 */
function toContact(row: any, locale: string, noName: string): Contact {
  return {
    id: row.id,
    name: row.name || noName,
    email: row.email || '',
    phone: row.phone || '',
    status: row.status || 'new',
    leadScore: row.leadScore ?? 0,
    company: row.niche || '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    address: row.address || '',
    website: '',
    rating: 0,
    createdAt: row.createdAt ? new Date(row.createdAt).toLocaleDateString(locale) : '',
    lastActivity: row.updatedAt ? new Date(row.updatedAt).toLocaleDateString(locale) : '',
    suggestedAction: '',
    enrichment: (row.enrichedData && typeof row.enrichedData === 'object') ? row.enrichedData : {},
    notes: row.notes || '',
  };
}

function toTimeline(rows: any[], locale: string): TimelineEntry[] {
  return (rows || []).map((a: any) => {
    const at = a.createdAt ? new Date(a.createdAt) : null;
    return {
      id: a.id,
      type: (['call', 'email', 'note', 'deal_update', 'sms'].includes(a.type) ? a.type : 'note') as ActivityType,
      description: a.description || '',
      timestamp: at ? at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : '',
      date: at ? at.toLocaleDateString(locale, { day: 'numeric', month: 'short' }) : '',
    };
  });
}

export default function CrmContactDetail() {
  const { id } = useParams<{ id: string }>();
  const { t, locale, number: num } = usePortalT();
  const statusLabel = (s: string) => STATUS_KEYS.has(s) ? t(`crm.status.${s}` as PortalKey) : s;
  const stageLabel = (s: string) => STAGE_KEYS.has(s) ? t(`crm.stage.${s}` as PortalKey) : s;

  /* Cet ecran affichait deux contacts en dur, Sarah Mitchell et James
     Kowalski, et n'importait meme pas `api`. Tant que le CRM etait vide, la
     demo ne genait personne; maintenant que les appels le remplissent, cliquer
     sur un vrai contact montrait la fiche d'un inconnu. */
  const [contact, setContact] = useState<Contact>({ ...FALLBACK_CONTACT, id: id || '?' });
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesState, setNotesState] = useState<'idle' | 'saved' | 'error'>('idle');

  /* Le bouton était un `type="submit"` sans formulaire et sans gestionnaire:
     on écrivait une note, on cliquait, rien ne partait et rien ne le disait.
     La route existait déjà (PUT /crm/contacts/:id accepte `notes`). */
  const saveNotes = async () => {
    if (!id) return;
    setSavingNotes(true);
    setNotesState('idle');
    try {
      await api.put(`/crm/contacts/${id}`, { notes });
      setNotesState('saved');
      setTimeout(() => setNotesState('idle'), 4000);
    } catch {
      setNotesState('error');
    } finally {
      setSavingNotes(false);
    }
  };

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    // La route renvoie deja le contact avec ses activites et ses affaires: une
    // seule requete, pas trois.
    api.get(`/crm/contacts/${id}`)
      .then(({ data }) => {
        if (cancelled) return;
        const mapped = toContact(data, locale, t('crm.noName'));
        setContact(mapped);
        setNotes(mapped.notes);
        setTimeline(toTimeline(data.activities, locale));
        setDeals((data.deals || []).map((d: any) => ({
          id: d.id,
          title: d.title || '',
          value: Number(d.value) || 0,
          stage: d.stage || 'new',
          probability: d.probability ?? 50,
          closeDate: d.closeDate ? new Date(d.closeDate).toLocaleDateString(locale) : '',
        })));
      })
      .catch(() => { /* la fiche de repli dit deja qu'on n'a rien trouve */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id, locale, t]);

  const sc = STATUS_COLORS[contact.status] || STATUS_COLORS.prospect;

  function scoreColor(score: number) {
    if (score >= 8) return 'text-emerald-300 bg-emerald-400/[0.12]';
    if (score >= 5) return 'text-amber-300 bg-amber-400/[0.12]';
    return 'text-red-300 bg-red-400/[0.12]';
  }

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="h-4 w-32 rounded bg-black/[0.06] animate-pulse" />
        <div className="h-40 rounded-2xl bg-black/[0.04] animate-pulse" />
        <div className="h-64 rounded-2xl bg-black/[0.04] animate-pulse" />
      </div>
    );
  }

  return (
    <div>
      {/* Retour, puis l'entête commune. La fiche portait un titre à elle,
          dans une carte peinte pour un fond CLAIR (`bg-white`, `#f5f5f7`)
          posée sur la coque sombre: un rectangle blanc au milieu du noir. */}
      <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="mb-5">
        <Link to="/dashboard/leads" className="inline-flex items-center gap-1.5 text-[13px] text-portal-sec hover:text-portal-ink transition-colors">
          <ArrowLeft size={14} aria-hidden="true" /> {t('crm.backLeads')}
        </Link>
      </motion.div>

      <PageHeader
        title={contact.name || t('crm.notFound')}
        subtitle={contact.company || undefined}
        action={
          <button
            type="button"
            onClick={() => setEditing(!editing)}
            aria-label={editing ? t('crm.cancelEdit') : t('crm.editContact')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium rounded-full border border-portal-line bg-portal-card text-portal-sec hover:text-portal-ink transition-colors"
          >
            <Edit2 size={13} aria-hidden="true" /> {editing ? t('crm.cancel') : t('crm.edit')}
          </button>
        }
        /* Ce qui identifie le contact tient lieu de rangée de chiffres: statut,
           score, étiquettes, puis ses coordonnées. */
        stats={
          <div className="space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-[12px] font-medium px-2 py-0.5 rounded-full ${sc.bg} ${sc.text}`}>
                {statusLabel(contact.status)}
              </span>
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-lg ${scoreColor(contact.leadScore)}`}>
                <Star size={10} className="inline mr-0.5" aria-hidden="true" />{contact.leadScore}/10
              </span>
              {contact.tags.map((tag: string) => (
                <span key={tag} className="text-[12px] px-2 py-0.5 rounded-md bg-portal-raise text-portal-sec font-medium">{tag}</span>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {([
                [contact.email, Mail],
                [contact.phone && contact.phone !== 'N/A' ? contact.phone : '', Phone],
                [contact.website, Globe],
                [contact.address, MapPin],
              ] as [string, typeof Mail][]).filter(([v]) => v).map(([v, Icon], i) => (
                <div key={i} className="flex items-center gap-2 px-3 py-2 rounded-2xl border border-portal-line bg-portal-card text-[13px]">
                  <Icon size={13} className="text-portal-sec" aria-hidden="true" />
                  <span className="text-portal-ink">{v}</span>
                </div>
              ))}
            </div>
          </div>
        }
      />

      {/* Tabs */}
      <div className="flex items-center gap-1 bg-portal-card border border-portal-line rounded-full p-1 mb-6 overflow-x-auto">
        {TABS.map(tab => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-[13px] font-medium rounded-full transition-colors whitespace-nowrap ${
              activeTab === tab ? 'bg-portal-ink text-portal-bg' : 'text-portal-sec hover:text-portal-ink'
            }`}>{t(`crm.tab.${tab}` as PortalKey)}</button>
        ))}
      </div>

      {/* Tab content */}
      <motion.div key={activeTab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>

        {/* OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            {/* Suggested next action */}
            <div className="rounded-2xl border border-portal-line-strong bg-portal-raise p-5">
              <div className="flex items-center gap-2 mb-2">
                <Zap size={16} className="text-portal-ink" />
                <span className="text-[13px] font-semibold text-portal-ink">{t('crm.nextAction')}</span>
              </div>
              <p className="text-[13px] text-portal-ink leading-relaxed">{contact.suggestedAction}</p>
            </div>

            {/* Two columns */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Contact info */}
              <div className="rounded-2xl border border-portal-line bg-portal-card p-5">
                <p className="text-xs font-medium text-portal-sec mb-4">{t('crm.details')}</p>
                <div className="space-y-3">
                  {[
                    { icon: Calendar, label: t('crm.addedOn'), value: contact.createdAt },
                    { icon: Clock,    label: t('crm.lastActivity'), value: contact.lastActivity },
                    { icon: Star,     label: t('crm.rating'), value: contact.rating ? `${contact.rating}/5` : t('crm.ratingNone') },
                  ].map(({ icon: Icon, label, value }) => (
                    <div key={label} className="flex items-center gap-3">
                      <Icon size={14} className="text-portal-sec" />
                      <span className="text-xs text-portal-sec w-24">{label}</span>
                      <span className="text-[13px] font-medium text-portal-ink">{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Enrichment data */}
              <div className="rounded-2xl border border-portal-line bg-portal-card p-5">
                <p className="text-xs font-medium text-portal-sec mb-4">{t('crm.enriched')}</p>
                <div className="space-y-3">
                  {Object.entries(contact.enrichment || {}).map(([key, val]) => (
                    <div key={key} className="flex items-center gap-3">
                      <CheckCircle size={14} className="text-emerald-500 flex-shrink-0" />
                      <span className="text-xs text-portal-sec w-24 capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
                      <span className="text-[13px] font-medium text-portal-ink">{val}</span>
                    </div>
                  ))}
                  {Object.keys(contact.enrichment || {}).length === 0 && (
                    <p className="text-[13px] text-portal-sec">{t('crm.enrichedNone')}</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* CALLS */}
        {activeTab === 'calls' && (
          <div className="space-y-2">
            {timeline.filter(a => a.type === 'call').length === 0 ? (
              <div className="py-12 text-center rounded-2xl border border-portal-line bg-portal-card">
                <PhoneIcon size={32} className="mx-auto text-portal-ter mb-3" />
                <p className="text-[13px] text-portal-sec">{t('crm.noCalls')}</p>
              </div>
            ) : timeline.filter(a => a.type === 'call').map((a: TimelineEntry) => (
              <div key={a.id} className="rounded-2xl border border-portal-line bg-portal-card px-5 py-4 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-portal-raise flex items-center justify-center flex-shrink-0">
                  <PhoneIcon size={14} className="text-portal-ink" />
                </div>
                <div>
                  <p className="text-[13px] font-medium text-portal-ink">{a.description}</p>
                  <p className="text-xs text-portal-sec mt-0.5">{a.date} · {a.timestamp}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* EMAILS */}
        {activeTab === 'emails' && (
          <div className="space-y-2">
            {timeline.filter(a => a.type === 'email').length === 0 ? (
              <div className="py-12 text-center rounded-2xl border border-portal-line bg-portal-card">
                <MailIcon size={32} className="mx-auto text-portal-ter mb-3" />
                <p className="text-[13px] text-portal-sec">{t('crm.noEmails')}</p>
              </div>
            ) : timeline.filter(a => a.type === 'email').map((a: TimelineEntry) => (
              <div key={a.id} className="rounded-2xl border border-portal-line bg-portal-card px-5 py-4 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                  <MailIcon size={14} className="text-portal-ink" />
                </div>
                <div>
                  <p className="text-[13px] font-medium text-portal-ink">{a.description}</p>
                  <p className="text-xs text-portal-sec mt-0.5">{a.date} · {a.timestamp}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* DEALS */}
        {activeTab === 'deals' && (
          <div className="space-y-2">
            {deals.length === 0 ? (
              <div className="py-12 text-center rounded-2xl border border-portal-line bg-portal-card">
                <TrendingUp size={32} className="mx-auto text-portal-ter mb-3" />
                <p className="text-[13px] text-portal-sec">{t('crm.noDeals')}</p>
              </div>
            ) : deals.map((d: Deal) => (
              <div key={d.id} className="rounded-2xl border border-portal-line bg-portal-card px-5 py-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[13px] font-semibold text-portal-ink">{d.title}</p>
                  <span className="text-[13px] font-semibold text-emerald-300">{num(d.value)} €</span>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-[12px] font-medium px-2 py-0.5 rounded-full"
                    style={{ background: `${STAGE_COLORS[d.stage]}20`, color: STAGE_COLORS[d.stage] }}>
                    {stageLabel(d.stage)}
                  </span>
                  <span className="text-xs text-portal-sec">{t('crm.probability', { n: d.probability })}</span>
                  <span className="text-xs text-portal-sec">{t('crm.closing', { date: d.closeDate })}</span>
                </div>
                <div className="mt-3 h-1.5 bg-portal-raise rounded-full overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${d.probability}%`, background: STAGE_COLORS[d.stage] }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* NOTES */}
        {activeTab === 'notes' && (
          <div className="rounded-2xl border border-portal-line bg-portal-card p-5">
            <p className="text-xs font-medium text-portal-sec mb-3">{t('crm.notes')}</p>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder={t('crm.notesPh')}
              rows={6}
              className="w-full px-4 py-3 text-[13px] rounded-xl border border-portal-line bg-portal-card text-portal-ink placeholder:text-white/25 focus:outline-none focus:ring-2 focus:ring-white/30 resize-none"
            />
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                onClick={saveNotes}
                disabled={savingNotes}
                className="px-4 py-2 text-xs font-medium text-portal-ink bg-transparent border border-portal-line-strong rounded-full hover:bg-portal-raise disabled:opacity-60 active:scale-[0.97] transition-transform">
                {savingNotes ? t('crm.saving') : t('crm.save')}
              </button>
              {notesState === 'saved' && (
                <span role="status" className="text-xs text-emerald-300">{t('crm.noteSaved')}</span>
              )}
              {notesState === 'error' && (
                <span role="alert" className="text-xs text-red-300">
                  {t('crm.saveFailed')}
                </span>
              )}
            </div>
          </div>
        )}

        {/* TIMELINE */}
        {activeTab === 'timeline' && (
          <div className="relative pl-6">
            <div className="absolute left-3 top-0 bottom-0 w-px bg-portal-raise" />
            {timeline.length === 0 ? (
              <div className="py-12 text-center rounded-2xl border border-portal-line bg-portal-card">
                <AlertCircle size={32} className="mx-auto text-portal-ter mb-3" />
                <p className="text-[13px] text-portal-sec">{t('crm.noActivity')}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {timeline.map((a: TimelineEntry, idx: number) => {
                  const cfg = TYPE_CONFIG[a.type] || TYPE_CONFIG.note;
                  const Icon = cfg.icon;
                  return (
                    <motion.div key={a.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: idx * 0.05 }}
                      className="relative flex gap-3">
                      <div className={`absolute -left-6 w-6 h-6 rounded-full ${cfg.bg} border-2 border-[#0A0A0A] flex items-center justify-center flex-shrink-0 shadow-sm`}>
                        <Icon size={11} className={cfg.iconColor} />
                      </div>
                      <div className="flex-1 rounded-2xl border border-portal-line bg-portal-card px-4 py-3">
                        <div className="flex items-center justify-between mb-1">
                          <span className={`text-[12px] font-medium px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.iconColor}`}>{t(cfg.label)}</span>
                          <span className="text-[12px] text-portal-sec">{a.date} · {a.timestamp}</span>
                        </div>
                        <p className="text-[12px] text-portal-sec leading-relaxed">{a.description}</p>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
