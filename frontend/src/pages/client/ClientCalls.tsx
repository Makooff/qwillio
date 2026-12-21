import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Phone, Download, CheckCircle2,
  ArrowUpDown, ArrowUp, ArrowDown, X, Clock, Users, ChevronRight,
/* Icônes: la façade coolicons, pas lucide-react en direct (le dashboard est
   passé aux coolicons partout). Données: le cache `liveData` arrivé sur master,
   qui sert la page depuis la mémoire pendant que l'animation joue. Les deux
   changements sont orthogonaux, on garde les deux. */
} from '../../components/icons';
import { fetchLive, peekLive, subscribeLive, subscribeLiveFast, invalidateLive } from '../../services/liveData';
import SentimentBadge from '../../components/client-dashboard/SentimentBadge';
import SlideOver from '../../components/client-dashboard/SlideOver';
import Pagination from '../../components/client-dashboard/Pagination';
import EmptyState from '../../components/client-dashboard/EmptyState';
import LiveCalls from '../../components/client-dashboard/LiveCalls';
import TransferFunnel from '../../components/client-dashboard/TransferFunnel';
import RecordingPlayer from '../../components/client-dashboard/RecordingPlayer';
import PhoneActions from '../../components/client-dashboard/PhoneActions';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { formatDuration, formatDateTime } from '../../utils/format';
import { downloadServerCsv } from '../../utils/download-csv';
import CallerErasure from '../../components/client/CallerErasure';
import PageHeader from '../../components/dashboard/PageHeader';
import { parseTranscript } from '../../utils/transcript';
import LocationFilter from '../../components/client-dashboard/LocationFilter';
import { usePortalT, type PortalI18n, type PortalKey } from '../../locales/portal';

// ── Types ──────────────────────────────────────────────────────────────────

interface Call {
  id: string;
  callerNumber: string;
  callerName: string;
  durationSeconds: number;
  sentiment: string;
  /* `in-progress` pendant l'appel, `completed` après. La ligne existe en base
     dès le décroché, donc un appel en cours est DÉJÀ dans cette liste — il n'a
     simplement ni sentiment ni durée. L'écran doit le dire, sinon « Neutre »
     fait croire à une conversation terminée qui n'a pas encore eu lieu. */
  status: string;
  outcome: string;
  summary: string;
  createdAt: string;
  isLead: boolean;
  bookingRequested: boolean;
  bookingDetails: string | Record<string, unknown> | null;
  emailCollected: string;
  leadScore: number | null;
  recordingUrl: string;
  /* Le transcript est renvoyé par `/my-dashboard/calls` depuis toujours (la
     requête ne pose aucun `select`, elle rend la ligne entière), mais aucun
     écran ne l'affichait: le site promettait « résumé, transcript et
     enregistrement », et le portail n'en montrait que deux sur trois. */
  transcript: string | null;
  /* Exposé par la même réponse (la ligne est rendue entière). `id` peut être
     un identifiant de remplacement posé par le backend pendant que l'appel
     est en cours ; `vapiCallId` (salle LiveKit) est stable de bout en bout.
     C'est lui qui identifie la ligne et la fiche: remplacer l'id serveur ne
     ferme pas la fiche ouverte et ne fait pas « clignoter » la ligne. */
  vapiCallId?: string | null;
}

/* Identité stable d'une ligne: la salle d'appel si connue, l'id sinon. */
const rowKey = (call: Call): string => call.vapiCallId ?? call.id;

interface Overview {
  calls?: { total: number; avgDuration: number };
  sentiment?: { positive: number; neutral: number; negative: number };
  leads?: { thisMonth: number };
}

interface PaginationState {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

type SortKey = 'createdAt' | 'durationSeconds' | 'callerName' | 'sentiment';
type SortDir = 'asc' | 'desc';

// ── Styles ─────────────────────────────────────────────────────────────────

/* Champ de date du panneau de filtres: même langue que `ds.inputCls`
   (design-system), en plus compact. Les valeurs sont les tokens sombres du
   portail, pas un hex codé en dur. */
const dateCls = [
  'px-3 py-1.5 text-xs rounded-lg outline-none transition-colors',
  'bg-portal-field border border-portal-line text-portal-ink',
  'focus:border-portal-line-strong',
].join(' ');

/* Le résultat de l'appel est une valeur de base, pas une phrase: la fiche
   affichait « Lead_captured » tel quel, souligne comprise, dans une page
   française. La liste des valeurs vient de client-call.service.ts. */
function outcomeLabel(t: PortalI18n['t'], outcome: string | null | undefined): string {
  /* Les valeurs sont EXACTEMENT celles que le service demande au modèle
     (client-call.service.ts): les inventer laisserait passer la valeur brute
     pour les cas les plus courants. `booking_made` est le rendez-vous PRIS;
     une demande de rendez-vous, elle, vit dans `bookingRequested` et n'est pas
     un résultat d'appel. */
  const known = ['booking_made', 'info_provided', 'message_taken', 'transferred', 'complaint', 'missed', 'other', 'spam', 'lead_captured'];
  if (!outcome) return t('common.notSet');
  return known.includes(outcome) ? t(`calls.outcome.${outcome}` as PortalKey) : outcome.replace(/_/g, ' ');
}

// ── Component ──────────────────────────────────────────────────────────────

export default function ClientCalls() {
  const { t, locale, number: num } = usePortalT();
  const [calls, setCalls] = useState<Call[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({
    total: 0, page: 1, limit: 20, totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<Overview | null>(null);

  const [search, setSearch] = useState('');
  /* La recherche part au SERVEUR (`q`), une fois la frappe posée: filtrer la
     page chargée ne voyait que vingt appels, et un appel de la semaine
     dernière répondait « aucun résultat ». */
  const [query, setQuery] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim().length >= 2 ? search.trim() : ''), 350);
    return () => clearTimeout(t);
  }, [search]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  /* `?phone=`: les appels d'UN numéro, filtrés par le serveur et non par la
     recherche locale, qui ne voit qu'une page. C'est le lien que pose le
     calendrier des rendez-vous (15/09/2026). */
  const [searchParams, setSearchParams] = useSearchParams();
  const phoneParam = (searchParams.get('phone') ?? '').trim();
  const locationParam = (searchParams.get('locationId') ?? '').trim();
  const [sentimentFilter, setSentimentFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  /* LA FICHE SUIT SA LIGNE. On ne stocke pas l'objet cliqué (une photographie
     figée au moment du clic): on garde l'identifiant et on retrouve la ligne
     dans la liste À JOUR. Quand l'appel en cours passe à « completed », la
     boucle live réinjecte la page, et la fiche DÉJÀ OUVERTE révèle durée,
     sentiment, résultat et résumé — sans la fermer ni actualiser à la main. */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedCall = selectedId ? calls.find(c => rowKey(c) === selectedId) ?? null : null;
  /* `?id=` vient de l'aperçu (« Activité récente »): l'appel cliqué s'ouvre
     directement au lieu de laisser la liste seule. Le paramètre porte l'id de
     la ligne, la fiche se repère par `rowKey`: on accepte les deux. Une fois
     ouvert, il est retiré de l'adresse pour qu'un retour ne le rouvre pas. */
  const idParam = (searchParams.get('id') ?? '').trim();
  useEffect(() => {
    if (!idParam || calls.length === 0) return;
    const hit = calls.find(c => c.id === idParam || rowKey(c) === idParam);
    if (!hit) return;
    setSelectedId(rowKey(hit));
    const next = new URLSearchParams(searchParams);
    next.delete('id');
    setSearchParams(next, { replace: true });
  }, [idParam, calls]); // eslint-disable-line react-hooks/exhaustive-deps
  /* Poste: la fiche s'ouvre À CÔTÉ de la liste (vue scindée), et une autre
     ligne cliquée la remplace. Téléphone et tablette: fiche par-dessus. */
  const { isDesktop } = useBreakpoint();
  const split = isDesktop && !!selectedCall;

  /* L'ADRESSE DE LA LISTE, calculée une fois pour toutes.
     Elle servait deux fois dans `fetchCalls` (lecture + cache), et elle sert
     maintenant aussi à l'abonnement live : les deux DOIVENT viser la même clé,
     sinon le rafraîchissement automatique écrirait dans un cache que personne
     ne lit et la liste resterait figée. La dériver ici rend la divergence
     impossible au lieu de la laisser à la vigilance. */
  const buildKey = (page: number) => `/my-dashboard/calls?${(() => {
    const params = new URLSearchParams({ page: String(page), limit: '20' });
    if (sentimentFilter) params.set('sentiment', sentimentFilter);
    if (dateFrom) params.set('startDate', dateFrom);
    if (dateTo) params.set('endDate', dateTo);
    if (phoneParam) params.set('phone', phoneParam);
    if (locationParam) params.set('locationId', locationParam);
    if (query) params.set('q', query);
    return params;
  })()}`;
  const listKey = buildKey(1);

  /* LA PAGE AFFICHÉE. L'abonnement live doit suivre cette page-là: quand
     l'utilisateur lit la page 2, un rafraîchissement de la page 1 (la clé que
     la boucle de fond garde chaude) ne doit pas remplacer ce qu'il lit —
     avant, `onUpdate` écrivait les données de la page 1 dans l'écran sans
     se soucier de la page courante. */
  const [page, setPage] = useState(1);
  const activeKey = buildKey(page);
  /* Le ref permet à une réponse qui arrive APRÈS un changement de filtre ou
     de page de se regarder annuler: la requête partie pour l'ancienne clé se
     termine, voit que ce n'est plus l'adresse affichée, et n'écrit rien.
     Sans lui, un réseau lent remettait les anciens filtres à l'écran. */
  const activeKeyRef = useRef(activeKey);
  activeKeyRef.current = activeKey;

  const fetchCalls = useCallback(async (p = 1) => {
    setPage(p);
    const key = buildKey(p);
    // Whatever is cached goes on screen first. Coming back to this tab with the
    // same filters should show the list, then quietly correct it — not blank it
    // and spin while the same answer comes back.
    const held = peekLive<{ data?: Call[]; pagination?: PaginationState }>(key);
    if (held) {
      setCalls(held.data || []);
      if (held.pagination) setPagination(held.pagination);
    }
    setLoading(!held);

    try {
      const data = await fetchLive<{ data?: Call[]; pagination?: PaginationState }>(key);
      // GARDE ANTI-STALE: entre l'envoi et la réponse, l'utilisateur a pu
      // changer de page ou de filtre (donc de clé). Une réponse pour une
      // adresse qui n'est plus affichée ne doit rien écrire — c'était la
      // cause « les filtres semblent ne pas s'appliquer ».
      if (activeKeyRef.current !== key) return;
      setCalls(data.data || []);
      setPagination(data.pagination || { total: 0, page: 1, limit: 20, totalPages: 0 });
    } catch {
      // calls unavailable — the cached list, if any, stays on screen
    } finally {
      setLoading(false);
    }
  }, [sentimentFilter, dateFrom, dateTo, phoneParam, locationParam, query, listKey]);

  /* LA LISTE SE MET À JOUR VITE, y compris pour un appel en cours.
     L'abonnement RAPIDE (~2 s) ne couvre que la clé de la page AFFICHÉE et
     pendant que la page est montée: l'utilisateur qui regarde un appel
     vivant voit la fin de l'appel dans les deux secondes, pas après 25 s.
     Les clés historiques (autres pages, autres filtres) restent sur la
     cadence lente de la boucle de fond — aucune requête toutes les 2 s pour
     une page qu'on ne regarde plus. À chaque tick, fetchLive partagé: une
     requête en cours sert tout le monde, jamais deux requêtes empilées.

     Les retours de focus/online restent gérés par la boucle de fond
     (refreshAllLive), qui couvre cette clé aussi puisqu'elle est live. */
  useEffect(() => {
    const onUpdate = (fresh: { data?: Call[]; pagination?: PaginationState }) => {
      setCalls(fresh.data || []);
      if (fresh.pagination) setPagination(fresh.pagination);
    };
    return subscribeLiveFast<{ data?: Call[]; pagination?: PaginationState }>(activeKey, onUpdate);
  }, [activeKey]);

  useEffect(() => { fetchCalls(1); }, [fetchCalls]);

  useEffect(() => {
    const held = peekLive<Record<string, unknown>>('/my-dashboard/overview');
    if (held) setOverview(held as never);
    return subscribeLive<Record<string, unknown>>('/my-dashboard/overview', next => setOverview(next as never));
  }, []);

  /* Le fichier vient du serveur, avec LES MÊMES filtres que la liste et sur
     toutes les pages, et non plus des vingt lignes chargées. */
  const handleExport = async () => {
    setExporting(true);
    setExportError(null);
    try {
      await downloadServerCsv('/my-dashboard/calls/export.csv', {
        sentiment: sentimentFilter || undefined,
        startDate: dateFrom || undefined,
        endDate: dateTo || undefined,
        phone: phoneParam || undefined,
        locationId: locationParam || undefined,
        q: query || undefined,
      }, 'qwillio-appels.csv');
    } catch {
      setExportError(t('calls.exportError'));
    } finally {
      setExporting(false);
    }
  };

  const clearFilters = () => {
    setSentimentFilter('');
    setDateFrom('');
    setDateTo('');
    setSearch('');
  };

  const hasActiveFilters = !!(sentimentFilter || dateFrom || dateTo || search);

  const sortedCalls = useMemo(() => {
    /* Le filtre de recherche est appliqué par le serveur (`q`); ici on ne fait que trier. */
    const filtered = [...calls];

    filtered.sort((a, b) => {
      /* UN APPEL EN COURS RESTE EN TÊTE, QUEL QUE SOIT LE TRI.
         Il n'a ni durée ni sentiment : trié par durée il tomberait au fond
         (0 seconde), trié par sentiment il s'enterrerait sous les « positif ».
         Or c'est la seule ligne qui bouge et la seule qui demande un regard
         maintenant. Le tri choisi classe les appels terminés ; celui qui sonne
         passe devant. */
      const liveA = a.status === 'in-progress' ? 1 : 0;
      const liveB = b.status === 'in-progress' ? 1 : 0;
      if (liveA !== liveB) return liveB - liveA;

      let cmp = 0;
      if (sortKey === 'createdAt') {
        cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      } else if (sortKey === 'durationSeconds') {
        cmp = (a.durationSeconds || 0) - (b.durationSeconds || 0);
      } else if (sortKey === 'callerName') {
        cmp = (a.callerName || '').localeCompare(b.callerName || '');
      } else if (sortKey === 'sentiment') {
        cmp = (a.sentiment || '').localeCompare(b.sentiment || '');
      }
      return sortDir === 'desc' ? -cmp : cmp;
    });

    return filtered;
  }, [calls, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('desc'); }
  };

  const SortIcon = ({ k }: { k: SortKey }) => {
    if (sortKey !== k) return <ArrowUpDown size={12} className="text-portal-sec" aria-hidden="true" />;
    return sortDir === 'asc'
      ? <ArrowUp size={12} className="text-portal-ink" aria-hidden="true" />
      : <ArrowDown size={12} className="text-portal-ink" aria-hidden="true" />;
  };

  const totalCalls = overview?.calls?.total ?? 0;
  const avgDuration = overview?.calls?.avgDuration ?? 0;
  const sentimentTotal =
    (overview?.sentiment?.positive ?? 0) +
    (overview?.sentiment?.neutral ?? 0) +
    (overview?.sentiment?.negative ?? 0);
  const positiveRate =
    sentimentTotal > 0
      ? Math.round(((overview?.sentiment?.positive ?? 0) / sentimentTotal) * 100)
      : 0;
  const leadsMonth = overview?.leads?.thisMonth ?? 0;

  /* Le contenu du panneau de filtres. Son enveloppe (depliage, carte, bord)
     appartient a l'entete commune: seule la page sait ce qu'elle filtre. */
  const FILTER_PANEL = (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4">
                <fieldset>
                  <legend className="text-xs text-portal-sec mb-1.5">{t('calls.sentiment')}</legend>
                  <div className="flex gap-1">
                    {(['', 'positive', 'neutral', 'negative'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setSentimentFilter(f)}
                        aria-pressed={sentimentFilter === f}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                          sentimentFilter === f
                            ? 'bg-portal-ink text-portal-bg'
                            : 'bg-portal-field text-portal-sec hover:bg-portal-raise'
                        }`}
                      >
                        {t(f ? (`calls.f.${f}` as PortalKey) : 'calls.f.all')}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <div>
                  <label className="text-xs text-portal-sec mb-1.5 block" htmlFor="date-from">{t('calls.from')}</label>
                  <input
                    id="date-from"
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className={dateCls}
                  />
                </div>
                <div>
                  <label className="text-xs text-portal-sec mb-1.5 block" htmlFor="date-to">{t('calls.to')}</label>
                  <input
                    id="date-to"
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className={dateCls}
                  />
                </div>
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-xs text-portal-ink hover:underline flex items-center gap-1"
                >
                  <X size={12} aria-hidden="true" /> {t('calls.clearFilters')}
                </button>
              )}
    </div>
  );

  return (
    <div>
      {/* Entête commune (Analytiques): titre, chiffres, recherche, filtres.
          La page en portait une écrite à la main, avec ses propres animations
          et sa propre hauteur de barre de recherche. */}
      <PageHeader
        title={t('calls.title')}
        subtitle={phoneParam ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <span>{t(pagination.total > 1 ? 'calls.fromNumberMany' : 'calls.fromNumberOne', { n: pagination.total, phone: phoneParam })}</span>
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className="inline-flex h-6 items-center gap-1 rounded-full bg-portal-raise px-2.5 text-[12px] text-white hover:bg-portal-strong transition-colors"
            >
              <X size={11} aria-hidden="true" /> {t('calls.allCalls')}
            </button>
          </span>
        ) : t('calls.totalSub', { n: pagination.total })}
        action={
          <div className="flex items-center gap-3">
          <LocationFilter />
          <button
            type="button"
            onClick={() => { void handleExport(); }}
            disabled={calls.length === 0 || exporting}
            aria-label={t('calls.exportAria')}
            title={exportError ?? undefined}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-portal-ink bg-portal-raise hover:bg-portal-strong rounded-xl transition-colors disabled:opacity-40"
          >
            <Download size={15} aria-hidden="true" />
            {exporting ? t('calls.preparing') : exportError ? t('calls.retryExport') : t('calls.exportCsv')}
          </button>
          </div>
        }
        kpis={[
          { label: t('calls.kpi.total'), value: num(totalCalls), icon: Phone },
          { label: t('calls.kpi.avg'), value: formatDuration(avgDuration), icon: Clock },
          { label: t('calls.kpi.positive'), value: `${positiveRate}%`, icon: CheckCircle2 },
          { label: t('calls.kpi.leads'), value: num(leadsMonth), icon: Users },
        ]}
        search={{
          value: search,
          onChange: setSearch,
          placeholder: t('calls.searchPh'),
          label: t('calls.searchLabel'),
        }}
        filters={{
          open: showFilters,
          onToggle: () => setShowFilters(!showFilters),
          count: [sentimentFilter, dateFrom, dateTo].filter(Boolean).length,
          children: FILTER_PANEL,
        }}
      />

      {/* Où ils s'arrêtent, avant la liste: un abandon au premier tour est une
          panne d'installation, et la lire dans une liste d'appels un par un ne
          la fait jamais apparaître. L'encart s'efface tout seul tant qu'il n'y
          a pas d'appel à décrire. */}
      {/* L'appel en cours passe DEVANT tout le reste. Le diagnostic des sept
          derniers jours attendra trente secondes ; une conversation qui a lieu
          maintenant, non. */}
      <LiveCalls />

      <TransferFunnel />

      <div className={split ? 'grid grid-cols-[minmax(0,1fr)_400px] gap-6 items-start' : undefined} data-testid="calls-layout">
      <div className="min-w-0">
      {/* Content */}
      {loading ? (
        <div role="status" aria-label={t('calls.loading')} aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 px-5 py-3.5 border-b border-portal-line">
              <div className="w-8 h-8 rounded-lg bg-portal-raise animate-pulse flex-shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-40 rounded bg-portal-raise animate-pulse" />
                <div className="h-3 w-24 rounded bg-portal-field animate-pulse" />
              </div>
              <div className="h-5 w-16 rounded-full bg-portal-field animate-pulse" />
            </div>
          ))}
        </div>
      ) : sortedCalls.length === 0 ? (
        <EmptyState
          icon={Phone}
          title={t('calls.empty')}
          description={
            hasActiveFilters
              ? t('calls.emptyFiltered')
              : t('calls.emptyNone')
          }
        />
      ) : (
        <>
          {/* Table header — desktop */}
          <div
            className="hidden md:grid grid-cols-[1fr_120px_100px_140px_32px] gap-3 px-5 py-2.5 text-xs text-portal-sec font-medium border-b border-portal-line mb-1"
            role="row"
          >
            <button
              type="button"
              onClick={() => toggleSort('callerName')}
              className="flex items-center gap-1 hover:text-portal-ink text-left"
            >
              {t('calls.col.caller')} <SortIcon k="callerName" />
            </button>
            <button
              type="button"
              onClick={() => toggleSort('durationSeconds')}
              className="flex items-center gap-1 hover:text-portal-ink"
            >
              {t('calls.col.duration')} <SortIcon k="durationSeconds" />
            </button>
            <button
              type="button"
              onClick={() => toggleSort('sentiment')}
              className="flex items-center gap-1 hover:text-portal-ink"
            >
              {t('calls.sentiment')} <SortIcon k="sentiment" />
            </button>
            <button
              type="button"
              onClick={() => toggleSort('createdAt')}
              className="flex items-center gap-1 hover:text-portal-ink"
            >
              {t('calls.col.date')} <SortIcon k="createdAt" />
            </button>
            <div aria-hidden="true" />
          </div>

          <div role="list" aria-label={t('calls.listLabel')}>
            {sortedCalls.map((call, idx) => (
              <motion.div
                key={rowKey(call)}
                role="listitem"
                initial={{ opacity: 0, y: 6, x: 4 }}
                animate={{ opacity: 1, y: 0, x: 0 }}
                transition={{ delay: Math.min(idx * 0.02, 0.3), ease: [0.16, 1, 0.3, 1] }}
                aria-current={selectedId === rowKey(call) ? 'true' : undefined}
                className={`border-b border-portal-line last:border-b-0 hover:bg-portal-field cursor-pointer transition-colors group rounded-lg ${selectedId === rowKey(call) && isDesktop ? 'bg-portal-field' : ''}`}
                onClick={() => setSelectedId(rowKey(call))}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSelectedId(rowKey(call)); }}
                tabIndex={0}
                aria-label={t('calls.callFrom', { name: call.callerName || call.callerNumber || t('common.unknown') })}
              >
                {/* Desktop */}
                <div className="hidden md:grid grid-cols-[1fr_120px_100px_140px_32px] gap-3 items-center px-5 py-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                        'bg-portal-field'
                      }`}
                      aria-hidden="true"
                    >
                      {call.isLead
                        ? <Users size={14} className="text-portal-ter" />
                        : <Phone size={14} className="text-portal-ter" />
                      }
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-portal-ink truncate">
                        {call.callerName || call.callerNumber || t('common.unknown')}
                      </p>
                      {call.callerName && call.callerNumber && (
                        <p className="text-[12px] text-portal-sec">{call.callerNumber}</p>
                      )}
                    </div>
                    {call.isLead && (
                      <span className="text-[12px] font-medium text-portal-ink bg-portal-raise px-2 py-0.5 rounded-full flex-shrink-0">
                        Lead
                      </span>
                    )}
                  </div>
                  <span className="text-sm text-portal-sec">
                    {call.status === 'in-progress'
                      ? <span className="text-portal-ink">{t('calls.live')}</span>
                      : formatDuration(call.durationSeconds)}
                  </span>
                  <span className="flex items-center">
                    <SentimentBadge
                      sentiment={call.status === 'in-progress' ? 'in-progress' : call.sentiment}
                    />
                  </span>
                  <span className="text-xs text-portal-sec">{formatDateTime(call.createdAt, locale)}</span>
                  <ChevronRight size={14} className="text-portal-ter group-hover:text-portal-ink transition-colors" aria-hidden="true" />
                </div>

                {/* Mobile */}
                <div className="md:hidden px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
                        'bg-portal-field'
                      }`}
                      aria-hidden="true"
                    >
                      {call.isLead
                        ? <Users size={16} className="text-portal-ter" />
                        : <Phone size={16} className="text-portal-ter" />
                      }
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-portal-ink truncate">
                        {call.callerName || call.callerNumber || t('common.unknown')}
                      </p>
                      <p className="text-[12px] text-portal-sec">
                        {call.status === 'in-progress'
                          ? <span className="text-portal-ink">{t('calls.live')}</span>
                          : formatDuration(call.durationSeconds)}
                        {' · '}{formatDateTime(call.createdAt, locale)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <SentimentBadge
                        sentiment={call.status === 'in-progress' ? 'in-progress' : call.sentiment}
                      />
                      <ChevronRight size={14} className="text-portal-ter" aria-hidden="true" />
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>

          <div className="mt-4">
            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              total={pagination.total}
              onPageChange={(p) => fetchCalls(p)}
              label={t('calls.unit')}
            />
          </div>
        </>
      )}

      </div>
      {/* Slide-over detail panel. Le voile, le panneau, Echap, le verrou du
          défilement et le piège à Tab vivent dans le SlideOver partagé avec
          la fiche lead — un seul comportement clavier pour les deux. */}
      <AnimatePresence>
        {selectedCall && (
          <SlideOver key={isDesktop ? 'inline' : 'overlay'} variant={isDesktop ? 'inline' : 'overlay'} title={t('calls.details')} onClose={() => setSelectedId(null)}>
            <div className="p-6 space-y-5">
                <div className="flex items-center gap-4">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      'bg-portal-field'
                    }`}
                    aria-hidden="true"
                  >
                    {selectedCall.isLead
                      ? <Users size={22} className="text-portal-ter" />
                      : <Phone size={22} className="text-portal-ter" />
                    }
                  </div>
                  <div>
                    <p className="text-base font-semibold text-portal-ink">
                      {selectedCall.callerName || t('calls.unknownCaller')}
                    </p>
                    <p className="text-[12.5px] text-portal-sec mt-0.5">
                      {selectedCall.callerNumber || t('calls.noNumber')}
                    </p>
                  </div>
                </div>

                <PhoneActions number={selectedCall.callerNumber} />

                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: t('calls.col.duration'), value: formatDuration(selectedCall.durationSeconds) },
                    { label: t('calls.col.date'), value: formatDateTime(selectedCall.createdAt, locale) },
                    { label: t('calls.result'), value: outcomeLabel(t, selectedCall.outcome) },
                  ].map((m) => (
                    <div key={m.label} className="rounded-xl bg-portal-field border border-portal-line p-3">
                      <p className="text-[12px] text-portal-sec mb-1">{m.label}</p>
                      {/* Plus de `capitalize`: les libellés sont désormais des
                        phrases françaises, et la règle les rendait
                        « Rendez-Vous Pris ». */}
                    <p className="text-sm font-medium text-portal-ink">{m.value}</p>
                    </div>
                  ))}
                  <div className="rounded-xl bg-portal-field border border-portal-line p-3">
                    <p className="text-[12px] text-portal-sec mb-1">{t('calls.sentiment')}</p>
                    <SentimentBadge sentiment={selectedCall.sentiment} />
                  </div>
                </div>

                {/* Tags */}
                <div className="flex flex-wrap gap-2">
                  {selectedCall.isLead && (
                    <span className="text-xs font-medium text-portal-ink bg-portal-raise px-2.5 py-1 rounded-full">
                      {t('calls.qualifiedLead')}
                    </span>
                  )}
                  {selectedCall.bookingRequested && (
                    <span className="text-xs font-semibold text-[oklch(74%_0.18_155)] bg-[oklch(74%_0.18_155)/10%] px-2.5 py-1 rounded-full flex items-center gap-1">
                      <CheckCircle2 size={11} aria-hidden="true" /> {t('calls.bookingRequested')}
                    </span>
                  )}
                  {selectedCall.emailCollected && (
                    <span className="text-xs text-portal-sec bg-portal-field px-2.5 py-1 rounded-full">
                      {selectedCall.emailCollected}
                    </span>
                  )}
                </div>

                {/* Lead score */}
                {selectedCall.leadScore != null && (
                  <div>
                    <p className="text-xs text-portal-sec mb-2">{t('calls.leadScore')}</p>
                    <div className="flex items-center gap-3">
                      <div
                        role="progressbar"
                        aria-valuenow={selectedCall.leadScore}
                        aria-valuemin={0}
                        aria-valuemax={10}
                        aria-label={t('calls.leadScoreAria', { n: selectedCall.leadScore })}
                        className="flex-1 h-2 bg-portal-raise rounded-full overflow-hidden"
                      >
                        <div
                          className="h-full bg-portal-ink rounded-full"
                          style={{ width: `${selectedCall.leadScore * 10}%` }}
                        />
                      </div>
                      <span className="text-sm font-medium text-portal-ink">{selectedCall.leadScore}/10</span>
                    </div>
                  </div>
                )}

                {/* Summary */}
                {selectedCall.summary && (
                  <div>
                    <p className="text-xs text-portal-sec mb-2">{t('calls.summary')}</p>
                    <p className="text-sm text-portal-ink leading-relaxed bg-portal-field rounded-xl p-4 border border-portal-line">
                      {selectedCall.summary}
                    </p>
                  </div>
                )}

                {/* Booking details */}
                {selectedCall.bookingDetails && (
                  <div>
                    <p className="text-xs text-portal-sec mb-2">{t('calls.bookingDetails')}</p>
                    <p className="text-sm text-portal-ink bg-portal-field rounded-xl p-4 border border-portal-line">
                      {typeof selectedCall.bookingDetails === 'string'
                        ? selectedCall.bookingDetails
                        : JSON.stringify(selectedCall.bookingDetails, null, 2)}
                    </p>
                  </div>
                )}

                {/* Recording */}
                {selectedCall.recordingUrl && (
                  <div>
                    <p className="text-xs text-portal-sec mb-2">{t('calls.recording')}</p>
                    <div className="rounded-xl bg-portal-field border border-portal-line p-4">
                      {/* Un seul bouton, la pilule blanche du site, qui
                          s'allonge au clic pour révéler la timeline et le
                          temps (demande utilisateur du 13/09 : « pas deux
                          boutons et un lecteur »). Remonté par `key` à chaque
                          appel, pour que l'enregistrement d'un appel ne
                          reste jamais affiché sous un autre. */}
                      <RecordingPlayer key={selectedCall.id} callId={selectedCall.id} />
                    </div>
                  </div>
                )}

                {/* Transcript. Il vient juste après l'enregistrement, parce que
                    c'est le même geste: écouter, ou lire. Le bouton de l'email
                    de notification dit d'ailleurs « Écouter et lire le
                    transcript », et menait jusqu'ici à une page qui ne savait
                    faire que la première moitié.
                    La boîte DÉFILE au lieu de pousser: un appel de trois
                    minutes fait quarante répliques, et le panneau se serait
                    déroulé sur trois écrans, laissant le résumé et
                    l'enregistrement hors de vue. */}
                {selectedCall.transcript && (
                  <div>
                    <p className="text-xs text-portal-sec mb-2">{t('calls.transcript')}</p>
                    <div className="rounded-xl bg-portal-field border border-portal-line p-4 max-h-[220px] overflow-y-auto space-y-2">
                      {parseTranscript(selectedCall.transcript).map((line, i) => (
                        <p key={i} className="text-sm leading-relaxed">
                          {line.who && (
                            /* Le locuteur en tête de réplique, pas une bulle:
                               on lit un compte rendu, on ne rejoue pas la
                               conversation. Deux couleurs suffisent à savoir
                               qui parle sans relire l'étiquette. */
                            <span className={`mr-2 text-[12px] font-medium ${
 line.who === 'agent' ? 'text-portal-ink' : 'text-portal-sec'
                            }`}>
                              {line.who === 'agent' ? t('calls.ai') : t('calls.col.caller')}
                            </span>
                          )}
                          <span className="text-portal-ink">{line.text}</span>
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {selectedCall.callerNumber && !selectedCall.callerNumber.includes('*') && (
                  <CallerErasure
                    key={selectedCall.callerNumber}
                    number={selectedCall.callerNumber}
                    onErased={() => { invalidateLive('/my-dashboard/calls'); void fetchCalls(page); }}
                  />
                )}
            </div>
          </SlideOver>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
}
