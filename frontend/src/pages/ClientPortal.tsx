import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import axios from 'axios';
import {
  Phone, Calendar, Users, BarChart3, Clock, TrendingUp,
  ChevronDown, ChevronUp, Star, ArrowRight,
  RefreshCw, AlertCircle, CheckCircle2
} from '../components/icons';
import {
  ResponsiveContainer, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip
} from 'recharts';
import QwillioLogo from '../components/QwillioLogo';
import OrbsLoader from '../components/OrbsLoader';
import LangToggle from '../components/LangToggle';
import { useLang } from '../stores/langStore';

type Tab = 'overview' | 'calls' | 'bookings' | 'leads' | 'analytics';

// Portal data shape is intentionally loose — the backend returns heterogeneous nested
// objects per tab that the legacy UI accesses dynamically. Tightening here would cascade
// dozens of casts without runtime gain. Public portal page only.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SliceAny = any;
interface PortalData {
  overview: SliceAny;
  calls: SliceAny;
  bookings: SliceAny;
  leads: SliceAny;
  analytics: SliceAny;
}

const sentimentStyle = (s: string) => {
  switch (s?.toLowerCase()) {
    case 'positive': return 'bg-[color:var(--q2-ok-bg)] text-[color:var(--q2-ok-ink)] border border-[color:var(--q2-ok-brd)]';
    case 'negative': return 'bg-[color:var(--q2-bad-bg)] text-[color:var(--q2-bad-ink)] border border-[color:var(--q2-bad-brd)]';
    default: return 'bg-q2-plate text-q2-graphite border border-q2-plate';
  }
};

export default function ClientPortal() {
  const [params] = useSearchParams();
  const clientId = params.get('id') || '';
  const token = params.get('token') || '';
  const { t } = useLang();

  const [tab, setTab] = useState<Tab>('overview');
  const [data, setData] = useState<PortalData>({ overview: null, calls: null, bookings: null, leads: null, analytics: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedCall, setExpandedCall] = useState<string | null>(null);

  const api = axios.create({ baseURL: '/api', headers: { 'x-portal-token': token } });

  const fetchData = async () => {
    if (!clientId || !token) { setError(t('portal.error.link')); setLoading(false); return; }
    try {
      setLoading(true);
      const [overview, calls, bookings, leads, analytics] = await Promise.all([
        api.get(`/client-portal/${clientId}/overview`),
        api.get(`/client-portal/${clientId}/calls?page=1&limit=20`),
        api.get(`/client-portal/${clientId}/bookings`),
        api.get(`/client-portal/${clientId}/leads?page=1&limit=20`),
        api.get(`/client-portal/${clientId}/analytics?days=30`),
      ]);
      setData({
        overview: overview.data,
        calls: calls.data,
        bookings: bookings.data,
        leads: leads.data,
        analytics: analytics.data,
      });
    } catch (err: any) {
      const errData = err.response?.data?.error;
      setError(typeof errData === 'string' ? errData : (errData?.message || err.message || t('portal.error.load')));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, [clientId, token]);

  if (error) {
    return (
      <div className="min-h-screen bg-q2-canvas flex items-center justify-center px-6">
        <LangToggle className="fixed top-4 right-4 z-50" />
        <div className="text-center">
          <AlertCircle size={48} className="mx-auto text-red-400 mb-4" />
          <h2 className="text-2xl font-semibold text-q2-ink mb-2">{t('portal.error.title')}</h2>
          <p className="text-q2-body">{error}</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <>
        <LangToggle className="fixed top-4 right-4 z-50" />
        <OrbsLoader size={40} label={t('portal.loading')} />
      </>
    );
  }

  const ov = data.overview || {};
  const tabs: { key: Tab; label: string; icon: any }[] = [
    { key: 'overview', label: t('portal.tab.overview'), icon: BarChart3 },
    { key: 'calls', label: t('portal.tab.calls'), icon: Phone },
    { key: 'bookings', label: t('portal.tab.bookings'), icon: Calendar },
    { key: 'leads', label: t('portal.tab.leads'), icon: Users },
    { key: 'analytics', label: t('portal.tab.analytics'), icon: TrendingUp },
  ];

  return (
    <div className="min-h-screen bg-q2-canvas text-q2-ink">

      {/* ── Header ── */}
      <header className="sticky top-0 z-40 bg-q2-canvas/80 backdrop-blur-xl border-b border-q2-plate">
        <div className="max-w-[1120px] mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QwillioLogo size={28} />
            <span className="text-xl font-semibold tracking-tight">Qwillio</span>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-medium">{ov.businessName || t('portal.business.default')}</p>
              <p className="text-xs text-q2-body">{ov.planType || 'Pro'}</p>
            </div>
            <button
              onClick={fetchData}
              className="inline-flex items-center gap-1.5 rounded-full bg-q2-ink text-q2-canvas px-3 py-1.5 text-sm font-medium text-q2-ink hover:bg-q2-ink/85 transition-colors"
            >
              <RefreshCw size={16} /> {t('portal.refresh')}
            </button>
            <LangToggle />
          </div>
        </div>
      </header>

      {/* ── Tabs ── */}
      <nav className="border-b border-q2-plate bg-q2-band">
        <div className="max-w-[1120px] mx-auto px-6 flex gap-1 overflow-x-auto">
          {tabs.map(tb => (
            <button
              key={tb.key}
              onClick={() => setTab(tb.key)}
              aria-pressed={tab === tb.key}
              className={`flex items-center gap-1.5 px-4 py-2 my-1.5 rounded-full text-sm font-medium transition-colors whitespace-nowrap border ${
                tab === tb.key
                  ? 'bg-q2-ink border-q2-ink text-q2-canvas'
                  : 'bg-transparent border-transparent text-q2-body hover:text-q2-ink hover:bg-q2-canvas'
              }`}
            >
              <tb.icon size={16} />
              {tb.label}
            </button>
          ))}
        </div>
      </nav>

      {/* ── Content ── */}
      <main className="max-w-[1120px] mx-auto px-6 py-8">

        {/* ═══ OVERVIEW ═══ */}
        {tab === 'overview' && (
          <div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
              <KpiCard label={t('portal.kpi.today')} value={ov.callsToday || 0} icon={Phone} color="blue" />
              <KpiCard label={t('portal.kpi.month')} value={ov.callsThisMonth || 0} icon={Phone} color="indigo" />
              <KpiCard label={t('portal.kpi.bookings')} value={ov.bookingsThisMonth || 0} icon={Calendar} color="purple" />
              <KpiCard label={t('portal.kpi.leads')} value={ov.leadsThisMonth || 0} icon={Users} color="amber" />
              <KpiCard label={t('portal.kpi.avgDuration')} value={`${ov.avgDuration || 0}s`} icon={Clock} color="cyan" />
              <KpiCard label={t('portal.kpi.positiveRate')} value={`${ov.positiveRate || 0}%`} icon={Star} color="emerald" />
            </div>

            {ov.isTrial && (
              <div className="flex items-center gap-3 bg-q2-plate border border-q2-plate rounded-2xl px-6 py-4">
                <AlertCircle size={20} className="text-q2-ink flex-shrink-0" />
                <span className="text-sm text-q2-ink">{t('portal.trial.text')} <strong>{ov.trialDaysLeft || 0} {t('portal.trial.days')}</strong></span>
                <a href="/dashboard/billing" className="ml-auto inline-flex items-center gap-1 rounded-full bg-q2-ink text-q2-canvas px-3 py-1.5 text-sm font-medium text-q2-ink hover:bg-q2-ink/85 transition-colors">
                  {t('portal.trial.upgrade')} <ArrowRight size={14} />
                </a>
              </div>
            )}
          </div>
        )}

        {/* ═══ CALLS ═══ */}
        {tab === 'calls' && (
          <div>
            <h2 className="text-2xl font-semibold tracking-tight mb-6">{t('portal.calls.title')}</h2>
            <div className="space-y-3">
              {(data.calls?.data || []).map((call: any) => {
                const isExpanded = expandedCall === call.id;
                return (
                  <div key={call.id} className="rounded-2xl border border-q2-plate bg-q2-band overflow-hidden">
                    <div
                      className="flex items-center justify-between px-6 py-4 cursor-pointer hover:bg-q2-plate transition-colors"
                      onClick={() => setExpandedCall(isExpanded ? null : call.id)}
                    >
                      <div className="flex items-center gap-3">
                        <Phone size={16} className="text-q2-body" />
                        <span className="text-sm font-medium">{call.phoneNumber || t('portal.calls.unknown')}</span>
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${sentimentStyle(call.sentiment)}`}>
                          {call.sentiment || t('portal.calls.neutral')}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-sm text-q2-body">
                        <span>{call.durationSeconds ? `${Math.floor(call.durationSeconds / 60)}m${call.durationSeconds % 60}s` : '-'}</span>
                        <span className="hidden sm:inline">{new Date(call.createdAt).toLocaleString('fr-FR')}</span>
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </div>
                    </div>
                    {isExpanded && (
                      <div className="px-6 pb-5 pt-2 border-t border-q2-plate space-y-2">
                        {call.summary && <p className="text-sm text-q2-ink/80"><strong>{t('portal.calls.summary')} :</strong> {call.summary}</p>}
                        {call.outcome && <p className="text-sm text-q2-ink/80"><strong>{t('portal.calls.outcome')} :</strong> {call.outcome}</p>}
                        {call.bookingRequested && (
                          <p className="inline-flex items-center gap-1.5 text-sm text-emerald-600 font-medium">
                            <CheckCircle2 size={14} /> {t('portal.calls.bookingReq')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {(!data.calls?.data || data.calls.data.length === 0) && (
                <div className="text-center py-16 text-q2-body">{t('portal.calls.empty')}</div>
              )}
            </div>
          </div>
        )}

        {/* ═══ BOOKINGS ═══ */}
        {tab === 'bookings' && (
          <div>
            <h2 className="text-2xl font-semibold tracking-tight mb-6">{t('portal.bookings.title')}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(data.bookings?.data || data.bookings || []).map((b: any) => (
                <div key={b.id} className="rounded-2xl border border-q2-plate bg-q2-band p-6 flex items-start gap-4">
                  <div className="flex-shrink-0 w-14 h-14 rounded-xl bg-q2-plate flex flex-col items-center justify-center">
                    <span className="text-lg font-bold text-q2-ink leading-none">{new Date(b.bookingDate).toLocaleDateString('fr-FR', { day: '2-digit' })}</span>
                    <span className="text-[10px] text-q2-ink font-medium">{new Date(b.bookingDate).toLocaleDateString('fr-FR', { month: 'short' })}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{b.customerName || t('portal.bookings.client')}</p>
                    <p className="text-xs text-q2-body mt-0.5">{new Date(b.bookingDate).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
                    {b.customerPhone && <p className="text-xs text-q2-body mt-0.5">{b.customerPhone}</p>}
                  </div>
                  <span className={`flex-shrink-0 text-xs font-medium px-2.5 py-1 rounded-full ${
                    b.status === 'confirmed' ? 'bg-q2-plate text-q2-ink' :
                    b.status === 'cancelled' ? 'bg-[color:var(--q2-bad-bg)] text-[color:var(--q2-bad-ink)] border border-[color:var(--q2-bad-brd)]' :
                    'bg-q2-plate text-q2-ink'
                  }`}>
                    {b.status === 'confirmed' ? t('portal.bookings.confirmed') : b.status === 'cancelled' ? t('portal.bookings.cancelled') : t('portal.bookings.pending')}
                  </span>
                </div>
              ))}
              {(!(data.bookings?.data || data.bookings) || (data.bookings?.data || data.bookings).length === 0) && (
                <div className="col-span-full text-center py-16 text-q2-body">{t('portal.bookings.empty')}</div>
              )}
            </div>
          </div>
        )}

        {/* ═══ LEADS ═══ */}
        {tab === 'leads' && (
          <div>
            <h2 className="text-2xl font-semibold tracking-tight mb-6">{t('portal.leads.title')}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(data.leads?.data || []).map((lead: any) => (
                <div key={lead.id} className="rounded-2xl border border-q2-plate bg-q2-band p-6">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm font-semibold">{lead.customerName || t('portal.leads.prospect')}</span>
                    <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${sentimentStyle(lead.sentiment)}`}>
                      {lead.sentiment || t('portal.calls.neutral')}
                    </span>
                  </div>
                  {lead.customerPhone && (
                    <p className="flex items-center gap-1.5 text-sm text-q2-body mb-3">
                      <Phone size={14} /> {lead.customerPhone}
                    </p>
                  )}
                  {lead.score && (
                    <div className="flex items-center gap-3 mb-3">
                      <span className="text-xs text-q2-body">{t('portal.leads.score')}</span>
                      <div className="flex-1 h-2 bg-q2-plate rounded-full overflow-hidden">
                        <div
                          className="h-full bg-q2-ink rounded-full transition-[width] duration-500 ease-out"
                          style={{ width: `${Math.min(lead.score * 10, 100)}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold text-q2-ink">{lead.score}/10</span>
                    </div>
                  )}
                  {lead.summary && <p className="text-sm text-q2-body leading-relaxed">{lead.summary}</p>}
                </div>
              ))}
              {(!data.leads?.data || data.leads.data.length === 0) && (
                <div className="col-span-full text-center py-16 text-q2-body">{t('portal.leads.empty')}</div>
              )}
            </div>
          </div>
        )}

        {/* ═══ ANALYTICS ═══ */}
        {tab === 'analytics' && (
          <div>
            <h2 className="text-2xl font-semibold tracking-tight mb-6">{t('portal.analytics.title')}</h2>

            {data.analytics?.dailyTrends && data.analytics.dailyTrends.length > 0 && (
              <div className="rounded-2xl border border-q2-plate bg-q2-band p-6 mb-6">
                <h3 className="text-lg font-semibold mb-4">{t('portal.analytics.daily')}</h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.analytics.dailyTrends}>
                      <defs>
                        <linearGradient id="blueGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="rgb(var(--q2-ink))" stopOpacity={0.2} />
                          <stop offset="95%" stopColor="rgb(var(--q2-ink))" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--q2-plate))" />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 11, fill: 'rgb(var(--q2-body))' }}
                        tickFormatter={(d) => new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}
                      />
                      <YAxis tick={{ fontSize: 11, fill: 'rgb(var(--q2-body))' }} />
                      <Tooltip
                        contentStyle={{
                          background: 'rgb(var(--q2-canvas))',
                          border: '1px solid rgb(var(--q2-plate))',
                          borderRadius: 12,
                          color: 'rgb(var(--q2-ink))',
                          boxShadow: 'none',
                        }}
                      />
                      <Area type="monotone" dataKey="totalCalls" stroke="rgb(var(--q2-ink))" fill="url(#blueGrad)" strokeWidth={2} name={t('portal.analytics.calls')} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {data.analytics?.sentimentBreakdown && (
              <div className="rounded-2xl border border-q2-plate bg-q2-band p-6">
                <h3 className="text-lg font-semibold mb-4">{t('portal.analytics.sentiment')}</h3>
                <div className="space-y-4">
                  {Object.entries(data.analytics.sentimentBreakdown).map(([key, val]: [string, any]) => (
                    <div key={key} className="flex items-center gap-4">
                      <span className="text-sm text-q2-body w-20 capitalize">{key}</span>
                      <div className="flex-1 h-3 bg-q2-plate rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-colors ${
                            key === 'positive' ? 'bg-emerald-500' :
                            key === 'negative' ? 'bg-red-400' :
                            'bg-amber-400'
                          }`}
                          style={{ width: `${val}%` }}
                        />
                      </div>
                      <span className="text-sm font-semibold w-12 text-right">{val}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

/* ── KPI Card ── */
function KpiCard({ label, value, icon: Icon, color }: { label: string; value: any; icon: any; color: string }) {
  const colorMap: Record<string, string> = {
    blue: 'bg-q2-plate text-q2-ink',
    indigo: 'bg-q2-plate text-q2-ink',
    purple: 'bg-q2-plate text-q2-ink',
    amber: 'bg-q2-plate text-q2-ink',
    cyan: 'bg-q2-plate text-q2-ink',
    emerald: 'bg-q2-plate text-q2-ink',
  };
  const c = colorMap[color] || colorMap.blue;
  return (
    <div className="rounded-2xl border border-q2-plate bg-q2-band p-5">
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-3 ${c}`}>
        <Icon size={18} />
      </div>
      <p className="text-2xl font-semibold tracking-tight">{value}</p>
      <p className="text-xs text-q2-body mt-1">{label}</p>
    </div>
  );
}
