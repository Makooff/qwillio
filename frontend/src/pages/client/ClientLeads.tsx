import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users, Phone, Mail, X, ChevronRight, StickyNote, Star, List, Columns3,
  UserPlus, PhoneCall, CheckCircle2, XCircle, ArrowUpDown, ArrowUp, ArrowDown, Download,
} from '../../components/icons';
import { downloadServerCsv } from '../../utils/download-csv';
import { fetchLive } from '../../services/liveData';
import { loadLeadDirectory } from '../../services/leadDirectory';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';
import api from '../../services/api';
import SentimentBadge from '../../components/client-dashboard/SentimentBadge';
import Pagination from '../../components/client-dashboard/Pagination';
import EmptyState from '../../components/client-dashboard/EmptyState';
import { formatDateTime } from '../../utils/format';
import CallMessage, { type CallMessageData } from '../../components/client/CallMessage';
import PageHeader from '../../components/dashboard/PageHeader';
import SlideOver from '../../components/client-dashboard/SlideOver';
import PhoneActions from '../../components/client-dashboard/PhoneActions';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import Button from '../../components/ui/Button';
import { ds } from '../../styles/design-system';
import { LEAD_STATUS_ORDER, leadStatusStyle, type LeadStatusKey } from '../../components/dashboard/leadStatus';
import { mergeLeadsAndContacts, leadStatusOf, phoneMatches, type ContactLike, type LeadRow } from '../../components/dashboard/leadRows';
import { invalidateLive } from '../../services/liveData';
import LocationFilter from '../../components/client-dashboard/LocationFilter';
import { usePortalT, type PortalKey } from '../../locales/portal';

type ViewMode = 'table' | 'kanban';
type LeadStatus = '' | 'new' | 'contacted' | 'converted' | 'lost';
type SortKey = 'name' | 'status' | 'score' | 'createdAt';
type SortDir = 'asc' | 'desc';

/* Les couleurs et les libellés viennent d'un seul endroit, partagé avec le
   reste du tableau de bord: ils étaient écrits ici ET dans le CRM. */
const KANBAN_COLS = LEAD_STATUS_ORDER;

/* L'icône de chaque état pour la rangée de chiffres. Elle vit ICI et non dans
   `leadStatus.ts`: ce module est une table de COULEURS et de libellés, partagée
   avec le CRM et les badges de rangée, où aucune icône n'est rendue. La lui
   ajouter obligerait tous ses consommateurs à en dépendre pour rien. */
const LEAD_STAT_ICON: Record<LeadStatusKey, typeof UserPlus> = {
  new: UserPlus,
  contacted: PhoneCall,
  converted: CheckCircle2,
  lost: XCircle,
};

interface Lead {
  id: string;
  callerName: string;
  callerNumber: string;
  nameCollected: string;
  phoneCollected: string;
  emailCollected: string;
  leadStatus: string;
  leadScore: number | null;
  sentiment: string;
  summary: string;
  message?: CallMessageData | null;
  notes: string;
  tags: string[];
  createdAt: string;
  identityKey?: string;
  contactId?: string | null;
  callIds?: string[];
  callCount?: number;
}

interface PaginationState {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export default function ClientLeads() {
  const navigate = useNavigate();
  const { t, locale } = usePortalT();
  const stLabel = (k: LeadStatusKey) => t(`leads.st.${k}` as PortalKey);
  /* `leadRows` rend « Inconnu » quand rien ne nomme la ligne. */
  const shownName = (n: string) => (n === 'Inconnu' ? t('common.unknown') : n);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ total: 0, page: 1, limit: 50, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewMode>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<LeadStatus>('');
  const [showFilters, setShowFilters] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [contacts, setContacts] = useState<ContactLike[]>([]);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  /* Poste, vue tableau: fiche à côté de la liste. Le kanban garde la fiche
     par-dessus, ses quatre colonnes ont besoin de toute la largeur. */
  const { isDesktop, isMobile } = useBreakpoint();
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [contactsUnavailable, setContactsUnavailable] = useState(false);
  const requestId = useRef(0);
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  /* L'export part du serveur: les leads GROUPÉS par numéro comme la liste,
     filtre `?phone=` compris, sur toutes les pages. */
  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadServerCsv('/my-dashboard/leads/export.csv', { phone: phoneParam || undefined, locationId: locationParam || undefined }, 'qwillio-leads.csv');
    } catch {
      toast.add(t('leads.exportError'), 'error');
    } finally {
      setExporting(false);
    }
  };

  /* `?phone=`: le lead d'UN numéro, filtré par le serveur (lien posé par le
     calendrier des rendez-vous, 15/09/2026). */
  const [searchParams, setSearchParams] = useSearchParams();
  const phoneParam = (searchParams.get('phone') ?? '').trim();
  const locationParam = (searchParams.get('locationId') ?? '').trim();

  const fetchLeads = useCallback(async () => {
    const current = ++requestId.current;
    setLoading(true);
    setLoadError('');
    try {
      const directory = await loadLeadDirectory<Lead>(async path => path.startsWith('/crm/')
        ? (await api.get(path)).data
        : fetchLive(path, { force: true }), phoneParam, locationParam);
      if (current !== requestId.current) return;
      setLeads(directory.leads);
      setContacts(directory.contacts);
      setContactsUnavailable(directory.contactsUnavailable);
      setSelectedLead(selected => selected
        ? directory.leads.find(l => l.id === selected.id || l.callIds?.includes(selected.id)) ?? selected
        : null);
    } catch {
      if (current === requestId.current) setLoadError(t('leads.loadError'));
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [phoneParam, locationParam]);

  useEffect(() => { fetchLeads(); return () => { requestId.current++; }; }, [fetchLeads]);
  useEffect(() => { setNoteText(selectedLead?.notes ?? ''); }, [selectedLead?.id, selectedLead?.notes]);

  const handleStatusChange = async (leadId: string, status: string) => {
    try {
      await api.put(`/my-dashboard/leads/${leadId}/status`, { status });
      setLeads((prev) => prev.map((l) => l.id === leadId ? { ...l, leadStatus: status } : l));
      if (selectedLead?.id === leadId) setSelectedLead((p) => p ? { ...p, leadStatus: status } : p);
      /* Le cache tient une copie des leads: l'invalider pour que les autres
         pages (et le retour ici) relisent le statut qu'on vient d'écrire. */
      invalidateLive('/my-dashboard/leads');
      await fetchLeads();
    } catch {
      toast.add(t('leads.statusError'), 'error');
    }
  };

  const handleSaveNote = async (leadId: string) => {
    setSavingNote(true);
    try {
      await api.put(`/my-dashboard/leads/${leadId}/notes`, { notes: noteText });
      setLeads((prev) => prev.map((l) => l.id === leadId ? { ...l, notes: noteText } : l));
      if (selectedLead?.id === leadId) setSelectedLead((p) => p ? { ...p, notes: noteText } : p);
      invalidateLive('/my-dashboard/leads');
      await fetchLeads();
    } catch {
      toast.add(t('leads.noteError'), 'error');
    } finally {
      setSavingNote(false);
    }
  };


  /* La liste unique: les leads, enrichis de leur contact, PUIS les contacts
     qui n'ont pas d'appel à eux (saisis à la main, importés). Sans ce second
     paquet, fermer la page Contacts les ferait simplement disparaître. */
  const rows: LeadRow<Lead>[] = useMemo(() => {
    /* Avec ?phone=, le serveur filtre les appels mais renvoie toutes les
       fiches: sans ce filtre, la fusion injecterait des contacts orphelins
       sans rapport avec le numéro demandé. */
    const relevant = phoneParam
      ? contacts.filter(c => phoneMatches(c.phone, phoneParam))
      : contacts;
    return mergeLeadsAndContacts(leads, relevant);
  }, [leads, contacts, phoneParam]);

  const filteredLeads = useMemo(() => {
    const filtered = rows.filter(r => {
      if (search) {
        const q = search.toLowerCase();
        if (!r.name.toLowerCase().includes(q) &&
            !r.phone.toLowerCase().includes(q) &&
            !r.email.toLowerCase().includes(q) &&
            !r.tags.some(t => t.toLowerCase().includes(q))) return false;
      }
      if (statusFilter && r.status !== statusFilter) return false;
      return true;
    });

    /* Le tri suit l'ordre du pipeline pour le statut (nouveau → contacté →
       converti → perdu), pas l'ordre alphabétique, qui dirait « converti »
       avant « contacté » sans raison. Le score vide tombe en bas quel que soit
       le sens: on ne remonte pas ce qu'on ne connaît pas devant ce qu'on sait. */
    const statusRank: Record<string, number> = { new: 0, contacted: 1, converted: 2, lost: 3 };
    filtered.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') {
        cmp = a.name.localeCompare(b.name, locale);
      } else if (sortKey === 'status') {
        cmp = (statusRank[a.status] ?? 99) - (statusRank[b.status] ?? 99);
      } else if (sortKey === 'score') {
        if (a.score == null && b.score != null) return 1;
        if (a.score != null && b.score == null) return -1;
        const sa = a.score ?? -1;
        const sb = b.score ?? -1;
        cmp = sa - sb;
      } else if (sortKey === 'createdAt') {
        cmp = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      }
      return sortDir === 'desc' ? -cmp : cmp;
    });
    return filtered;
  }, [rows, search, statusFilter, sortKey, sortDir]);

  const totalPages = Math.ceil(filteredLeads.length / pagination.limit);
  const currentPage = Math.min(pagination.page, Math.max(totalPages, 1));
  const pagedLeads = filteredLeads.slice((currentPage - 1) * pagination.limit, currentPage * pagination.limit);
  useEffect(() => { setPagination(p => ({ ...p, page: 1 })); }, [search, statusFilter, sortKey, sortDir, phoneParam]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir(key === 'name' ? 'asc' : 'desc'); }
  };

  const SortIcon = ({ k }: { k: SortKey }) => {
    if (sortKey !== k) return <ArrowUpDown size={12} className="text-portal-sec" aria-hidden="true" />;
    return sortDir === 'asc'
      ? <ArrowUp size={12} className="text-portal-ink" aria-hidden="true" />
      : <ArrowDown size={12} className="text-portal-ink" aria-hidden="true" />;
  };

  const statCounts = {
    total: rows.length,
    new: rows.filter(r => r.status === 'new').length,
    contacted: rows.filter(r => r.status === 'contacted').length,
    converted: rows.filter(r => r.status === 'converted').length,
    lost: rows.filter(r => r.status === 'lost').length,
  };

  return (
    <div>
      <PageHeader
        title={t('leads.title')}
        /* Le compte porte sur les LIGNES, pas sur la pagination des seuls
           appels: la liste contient aussi les fiches sans appel. */
        subtitle={phoneParam ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <span>{t('leads.fromNumber', { phone: phoneParam })}</span>
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className="inline-flex h-6 items-center gap-1 rounded-full bg-portal-raise px-2.5 text-[12px] text-white hover:bg-portal-strong transition-colors"
            >
              <X size={11} aria-hidden="true" /> {t('leads.all')}
            </button>
          </span>
        ) : rows.length === 1 ? t('leads.subOne') : t('leads.subMany', { n: rows.length })}
        action={
          <div className="flex items-center gap-2">
          <LocationFilter />
          <button
            type="button"
            onClick={() => { void handleExport(); }}
            disabled={exporting}
            aria-label={t('leads.exportAria')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-portal-ink bg-portal-raise hover:bg-portal-strong rounded-full transition-colors disabled:opacity-40"
          >
            <Download size={15} aria-hidden="true" />
            {exporting ? t('leads.preparing') : t('leads.exportCsv')}
          </button>
          <div className="flex items-center gap-1 rounded-full border border-portal-line bg-portal-card p-1">
            <button onClick={() => setView('table')} aria-label={t('leads.viewList')}
              className={`px-3 py-1.5 rounded-full transition-colors ${view === 'table' ? 'bg-portal-ink text-portal-bg' : 'text-portal-sec hover:text-portal-ink'}`}
            >
              <List size={14} />
            </button>
            <button onClick={() => setView('kanban')} aria-label={t('leads.viewKanban')}
              className={`px-3 py-1.5 rounded-full transition-colors ${view === 'kanban' ? 'bg-portal-ink text-portal-bg' : 'text-portal-sec hover:text-portal-ink'}`}
            >
              <Columns3 size={14} />
            </button>
          </div>
          </div>
        }
        /* Le pipeline passe par la MEME rangee que les autres pages: ses
           cellules filtrent, ce que la rangee sait faire, au lieu d'etre une
           grammaire de plus. */
        kpis={[
          { label: t('leads.total'), value: statCounts.total, icon: Users, onClick: () => setStatusFilter(''), active: statusFilter === '' },
          ...LEAD_STATUS_ORDER.map(st => ({
            label: stLabel(st.key),
            value: statCounts[st.key],
            color: st.color,
            /* Chaque cellule porte son icône (demande utilisateur): seule
               « Total » en avait une, et une rangée où une cellule sur cinq
               est illustrée se lit comme une erreur, pas comme une hiérarchie.
               Les quatre disent l'ÉTAPE, pas l'objet: on entre (UserPlus), on
               appelle (PhoneCall), ça aboutit (CheckCircle2) ou non (XCircle).
               Le vocabulaire est déjà celui du reste de l'app: le vert du
               transfert vérifié, le rouge de la déconnexion. */
            icon: LEAD_STAT_ICON[st.key as LeadStatusKey],
            onClick: () => setStatusFilter(st.key as LeadStatus),
            active: statusFilter === st.key,
          })),
        ]}
        search={{
          value: search,
          onChange: setSearch,
          placeholder: t('leads.searchPh'),
          label: t('leads.searchLabel'),
        }}
        filters={{
          open: showFilters,
          onToggle: () => setShowFilters(!showFilters),
          count: statusFilter ? 1 : 0,
          children: (
            <div className="space-y-4">
              <fieldset>
                <legend className="text-xs text-portal-sec mb-1.5">{t('leads.pipelineStatus')}</legend>
                <div className="flex flex-wrap gap-1.5">
                  {(['', 'new', 'contacted', 'converted', 'lost'] as const).map((f) => {
                    const label = f === '' ? t('leads.allF') : stLabel(leadStatusStyle(f).key);
                    const sc = f === '' ? null : leadStatusStyle(f);
                    const active = statusFilter === f;
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setStatusFilter(f)}
                        aria-pressed={active}
                        className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors ${
                          active
                            ? 'bg-portal-ink text-portal-bg'
                            : 'bg-portal-field text-portal-sec hover:bg-portal-raise'
                        }`}
                      >
                        {sc && !active && (
                          <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: sc.color }} />
                        )}
                        {label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          ),
        }}
      />

      {loadError && <div role="alert" className="mb-4 text-[13px] text-red-400">{loadError} <button onClick={() => fetchLeads()}>{t('common.retry')}</button></div>}
      {contactsUnavailable && <div role="alert" className="mb-4 text-[13px] text-amber-400">{t('leads.crmDown')}</div>}
      <div className={isDesktop && view === 'table' && selectedLead ? 'grid grid-cols-[minmax(0,1fr)_400px] gap-6 items-start' : undefined}>
      <div className="min-w-0">
      {loading ? (
        <div role="status" aria-label={t('leads.loading')} aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 px-5 py-3.5 border-b border-portal-line">
              <div className="w-9 h-9 rounded-lg bg-portal-raise animate-pulse flex-shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-44 rounded bg-portal-raise animate-pulse" />
                <div className="h-3 w-28 rounded bg-portal-field animate-pulse" />
              </div>
              <div className="h-5 w-14 rounded-full bg-portal-field animate-pulse" />
            </div>
          ))}
        </div>
      ) : filteredLeads.length === 0 ? (
        <EmptyState icon={Users} title={t('leads.emptyTitle')} description={t('leads.emptyDesc')} />
      ) : view === 'table' ? (
        <>
          {/* En-tête de tri, même grammaire que la page Appels: une colonne
              triée porte sa flèche (mauve), les autres leur double-flèche
              grise, et le clic change de colonne ou inverse le sens.
              L'en-tête et les lignes partagent LA MÊME GRILLE à colonnes
              fixes (avatar, nom, statut, score, tonalité, date, chevron):
              en flex avec des largeurs différentes (gap-6 contre gap-3, pas
              d'avatar dans l'en-tête), « Statut », « Score » et « Date » ne
              tombaient jamais au-dessus de leur contenu (retour utilisateur).
              « Tonalité » n'est pas triable, donc pas un bouton. */}
          <div
            className="hidden md:grid grid-cols-[36px_minmax(0,1fr)_110px_76px_88px_150px_16px] items-center gap-3 px-5 py-2.5 text-xs text-portal-sec font-medium border-b border-portal-line mb-1"
            role="row"
          >
            <span aria-hidden="true" />
            <button
              type="button"
              onClick={() => toggleSort('name')}
              className="flex items-center gap-1 min-w-0 hover:text-portal-ink text-left"
            >
              {t('leads.col.name')} <SortIcon k="name" />
            </button>
            <button
              type="button"
              onClick={() => toggleSort('status')}
              className="flex items-center gap-1 hover:text-portal-ink text-left"
            >
              {t('leads.col.status')} <SortIcon k="status" />
            </button>
            <button
              type="button"
              onClick={() => toggleSort('score')}
              className="flex items-center gap-1 hover:text-portal-ink text-left"
            >
              {t('leads.col.score')} <SortIcon k="score" />
            </button>
            <span>{t('leads.col.tone')}</span>
            <button
              type="button"
              onClick={() => toggleSort('createdAt')}
              className="flex items-center gap-1 hover:text-portal-ink text-left"
            >
              {t('leads.col.date')} <SortIcon k="createdAt" />
            </button>
            <span aria-hidden="true" />
          </div>

          <div>
            {pagedLeads.map((r, idx) => {
              const sc = leadStatusStyle(r.status);
              return (
                <motion.div key={r.id} initial={{ opacity: 0, y: 6, x: 4 }} animate={{ opacity: 1, y: 0, x: 0 }} transition={{ delay: Math.min(idx * 0.02, 0.3), ease: [0.16, 1, 0.3, 1] }}
                  className={`border-b border-portal-line last:border-b-0 hover:bg-portal-field cursor-pointer group transition-colors rounded-lg ${isDesktop && r.lead && selectedLead?.id === r.lead.id ? 'bg-portal-field' : ''}`}
                  /* Un appel ouvre son panneau (notes, statut, résumé). Une
                     fiche sans appel ouvre le détail CRM, qui est le seul
                     endroit où elle existe. */
                  onClick={() => {
                    if (r.lead) { setSelectedLead(r.lead); setNoteText(r.lead.notes || ''); }
                    else if (r.contactId) navigate(`/dashboard/crm/${r.contactId}`);
                  }}
                >
                  {/* Même grille que l'en-tête à partir de md (flex dessous):
                      les pastilles tombent exactement sous « Statut », « Score »,
                      « Tonalité » et « Date ». Les tags vivent dans la colonne
                      du nom, la seule élastique. */}
                  <div className="flex items-center gap-3 px-5 py-3.5 md:grid md:grid-cols-[36px_minmax(0,1fr)_110px_76px_88px_150px_16px]">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                      style={{ background: `${sc.color}1a` }}
                    >
                      <Users size={16} style={{ color: sc.color }} aria-hidden="true" />
                    </div>
                    <div className="flex-1 min-w-0 md:flex md:items-center md:gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-portal-ink truncate">{shownName(r.name)}</p>
                        <p className="text-[12px] text-portal-sec truncate">
                          {r.phone}
                          {r.email && ` · ${r.email}`}
                          {/* D'où vient la ligne: sans ça, une fiche saisie à la
                              main se lit comme un appel qu'on n'a jamais reçu. */}
                          {!r.lead && ` · ${t('leads.record')}`}
                          {(r.callCount ?? 0) > 1 && <span className="ml-2">{t('leads.calls', { n: r.callCount ?? 0 })}</span>}
                        </p>
                      </div>
                      {r.tags.slice(0, 2).map(t => (
                        <span key={t} className="hidden lg:inline flex-shrink-0 text-[12px] px-2 py-0.5 rounded-md bg-portal-raise text-portal-sec font-medium">{t}</span>
                      ))}
                    </div>
                    <span className={`justify-self-start text-[12px] font-medium px-2 py-0.5 rounded-full ${sc.pill}`}>
                      {stLabel(sc.key)}
                    </span>
                    {r.score != null ? (
                      <div className="hidden sm:flex items-center gap-1">
                        <Star size={12} className="text-portal-ink" aria-hidden="true" />
                        <span className="text-xs font-medium text-portal-ink">{r.score}/10</span>
                      </div>
                    ) : <span aria-hidden="true" className="hidden sm:block" />}
                    <div className="justify-self-start hidden md:block">
                      {r.lead && <SentimentBadge sentiment={r.lead.sentiment} />}
                    </div>
                    {r.createdAt ? (
                      <span className="text-[12px] text-portal-sec hidden md:inline">{formatDateTime(r.createdAt, locale)}</span>
                    ) : <span aria-hidden="true" className="hidden md:block" />}
                    {isMobile
                      ? <PhoneActions compact number={r.phone} />
                      : <ChevronRight size={14} className="text-portal-ter group-hover:text-portal-ink transition-colors" />}
                  </div>
                </motion.div>
              );
            })}
          </div>
          <div className="mt-4">
            <Pagination page={currentPage} totalPages={totalPages} total={filteredLeads.length}
              onPageChange={page => setPagination(p => ({ ...p, page }))} label="leads"
            />
          </div>
        </>
      ) : (
        /* Kanban */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {KANBAN_COLS.map(col => {
            const items = filteredLeads.filter(r => r.status === col.key);
            return (
              <div key={col.key}>
                <div className="flex items-center gap-2 mb-3 px-1">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ background: col.color }} />
                  <span className="text-[13px] font-semibold text-portal-ink">{stLabel(col.key)}</span>
                  <span className="text-xs text-portal-sec bg-portal-raise px-2 py-0.5 rounded-full">{items.length}</span>
                </div>
                <div className="space-y-2 min-h-[200px] rounded-xl bg-portal-card border border-portal-line p-2">
                  {items.map(r => (
                    <motion.div key={r.id} layout
                      className="rounded-2xl bg-portal-card border border-portal-line p-3.5 cursor-pointer hover:border-portal-line-strong transition-colors"
                      onClick={() => {
                        if (r.lead) { setSelectedLead(r.lead); setNoteText(r.lead.notes || ''); }
                        else if (r.contactId) navigate(`/dashboard/crm/${r.contactId}`);
                      }}
                    >
                      <p className="text-[13px] font-semibold text-portal-ink truncate mb-1">{shownName(r.name)}</p>
                      <p className="text-[12px] text-portal-sec mb-2 truncate">{r.phone}</p>
                      <div className="flex items-center justify-between">
                        {r.lead ? <SentimentBadge sentiment={r.lead.sentiment} /> : <span className="text-[12px] text-portal-sec">{t('leads.record')}</span>}
                        {r.score != null && (
                          <span className="text-[12px] font-medium text-portal-ink">{r.score}/10</span>
                        )}
                      </div>
                    </motion.div>
                  ))}
                  {items.length === 0 && (
                    <p className="text-xs text-portal-sec text-center py-8">{t('leads.nobodyHere')}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      </div>
      {/* Lead detail slide-over. Voile, panneau et clavier partagés avec la
          fiche d'appel (SlideOver) — le comportement Echap/Tab/défilement ne
          se copie plus entre les deux écrans. */}
      <AnimatePresence>
        {selectedLead && (
          <SlideOver key={isDesktop && view === 'table' ? 'inline' : 'overlay'} variant={isDesktop && view === 'table' ? 'inline' : 'overlay'} title={t('leads.details')} onClose={() => setSelectedLead(null)}>
            <div className="p-6 space-y-5">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-amber-400/10 flex items-center justify-center">
                    <Users size={22} className="text-portal-ter" />
                  </div>
                  <div>
                    <p className="text-base font-semibold text-portal-ink">{selectedLead.callerName || selectedLead.nameCollected || t('common.unknown')}</p>
                    <p className="text-[12.5px] text-portal-sec mt-0.5">{formatDateTime(selectedLead.createdAt, locale)}</p>
                  </div>
                </div>

                <PhoneActions number={selectedLead.phoneCollected || selectedLead.callerNumber} />

                <div className="flex flex-wrap gap-2">
                  {(selectedLead.callerNumber || selectedLead.phoneCollected) && <Button variant="subtle" size="sm" onClick={() => navigate(`/dashboard/calls?phone=${encodeURIComponent(selectedLead.callerNumber || selectedLead.phoneCollected)}`)}>
                    {t('leads.history', { n: selectedLead.callCount ?? 1 })}
                  </Button>}
                  {selectedLead.contactId && <Button variant="subtle" size="sm" onClick={() => navigate(`/dashboard/crm/${selectedLead.contactId}`)}>{t('leads.crmRecord')}</Button>}
                </div>

                <div className="space-y-2">
                  {(selectedLead.callerNumber || selectedLead.phoneCollected) && (
                    <div className="flex items-center gap-3 rounded-xl bg-portal-field px-4 py-3">
                      <Phone size={14} className="text-portal-sec" />
                      <span className="text-[13px] text-portal-ink">{selectedLead.phoneCollected || selectedLead.callerNumber}</span>
                    </div>
                  )}
                  {selectedLead.emailCollected && (
                    <div className="flex items-center gap-3 rounded-xl bg-portal-field px-4 py-3">
                      <Mail size={14} className="text-portal-sec" />
                      <span className="text-[13px] text-portal-ink">{selectedLead.emailCollected}</span>
                    </div>
                  )}
                </div>

                {selectedLead.leadScore != null && (
                  <div>
                    <p className="text-xs text-portal-sec mb-2">{t('leads.score')}</p>
                    <div className="flex items-center gap-3">
                      <div className="flex-1 h-2.5 bg-portal-raise rounded-full overflow-hidden">
                        <div className="h-full bg-portal-ink rounded-full"
                          style={{ width: `${selectedLead.leadScore * 10}%` }}
                        />
                      </div>
                      <span className="text-lg font-medium text-portal-ink">{selectedLead.leadScore}/10</span>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <span className="text-xs text-portal-sec">{t('leads.sentiment')}</span>
                  <SentimentBadge sentiment={selectedLead.sentiment} />
                </div>

                {/* Pipeline status */}
                <div>
                  <p className="text-xs text-portal-sec mb-2">{t('leads.pipelineStatus')}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {KANBAN_COLS.map(col => {
                      const isActive = leadStatusOf(selectedLead) === col.key;
                      const sc = col;
                      return (
                        <button key={col.key} onClick={() => handleStatusChange(selectedLead.id, col.key)}
                          className={`px-3 py-2 text-xs font-medium rounded-full border transition-colors ${
                            isActive
                              ? `${sc.pill} ${sc.border}`
                              : 'bg-portal-field border-portal-line text-portal-sec hover:bg-portal-raise'
                          }`}
                        >
                          {stLabel(col.key)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <CallMessage message={selectedLead.message} />

                {selectedLead.summary && (
                  <div>
                    <p className="text-xs text-portal-sec mb-2">{t('leads.callSummary')}</p>
                    <p className="text-[13px] text-portal-ink leading-relaxed bg-portal-field rounded-xl p-4">{selectedLead.summary}</p>
                  </div>
                )}

                {/* Notes */}
                <div>
                  <p className="text-xs text-portal-sec mb-2 flex items-center gap-1">
                    <StickyNote size={12} /> {t('leads.notes')}
                  </p>
                  <textarea
                    value={noteText}
                    onChange={e => setNoteText(e.target.value)}
                    placeholder={t('leads.notesPh')}
                    maxLength={5000}
                    rows={3}
                    /* `ds.inputCls`: la classe de champ canonique du portail
                       (settings), au lieu d'un hex codé en dur. */
                    className={`${ds.inputCls} resize-none`}
                  />
                  <Button
                    size="sm"
                    className="mt-2"
                    onClick={() => handleSaveNote(selectedLead.id)}
                    disabled={savingNote}
                  >
                    {savingNote ? t('leads.saving') : t('leads.save')}
                  </Button>
                </div>
            </div>
          </SlideOver>
        )}
      </AnimatePresence>
      </div>
      <ToastContainer toasts={toast.toasts} remove={toast.remove} />
    </div>
  );
}
