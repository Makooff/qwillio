import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Calendar, Check, ChevronLeft, ChevronRight, List, X, Phone, Users, ArrowUpRight, Clock, Search, Download } from '../../components/icons';
import { downloadServerCsv } from '../../utils/download-csv';
import api from '../../services/api';
import { invalidateLive } from '../../services/liveData';
import ConfirmDialog from '../../components/client-dashboard/ConfirmDialog';
import { formatPhone, formatDateTime } from '../../utils/format';
import { WEEKDAYS, monthGrid, monthRange, monthLabel as monthLabelIn, isoDay, dayLabel as dayLabelIn, addMonths, firstOfMonth } from '../../utils/month-grid';
import { usePortalT } from '../../locales/portal';
import LocationFilter, { useLocationParam } from '../../components/client-dashboard/LocationFilter';

/**
 * Les rendez-vous, en calendrier (15/09/2026).
 *
 * La liste plate d'avant disait « qui, quand », et s'arrêtait là. Un
 * rendez-vous est pourtant la porte vers tout ce que le portail sait de
 * l'appelant: ses appels, son lead, sa mémoire d'appelant, ses autres
 * rendez-vous. La grille du mois porte un compte par jour; un jour choisi
 * ouvre ses rendez-vous dans le panneau; un rendez-vous déplié va chercher
 * ce contexte et mène aux pages Appels et Leads filtrées sur ce numéro.
 *
 * La grille montre le CONTENU des jours (heure et nom, deux par case, puis
 * « +N »), pas seulement un compte: c'est ce qui fait qu'on lit sa semaine
 * sans cliquer. La recherche, elle, est SERVEUR et traverse les mois: une
 * recherche locale ne verrait que le mois chargé, et « aucun résultat »
 * voudrait dire « pas en septembre », ce qui est le contraire d'une réponse.
 *
 * Mouvement: les cartes du panneau entrent en décalé, le pilulier de vue
 * glisse. Rien d'autre ne bouge: un calendrier se lit, il ne danse pas.
 * `useReducedMotion` coupe les trajets.
 */

interface Booking {
  id: string;
  customerName: string;
  customerPhone: string | null;
  bookingDate: string;
  bookingTime: string | null;
  serviceType: string | null;
  status: string;
  /** Le client a répondu 1 (ou OUI / JA) au rappel de la veille. */
  smsConfirmedAt?: string | null;
}

interface CallLite {
  id: string;
  callerName: string | null;
  createdAt: string;
  durationSeconds: number | null;
  summary: string | null;
  isLead: boolean;
  leadScore: number | null;
}

interface BookingContext {
  caller: { knownName: string | null; totalCalls: number; lastCallAt: string | null; lastSummary: string | null } | null;
  calls: CallLite[];
  lead: (CallLite & { tags?: string[] }) | null;
  deposit?: { status: string; amountCents: number } | null;
  otherBookings: Array<{ id: string; bookingDate: string; bookingTime: string | null; serviceType: string | null; status: string }>;
}

const EASE = [0.16, 1, 0.3, 1] as const;

/** La clé de jour d'un rendez-vous, dans le fuseau du navigateur. */
function bookingDay(b: Booking): string {
  const d = new Date(b.bookingDate);
  return Number.isNaN(d.getTime()) ? '' : isoDay(d);
}

function shortDate(iso: string, locale: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

export default function ClientBookings({ initialMonth }: { initialMonth?: Date } = {}) {
  const { t, lang, locale } = usePortalT();
  const monthLabel = (d: Date) => monthLabelIn(d, locale);
  const dayLabel = (iso: string) => dayLabelIn(iso, locale);
  /* Dans une phrase: « en septembre 2026 », mais « in September 2026 ». */
  const monthInline = (d: Date) => (lang === 'en' ? monthLabel(d) : monthLabel(d).toLowerCase());
  const reduced = useReducedMotion();
  const [month, setMonth] = useState<Date>(() => firstOfMonth(initialMonth ?? new Date()));
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [contexts, setContexts] = useState<Record<string, BookingContext | 'loading' | 'error'>>({});
  const [toCancel, setToCancel] = useState<Booking | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  /** `null` = pas de recherche en cours; un tableau = les résultats servis. */
  const [results, setResults] = useState<Booking[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [exporting, setExporting] = useState(false);

  const range = useMemo(() => monthRange(month), [month]);
  /* `?locationId=`: le filtre par site (Enterprise), appliqué par le serveur. */
  const locationId = useLocationParam();
  const siteQs = locationId ? `&locationId=${encodeURIComponent(locationId)}` : '';
  const term = query.trim();
  const searchMode = term.length >= 2;

  /* Un cache par mois: changer de mois vide l'écran AU CLIC (ou remet le
     mois déjà vu, sans attendre), et la réponse du serveur ne fait que
     confirmer. Sans lui, les rendez-vous du mois précédent restaient affichés
     le temps de la requête, puis disparaissaient: un délai qui ressemblait à
     un bug (retour du 15/09/2026). */
  const cache = useRef(new Map<string, Booking[]>());

  const load = useCallback(async () => {
    setError(null);
    try {
      const { data } = await api.get(`/my-dashboard/bookings?from=${range.from}&to=${range.to}&limit=500${siteQs}`);
      const list: Booking[] = Array.isArray(data?.data) ? data.data : [];
      cache.current.set(`${locationId}|${range.from}`, list);
      setBookings(list);
    } catch (err) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || t('bk.loadError'));
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to, siteQs, locationId]);

  useEffect(() => { void load(); }, [load]);

  /* La recherche part du SERVEUR, après une courte pause de frappe. Le jeton
     écarte une réponse arrivée après une frappe plus récente: sans lui, taper
     vite affiche le résultat de l'avant-dernière lettre. */
  const searchToken = useRef(0);
  useEffect(() => {
    if (!searchMode) {
      searchToken.current++;
      setResults(null);
      setSearching(false);
      return;
    }
    const mine = ++searchToken.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get(`/my-dashboard/bookings?q=${encodeURIComponent(term)}&limit=50${siteQs}`);
        if (searchToken.current !== mine) return;
        setResults(Array.isArray(data?.data) ? data.data : []);
      } catch {
        if (searchToken.current === mine) setResults([]);
      } finally {
        if (searchToken.current === mine) setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [term, searchMode, siteQs]);

  const byDay = useMemo(() => {
    const map = new Map<string, Booking[]>();
    for (const b of bookings) {
      const key = bookingDay(b);
      /* Jamais un rendez-vous hors du mois affiché, quoi que porte l'état. */
      if (!key || key < range.from || key > range.to) continue;
      const list = map.get(key) ?? [];
      list.push(b);
      map.set(key, list);
    }
    for (const list of map.values()) list.sort((a, b) => (a.bookingTime ?? '').localeCompare(b.bookingTime ?? ''));
    return map;
  }, [bookings, range]);

  /* Les résultats, groupés par jour comme le panneau, du plus récent au plus
     ancien: on cherche d'abord le rendez-vous qui vient, pas celui de l'an
     dernier. */
  const resultDays = useMemo(() => {
    if (!results) return [];
    const map = new Map<string, Booking[]>();
    for (const b of results) {
      const key = bookingDay(b);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(b);
      map.set(key, list);
    }
    for (const list of map.values()) list.sort((a, b) => (a.bookingTime ?? '').localeCompare(b.bookingTime ?? ''));
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [results]);

  const cells = useMemo(() => monthGrid(month), [month]);
  const todayIso = isoDay(new Date());

  /* Sans jour choisi, le panneau montre ce qui vient: le reste du mois à
     partir d'aujourd'hui, ou tout le mois s'il est passé ou à venir. */
  const panelDays = useMemo(() => {
    const keys = Array.from(byDay.keys()).sort();
    if (selectedDay) return keys.filter(k => k === selectedDay);
    const inMonthToday = todayIso >= range.from && todayIso <= range.to;
    return inMonthToday ? keys.filter(k => k >= todayIso) : keys;
  }, [byDay, selectedDay, todayIso, range]);

  const handleExport = async () => {
    setExporting(true);
    setProblem(null);
    try {
      await downloadServerCsv(
        '/my-dashboard/bookings/export.csv',
        { ...(searchMode ? { q: term } : { from: range.from, to: range.to }), locationId: locationId || undefined },
        'qwillio-rendez-vous.csv',
      );
    } catch {
      setProblem(t('bk.exportError'));
    } finally {
      setExporting(false);
    }
  };

  const openContext = async (b: Booking) => {
    if (expanded === b.id) { setExpanded(null); return; }
    setExpanded(b.id);
    if (contexts[b.id]) return;
    setContexts(prev => ({ ...prev, [b.id]: 'loading' }));
    try {
      const { data } = await api.get(`/my-dashboard/bookings/${b.id}/context`);
      setContexts(prev => ({ ...prev, [b.id]: data as BookingContext }));
    } catch {
      setContexts(prev => ({ ...prev, [b.id]: 'error' }));
    }
  };

  /* Par défaut la personne est venue (13/12/2026): « Absent » est le geste
     qui compte. Il ferme la demande d'avis et part la relance « reprendre
     rendez-vous ». « Venu » sert à défaire une erreur, ou à envoyer la
     demande d'avis plus tôt. */
  const markNoShow = async (b: Booking) => {
    setBusy(b.id);
    setProblem(null);
    try {
      await api.post(`/my-dashboard/bookings/${b.id}/no-show`);
      setBookings(list => list.map(x => (x.id === b.id ? { ...x, status: 'no_show' } : x)));
    } catch (err) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setProblem(msg || t('sa.markNoShow.error'));
    } finally {
      setBusy(null);
    }
  };

  const markAttended = async (b: Booking) => {
    setBusy(b.id);
    setProblem(null);
    try {
      await api.post(`/my-dashboard/bookings/${b.id}/attended`);
      setBookings(list => list.map(x => (x.id === b.id ? { ...x, status: 'completed' } : x)));
    } catch {
      setProblem(t('sa.markAttended.error'));
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!toCancel) return;
    const target = toCancel;
    setToCancel(null);
    setBusy(target.id);
    setProblem(null);
    try {
      const { data } = await api.post(`/my-dashboard/bookings/${target.id}/cancel`);
      if (data.calendarSync === 'retained') {
        setProblem(t('bk.syncPending'));
      }
      setBookings(list => list.filter(b => b.id !== target.id));
      if (expanded === target.id) setExpanded(null);
      invalidateLive('/my-dashboard/');
    } catch (err) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setProblem(msg || t('bk.cancelError'));
    } finally {
      setBusy(null);
    }
  };

  /* Le mois change dans le même rendu que la liste: ce qui est à l'écran est
     toujours celui du mois affiché, jamais celui d'avant. */
  const showMonth = (next: Date) => {
    const key = monthRange(next).from;
    const held = cache.current.get(`${locationId}|${key}`);
    setBookings(held ?? []);
    setLoading(!held);
    setMonth(next);
    setExpanded(null);
  };
  const goMonth = (n: number) => { showMonth(addMonths(month, n)); setSelectedDay(null); };
  const goToday = () => { showMonth(firstOfMonth(new Date())); setSelectedDay(todayIso); };

  const monthCount = bookings.length;
  const subtitle = searchMode
    ? searching || !results ? t('bk.searching')
      : results.length === 0 ? t('bk.searchNone', { term })
      : t('bk.searchCount', { n: results.length, term })
    : loading ? t('common.loading')
    : monthCount === 0 ? t('bk.monthNone', { month: monthInline(month) })
    : t('bk.monthCount', { n: monthCount, month: monthInline(month) });

  const renderCard = (b: Booking, index: number) => {
    const ctx = contexts[b.id];
    const open = expanded === b.id;
    const digits = (b.customerPhone ?? '').replace(/\D/g, '');
    return (
      <motion.li
        key={b.id}
        layout={!reduced}
        initial={reduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduced ? undefined : { opacity: 0, y: -6 }}
        transition={{ duration: 0.22, ease: EASE, delay: reduced ? 0 : Math.min(index, 6) * 0.04 }}
        className={`rounded-2xl border ${open ? 'border-portal-line-strong bg-portal-raise' : 'border-portal-line bg-portal-card'} transition-colors`}
      >
        <button
          type="button"
          onClick={() => void openContext(b)}
          aria-expanded={open}
          className="flex w-full items-start gap-4 px-4 py-3.5 text-left active:scale-[0.99]"
        >
          <span className="w-12 shrink-0 pt-0.5 text-[15px] font-semibold tabular-nums text-portal-ink">{b.bookingTime ?? <span className="text-[11px] font-normal text-portal-sec">{t('bk.noTime')}</span>}</span>
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-[14px] font-medium text-portal-ink">{b.customerName}</span>
              {b.status === 'completed' ? (
                <span className="shrink-0 rounded-full border border-portal-line-strong px-2 py-px text-[10.5px] text-portal-sec">{t('sa.badge.attended')}</span>
              ) : b.status === 'no_show' ? (
                <span className="shrink-0 rounded-full border border-red-500/30 px-2 py-px text-[10.5px] text-red-400">{t('sa.badge.noShow')}</span>
              ) : b.smsConfirmedAt ? (
                <span className="shrink-0 rounded-full border border-[#22C55E]/30 px-2 py-px text-[10.5px] text-[#22C55E]">{t('sa.badge.confirmed')}</span>
              ) : null}
            </span>
            <span className="block truncate text-[12px] text-portal-sec">
              {[b.serviceType, b.customerPhone ? formatPhone(b.customerPhone) : null].filter(Boolean).join(' · ') || t('bk.noDetail')}
            </span>
          </span>
          <ChevronRight size={14} className={`mt-1 shrink-0 text-portal-ter transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
        </button>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              key="ctx"
              initial={reduced ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={reduced ? undefined : { opacity: 0, height: 0 }}
              transition={{ duration: 0.24, ease: EASE }}
              className="overflow-hidden"
            >
              <div className="space-y-4 border-t border-portal-line px-4 pb-4 pt-3">
                {ctx === 'loading' || !ctx ? (
                  <p className="text-[12px] text-portal-ter">{t('bk.readingRecord')}</p>
                ) : ctx === 'error' ? (
                  <p className="text-[12px] text-red-400" role="alert">{t('bk.recordError')}</p>
                ) : (
                  <>
                    <section aria-label={t('bk.thisCaller')}>
                      <h4 className="mb-1 flex items-center gap-1.5 text-[12px] text-portal-ter"><Users size={12} aria-hidden="true" /> {t('bk.thisCaller')}</h4>
                      {ctx.caller ? (
                        <p className="text-[12.5px] text-portal-sec">
                          {ctx.caller.knownName ? <span className="text-portal-ink">{ctx.caller.knownName}</span> : t('bk.known')}
                          {' · '}{ctx.caller.totalCalls === 1 ? t('bk.callsOne') : t('bk.callsMany', { n: ctx.caller.totalCalls })}
                          {ctx.caller.lastCallAt ? t('bk.lastOn', { date: shortDate(ctx.caller.lastCallAt, locale) }) : ''}
                          {ctx.caller.lastSummary ? <span className="block text-portal-ter">{ctx.caller.lastSummary}</span> : null}
                        </p>
                      ) : (
                        <p className="text-[12.5px] text-portal-ter">{t('bk.firstContact')}</p>
                      )}
                    </section>

                    {ctx.deposit && ctx.deposit.status !== 'closed' && (
                      <p className="text-[12.5px] text-portal-sec">
                        {t(ctx.deposit.status === 'paid' ? 'dep.paid' : 'dep.unpaid', { amount: new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(ctx.deposit.amountCents / 100) })}
                      </p>
                    )}

                    <section aria-label={t('bk.lead')}>
                      <h4 className="mb-1 flex items-center gap-1.5 text-[12px] text-portal-ter"><Clock size={12} aria-hidden="true" /> {t('bk.lead')}</h4>
                      {ctx.lead ? (
                        <p className="text-[12.5px] text-portal-sec">
                          {ctx.lead.summary || t('bk.qualifiedLead')}{typeof ctx.lead.leadScore === 'number' ? t('bk.score', { n: ctx.lead.leadScore }) : ''}
                        </p>
                      ) : (
                        <p className="text-[12.5px] text-portal-ter">{t('bk.noLead')}</p>
                      )}
                    </section>

                    <section aria-label={t('bk.calls')}>
                      <h4 className="mb-1 flex items-center gap-1.5 text-[12px] text-portal-ter"><Phone size={12} aria-hidden="true" /> {t('bk.callsCount', { n: ctx.calls.length })}</h4>
                      {ctx.calls.length === 0 ? (
                        <p className="text-[12.5px] text-portal-ter">{t('bk.noCalls')}</p>
                      ) : (
                        <ul className="space-y-1">
                          {ctx.calls.slice(0, 3).map(c => (
                            <li key={c.id} className="text-[12.5px] text-portal-sec">
                              <span className="tabular-nums text-portal-ter">{formatDateTime(c.createdAt, locale)}</span>
                              {c.summary ? <span className="ml-2">{c.summary}</span> : null}
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    {ctx.otherBookings.length > 0 && (
                      <section aria-label={t('bk.others')}>
                        <h4 className="mb-1 flex items-center gap-1.5 text-[12px] text-portal-ter"><Calendar size={12} aria-hidden="true" /> {t('bk.others')}</h4>
                        <ul className="space-y-0.5">
                          {ctx.otherBookings.slice(0, 3).map(o => (
                            <li key={o.id} className="text-[12.5px] text-portal-sec">
                              {dayLabel(isoDay(new Date(o.bookingDate)))}{o.bookingTime ? t('bk.atTime', { time: o.bookingTime }) : ''}{o.serviceType ? ` · ${o.serviceType}` : ''}
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                  </>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {digits && (
                    <>
                      <Link to={`/dashboard/calls?phone=${digits}`} className="inline-flex h-8 items-center gap-1 rounded-full bg-portal-raise px-3 text-[12px] text-white hover:bg-portal-strong transition-colors">
                        {t('bk.allCalls')} <ArrowUpRight size={12} aria-hidden="true" />
                      </Link>
                      <Link to={`/dashboard/leads?phone=${digits}`} className="inline-flex h-8 items-center gap-1 rounded-full bg-portal-raise px-3 text-[12px] text-white hover:bg-portal-strong transition-colors">
                        {t('bk.seeLead')} <ArrowUpRight size={12} aria-hidden="true" />
                      </Link>
                    </>
                  )}
                  {b.status !== 'no_show' && new Date(b.bookingDate).getTime() <= Date.now() && (
                    <button
                      type="button"
                      onClick={() => void markNoShow(b)}
                      disabled={busy === b.id}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-portal-line-strong px-3 text-[12px] text-portal-sec hover:bg-red-500/[0.08] hover:text-red-400 hover:border-red-500/30 transition-colors disabled:opacity-50 active:scale-[0.97]"
                    >
                      <X size={12} aria-hidden="true" /> {t('sa.markNoShow')}
                    </button>
                  )}
                  {b.status !== 'completed' && new Date(b.bookingDate).getTime() <= Date.now() && (
                    <button
                      type="button"
                      onClick={() => void markAttended(b)}
                      disabled={busy === b.id}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-portal-line-strong px-3 text-[12px] text-portal-sec hover:bg-portal-raise transition-colors disabled:opacity-50 active:scale-[0.97]"
                    >
                      <Check size={12} aria-hidden="true" /> {t('sa.markAttended')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setToCancel(b)}
                    disabled={busy === b.id}
                    aria-label={t('bk.cancelAria', { name: b.customerName })}
                    className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-full border border-portal-line-strong px-3 text-[12px] text-portal-sec hover:bg-red-500/[0.08] hover:text-red-400 hover:border-red-500/30 transition-colors disabled:opacity-50 active:scale-[0.97]"
                  >
                    <X size={12} aria-hidden="true" /> {busy === b.id ? t('bk.cancelling') : t('bk.cancel')}
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.li>
    );
  };

  /* La liste du jour vient du mois par défaut, et des résultats quand on
     cherche: un résultat de novembre n'est dans aucun `byDay` de septembre. */
  const renderDayGroup = (iso: string, index: number, list?: Booking[], withYear = false) => (
    <section key={iso} aria-label={dayLabel(iso)} className="space-y-2">
      <h3 className="flex items-baseline gap-2 text-[13px] font-medium text-portal-ink">
        {dayLabel(iso)}
        {withYear && <span className="text-[12px] text-portal-ter tabular-nums">{iso.slice(0, 4)}</span>}
        {iso === todayIso && <span className="text-[12px] text-portal-ink">{t('bk.today')}</span>}
      </h3>
      <ul className="space-y-2">
        <AnimatePresence initial={false}>
          {(list ?? byDay.get(iso) ?? []).map((b, i) => renderCard(b, index + i))}
        </AnimatePresence>
      </ul>
    </section>
  );

  /* UNE seule définition des deux colonnes, lue par la barre d'outils ET par
     le contenu. C'est ce qui fait que la barre s'arrête exactement au bord de
     l'agenda: sans elle il faudrait écrire `calc(100% - 444px)` quelque part,
     un nombre qui mentirait le jour où la colonne « À venir » change. */
  const RAIL = 'grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]';
  /* L'agenda ne partage la largeur QUE dans la vue calendrier: la liste et les
     résultats de recherche prennent la page entière, donc la barre aussi. */
  const railed = !searchMode && view === 'grid';

  return (
    <div className="space-y-6">
      <motion.header
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: EASE }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="max-md:sr-only text-[22px] font-medium tracking-tight text-portal-ink">{t('bk.title')}</h1>
            <p className="md:mt-1 text-[12.5px] text-portal-ter" aria-live="polite">{subtitle}</p>
          </div>
          <div className="flex items-center gap-3">
          <LocationFilter />
          {/* L'export suit ce que la page montre: la recherche quand elle est
              posée, sinon le mois affiché. Produit par le serveur. */}
          <button
            type="button"
            onClick={() => { void handleExport(); }}
            disabled={exporting}
            aria-label={t('bk.exportAria')}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-portal-raise px-4 text-[12.5px] text-white hover:bg-portal-strong active:scale-[0.97] transition-colors disabled:opacity-40"
          >
            <Download size={14} aria-hidden="true" />
            {exporting ? t('bk.preparing') : t('bk.exportCsv')}
          </button>
          </div>
        </div>
      </motion.header>

      {/* Tout sur UNE ligne, et cette ligne fait la largeur de l'agenda: le
          conteneur porte la MÊME grille que le contenu, donc la barre occupe la
          colonne du calendrier et s'arrête avant « À venir ». La recherche prend
          ce qui reste (`flex-1`), donc le sélecteur de vue touche le bord droit
          de l'agenda. */}
      <motion.div
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: EASE, delay: 0.06 }}
        className={railed ? RAIL : undefined}
      >
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-portal-ter" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={t('bk.searchPh')}
              aria-label={t('bk.searchAria')}
              /* Pas d'anneau mauve au clic, et `outline-none` seul NE SUFFIT
                 PAS: `globals.css` pose `input:focus-visible { outline: 2px
                 solid var(--q-accent-hi) }`, plus spécifique que l'utilitaire.
                 Son commentaire dit que la souris ne déclenche pas
                 `:focus-visible`; c'est faux pour un champ de saisie, que le
                 navigateur y fait toujours correspondre puisqu'il attend des
                 touches. D'où le mauve qui restait après avoir changé la
                 bordure. `focus-visible:outline-none` reprend la main ici
                 seulement: l'anneau clavier du reste de l'app est intact.
                 Le focus reste VU, sans couleur qui tire l'œil hors du
                 calendrier: bordure plus claire et fond qui monte. */
              className="h-10 w-full rounded-full border border-portal-line bg-portal-card pl-10 pr-9 text-[13px] text-white placeholder:text-portal-ter outline-none focus-visible:outline-none focus:bg-portal-raise transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t('bk.clearSearch')}
                className="absolute right-2.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-portal-ter hover:bg-portal-raise hover:text-white active:scale-[0.97] transition-colors"
              >
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </div>
            {/* Le mois et la vue n'ont plus de sens pendant une recherche, qui
                traverse les mois: des boutons inertes valent moins que rien. */}
            {/* Sur téléphone, mois, « Aujourd'hui » et vue tiennent sur UNE
                ligne: le mois prend la place qui reste au lieu d'une largeur
                fixe qui renvoyait le sélecteur de vue seul à la ligne. */}
            {!searchMode && <div className="flex w-full items-center gap-2 sm:w-auto sm:gap-3">
            <div className="flex min-w-0 flex-1 items-center rounded-full border border-portal-line bg-portal-card sm:flex-none">
              <button type="button" onClick={() => goMonth(-1)} aria-label={t('bk.prevMonth')} className="flex h-10 w-10 items-center justify-center rounded-full text-portal-sec hover:text-white active:scale-[0.97] transition-colors"><ChevronLeft size={15} /></button>
              <span className="min-w-0 flex-1 truncate whitespace-nowrap text-center text-[13px] font-medium text-portal-ink sm:min-w-[132px]" aria-live="polite">{monthLabel(month)}</span>
              <button type="button" onClick={() => goMonth(1)} aria-label={t('bk.nextMonth')} className="flex h-10 w-10 items-center justify-center rounded-full text-portal-sec hover:text-white active:scale-[0.97] transition-colors"><ChevronRight size={15} /></button>
            </div>
            <button type="button" onClick={goToday} className="h-10 flex-shrink-0 whitespace-nowrap rounded-full bg-portal-raise px-3.5 sm:px-4 text-[12.5px] text-white hover:bg-portal-strong active:scale-[0.97] transition-colors">{t('bk.today')}</button>
              <div role="group" aria-label="Affichage" className="relative flex h-10 flex-shrink-0 items-center rounded-full border border-portal-line bg-portal-card p-1">
              {(['grid', 'list'] as const).map(v => {
                const Icon = v === 'grid' ? Calendar : List;
                const active = view === v;
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setView(v)}
                    aria-pressed={active}
                    aria-label={v === 'grid' ? t('bk.viewCalendar') : t('bk.viewList')}
                    className={`relative z-[1] flex h-8 w-9 items-center justify-center rounded-full transition-colors ${active ? 'text-portal-bg' : 'text-portal-ter hover:text-white'}`}
                  >
                    {active && <motion.span layoutId={reduced ? undefined : 'view-pill'} className="absolute inset-0 rounded-full bg-white" transition={{ duration: 0.22, ease: EASE }} aria-hidden="true" />}
                    <Icon size={14} className="relative" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>}
        </div>
      </motion.div>

      {error && (
        <div className="rounded-2xl border border-portal-line bg-portal-card px-5 py-4">
          <p className="text-[13px] text-portal-ter" role="alert">{error}</p>
          <button type="button" onClick={load} className="mt-3 h-9 rounded-full bg-portal-raise px-4 text-[13px] text-white hover:bg-portal-strong transition-colors">{t('common.retry')}</button>
        </div>
      )}
      {problem && <p className="text-[12.5px] text-red-400" role="alert">{problem}</p>}

      {searchMode ? (
        <section aria-label={t('bk.resultsFor', { term })} className="space-y-6">
          {searching && !results && <p className="text-[13px] text-portal-ter">{t('bk.searching')}</p>}
          {results && results.length === 0 && !searching && (
            <section className="rounded-2xl border border-portal-line bg-portal-card px-6 py-10 text-center">
              <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-portal-field">
                <Search size={16} className="text-portal-ter" aria-hidden="true" />
              </span>
              {/* Le compte est déjà dit sous le titre: cette carte explique
                  seulement CE QUI a été cherché, elle ne le redit pas. */}
              <p className="text-[13.5px] text-portal-sec">{t('bk.nothingFound')}</p>
              <p className="mt-1 text-[12.5px] text-portal-ter">{t('bk.searchHint')}</p>
            </section>
          )}
          <div className="grid gap-x-6 gap-y-6 lg:grid-cols-2">
            {resultDays.map(([iso, list], i) => (
              <div key={iso}>{renderDayGroup(iso, i * 3, list, iso.slice(0, 4) !== String(new Date().getFullYear()))}</div>
            ))}
          </div>
        </section>
      ) : (
      <div className={view === 'grid' ? RAIL : ''}>
        {view === 'grid' ? (
          <section aria-label={t('bk.calendarOf', { month: monthLabel(month) })} className="rounded-2xl border border-portal-line bg-portal-card p-3 sm:p-4">
            <div className="mb-2 grid grid-cols-7 gap-1.5 sm:gap-2">
              {WEEKDAYS[lang].map(d => (
                <div key={d} className="rounded-lg bg-portal-field py-1 text-center text-[12px] text-portal-ter">{d}</div>
              ))}
            </div>
            {/* De simples boutons, pas `role="grid"` : une grille ARIA exige des
                lignes (`row`) et une navigation aux flèches que ce calendrier
                n'a pas, et un lecteur d'écran annonçait une structure cassée
                sur chacune des 42 cases. Le jour, son compte et l'état
                « choisi » passent par le nom et `aria-pressed`. */}
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
              {cells.map((cell) => {
                const dayBookings = byDay.get(cell.iso) ?? [];
                const count = dayBookings.length;
                const selected = selectedDay === cell.iso;
                return (
                  <motion.button
                    key={cell.iso}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`${dayLabel(cell.iso)}${count ? t('bk.dayCount', { n: count }) : ''}`}
                    onClick={() => { setSelectedDay(selected ? null : cell.iso); setExpanded(null); }}
                    /* Le mois entre d'un seul fondu. Chaque case arrivait en
                       diagonale, l'une après l'autre: quarante-deux petites
                       entrées pour une grille qu'on veut lire d'un coup. */
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.2, ease: EASE, delay: reduced ? 0 : 0.08 }}
                    /* Hauteur: 96 px sur TOUS les écrans avant, pour une case
                       de 42 px de large sur téléphone, donc une case deux fois
                       plus haute que large et un mois de 620 px. `h-14` en
                       mobile ramène le mois à ~370 px. Sur poste, la case
                       garde sa largeur (90 px) et n'a plus que deux lignes à
                       porter, d'où 80/96 px au lieu de 96/112: une case vide
                       deux fois plus haute que large ne se lit pas mieux. */
                    className={`relative flex h-14 flex-col overflow-hidden rounded-2xl p-1.5 text-left transition-colors sm:h-20 sm:p-2 xl:h-24
                      ${cell.inMonth ? 'bg-portal-field hover:bg-portal-raise' : 'bg-portal-card text-portal-ter'}
                      ${selected ? 'ring-1 ring-white/30 bg-portal-raise' : ''}
                      active:scale-[0.98]`}
                    style={{ borderRadius: 16 }}
                  >
                    <span className={`px-0.5 text-[12.5px] leading-none tabular-nums ${cell.isToday ? 'font-semibold text-portal-ink' : cell.inMonth ? 'text-portal-ink' : 'text-portal-ter'}`}>
                      {cell.day}
                    </span>
                    {/* Le NOMBRE, dans un rond centré sur la case (demande
                        utilisateur). Avant, la case portait l'heure et le nom
                        des deux premiers rendez-vous: illisible à 42 px de
                        large, et le détail du jour est déjà dans la colonne
                        « À venir », qui s'ouvre au clic.
                        Le rond est `aria-hidden`: le compte est déjà dans
                        l'`aria-label` du bouton, le lire deux fois n'aide
                        personne. */}
                    {count > 0 && (
                      <span className="flex flex-1 items-center justify-center" aria-hidden="true">
                        <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-portal-strong text-[12px] font-medium tabular-nums leading-none text-portal-ink sm:h-8 sm:w-8 sm:text-[12.5px]">
                          {count}
                        </span>
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </div>
          </section>
        ) : (
          <section aria-label={t('bk.listOf', { month: monthLabel(month) })} className="space-y-6">
            {!loading && !error && bookings.length === 0 && (
              <EmptyMonth />
            )}
            {Array.from(byDay.keys()).sort().map((iso, i) => renderDayGroup(iso, i * 3))}
          </section>
        )}

        {view === 'grid' && (
          <aside aria-label={t('bk.detail')} className="space-y-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[15px] font-semibold text-portal-ink">
                {selectedDay ? dayLabel(selectedDay) : t('bk.upcoming')}
              </h2>
              {selectedDay && (
                <button type="button" onClick={() => { setSelectedDay(null); setExpanded(null); }} className="text-[12px] text-portal-ter hover:text-white transition-colors">{t('bk.wholeMonth')}</button>
              )}
            </div>
            {!loading && panelDays.length === 0 && (
              selectedDay
                ? <p className="rounded-2xl border border-portal-line bg-portal-card px-5 py-6 text-[13px] text-portal-ter">{t('bk.noneThatDay')}</p>
                : <EmptyMonth />
            )}
            <div className="space-y-5">
              {panelDays.map((iso, i) => renderDayGroup(iso, i * 3))}
            </div>
          </aside>
        )}
      </div>
      )}

      <ConfirmDialog
        open={toCancel !== null}
        title={t('bk.confirmTitle')}
        message={toCancel ? t('bk.confirmBody', { who: `${toCancel.customerName}, ${dayLabel(bookingDay(toCancel))}${toCancel.bookingTime ? t('bk.atTime', { time: toCancel.bookingTime }) : ''}` }) : ''}
        confirmLabel={t('bk.confirmCta')}
        cancelLabel={t('bk.keep')}
        variant="danger"
        onConfirm={cancel}
        onCancel={() => setToCancel(null)}
      />
    </div>
  );
}

function EmptyMonth() {
  const { t } = usePortalT();
  return (
    <section className="rounded-2xl border border-portal-line bg-portal-card px-6 py-10 text-center">
      <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-portal-field">
        <Calendar size={16} className="text-portal-ter" aria-hidden="true" />
      </span>
      <p className="text-[13.5px] text-portal-sec">{t('bk.emptyTitle')}</p>
      <p className="mt-1 text-[12.5px] text-portal-ter">{t('bk.emptyDesc')}</p>
    </section>
  );
}
