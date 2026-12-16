import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  RefreshCw, Search, X, Zap, Star, SlidersHorizontal, Bookmark,
  ClipboardList, Palette, Phone, Loader2, Copy, Check, UserPlus, Trash2, Mail, MessageSquare, Send, Plus, ListChecks, Inbox,
} from '../../components/icons';
import { formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import api from '../../services/api';
import { useNavigate } from 'react-router-dom';
import { pro } from '../../styles/pro-theme';
import { PageHeader, Card, IconBtn, PrimaryBtn, GhostBtn, Pill } from '../../components/pro/ProBlocks';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';
import Pagination from '../../components/ui/Pagination';
import SlideSheet from '../../components/ui/SlideSheet';
import Modal from '../../components/ui/Modal';
import OutreachSheet, { type OutreachChannel } from '../../components/admin/OutreachSheet';
import AddProspectSheet from '../../components/admin/AddProspectSheet';
import OutreachThread from '../../components/admin/OutreachThread';
import { SCRAPE_CITY_GROUPS, MAX_SCRAPE_CITIES } from './scrape-cities';

/**
 * Prospection, built for calling by hand.
 *
 * One search box over the leads already collected — instant and free. Scraping
 * for new businesses is a separate, explicit button, because that one costs
 * money on every press.
 */

// ─── Types ────────────────────────────────────────────────────────────────────

interface PlaceCandidate {
  placeId: string;
  nom: string;
  adresse: string | null;
  note: number | null;
  avis: number | null;
  ferme: boolean;
}

interface Lead {
  id: string;
  businessName: string;
  niche?: string;
  businessType?: string;
  city?: string;
  phone?: string;
  email?: string;
  website?: string;
  googleRating?: number | string;
  googleReviewsCount?: number;
  score: number;
  priorityScore: number;
  interestLevel?: number;
  status: string;
  callAttempts: number;
  createdAt: string;
  lastContactDate?: string;
  isFavorite?: boolean;
  /** Posée quand la fiche est dans « À appeler ». */
  callListAt?: string | null;
}

interface SavedSearch {
  id: string;
  name: string;
  filters: Record<string, string>;
  lastProspectId?: string | null;
}

interface Brief {
  id: string;
  businessName: string;
  niche?: string;
  phone?: string;
  email?: string;
  website?: string;
  address?: string;
  city?: string;
  contactName?: string;
  google: { rating?: number | string; reviews?: number };
  score: number;
  priorityScore: number;
  interestLevel?: number;
  status: string;
  website_signals: Record<string, unknown> & { scraped?: boolean; techStack?: string[] };
  talkingPoints: string[];
  painPoints: string[];
  notes?: string;
  lastContactDate?: string;
  callAttempts: number;
  hasScript: boolean;
}

interface Script {
  intro: string; painPoint: string; pitch: string; cta: string;
  objectionHandlers: Record<string, string>; rawFull: string;
}

interface Interpreted {
  city: { name: string; country: 'BE' | 'FR' } | null;
  niche: { key: string; label: string } | null;
  phone: boolean;
  rest?: boolean;
}

type PillColor = 'neutral' | 'ok' | 'warn' | 'bad' | 'info' | 'accent';

// ─── Constants ────────────────────────────────────────────────────────────────

const LIMIT = 30;

const NICHES = [
  { value: 'financial', label: 'Comptable / Fiduciaire' },
  { value: 'home_services', label: 'Services à domicile' },
  { value: 'dental', label: 'Dentaire' },
  { value: 'medical', label: 'Médical' },
  { value: 'law', label: 'Avocat / Notaire' },
  { value: 'auto', label: 'Garage auto' },
  { value: 'salon', label: 'Coiffure / Beauté' },
  { value: 'real_estate', label: 'Immobilier' },
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'veterinary', label: 'Vétérinaire' },
];

/* Boutons d'action d'une ligne : 40 px au doigt, 36 px à la souris. */
const rowBtn = 'h-10 w-10 sm:h-9 sm:w-9 grid place-items-center rounded-xl transition-colors';

const SORTS = [
  { value: 'priorityScore:desc', label: 'Score le plus élevé' },
  { value: 'googleRating:desc', label: 'Meilleure note Google' },
  { value: 'googleReviewsCount:desc', label: 'Plus d’avis' },
  { value: 'createdAt:desc', label: 'Ajoutés récemment' },
  { value: 'businessName:asc', label: 'Nom (A→Z)' },
  { value: 'lastContactDate:asc', label: 'Pas appelés depuis longtemps' },
];

const PLAN_OPTIONS = [
  { key: 'solo', label: 'Solo — 99 €/mois' },
  { key: 'starter', label: 'Starter — 249 €/mois' },
  { key: 'pro', label: 'Pro — 599 €/mois' },
  { key: 'enterprise', label: 'Enterprise — 1290 €/mois' },
];

const STATUSES = [
  { value: 'all', label: 'Tous' },
  { value: 'new', label: 'Jamais appelés' },
  { value: 'contacted', label: 'Déjà appelés' },
  { value: 'hot_lead', label: 'Chauds' },
  { value: 'converted', label: 'Convertis' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function statusColor(s: string): PillColor {
  switch (s?.toLowerCase()) {
    case 'hot_lead': return 'ok';
    case 'converted': return 'accent';
    case 'contacted': return 'info';
    default: return 'neutral';
  }
}

function statusLabel(s: string): string {
  const map: Record<string, string> = {
    new: 'Nouveau', contacted: 'Appelé', hot_lead: 'Chaud',
    converted: 'Client', rejected: 'Refusé', exhausted: 'Épuisé',
  };
  return map[s?.toLowerCase()] || s || '—';
}

/** Strips anything a dialer would choke on, keeping a leading +. */
function telHref(phone?: string): string | null {
  if (!phone) return null;
  const clean = phone.replace(/[^\d+]/g, '');
  return clean.length >= 6 ? `tel:${clean}` : null;
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-8 px-3.5 text-[12px] font-medium rounded-xl transition-colors"
      style={{
        background: active ? pro.text : pro.panel,
        color: active ? '#0B0B0D' : pro.textSec,
        border: `1px solid ${active ? pro.text : pro.border}`,
      }}
    >
      {children}
    </button>
  );
}

const selectCls = 'h-10 sm:h-9 px-3 rounded-xl text-[12.5px] outline-none transition-colors';
const selectStyle = { background: pro.panel, color: pro.text, border: `1px solid ${pro.border}` };

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function AdminLeads() {
  const { toasts, add: toast, remove } = useToast();
  const navigate = useNavigate();

  // Filters
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [niche, setNiche] = useState('');
  const [minInterest, setMinInterest] = useState('');
  const [status, setStatus] = useState('all');
  const [favOnly, setFavOnly] = useState(false);
  const [phoneOnly, setPhoneOnly] = useState(true);
  const [sort, setSort] = useState('priorityScore:desc');
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);
  /* Ce que la case a compris (commune, métier, numéro) : c'est le serveur qui
     le lit, pour que la liste et la proposition de recherche Google Maps
     disent la même chose. */
  const [interpreted, setInterpreted] = useState<Interpreted | null>(null);

  // Data
  const [leads, setLeads] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [favBusy, setFavBusy] = useState<string | null>(null);

  // Saved searches
  const [saved, setSaved] = useState<SavedSearch[]>([]);
  const [savingSearch, setSavingSearch] = useState(false);

  // Scraping
  const [scrapeOpen, setScrapeOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [scrapeSector, setScrapeSector] = useState('financial');
  const [scrapeCountry, setScrapeCountry] = useState<'BE' | 'FR'>('BE');
  const [scrapeCities, setScrapeCities] = useState<string[]>([]);
  const [scrapeKeyword, setScrapeKeyword] = useState('');
  const [scraping, setScraping] = useState(false);
  const [bulkAdding, setBulkAdding] = useState(false);

  // Recherche Google par NOM : un commerce connu par son nom n'est trouvable
  // ni dans la base (pas encore ajouté) ni par la recherche métier + commune.
  const [gLookup, setGLookup] = useState<{ q: string; loading: boolean; error: string; items: PlaceCandidate[] } | null>(null);
  const [gAdding, setGAdding] = useState<string | null>(null);

  // Panels
  const [brief, setBrief] = useState<Brief | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);
  // Le fil des échanges : rechargé après chaque envoi.
  const [threadKey, setThreadKey] = useState(0);
  const [threadOpen, setThreadOpen] = useState(false);
  const [threadDirection, setThreadDirection] = useState<'all' | 'in'>('all');
  const [script, setScript] = useState<Script | null>(null);
  const [scriptFor, setScriptFor] = useState<Lead | null>(null);
  const [scriptLoading, setScriptLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // Mail ou SMS, vers la fiche (`lead`) ou vers un destinataire saisi (`lead: null`).
  const [outreach, setOutreach] = useState<{ lead: Lead | null; channel: OutreachChannel } | null>(null);

  // Conversion
  const [convertFor, setConvertFor] = useState<Lead | Brief | null>(null);
  const [convertEmail, setConvertEmail] = useState('');
  const [convertPlan, setConvertPlan] = useState('starter');
  const [converting, setConverting] = useState(false);
  const [convertError, setConvertError] = useState('');

  const firstRender = useRef(true);

  // Typing filters the leads already in the database — no API cost, no scraping.
  useEffect(() => {
    const id = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(id);
  }, [search]);

  const filters = useMemo(() => ({
    search: debounced, niche, minInterest, status, sort,
    favorite: favOnly ? 'true' : '', hasPhone: phoneOnly ? 'true' : '',
  }), [debounced, niche, minInterest, status, sort, favOnly, phoneOnly]);

  const load = useCallback(async () => {
    setLoading(true);
    const [sortBy, sortOrder] = sort.split(':');
    const params = new URLSearchParams({ page: String(page), limit: String(LIMIT), sortBy, sortOrder });
    if (debounced) params.set('search', debounced);
    if (niche) params.set('niche', niche);
    if (minInterest) params.set('minInterest', minInterest);
    if (status !== 'all') params.set('status', status);
    if (favOnly) params.set('favorite', 'true');
    if (phoneOnly) params.set('hasPhone', 'true');
    try {
      const { data } = await api.get(`/prospects?${params}`);
      setLeads(data?.data ?? []);
      setTotal(data?.pagination?.total ?? 0);
      setInterpreted(data?.interpreted ?? null);
    } catch {
      toast('Impossible de charger les prospects', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, debounced, niche, minInterest, status, favOnly, phoneOnly, sort, toast]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    setPage(1);
  }, [debounced, niche, minInterest, status, favOnly, phoneOnly, sort]);

  const loadSaved = useCallback(async () => {
    try {
      const { data } = await api.get('/prospects/saved-searches');
      setSaved(Array.isArray(data) ? data : []);
    } catch { /* saved searches are a convenience, not a requirement */ }
  }, []);
  useEffect(() => { void loadSaved(); }, [loadSaved]);

  // ─── Actions ──────────────────────────────────────────────

  const toggleFavorite = async (lead: Lead) => {
    const next = !lead.isFavorite;
    setFavBusy(lead.id);
    setLeads(ls => ls.map(l => (l.id === lead.id ? { ...l, isFavorite: next } : l)));
    try {
      await api.patch(`/prospects/${lead.id}/favorite`, { favorite: next });
    } catch {
      setLeads(ls => ls.map(l => (l.id === lead.id ? { ...l, isFavorite: !next } : l)));
      toast('Erreur favori', 'error');
    } finally {
      setFavBusy(null);
    }
  };

  /** The dialer opens from the href; this only records that it happened. */
  const markCalled = (lead: Lead) => {
    setLeads(ls => ls.map(l => (l.id === lead.id
      ? { ...l, status: l.status === 'new' ? 'contacted' : l.status, callAttempts: l.callAttempts + 1 }
      : l)));
    api.post(`/prospects/${lead.id}/touch`).catch(() => { /* the call still happened */ });
  };

  /** Ajoute la fiche à « À appeler », ou l'en retire. L'écran bouge d'abord, le serveur confirme. */
  const toggleCallList = async (lead: Lead) => {
    const next = !lead.callListAt;
    setLeads(ls => ls.map(l => (l.id === lead.id ? { ...l, callListAt: next ? new Date().toISOString() : null } : l)));
    try {
      await api.post(`/prospects/${lead.id}/call-list`, { inList: next });
    } catch {
      setLeads(ls => ls.map(l => (l.id === lead.id ? { ...l, callListAt: lead.callListAt ?? null } : l)));
      toast('La liste d’appels n’a pas pu être mise à jour.', 'error');
    }
  };

  /**
   * Met dans « À appeler » toutes les fiches affichées qui ont un numéro et n'y
   * sont pas encore. Préparer une séance, c'est quarante fiches d'une même
   * commune : quarante pressions sur « + », une par une, au téléphone, c'est
   * là que la préparation s'arrêtait.
   */
  const addAllToCallList = async () => {
    const todo = leads.filter(l => !l.callListAt && l.phone);
    if (!todo.length || bulkAdding) return;
    setBulkAdding(true);
    const stamp = new Date().toISOString();
    let failed = 0;
    for (let i = 0; i < todo.length; i += 5) {
      const batch = todo.slice(i, i + 5);
      const results = await Promise.allSettled(
        batch.map(l => api.post(`/prospects/${l.id}/call-list`, { inList: true })),
      );
      const ok = new Set(batch.filter((_, j) => results[j].status === 'fulfilled').map(l => l.id));
      failed += batch.length - ok.size;
      setLeads(ls => ls.map(l => (ok.has(l.id) ? { ...l, callListAt: stamp } : l)));
    }
    setBulkAdding(false);
    const added = todo.length - failed;
    toast(failed
      ? `${added} ajoutée${added > 1 ? 's' : ''}, ${failed} en échec. Réessayez pour les autres.`
      : `${added} fiche${added > 1 ? 's' : ''} ajoutée${added > 1 ? 's' : ''} à « À appeler ».`, failed ? 'error' : undefined);
  };
  const addableCount = leads.filter(l => !l.callListAt && l.phone).length;

  /** Un message parti est un contact : la ligne le montre sans attendre le rechargement. */
  const onOutreachSent = ({ prospectId, channel, to }: { prospectId: string | null; channel: OutreachChannel; to: string }) => {
    toast(`${channel === 'email' ? 'Mail envoyé' : 'SMS envoyé'} à ${to}`);
    setThreadKey(k => k + 1);
    if (!prospectId) return;
    setLeads(ls => ls.map(l => (l.id === prospectId
      ? { ...l, status: l.status === 'new' ? 'contacted' : l.status, lastContactDate: new Date().toISOString() }
      : l)));
  };

  const openBrief = async (lead: Lead) => {
    setBriefLoading(true);
    setBrief({ id: lead.id, businessName: lead.businessName } as Brief);
    try {
      const { data } = await api.get(`/prospects/${lead.id}/brief`);
      setBrief(data);
    } catch {
      toast('Impossible de charger la fiche', 'error');
      setBrief(null);
    } finally {
      setBriefLoading(false);
    }
  };

  const openScript = async (lead: Lead) => {
    setScriptFor(lead);
    setScript(null);
    setScriptLoading(true);
    try {
      const { data } = await api.post(`/prospects/${lead.id}/script`);
      setScript(data.script);
    } catch {
      toast('Génération du script impossible', 'error');
      setScriptFor(null);
    } finally {
      setScriptLoading(false);
    }
  };

  const regenerateScript = async () => {
    if (!scriptFor) return;
    setScriptLoading(true);
    try {
      const { data } = await api.post(`/prospects/${scriptFor.id}/script?refresh=true`);
      setScript(data.script);
      toast('Script régénéré');
    } catch {
      toast('Régénération impossible', 'error');
    } finally {
      setScriptLoading(false);
    }
  };

  const copyScript = () => {
    if (!script) return;
    navigator.clipboard.writeText(script.rawFull);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const saveCurrentSearch = async () => {
    const name = window.prompt('Nom de la recherche ?', debounced || niche || 'Ma recherche');
    if (!name?.trim()) return;
    setSavingSearch(true);
    try {
      await api.post('/prospects/saved-searches', { name: name.trim(), filters });
      toast('Recherche sauvegardée');
      loadSaved();
    } catch {
      toast('Sauvegarde impossible', 'error');
    } finally {
      setSavingSearch(false);
    }
  };

  const applySaved = (s: SavedSearch) => {
    const f = s.filters || {};
    setSearch(f.search || '');
    setNiche(f.niche || '');
    setMinInterest(f.minInterest || '');
    setStatus(f.status || 'all');
    setFavOnly(f.favorite === 'true');
    setPhoneOnly(f.hasPhone === 'true');
    setSort(f.sort || 'priorityScore:desc');
    setPage(1);
    toast(`« ${s.name} » restaurée`);
  };

  const deleteSaved = async (s: SavedSearch) => {
    try {
      await api.delete(`/prospects/saved-searches/${s.id}`);
      setSaved(list => list.filter(x => x.id !== s.id));
    } catch {
      toast('Suppression impossible', 'error');
    }
  };

  const toggleScrapeCity = (city: string) => {
    setScrapeCities(cs => (cs.includes(city)
      ? cs.filter(c => c !== city)
      : cs.length >= MAX_SCRAPE_CITIES ? cs : [...cs, city]));
  };

  const startScrape = async (sector: string, cities: string[], keyword = '') => {
    if (cities.length === 0) return;
    setScraping(true);
    try {
      await api.post('/prospecting/trigger/custom-scrape', {
        niches: [sector],
        cities,
        extraQueries: keyword.trim() ? [keyword.trim()] : [],
      });
      toast('Recherche lancée. Les fiches arrivent ici dans une à deux minutes.');
      setScrapeOpen(false);
      /* La liste se règle d'avance sur ce qui vient d'être demandé : sinon les
         nouvelles fiches se noient dans tout le stock, et il faut retrouver
         à la main le métier et la commune qu'on vient de choisir. */
      setNiche(sector);
      setSearch(cities.length === 1 ? cities[0] : '');
      setSort('createdAt:desc');
    } catch (err: any) {
      toast(err?.response?.data?.error || 'Le scraping a échoué', 'error');
    } finally {
      setScraping(false);
    }
  };

  const lookupGoogle = async (q: string) => {
    setGLookup(cur => ({ q, loading: true, error: '', items: cur?.q === q ? cur.items : [] }));
    try {
      const { data } = await api.get('/prospects/google-lookup', { params: { q } });
      const items: PlaceCandidate[] = data?.candidats ?? [];
      gCache.current.set(q.toLowerCase(), items);
      setGLookup(cur => (cur && cur.q !== q ? cur : { q, loading: false, error: '', items }));
    } catch (err: any) {
      setGLookup(cur => (cur && cur.q !== q ? cur : { q, loading: false, error: err?.response?.data?.error || 'Google ne répond pas pour le moment.', items: [] }));
    }
  };

  /* La case cherche AUSSI sur Google, sans bouton : taper un nom suffit pour
     le trouver et l'ajouter. Pas pour un numéro ni pour une simple commune ou
     un métier, que la base couvre et que la recherche en lot sert mieux. */
  const gCache = useRef(new Map<string, PlaceCandidate[]>());
  useEffect(() => {
    const q = debounced;
    const onlyFilters = interpreted && (interpreted.phone || (!interpreted.rest && (interpreted.city || interpreted.niche)));
    if (q.length < 3 || onlyFilters) { setGLookup(null); return; }
    const cached = gCache.current.get(q.toLowerCase());
    if (cached) { setGLookup({ q, loading: false, error: '', items: cached }); return; }
    const id = setTimeout(() => { void lookupGoogle(q); }, 450);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, interpreted]);

  const knownPlace = (c: PlaceCandidate) => {
    const n = c.nom.trim().toLowerCase();
    return leads.some(l => l.businessName?.trim().toLowerCase() === n);
  };

  const addFromGoogle = async (c: PlaceCandidate) => {
    setGAdding(c.placeId);
    try {
      const { data } = await api.post('/prospects/from-google', { placeId: c.placeId });
      toast(data?.dejaExistant ? `${data.commerce} existait déjà : fiche complétée.` : `${data.commerce} ajouté.`, 'success');
      setGLookup(null);
      // Sans numéro, le filtre « avec numéro » le cacherait aussitôt.
      if (!data?.telephone) setPhoneOnly(false);
      setSearch(data?.commerce ?? c.nom);
      void load();
    } catch (err: any) {
      toast(err?.response?.data?.error || 'Ajout impossible', 'error');
    } finally {
      setGAdding(null);
    }
  };

  const runScrape = () => startScrape(scrapeSector, scrapeCities, scrapeKeyword);

  /** Ouvre la recherche Google Maps déjà remplie avec ce que la case a compris. */
  const openScrape = () => {
    if (interpreted?.niche && NICHES.some(n => n.value === interpreted.niche!.key)) setScrapeSector(interpreted.niche.key);
    else if (niche) setScrapeSector(niche);
    if (interpreted?.city) {
      setScrapeCountry(interpreted.city.country);
      setScrapeCities([interpreted.city.name]);
    }
    setScrapeOpen(true);
  };

  const submitConvert = async () => {
    if (!convertFor) return;
    setConvertError('');
    setConverting(true);
    try {
      await api.post(`/prospects/${convertFor.id}/convert`, {
        contactEmail: convertEmail.trim(),
        planType: convertPlan,
      });
      toast(`${convertFor.businessName} est maintenant client`);
      setConvertFor(null);
      setConvertEmail('');
      setBrief(null);
      load();
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      setConvertError(
        status === 409 ? 'Ce prospect est déjà client.'
          : status === 400 ? 'Une adresse email est nécessaire.'
            : 'La conversion a échoué.',
      );
    } finally {
      setConverting(false);
    }
  };

  const activeFilterCount =
    (niche ? 1 : 0) + (minInterest ? 1 : 0) + (status !== 'all' ? 1 : 0) +
    (favOnly ? 1 : 0) + (!phoneOnly ? 1 : 0);

  // ─── Render ───────────────────────────────────────────────

  return (
    <div className="space-y-5 max-w-[1100px]">
      <ToastContainer toasts={toasts} remove={remove} />

      <PageHeader
        title="Prospection"
        subtitle="Cherchez, appelez, convertissez."
        right={
          <div className="flex items-center gap-2">
            {/* « À appeler » est dans la barre du bas sur téléphone : ici, il
                ne garde que son icône pour laisser le titre respirer. */}
            <GhostBtn size="sm" onClick={() => navigate('/admin/call-list')}>
              <ListChecks size={12} /> <span className="sr-only sm:not-sr-only">À appeler</span>
            </GhostBtn>
            <GhostBtn size="sm" onClick={() => setAddOpen(true)}>
              <Plus size={12} /> <span className="sr-only sm:not-sr-only">Ajouter</span>
            </GhostBtn>
            <GhostBtn size="sm" onClick={() => setThreadOpen(true)}>
              <Inbox size={12} /> <span className="sr-only sm:not-sr-only">Échanges</span>
            </GhostBtn>
            <GhostBtn size="sm" onClick={() => setOutreach({ lead: null, channel: 'email' })}>
              <Send size={12} /> <span className="sr-only sm:not-sr-only">Envoi libre</span>
            </GhostBtn>
            <IconBtn onClick={load} title="Actualiser"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /></IconBtn>
          </div>
        }
      />

      {/* UNE case : commune, métier, nom ou numéro. Le reste vit dans Filtres. */}
      <div className="relative">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: pro.textTer }} />
        <input
          type="search"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Ville, métier, nom ou numéro"
          aria-label="Rechercher un business"
          enterKeyHint="search"
          autoComplete="off"
          className="w-full h-14 pl-12 pr-12 rounded-2xl text-[15px] outline-none focus-visible:outline-none transition-colors focus:border-white/25 [&::-webkit-search-cancel-button]:appearance-none"
          style={{ background: pro.panel, color: pro.text, border: `1px solid ${pro.border}` }}
        />
        {search && (
          <button
            onClick={() => setSearch('')}
            aria-label="Effacer"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 grid place-items-center"
            style={{ color: pro.textTer }}
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Ce que la case a compris. */}
      {debounced && interpreted && (interpreted.city || interpreted.niche || interpreted.phone) && (
        <div className="flex flex-wrap items-center gap-1.5 -mt-2 text-[12px]" style={{ color: pro.textSec }}>
          <span style={{ color: pro.textTer }}>Compris :</span>
          {interpreted.phone && <Pill color="neutral">Numéro</Pill>}
          {interpreted.niche && <Pill color="neutral">{interpreted.niche.label}</Pill>}
          {interpreted.city && <Pill color="neutral">{interpreted.city.name}</Pill>}
        </div>
      )}

      <div className="flex items-center gap-2">
        <span className="text-[12.5px] tabular-nums" style={{ color: pro.textSec }}>
          {loading ? 'Recherche…' : `${total.toLocaleString('fr-BE')} business`}
        </span>
        <button
          onClick={() => setShowFilters(v => !v)}
          aria-expanded={showFilters}
          className="ml-auto inline-flex items-center gap-1.5 h-10 sm:h-9 px-3 rounded-xl text-[12.5px] transition-colors"
          style={{
            color: showFilters || activeFilterCount ? pro.text : pro.textSec,
            background: showFilters ? 'rgba(255,255,255,0.06)' : 'transparent',
            border: `1px solid ${pro.border}`,
          }}
        >
          <SlidersHorizontal size={13} />
          Filtres{activeFilterCount ? ` (${activeFilterCount})` : ''}
        </button>
      </div>

      {showFilters && (
        <Card>
          <div className="flex flex-col gap-4 p-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select value={niche} onChange={e => setNiche(e.target.value)} className={selectCls} style={selectStyle} aria-label="Niche">
                <option value="">Toutes les niches</option>
                {NICHES.map(n => <option key={n.value} value={n.value}>{n.label}</option>)}
              </select>
              <select value={minInterest} onChange={e => setMinInterest(e.target.value)} className={selectCls} style={selectStyle} aria-label="Intérêt minimum">
                <option value="">Tout intérêt</option>
                <option value="5">Intérêt 5+</option>
                <option value="7">Intérêt 7+</option>
                <option value="8">Intérêt 8+</option>
              </select>
              <select value={sort} onChange={e => setSort(e.target.value)} className={selectCls} style={selectStyle} aria-label="Trier">
                {SORTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {STATUSES.map(s => (
                <Chip key={s.value} active={status === s.value} onClick={() => setStatus(s.value)}>{s.label}</Chip>
              ))}
              <Chip active={favOnly} onClick={() => setFavOnly(v => !v)}>★ Favoris</Chip>
              <Chip active={phoneOnly} onClick={() => setPhoneOnly(v => !v)}>Avec numéro</Chip>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-3" style={{ borderTop: `1px solid ${pro.border}` }}>
              <span className="text-[12px] mr-1" style={{ color: pro.textTer }}>Recherche en lot</span>
              <GhostBtn size="sm" onClick={openScrape} disabled={scraping}>
                {scraping ? <Loader2 size={12} className="animate-spin" /> : <Zap size={12} />} Google Maps par métier et commune
              </GhostBtn>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-3" style={{ borderTop: `1px solid ${pro.border}` }}>
              <span className="text-[12px] mr-1" style={{ color: pro.textTer }}>Recherches gardées</span>
              {saved.map(s => (
                <span key={s.id} className="inline-flex items-center rounded-xl overflow-hidden"
                      style={{ border: `1px solid ${pro.border}`, background: pro.panel }}>
                  <button onClick={() => applySaved(s)} className="h-8 pl-3 pr-2 text-[12px]" style={{ color: pro.textSec }}>
                    {s.name}
                  </button>
                  <button onClick={() => deleteSaved(s)} aria-label={`Supprimer ${s.name}`} className="h-8 pr-2.5" style={{ color: pro.textTer }}>
                    <Trash2 size={12} />
                  </button>
                </span>
              ))}
              <GhostBtn size="sm" onClick={saveCurrentSearch} disabled={savingSearch}>
                <Bookmark size={12} /> Garder celle-ci
              </GhostBtn>
            </div>
          </div>
        </Card>
      )}

      {!loading && addableCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 px-4 py-3 rounded-2xl"
             style={{ background: pro.panel, border: `1px solid ${pro.border}` }}>
          <p className="text-[12.5px] leading-snug flex-1" style={{ color: pro.textSec }}>
            {addableCount} fiche{addableCount > 1 ? 's' : ''} avec numéro sur cette page, pas encore dans la liste.
          </p>
          <button
            type="button"
            onClick={addAllToCallList}
            disabled={bulkAdding}
            className="inline-flex items-center justify-center gap-2 h-10 sm:h-9 px-4 rounded-xl text-[12.5px] font-medium transition-[transform,opacity] duration-150 ease-out active:scale-[0.97] disabled:opacity-50"
            style={{ background: pro.accentDim, border: `1px solid ${pro.accentBrd}`, color: pro.accentHi }}
          >
            {bulkAdding ? <Loader2 size={13} className="animate-spin" /> : <ListChecks size={13} />}
            Tout ajouter à « À appeler »
          </button>
        </div>
      )}

      {/* Results */}
      <Card>
        {loading ? (
          <div className="py-20 text-center"><Loader2 size={20} className=" mx-auto" style={{ color: pro.textTer }} /></div>
        ) : leads.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <p className="text-[14px]" style={{ color: pro.textSec }}>
              {debounced ? `Aucune fiche « ${debounced} » dans vos prospects.` : 'Aucun business ne correspond.'}
            </p>
          </div>
        ) : (
          <ul>
            {leads.map(lead => {
              const href = telHref(lead.phone);
              return (
                /* En étroit, le nom prend sa ligne et les six boutons passent
                   dessous : côte à côte, ils laissaient au nom une dizaine de
                   lettres, et on ne sait plus qui on appelle. */
                <li key={lead.id}
                    className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2.5 px-4 py-3 border-b last:border-0"
                    style={{ borderColor: pro.border }}>
                  <button
                    onClick={() => toggleFavorite(lead)}
                    disabled={favBusy === lead.id}
                    aria-label={lead.isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                    className="flex-shrink-0 -m-2 p-2"
                  >
                    <Star size={15} fill={lead.isFavorite ? '#FCD34D' : 'none'} style={{ color: lead.isFavorite ? '#FCD34D' : pro.textTer }} />
                  </button>

                  <div className="flex-1 min-w-0 basis-[calc(100%-40px)] sm:basis-0">
                    <p className="text-[13.5px] font-medium truncate" style={{ color: pro.text }}>{lead.businessName}</p>
                    <p className="text-[12px] truncate" style={{ color: pro.textTer }}>
                      {[lead.city, lead.googleRating ? `★ ${Number(lead.googleRating).toFixed(1)}` : null,
                        lead.googleReviewsCount ? `${lead.googleReviewsCount} avis` : null,
                        lead.lastContactDate ? `appelé ${formatDistanceToNow(new Date(lead.lastContactDate), { addSuffix: true, locale: fr })}` : null,
                      ].filter(Boolean).join(' · ')}
                    </p>
                  </div>

                  <span className="hidden sm:inline-flex"><Pill color={statusColor(lead.status)}>{statusLabel(lead.status)}</Pill></span>

                  <div className="flex items-center gap-1.5 flex-shrink-0 pl-[27px] sm:pl-0">
                    <button
                      onClick={() => toggleCallList(lead)}
                      aria-pressed={!!lead.callListAt}
                      title={lead.callListAt ? 'Dans « À appeler ». Cliquer pour retirer' : 'Ajouter à « À appeler »'}
                      aria-label={lead.callListAt ? `Retirer ${lead.businessName} de la liste d'appels` : `Ajouter ${lead.businessName} à la liste d'appels`}
                      className={rowBtn}
                      style={lead.callListAt
                        ? { background: pro.accentDim, border: `1px solid ${pro.accentBrd}`, color: pro.accentHi }
                        : { background: pro.panel, border: `1px solid ${pro.border}`, color: pro.text }}
                    >
                      {lead.callListAt ? <Check size={14} /> : <Plus size={14} />}
                    </button>
                    {/* Opens the dialer on the founder's own phone. */}
                    {href ? (
                      <a
                        href={href}
                        onClick={() => markCalled(lead)}
                        title={`Appeler ${lead.phone}`}
                        aria-label={`Appeler ${lead.businessName}`}
                        className={rowBtn}
                        style={{ background: pro.panel, border: `1px solid ${pro.border}`, color: pro.text }}
                      >
                        <Phone size={14} />
                      </a>
                    ) : (
                      <span className={`${rowBtn} opacity-30`}
                            title="Pas de numéro"
                            style={{ background: pro.panel, border: `1px solid ${pro.border}`, color: pro.textTer }}>
                        <Phone size={14} />
                      </span>
                    )}
                    {/* Estompés sans coordonnée, jamais désactivés : le destinataire se saisit aussi à la main. */}
                    <button
                      onClick={() => setOutreach({ lead, channel: 'email' })}
                      title={lead.email ? `Écrire à ${lead.email}` : 'Écrire un mail'}
                      aria-label={`Écrire un mail à ${lead.businessName}`}
                      className={rowBtn}
                      style={{ background: pro.panel, border: `1px solid ${pro.border}`, color: pro.text, opacity: lead.email ? 1 : 0.45 }}
                    >
                      <Mail size={14} />
                    </button>
                    <button
                      onClick={() => setOutreach({ lead, channel: 'sms' })}
                      title="Envoyer un SMS"
                      aria-label={`Envoyer un SMS à ${lead.businessName}`}
                      className={rowBtn}
                      style={{ background: pro.panel, border: `1px solid ${pro.border}`, color: pro.text, opacity: lead.phone ? 1 : 0.45 }}
                    >
                      <MessageSquare size={14} />
                    </button>
                    <button
                      onClick={() => openBrief(lead)}
                      title="Fiche de prospection"
                      aria-label={`Fiche de ${lead.businessName}`}
                      className={rowBtn}
                      style={{ background: pro.panel, border: `1px solid ${pro.border}`, color: pro.text }}
                    >
                      <ClipboardList size={14} />
                    </button>
                    <button
                      onClick={() => openScript(lead)}
                      title="Script de vente"
                      aria-label={`Script pour ${lead.businessName}`}
                      className={rowBtn}
                      style={{ background: pro.panel, border: `1px solid ${pro.border}`, color: pro.text }}
                    >
                      <Palette size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Sur Google : ce que la case trouve hors de la base, ajoutable d'un geste. */}
      {gLookup && gLookup.q === debounced && (
        <Card>
          <div className="flex items-center gap-2 px-4 pt-3.5 pb-2">
            <span className="text-[12.5px] font-medium" style={{ color: pro.text }}>Sur Google</span>
            {gLookup.loading && <Loader2 size={13} className="animate-spin" style={{ color: pro.textTer }} />}
          </div>
          {gLookup.error ? (
            <p className="px-4 pb-4 text-[13px]" style={{ color: pro.bad }}>{gLookup.error}</p>
          ) : !gLookup.loading && gLookup.items.length === 0 ? (
            <p className="px-4 pb-4 text-[13px]" style={{ color: pro.textSec }}>Rien sous ce nom. Ajoutez la ville pour préciser.</p>
          ) : (
            <ul>
              {gLookup.items.map(c => {
                const known = knownPlace(c);
                return (
                  <li key={c.placeId} className="flex items-center gap-3 px-4 py-3 border-t" style={{ borderColor: pro.border }}>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-medium truncate" style={{ color: pro.text }}>
                        {c.nom}{c.ferme && <span style={{ color: pro.bad }}> · fermé définitivement</span>}
                      </p>
                      <p className="text-[12px] truncate" style={{ color: pro.textTer }}>
                        {[c.adresse, c.note != null ? `${c.note.toLocaleString('fr-BE')} ★ (${c.avis ?? 0})` : null].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {known ? (
                      <span className="text-[12px] shrink-0" style={{ color: pro.textTer }}>Déjà dans vos prospects</span>
                    ) : (
                      <GhostBtn onClick={() => void addFromGoogle(c)} disabled={gAdding !== null}>
                        {gAdding === c.placeId ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Ajouter
                      </GhostBtn>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {total > LIMIT && (
        <Pagination page={page} total={total} limit={LIMIT} onChange={setPage} />
      )}

      {/* ── Brief ── */}
      <SlideSheet
        open={!!brief}
        onClose={() => setBrief(null)}
        title={brief?.businessName || ''}
        subtitle={brief?.city || undefined}
      >
        {briefLoading ? (
          <div className="py-16 text-center"><Loader2 size={18} className=" mx-auto" style={{ color: pro.textTer }} /></div>
        ) : brief && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              {brief.phone && <Pill color="info">{brief.phone}</Pill>}
              {brief.email && <Pill color="neutral">{brief.email}</Pill>}
              {brief.google?.rating && <Pill color="ok">★ {Number(brief.google.rating).toFixed(1)} · {brief.google.reviews ?? 0} avis</Pill>}
              <Pill color={statusColor(brief.status)}>{statusLabel(brief.status)}</Pill>
            </div>

            {brief.website && (
              <a href={brief.website} target="_blank" rel="noreferrer noopener"
                 className="block text-[13px] truncate" style={{ color: pro.accentHi }}>
                {brief.website}
              </a>
            )}
            {brief.address && <p className="text-[13px]" style={{ color: pro.textSec }}>{brief.address}</p>}

            {brief.talkingPoints?.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] mb-2" style={{ color: pro.textTer }}>
                  À dire au téléphone
                </p>
                <ul className="space-y-1.5">
                  {brief.talkingPoints.map((t, i) => (
                    <li key={i} className="text-[13px] leading-relaxed" style={{ color: pro.text }}>· {t}</li>
                  ))}
                </ul>
              </div>
            )}

            {brief.website_signals?.techStack && brief.website_signals.techStack.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] mb-2" style={{ color: pro.textTer }}>
                  Technos détectées
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {brief.website_signals.techStack.map(t => <Pill key={t} color="neutral">{t}</Pill>)}
                </div>
              </div>
            )}

            {brief.notes && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] mb-2" style={{ color: pro.textTer }}>Notes</p>
                <p className="text-[13px] leading-relaxed whitespace-pre-wrap" style={{ color: pro.textSec }}>{brief.notes}</p>
              </div>
            )}

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] mb-2" style={{ color: pro.textTer }}>
                Échanges
              </p>
              <OutreachThread prospectId={brief.id} refreshKey={threadKey} limit={20} />
            </div>

            <div className="flex items-center gap-2 pt-2">
              {telHref(brief.phone) && (
                <a href={telHref(brief.phone)!}
                   className="inline-flex items-center gap-2 h-9 px-4 rounded-full text-[13px] font-medium"
                   style={{ background: 'transparent', color: pro.accentHi, border: `1px solid ${pro.accentHi}` }}>
                  <Phone size={13} /> Appeler
                </a>
              )}
              <GhostBtn onClick={() => { setConvertFor(brief); setConvertEmail(brief.email || ''); setConvertError(''); }}>
                <UserPlus size={13} /> Convertir en client
              </GhostBtn>
            </div>
          </div>
        )}
      </SlideSheet>

      {/* ── Échanges : tous les envois et les réponses ── */}
      <SlideSheet
        open={threadOpen}
        onClose={() => setThreadOpen(false)}
        title="Échanges"
        subtitle="Mails et SMS envoyés, et les réponses reçues"
      >
        <div className="space-y-4">
          <div className="flex gap-2" role="group" aria-label="Filtrer les échanges">
            {([['all', 'Tout'], ['in', 'Réponses']] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setThreadDirection(value)}
                aria-pressed={threadDirection === value}
                className="h-8 px-3.5 rounded-full text-[12.5px] font-medium transition-colors"
                style={threadDirection === value
                  ? { background: pro.accentDim, color: pro.accentHi, border: `1px solid ${pro.accentHi}` }
                  : { background: 'transparent', color: pro.textSec, border: `1px solid ${pro.border}` }}
              >
                {label}
              </button>
            ))}
          </div>
          {threadOpen && (
            <OutreachThread
              direction={threadDirection === 'in' ? 'in' : null}
              refreshKey={threadKey}
              showProspect
              limit={100}
            />
          )}
        </div>
      </SlideSheet>

      {/* ── Script ── */}
      <SlideSheet
        open={!!scriptFor}
        onClose={() => { setScriptFor(null); setScript(null); }}
        title={scriptFor?.businessName || ''}
        subtitle="Script de vente"
      >
        {scriptLoading ? (
          <div className="py-16 text-center">
            <Loader2 size={18} className=" mx-auto" style={{ color: pro.textTer }} />
            <p className="mt-3 text-[12.5px]" style={{ color: pro.textTer }}>Écriture du script…</p>
          </div>
        ) : script && (
          <div className="space-y-5">
            {([
              ['Accroche', script.intro],
              ['Question qui ouvre', script.painPoint],
              ['Pitch', script.pitch],
              ['Rendez-vous', script.cta],
            ] as const).map(([label, body]) => (
              <div key={label}>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] mb-1.5" style={{ color: pro.textTer }}>{label}</p>
                <p className="text-[13.5px] leading-relaxed" style={{ color: pro.text }}>{body}</p>
              </div>
            ))}

            {Object.keys(script.objectionHandlers || {}).length > 0 && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] mb-2" style={{ color: pro.textTer }}>Objections</p>
                <div className="space-y-3">
                  {Object.entries(script.objectionHandlers).map(([k, v]) => (
                    <div key={k}>
                      <p className="text-[12px] font-medium" style={{ color: pro.textSec }}>{k.replace(/_/g, ' ')}</p>
                      <p className="text-[13px] leading-relaxed" style={{ color: pro.text }}>{v}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              <PrimaryBtn onClick={copyScript}>
                {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copié' : 'Copier'}
              </PrimaryBtn>
              <GhostBtn onClick={regenerateScript}>Régénérer</GhostBtn>
            </div>
          </div>
        )}
      </SlideSheet>

      {/* ── Ajout manuel ── */}
      <AddProspectSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdded={(r, researching) => {
          toast(
            r.dejaExistant
              ? `${r.commerce} existait déjà : fiche complétée.`
              : `${r.commerce} ajouté${researching ? ', recherches en cours' : ''}.`,
            'success',
          );
          setSearch(r.commerce);
          void load();
        }}
      />

      {/* ── Mail et SMS ── */}
      <OutreachSheet
        open={!!outreach}
        onClose={() => setOutreach(null)}
        target={outreach?.lead ?? null}
        channel={outreach?.channel ?? 'email'}
        onSent={onOutreachSent}
        onError={message => toast(message, 'error')}
      />

      {/* ── Scrape ── */}
      <Modal
        open={scrapeOpen}
        onClose={() => setScrapeOpen(false)}
        title="Recherche en lot sur Google Maps"
        subtitle="Interroge Google Maps. Facturé à la requête, contrairement à la recherche ci-dessus."
        footer={
          <div className="flex items-center justify-end gap-2">
            <GhostBtn onClick={() => setScrapeOpen(false)}>Annuler</GhostBtn>
            <PrimaryBtn onClick={runScrape} disabled={scraping || scrapeCities.length === 0}>
              {scraping ? <Loader2 size={13} /> : <Zap size={13} />} {scrapeCities.length ? 'Lancer' : 'Choisissez une commune'}
            </PrimaryBtn>
          </div>
        }
      >
        <div className="space-y-3">
          <label className="block">
            <span className="text-[12px]" style={{ color: pro.textSec }}>Secteur</span>
            <select value={scrapeSector} onChange={e => setScrapeSector(e.target.value)} className={`${selectCls} w-full mt-1`} style={selectStyle}>
              {NICHES.map(n => <option key={n.value} value={n.value}>{n.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-[12px]" style={{ color: pro.textSec }}>Pays</span>
            <select value={scrapeCountry} onChange={e => { setScrapeCountry(e.target.value as 'BE' | 'FR'); setScrapeCities([]); }} className={`${selectCls} w-full mt-1`} style={selectStyle}>
              <option value="BE">Belgique</option>
              <option value="FR">France</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[12px]" style={{ color: pro.textSec }}>Mot-clé (optionnel)</span>
            <input
              value={scrapeKeyword}
              onChange={e => setScrapeKeyword(e.target.value)}
              placeholder="fiduciaire"
              className={`${selectCls} w-full mt-1`}
              style={selectStyle}
            />
          </label>
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[12px]" style={{ color: pro.textSec }}>Communes</span>
              <span className="text-[12px] tabular-nums" style={{ color: pro.textTer }}>
                {scrapeCities.length} / {MAX_SCRAPE_CITIES}
              </span>
            </div>
            {/* Une séance d'appels, c'est une commune : on choisit où l'on ira
                frapper, et chaque commune est un lot de requêtes facturées. */}
            <div className="mt-2 space-y-3">
              {SCRAPE_CITY_GROUPS[scrapeCountry].map(group => (
                <div key={group.label}>
                  <p className="text-[12px] mb-1.5" style={{ color: pro.textTer }}>{group.label}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {group.cities.map(city => {
                      const selected = scrapeCities.includes(city);
                      const full = !selected && scrapeCities.length >= MAX_SCRAPE_CITIES;
                      return (
                        <button
                          key={city}
                          type="button"
                          aria-pressed={selected}
                          disabled={full}
                          onClick={() => toggleScrapeCity(city)}
                          className="h-9 px-3 rounded-lg text-[12.5px] transition-colors disabled:opacity-35"
                          style={{
                            background: selected ? pro.accentDim : 'rgba(255,255,255,0.04)',
                            color: selected ? pro.accentHi : pro.textSec,
                            border: `1px solid ${selected ? pro.accentBrd : pro.border}`,
                          }}
                        >
                          {city}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* ── Convert ── */}
      <Modal
        open={!!convertFor}
        onClose={() => setConvertFor(null)}
        title="Convertir en client"
        subtitle={convertFor?.businessName}
        footer={
          <div className="flex items-center justify-end gap-2">
            <GhostBtn onClick={() => setConvertFor(null)}>Annuler</GhostBtn>
            <PrimaryBtn onClick={submitConvert} disabled={converting}>
              {converting && <Loader2 size={13} />} Créer le client
            </PrimaryBtn>
          </div>
        }
      >
        <div className="space-y-3">
          {convertError && (
            <p role="alert" className="rounded-lg px-3 py-2 text-[12.5px]"
               style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#FCA5A5' }}>
              {convertError}
            </p>
          )}
          <label className="block">
            <span className="text-[12px]" style={{ color: pro.textSec }}>Email du contact *</span>
            <input
              type="email"
              value={convertEmail}
              onChange={e => setConvertEmail(e.target.value)}
              placeholder="contact@exemple.be"
              className={`${selectCls} w-full mt-1`}
              style={selectStyle}
            />
          </label>
          <label className="block">
            <span className="text-[12px]" style={{ color: pro.textSec }}>Forfait</span>
            <select value={convertPlan} onChange={e => setConvertPlan(e.target.value)} className={`${selectCls} w-full mt-1`} style={selectStyle}>
              {PLAN_OPTIONS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </label>
        </div>
      </Modal>
    </div>
  );
}
