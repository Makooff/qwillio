import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { pro } from '../../styles/pro-theme';
import { BarLine, Card, ChoicePill, GhostBtn, IconBtn, PageHeader, PrimaryBtn, SectionHead } from '../../components/pro/ProBlocks';
import { Calendar, CalendarCheck, Eye, Link2, Loader2, Mail, Phone, PhoneForwarded, Plus, RefreshCw, Search, Settings } from '../../components/icons';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';
import OutreachSheet, { type OutreachTarget } from '../../components/admin/OutreachSheet';
import CallInsights, { callsInShort, type CallStats } from '../../components/admin/prospecting/CallInsights';
import SlideSheet from '../../components/ui/SlideSheet';
import ProspectSheet from '../../components/admin/prospecting/ProspectSheet';
import SettingsSheet from '../../components/admin/prospecting/SettingsSheet';
import AppointmentSheet from '../../components/admin/prospecting/AppointmentSheet';
import {
  ago, CALL_TEST_LABEL, CALL_TESTS, copyPageLink, dateTime, iconBtn, iconBtnStyle, MODE_LABEL, NICHE_LABEL, plural, telHref,
  type Appointment, type CallTest, type ProspectCard, type ProspectingConfig,
} from '../../components/admin/prospecting/shared';

/**
 * L'écran de vente du fondateur : quoi faire maintenant, qui appeler ensuite,
 * les rendez-vous, et où ça bloque entre le premier contact et le client.
 */

type TodoKind = 'appointment' | 'close' | 'reply' | 'visitor' | 'callback';
interface Todo { kind: TodoKind; key: string; prospectId: string | null; appointmentId?: string; name: string; phone: string | null; at: string; detail: string | null }
interface Count { key: string; views: number }
interface Hub {
  config: ProspectingConfig;
  todo: Todo[];
  appointments: Appointment[];
  funnel: { added: number; tested: number; missed: number; contacted: number; visited: number; booked: number; clients: number };
  traffic: { total: number; previous: number; byDay: Array<{ day: string; views: number }>; byPath: Count[]; bySource: Count[] };
  stock: { callable: number; unread: number; ranking: boolean };
  setup: { googleMaps: boolean; googlePlaces: boolean; sms: boolean; discord: boolean };
}
type Filter = 'all' | 'to_test' | 'missed' | 'visitors';
const FILTERS: Array<{ key: Filter; label: string; empty: string }> = [
  { key: 'all', label: 'Les plus chauds', empty: 'Personne à appeler. Cherchez des commerces, ils se classent ici tout seuls.' },
  { key: 'missed', label: 'Ont raté mon test', empty: 'Aucun pour l’instant. Testez quelques commerces : ceux qui ne répondent pas arrivent ici.' },
  { key: 'visitors', label: 'Ont ouvert leur page', empty: 'Personne encore. Copiez la page d’un prospect et envoyez-la-lui : vous verrez ici quand il l’ouvre.' },
  { key: 'to_test', label: 'À tester', empty: 'Tous vos prospects ont été testés.' },
];

const TODO: Record<TodoKind, { icon: typeof Phone; say: (t: Todo) => string }> = {
  appointment: { icon: Calendar, say: t => dateTime(t.at) },
  close: { icon: CalendarCheck, say: t => `Rendez-vous de ${dateTime(t.at)}. Il a eu lieu ?` },
  reply: { icon: Mail, say: t => `A répondu ${ago(t.at)}` },
  visitor: { icon: Eye, say: t => `Sur sa page ${ago(t.at)}` },
  callback: { icon: PhoneForwarded, say: t => `À rappeler, ${dateTime(t.at)}` },
};
const SOURCE: Record<Appointment['source'], string> = { page: 'pris depuis sa page', site: 'pris sur le site', call: 'pris au téléphone', manual: 'ajouté à la main' };

const PAGE_LABEL: Record<string, string> = {
  '/': 'Accueil', '/pricing': 'Tarifs', '/receptionist': 'Réceptionniste', '/how-it-works': 'Comment ça marche', '/contact': 'Contact',
  '/p': 'Pages des prospects', '/rdv': 'Prise de rendez-vous', '/faq': 'FAQ', '/about': 'À propos', '/blog': 'Blog',
};

function TrafficLine({ days }: { days: Array<{ day: string; views: number }> }) {
  const max = Math.max(1, ...days.map(d => d.views));
  return (
    <div className="flex items-end gap-[2px] h-16" role="img" aria-label={`Vues par jour, ${days.length} derniers jours, ${max} au plus haut`}>
      {days.map(d => (
        <span key={d.day} title={`${d.day.split('-').reverse().slice(0, 2).join('/')} : ${plural(d.views, 'vue')}`} className="flex-1 rounded-[2px]" style={{ height: `${Math.max(3, (d.views / max) * 100)}%`, background: d.views ? pro.accentHi : 'rgba(255,255,255,0.08)' }} />
      ))}
    </div>
  );
}

export default function Prospection() {
  const navigate = useNavigate();
  const { toasts, add: toast, remove } = useToast();
  const [hub, setHub] = useState<Hub | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [rows, setRows] = useState<ProspectCard[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [listing, setListing] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [appointment, setAppointment] = useState<{ moving: Appointment | null } | null>(null);
  const [writing, setWriting] = useState<OutreachTarget | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [calls, setCalls] = useState<CallStats | null>(null);
  const [callsOpen, setCallsOpen] = useState(false);

  /** À part du reste : sans ces chiffres, l'écran sert quand même. */
  const readCalls = useCallback(() => { api.get<CallStats>('/prospects/call-list/stats', { params: { days: 30 } }).then(({ data }) => setCalls(data?.byObjection ? data : null)).catch(() => undefined); }, []);

  const readHub = useCallback(async () => {
    try { setHub((await api.get<Hub>('/prospection/hub')).data); setFailed(false); } catch { setFailed(true); } finally { setLoading(false); }
  }, []);

  const request = useRef(0);
  const readRows = useCallback(async (which: Filter, at: number) => {
    const id = ++request.current;
    setListing(true);
    try {
      const { data } = await api.get<{ rows: ProspectCard[]; total: number }>('/prospection/next', { params: { filter: which, page: at } });
      if (id !== request.current) return;
      setRows(prev => (at === 1 ? data.rows : [...prev, ...data.rows.filter(r => !prev.some(p => p.id === r.id))]));
      setTotal(data.total);
      setPage(at);
    } catch { if (id === request.current) toast('La liste n’a pas pu être chargée.', 'error'); } finally { if (id === request.current) setListing(false); }
  }, [toast]);

  useEffect(() => { void readHub(); readCalls(); }, [readHub, readCalls]);
  useEffect(() => { void readRows(filter, 1); }, [filter, readRows]);
  // Revenir sur l'onglet après un appel : l'écran montre ce qui a bougé entre-temps.
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') void readHub(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [readHub]);

  const changed = useCallback(() => { void readHub(); readCalls(); void readRows(filter, 1); }, [readHub, readCalls, readRows, filter]);

  const refresh = async () => {
    setLoading(true);
    void api.post('/prospection/refresh').catch(() => undefined);
    changed();
  };

  const test = async (p: ProspectCard, result: CallTest) => {
    setRows(rs => rs.filter(r => r.id !== p.id));
    setTotal(n => Math.max(0, n - 1));
    try { await api.post(`/prospection/prospects/${p.id}/test`, { result }); toast(`${CALL_TEST_LABEL[result]} · ${p.businessName}`); void readHub(); } catch { toast('Le test n’a pas pu être noté.', 'error'); void readRows(filter, 1); }
  };

  const copy = async (p: ProspectCard) => {
    try {
      const { copied, url } = await copyPageLink(p.id);
      toast(copied ? `Page de ${p.businessName} copiée. Vous serez prévenu quand il l’ouvre.` : url, copied ? 'success' : 'info');
    } catch { toast('Le lien n’a pas pu être créé.', 'error'); }
  };

  const close = async (id: string, status: 'done' | 'no_show' | 'cancelled') => {
    setCancelling(null);
    try { await api.patch(`/prospection/appointments/${id}`, { status }); toast(status === 'done' ? 'Noté : il a eu lieu.' : status === 'no_show' ? 'Noté : il n’était pas là.' : 'Rendez-vous annulé.'); changed(); } catch { toast('Le rendez-vous n’a pas pu être mis à jour.', 'error'); }
  };

  const write = (p: ProspectCard) => setWriting({ id: p.id, businessName: p.businessName, email: p.email ?? undefined, phone: p.phone ?? undefined, city: p.city ?? undefined });

  const setUp: Array<false | { key: string; text: string; action: string; run: () => void }> = hub ? [
    !hub.config.bookingOpen && { key: 'hours', text: 'Ouvrez vos heures de rendez-vous. Tant que c’est fermé, un prospect intéressé ne peut pas réserver.', action: 'Choisir mes heures', run: () => setSettingsOpen(true) },
    hub.stock.callable === 0 && { key: 'stock', text: 'Aucun prospect avec un numéro. Lancez une recherche par métier et par commune.', action: 'Chercher', run: () => navigate('/admin/leads') },
  ] : [];
  const toSetUp = setUp.filter(x => x !== false);
  const unplugged = hub ? [
    !hub.setup.googleMaps && 'Trouver des commerces en lot sur Google Maps : ajoutez APIFY_API_KEY dans Render.',
    !hub.setup.googlePlaces && 'Trouver un commerce par son nom : ajoutez GOOGLE_PLACES_API_KEY dans Render.',
    !hub.setup.sms && 'Confirmer et rappeler les rendez-vous par SMS : l’envoi de SMS est coupé.',
  ].filter(x => x !== false) : [];

  const f = hub?.funnel;
  const steps = f ? [
    { label: 'Trouvés', n: f.added, of: null }, { label: 'Testés', n: f.tested, of: null, more: f.missed ? `${f.missed} ont raté l’appel` : null },
    { label: 'Contactés', n: f.contacted, of: null }, { label: 'Ont ouvert leur page', n: f.visited, of: f.contacted }, { label: 'Rendez-vous', n: f.booked, of: f.contacted }, { label: 'Clients', n: f.clients, of: f.booked },
  ] : [];
  const coming = (hub?.appointments ?? []).filter(a => new Date(a.startsAt).getTime() > Date.now());
  const trend = hub && hub.traffic.previous > 0 ? Math.round(((hub.traffic.total - hub.traffic.previous) / hub.traffic.previous) * 100) : null;

  return (
    <div className="space-y-6 max-w-[1200px]">
      <ToastContainer toasts={toasts} remove={remove} />
      <PageHeader
        title="Prospection"
        subtitle={hub ? `${plural(hub.stock.callable, 'commerce')} à appeler${hub.stock.unread ? `, ${plural(hub.stock.unread, 'site')} à lire` : ''}` : 'Qui appeler, qui regarde, qui vient.'}
        right={
          <div className="flex items-center gap-2">
            <GhostBtn size="sm" onClick={() => navigate('/admin/leads')}><Search size={12} /> <span className="sr-only sm:not-sr-only">Trouver des commerces</span></GhostBtn>
            <IconBtn onClick={() => setSettingsOpen(true)} title="Vos heures de rendez-vous"><Settings size={15} /></IconBtn>
            <IconBtn onClick={() => void refresh()} title="Relire les sites et reclasser"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /></IconBtn>
          </div>
        }
      />

      {failed && !hub ? (
        <Card><div className="px-5 py-12 text-center">
          <p className="text-[13.5px]" style={{ color: pro.text }}>La prospection n’a pas pu être chargée.</p>
          <div className="mt-4 inline-block"><GhostBtn size="sm" onClick={() => void readHub()}>Réessayer</GhostBtn></div>
        </div></Card>
      ) : !hub ? (
        <div className="space-y-4" aria-hidden="true">{[120, 320].map(h => <div key={h} className="rounded-2xl animate-pulse" style={{ height: h, background: pro.panel }} />)}</div>
      ) : (
        <>
          {toSetUp.length > 0 && (
            <section>
              <SectionHead title="À régler une fois" />
              <Card>
                <ul>
                  {toSetUp.map((s, i) => (
                    <li key={s.key} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 px-5 py-3.5" style={i ? { borderTop: `1px solid ${pro.border}` } : undefined}>
                      <p className="text-[13.5px] leading-relaxed max-w-[68ch]" style={{ color: pro.text }}>{s.text}</p>
                      <PrimaryBtn size="sm" onClick={s.run}>{s.action}</PrimaryBtn>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
            <div className="space-y-6 min-w-0">
              <section>
                <SectionHead title="À faire maintenant" />
                <Card>
                  {hub.todo.length === 0 ? (
                    <p className="px-5 py-6 text-[13.5px] leading-relaxed" style={{ color: pro.textSec }}>Rien ne vous attend. Appelez les premiers de la liste ci-dessous.</p>
                  ) : (
                    <ul>
                      {hub.todo.map((t, i) => {
                        const { icon: Icon, say } = TODO[t.kind];
                        const href = telHref(t.phone);
                        return (
                          <li key={`${t.kind}-${t.key}`} className="flex items-center gap-3 px-4 py-3" style={i ? { borderTop: `1px solid ${pro.border}` } : undefined}>
                            <Icon size={16} className="shrink-0" style={{ color: t.kind === 'visitor' || t.kind === 'reply' ? pro.ok : pro.textSec }} aria-hidden="true" />
                            <button type="button" disabled={!t.prospectId} onClick={() => setOpenId(t.prospectId)} className="min-w-0 flex-1 text-left">
                              <span className="block text-[13.5px] font-medium truncate" style={{ color: pro.text }}>{t.name}</span>
                              <span className="block text-[12.5px] leading-snug" style={{ color: pro.textSec }}>{say(t)}{t.detail ? <span className="line-clamp-2" style={{ color: pro.textTer }}>{t.detail}</span> : null}</span>
                            </button>
                            {t.kind === 'close' ? (
                              <span className="flex gap-1.5 shrink-0">
                                <GhostBtn size="sm" onClick={() => void close(t.appointmentId!, 'done')}>Oui</GhostBtn>
                                <GhostBtn size="sm" onClick={() => void close(t.appointmentId!, 'no_show')}>Absent</GhostBtn>
                              </span>
                            ) : href && (
                              <a href={href} onClick={() => t.prospectId && setOpenId(t.prospectId)} title={`Appeler ${t.phone}`} aria-label={`Appeler ${t.name}`} className={iconBtn} style={iconBtnStyle}><Phone size={14} /></a>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Card>
              </section>

              <section>
                <SectionHead title="Qui appeler" />
                <div className="flex gap-1.5 mb-3 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Filtrer">
                  {FILTERS.map(x => <ChoicePill key={x.key} active={filter === x.key} onClick={() => setFilter(x.key)}>{x.label}</ChoicePill>)}
                </div>
                <Card>
                  {hub.stock.ranking && <p className="px-5 py-3 text-[12.5px]" style={{ color: pro.textSec, borderBottom: `1px solid ${pro.border}` }}>Le classement se calcule. Actualisez dans une minute.</p>}
                  {filter === 'to_test' && rows.length > 0 && <p className="px-5 py-3 text-[12.5px] leading-relaxed" style={{ color: pro.textSec, borderBottom: `1px solid ${pro.border}` }}>Appelez comme un client, vers 12 h 30 ou 18 h 15, puis notez ce qui s’est passé.</p>}
                  {rows.length === 0 ? (
                    listing ? <div className="py-14 grid place-items-center"><Loader2 size={18} className="animate-spin" style={{ color: pro.textTer }} /></div>
                      : <p className="px-5 py-10 text-[13.5px] leading-relaxed text-center" style={{ color: pro.textSec }}>{FILTERS.find(x => x.key === filter)!.empty}</p>
                  ) : (
                    <ul style={{ opacity: listing && page === 1 ? 0.5 : 1 }}>
                      {rows.map((p, i) => {
                        const href = telHref(p.phone);
                        return (
                          <li key={p.id} className="px-4 py-3" style={i ? { borderTop: `1px solid ${pro.border}` } : undefined}>
                            <div className="flex items-center gap-3">
                              <span className="w-8 shrink-0 text-right text-[15px] tabular-nums" title="Score sur 100" style={{ color: p.heat >= 50 ? pro.text : pro.textTer }}>{p.heat}</span>
                              <button type="button" onClick={() => setOpenId(p.id)} className="min-w-0 flex-1 text-left">
                                <span className="block text-[13.5px] font-medium truncate" style={{ color: pro.text }}>{p.businessName}</span>
                                <span className="block text-[12px] truncate" style={{ color: pro.textTer }}>
                                  {[p.city, NICHE_LABEL[p.niche ?? ''] ?? p.businessType, filter === 'visitors' && p.lastVisitAt ? `page ouverte ${ago(p.lastVisitAt)}` : null, p.callAttempts ? plural(p.callAttempts, 'appel') : 'jamais appelé'].filter(Boolean).join(' · ')}
                                </span>
                                {p.heatReasons.length > 0 && <span className="block text-[12.5px] leading-snug mt-0.5" style={{ color: pro.textSec }}>{p.heatReasons.slice(0, 3).join(', ')}</span>}
                              </button>
                              <button type="button" onClick={() => void copy(p)} title="Copier le lien de sa page" aria-label={`Copier la page de ${p.businessName}`} className={iconBtn} style={iconBtnStyle}><Link2 size={14} /></button>
                              {href && <a href={href} onClick={() => filter !== 'to_test' && setOpenId(p.id)} title={`Appeler ${p.phone}`} aria-label={`Appeler ${p.businessName}`} className={iconBtn} style={{ ...iconBtnStyle, background: pro.text, color: pro.bg }}><Phone size={14} /></a>}
                            </div>
                            {filter === 'to_test' && (
                              <div className="flex flex-wrap gap-1.5 mt-2.5 pl-11">
                                {CALL_TESTS.map(t => <ChoicePill key={t.key} active={false} onClick={() => void test(p, t.key)}>{t.label}</ChoicePill>)}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {rows.length > 0 && rows.length < total && (
                    <div className="px-4 py-3 text-center" style={{ borderTop: `1px solid ${pro.border}` }}>
                      <GhostBtn size="sm" disabled={listing} onClick={() => void readRows(filter, page + 1)}>{listing && <Loader2 size={12} className="animate-spin" />} Voir la suite ({(total - rows.length).toLocaleString('fr-FR')})</GhostBtn>
                    </div>
                  )}
                </Card>
              </section>
            </div>

            <div className="space-y-6 min-w-0">
              <section>
                <SectionHead title="Rendez-vous" action={<IconBtn onClick={() => setAppointment({ moving: null })} title="Ajouter un rendez-vous"><Plus size={15} /></IconBtn>} />
                <Card>
                  {coming.length === 0 ? <p className="px-5 py-5 text-[13px] leading-relaxed" style={{ color: pro.textSec }}>Aucun rendez-vous à venir.</p> : (
                    <ul>
                      {coming.map((a, i) => (
                        <li key={a.id} className="px-5 py-3.5" style={i ? { borderTop: `1px solid ${pro.border}` } : undefined}>
                          <p className="text-[13.5px] font-medium first-letter:uppercase" style={{ color: pro.text }}>{dateTime(a.startsAt)}</p>
                          <button type="button" disabled={!a.prospectId} onClick={() => setOpenId(a.prospectId)} className="block text-left text-[13px] mt-0.5" style={{ color: pro.textSec }}>{a.businessName && a.businessName !== a.name ? `${a.name}, ${a.businessName}` : a.name}</button>
                          <p className="text-[12px] mt-0.5" style={{ color: pro.textTer }}>{MODE_LABEL[a.mode]}, {SOURCE[a.source]}</p>
                          {a.address && a.mode === 'visit' && <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a.address)}`} target="_blank" rel="noreferrer noopener" className="block text-[12.5px] mt-1 underline underline-offset-4" style={{ color: pro.textSec }}>{a.address}</a>}
                          {a.note && <p className="text-[12.5px] mt-1.5 leading-relaxed" style={{ color: pro.textSec }}>{a.note}</p>}
                          <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                            {cancelling === a.id ? (
                              <>
                                <span className="text-[12.5px] mr-1" style={{ color: pro.text }}>{a.notify ? 'Annuler et le prévenir ?' : 'Annuler ?'}</span>
                                <PrimaryBtn size="sm" onClick={() => void close(a.id, 'cancelled')}>Oui</PrimaryBtn>
                                <GhostBtn size="sm" onClick={() => setCancelling(null)}>Non</GhostBtn>
                              </>
                            ) : (
                              <>
                                {telHref(a.phone) && <a href={telHref(a.phone)!} className="inline-flex items-center gap-2 h-8 px-4 rounded-full text-[12px] font-medium" style={{ border: `1px solid ${pro.border}`, color: pro.text }}><Phone size={12} /> Appeler</a>}
                                <GhostBtn size="sm" onClick={() => setAppointment({ moving: a })}>Déplacer</GhostBtn>
                                <GhostBtn size="sm" onClick={() => setCancelling(a.id)}>Annuler</GhostBtn>
                              </>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </section>

              {calls && (
                <section>
                  <SectionHead title="Ce que disent vos appels" />
                  <Card>
                    <div className="px-5 py-5 text-[13.5px] leading-relaxed space-y-1.5" style={{ color: pro.textSec }}>
                      {calls.calls === 0 ? <p>Ouvrez un prospect, appelez, puis touchez « Raconter l’appel ». Ce qu’on vous demande et ce qui bloque s’affichera ici.</p> : (
                        <>
                          <p style={{ color: pro.text }}>{callsInShort(calls).count}</p>
                          {callsInShort(calls).back.map(x => <p key={x}>{x}</p>)}
                          <div className="pt-2"><GhostBtn size="sm" onClick={() => setCallsOpen(true)}>Voir et progresser</GhostBtn></div>
                        </>
                      )}
                    </div>
                  </Card>
                </section>
              )}

              <section>
                <SectionHead title="Où ça bloque, sur 30 jours" />
                <Card>
                  <div className="px-5 py-3">
                    {steps.map(s => (
                      <BarLine key={s.label} label={s.label} value={s.n} max={Math.max(...steps.map(x => x.n))}
                        right={[s.n.toLocaleString('fr-FR'), s.of ? `${Math.round((s.n / s.of) * 100)} %` : null, s.more].filter(Boolean).join(' · ')} />
                    ))}
                  </div>
                </Card>
              </section>

              <section>
                <SectionHead title="Votre site, sur 30 jours" />
                <Card>
                  <div className="px-5 py-5">
                    <p className="text-[14px]" style={{ color: pro.text }}>
                      <strong className="font-medium tabular-nums">{plural(hub.traffic.total, 'page vue', 'pages vues')}</strong>
                      {trend !== null && <span style={{ color: pro.textSec }}>, {trend >= 0 ? '+' : '−'}{Math.abs(trend)} % sur les 30 jours d’avant</span>}
                    </p>
                    <div className="mt-4"><TrafficLine days={hub.traffic.byDay} /></div>
                    {hub.traffic.total === 0 ? <p className="text-[12.5px] leading-relaxed mt-4" style={{ color: pro.textSec }}>Le compteur démarre avec cette version. Il compte des pages, jamais des personnes.</p> : (
                      <div className="mt-4 space-y-4">
                        {([['Pages', hub.traffic.byPath.map(x => ({ ...x, key: PAGE_LABEL[x.key] ?? x.key }))], ['D’où ils viennent', hub.traffic.bySource]] as const).map(([title, list]) => (
                          <div key={title}>
                            <p className="text-[12px] font-medium mb-0.5" style={{ color: pro.textTer }}>{title}</p>
                            {list.slice(0, 6).map(x => <BarLine key={x.key} label={x.key} value={x.views} max={list[0].views} right={x.views.toLocaleString('fr-FR')} />)}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              </section>

              {unplugged.length > 0 && (
                <section>
                  <SectionHead title="Pas encore branché" />
                  <Card>
                    <ul>{unplugged.map((x, i) => <li key={x} className="px-5 py-3 text-[12.5px] leading-relaxed" style={{ color: pro.textSec, ...(i ? { borderTop: `1px solid ${pro.border}` } : {}) }}>{x}</li>)}</ul>
                  </Card>
                </section>
              )}
            </div>
          </div>
        </>
      )}

      <ProspectSheet prospectId={openId} onClose={() => setOpenId(null)} onChanged={changed} onWrite={p => { setOpenId(null); write(p); }} toast={toast} />
      <SlideSheet open={callsOpen} onClose={() => setCallsOpen(false)} title="Ce que disent vos appels" subtitle="Sur 30 jours" width="w-[760px]">
        <CallInsights stats={calls} onCoached={coaching => setCalls(c => (c ? { ...c, coaching } : c))} />
      </SlideSheet>
      <SettingsSheet open={settingsOpen} config={hub?.config ?? null} onClose={() => setSettingsOpen(false)} onError={m => toast(m, 'error')} onSaved={config => { setHub(h => (h ? { ...h, config } : h)); toast('Réglages enregistrés.'); }} />
      <AppointmentSheet open={!!appointment} moving={appointment?.moving ?? null} onClose={() => setAppointment(null)} onSaved={m => { toast(m); changed(); }} onError={m => toast(m, 'error')} />
      <OutreachSheet open={!!writing} onClose={() => setWriting(null)} target={writing} channel={writing?.email ? 'email' : 'sms'} onError={m => toast(m, 'error')} onSent={({ channel, to }) => { toast(`${channel === 'email' ? 'Mail noté pour' : 'SMS envoyé à'} ${to}`); changed(); }} />
    </div>
  );
}
