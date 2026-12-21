// === FILE: ClientAnalytics.tsx ===
import { useEffect, useState, useCallback } from 'react';
import {
  BarChart3, Phone, Users, Clock, Zap,
  Calculator,
} from '../../components/icons';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import { fetchLive, peekLive } from '../../services/liveData';
import { formatDuration, formatShortDate } from '../../utils/format';

/** The cache key for a period. Must match what the boot warms, character for
 *  character, or the first visit spins for data it already has. */
const analyticsKey = (days: number) => `/my-dashboard/analytics?days=${days}`;
import PageHeader from '../../components/dashboard/PageHeader';

const TOOLTIP_STYLE = {
  background: '#12121A',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 10,
  fontSize: 12,
  color: '#F5F5F7',
  boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
};

/* Le sentiment est un SIGNAL, pas une palette: vert et rouge sourds pour ce
   qui va bien et mal, gris pour le neutre. Le jaune vif d'avant faisait du
   neutre l'état le plus voyant du graphique. */
const SENTIMENT_COLORS: Record<string, string> = {
  positive: '#6fbf95',
  neutral: '#8E8E93',
  negative: '#d77a74',
};

/* Les clés viennent de l'API en anglais, et le portail les affichait telles
   quelles (« positive », « negative ») sur une page en français. */
const SENTIMENT_LABELS: Record<string, string> = {
  positive: 'Positif',
  neutral: 'Neutre',
  negative: 'Négatif',
};

/* Une couleur par graphique: l'accent marque ce qui compte (le pic), le reste
   est dans le gris du texte. Deux séries entièrement mauves ne disaient pas
   où regarder. */
const ACCENT = '#F5F5F7';
const QUIET_BAR = 'rgba(255,255,255,0.14)';

type Period = 7 | 30 | 90;

interface AnalyticsData {
  summary?: {
    totalCalls?: number;
    totalLeads?: number;
    conversionRate?: number;
    avgCallDuration?: number;
    satisfactionScore?: number;
  };
  daily?: { date: string; calls: number; leads: number }[];
  sentiment?: Record<string, number>;
  peakHours?: Record<string, number>;
  peakDays?: Record<string, number>;
}

function Bone({ className }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-white/[0.06] ${className ?? ''}`} />;
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="flex items-center justify-between">
        <div className="space-y-2"><Bone className="h-7 w-36" /><Bone className="h-4 w-52" /></div>
        <Bone className="h-9 w-32 rounded-xl" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-4 space-y-3">
            <Bone className="h-4 w-4 rounded-full" />
            <Bone className="h-8 w-16" />
            <Bone className="h-3 w-20" />
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-6">
        <Bone className="h-56 w-full rounded-xl" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-6">
            <Bone className="h-4 w-32 mb-4" />
            <Bone className="h-48 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ClientAnalytics() {
  const [period, setPeriod] = useState<Period>(30);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [compareData, setCompareData] = useState<AnalyticsData | null>(null);
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  // The cached period goes on screen at once. A tab that was correct twenty
  // seconds ago should not blank itself to fetch the same numbers again.
  const [loading, setLoading] = useState(() => peekLive(analyticsKey(30)) === undefined);
  const [error, setError] = useState<string | null>(null);
  const [costPerLead, setCostPerLead] = useState(50);
  const [avgDealValue, setAvgDealValue] = useState(500);

  const fetchData = useCallback(async () => {
    const key = analyticsKey(period);
    const held = peekLive<AnalyticsData>(key);
    if (held) setData(held);
    setLoading(!held);
    setError(null);
    try {
      const [an, compare, ov] = await Promise.all([
        fetchLive<AnalyticsData>(key),
        fetchLive<AnalyticsData>(analyticsKey(period * 2)).catch(() => null),
        fetchLive<Record<string, unknown>>('/my-dashboard/overview').catch(() => null),
      ]);
      setData(an);
      setCompareData(compare);
      setOverview(ov);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number; data?: { error?: string } } })?.response?.status;
      if (status === 404) setError('no-profile');
      else setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Erreur de connexion');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading) return <LoadingSkeleton />;

  if (error || !data) {
    const isNoProfile = error === 'no-profile';
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center px-6">
        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-4 ${isNoProfile ? 'bg-white/[0.06]' : 'bg-red-500/10'}`}>
          <BarChart3 size={26} className={isNoProfile ? 'text-portal-ink' : 'text-red-400'} />
        </div>
        <h2 className="text-lg font-semibold text-portal-ink mb-1">
          {isNoProfile ? 'Compte en cours de configuration' : 'Impossible de charger les analytiques'}
        </h2>
        <p className="text-sm text-portal-ter mb-5 max-w-xs leading-relaxed">
          {isNoProfile ? "Votre espace client est en cours d'activation." : (error ?? 'Vérifiez votre connexion.')}
        </p>
        <div className="flex gap-3">
          {isNoProfile && (
            <a href="/dashboard/support" className="px-5 py-2.5 text-sm font-medium text-portal-ink bg-transparent border border-white/[0.14] rounded-full hover:bg-white/[0.06] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30">
              Contacter le support
            </a>
          )}
          <button
            onClick={fetchData}
            className="px-5 py-2.5 text-sm font-medium text-portal-ter bg-white/[0.06] rounded-full hover:bg-white/[0.10] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  const summary = data.summary ?? {};
  const daily = data.daily ?? [];
  const totalCalls = summary.totalCalls ?? 0;
  const totalLeads = summary.totalLeads ?? 0;
  const conversionRate = summary.conversionRate ?? 0;
  const avgCallDuration = summary.avgCallDuration ?? 0;

  const prevCalls = (compareData?.summary?.totalCalls ?? 0) - totalCalls;
  const callsDelta = prevCalls > 0 ? Math.round(((totalCalls - prevCalls) / prevCalls) * 100) : 0;
  const prevLeads = (compareData?.summary?.totalLeads ?? 0) - totalLeads;
  const leadsDelta = prevLeads > 0 ? Math.round(((totalLeads - prevLeads) / prevLeads) * 100) : 0;

  const sentimentPie = data.sentiment
    ? Object.entries(data.sentiment).filter(([, v]) => v > 0).map(([k, v]) => ({ name: k, value: v }))
    : [];

  const hourData = data.peakHours
    ? Object.entries(data.peakHours)
        .map(([h, v]) => ({ hour: `${h}h`, calls: v }))
        .sort((a, b) => parseInt(a.hour) - parseInt(b.hour))
    : [];

  const dayNames = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
  const dayData = data.peakDays
    ? Object.entries(data.peakDays).map(([d, v]) => ({ day: dayNames[parseInt(d)] ?? d, calls: v }))
    : [];

  const peakHour = hourData.reduce((m, h) => Math.max(m, h.calls), 0);
  const peakDay = dayData.reduce((m, d) => Math.max(m, d.calls), 0);

  /* Le vrai abonnement du client, ou rien. Le repli à 197 était un chiffre
     inventé, et il n'existe dans aucun forfait: le ROI affiché ne parlait donc
     pas du client qui le lisait. Sans montant connu, le calcul ne s'affiche
     pas plutôt que de s'appuyer sur une invention. */
  const monthlyFee = (overview?.client as Record<string, number> | undefined)?.monthlyFee ?? 0;
  const potentialRevenue = totalLeads * avgDealValue * (conversionRate / 100);
  const leadsValue = totalLeads * costPerLead;
  const roi = monthlyFee > 0 ? Math.round(((potentialRevenue - monthlyFee) / monthlyFee) * 100) : 0;

  const funnelData = [
    { stage: 'Total appels', value: totalCalls, color: '#F5F5F7' },
    { stage: 'Leads captés', value: totalLeads, color: '#F5F5F7' },
    { stage: 'Conversions est.', value: Math.round(totalLeads * (conversionRate / 100)), color: '#34d399' },
  ];

  const kpis = [
    { label: 'Total appels', value: totalCalls, delta: callsDelta, icon: Phone },
    { label: 'Leads captés', value: totalLeads, delta: leadsDelta, icon: Users },
    { label: 'Taux conversion', value: `${conversionRate}%`, delta: undefined as number | undefined, icon: Zap },
    { label: 'Durée moy.', value: formatDuration(avgCallDuration), delta: undefined as number | undefined, icon: Clock },
  ];

  const emptyChart = (
    <div className="h-full flex items-center justify-center text-portal-ter text-sm">Pas encore de données</div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      {/* Même entête que les autres pages: c'est celle-ci qui sert de
          référence, elle passe simplement par le composant partagé. */}
      <PageHeader
        title="Analytiques"
        /* Espace INSÉCABLE avant « IA »: le sous-titre passait à la ligne
           juste avant, laissant deux lettres seules sur la seconde ligne
           (retour utilisateur). */
        subtitle={'Performances de votre réceptionniste\u00a0IA'}
        action={
          <div className="flex items-center gap-1 bg-white/[0.04] border border-white/[0.06] rounded-xl p-1">
            {([7, 30, 90] as Period[]).map(d => (
              <button
                key={d}
                onClick={() => setPeriod(d)}
                aria-pressed={period === d}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 ${
                  period === d ? 'bg-white/[0.08] text-portal-ink border-white/[0.14]' : 'text-portal-ter border-transparent hover:text-portal-sec'
                }`}
              >
                {d}j
              </button>
            ))}
          </div>}
        kpis={kpis}
      />

      {/* Area chart – full width */}
      <section className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-6">
        <h3 className="text-sm font-medium text-portal-ink mb-0.5">Volume d'appels</h3>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <p className="text-xs text-portal-ter">Par jour, sur {period} jours</p>
          <div className="flex items-center gap-4 text-[12px] text-portal-ter">
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full" style={{ background: ACCENT }} aria-hidden="true" />Appels</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full bg-white/45" aria-hidden="true" />Leads</span>
          </div>
        </div>
        <div className="h-60">
          {daily.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={daily} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="gCalls" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={ACCENT} stopOpacity={0.18} />
                    <stop offset="100%" stopColor={ACCENT} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 12, fill: 'rgba(255,255,255,0.3)' }}
                  tickFormatter={d => formatShortDate(d)}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis tick={{ fontSize: 12, fill: 'rgba(255,255,255,0.3)' }} axisLine={false} tickLine={false} width={28} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ stroke: 'rgba(255,255,255,0.1)', strokeWidth: 1 }} />
                <Area type="monotone" dataKey="calls" stroke={ACCENT} fill="url(#gCalls)" strokeWidth={2} name="Appels" />
                <Area type="monotone" dataKey="leads" stroke="rgba(255,255,255,0.45)" fill="none" strokeWidth={1.5} name="Leads" />
              </AreaChart>
            </ResponsiveContainer>
          ) : emptyChart}
        </div>
      </section>

      {/* Sentiment + Peak hours + Day distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Sentiment donut */}
        <section className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-6">
          <h3 className="text-sm font-medium text-portal-ink mb-0.5">Sentiment</h3>
          <p className="text-xs text-portal-ter mb-4">Satisfaction des appelants</p>
          {sentimentPie.length > 0 ? (
            <div className="flex flex-col gap-4">
              {/* Une part se lit sur UNE barre empilée. L'anneau à trois
                  couleurs vives demandait de comparer des angles. */}
              <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
                {sentimentPie.map((p) => (
                  <span key={p.name} className="h-full" style={{ flexGrow: p.value, background: SENTIMENT_COLORS[p.name] ?? '#8E8E93' }} />
                ))}
              </div>
              <ul className="w-full space-y-2">
                {sentimentPie.map((s, i) => {
                  const total = sentimentPie.reduce((sum, p) => sum + p.value, 0);
                  return (
                    <li key={i} className="flex items-center gap-2.5">
                      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: SENTIMENT_COLORS[s.name] ?? '#8E8E93' }} />
                      <span className="text-[12.5px] text-portal-sec flex-1">{SENTIMENT_LABELS[s.name] ?? s.name}</span>
                      <span className="text-[12px] tabular-nums text-portal-ter">{Math.round((s.value / total) * 100)}%</span>
                      <span className="w-10 text-right text-[12px] font-medium tabular-nums text-portal-sec">{s.value}</span>
                    </li>
                  );
                })}
              </ul>
              {summary.satisfactionScore !== undefined && (
                <div className="w-full pt-3 border-t border-white/[0.06]">
                  <p className="text-[12px] text-portal-ter mb-0.5">Score de satisfaction</p>
                  <p className="text-xl font-medium tabular-nums text-portal-ink">{summary.satisfactionScore}%</p>
                </div>
              )}
            </div>
          ) : (
            <div className="h-40 flex items-center justify-center text-portal-ter text-sm">Pas de données</div>
          )}
        </section>

        {/* Peak hours */}
        <section className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-6">
          <h3 className="text-sm font-medium text-portal-ink mb-0.5">Heures de pointe</h3>
          <p className="text-xs text-portal-ter mb-4">Quand vos appels arrivent</p>
          <div className="h-48">
            {hourData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hourData} margin={{ left: -24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                  <XAxis dataKey="hour" tick={{ fontSize: 12, fill: 'rgba(255,255,255,0.3)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: 'rgba(255,255,255,0.3)' }} axisLine={false} tickLine={false} width={28} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                  <Bar dataKey="calls" radius={[4, 4, 0, 0]} name="Appels">
                    {hourData.map((h) => (
                      <Cell key={h.hour} fill={h.calls === peakHour ? ACCENT : QUIET_BAR} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : emptyChart}
          </div>
        </section>

        {/* Day distribution */}
        <section className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-6">
          <h3 className="text-sm font-medium text-portal-ink mb-0.5">Appels par jour</h3>
          <p className="text-xs text-portal-ter mb-4">Jours les plus chargés</p>
          <div className="h-48">
            {dayData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dayData} margin={{ left: -24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 12, fill: 'rgba(255,255,255,0.3)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: 'rgba(255,255,255,0.3)' }} axisLine={false} tickLine={false} width={28} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                  <Bar dataKey="calls" radius={[4, 4, 0, 0]} name="Appels">
                    {dayData.map((d) => (
                      <Cell key={d.day} fill={d.calls === peakDay ? ACCENT : QUIET_BAR} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : emptyChart}
          </div>
        </section>
      </div>

      {/* Conversion funnel */}
      <section className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-6">
        <h3 className="text-sm font-medium text-portal-ink mb-4">Entonnoir de conversion</h3>
        <div className="grid grid-cols-3 divide-x divide-white/[0.06]">
          {funnelData.map((f, i) => {
            const passPct = i < funnelData.length - 1 && f.value > 0
              ? Math.round((funnelData[i + 1].value / f.value) * 100)
              : null;
            return (
              <div key={i} className="px-3 sm:px-6 py-1 first:pl-0 last:pr-0">
                <p className="text-[20px] sm:text-[26px] font-medium tabular-nums text-portal-ink leading-none">{f.value}</p>
                <p className="text-[12px] text-portal-ter mt-1.5 leading-tight">{f.stage}</p>
                {passPct !== null && (
                  <div className="mt-3">
                    <div className="h-[3px] rounded-full bg-white/[0.08] overflow-hidden">
                      <div className="h-full rounded-full bg-white/70" style={{ width: `${Math.min(100, passPct)}%` }} />
                    </div>
                    <p className="text-[12px] text-portal-ter mt-1 tabular-nums">{passPct}%</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* ROI calculator */}
      <section className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-6">
        <h3 className="text-sm font-medium text-portal-ink mb-4 flex items-center gap-2">
          <Calculator size={15} className="text-portal-ter" />
          Calculateur ROI
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Inputs */}
          <div className="space-y-4">
            {[
              { label: 'Coût par lead (manuel)', value: costPerLead, onChange: setCostPerLead },
              { label: "Valeur moy. d'un deal", value: avgDealValue, onChange: setAvgDealValue },
            ].map(({ label, value, onChange }) => (
              <div key={label}>
                <label className="text-[12px] text-portal-ter mb-1.5 block">{label}</label>
                <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3">
                  {/* L'euro, pas le dollar: tous les forfaits sont en euros et
                      la clientèle est belge et française. */}
                  <span className="text-[13px] text-portal-ter" aria-hidden="true">€</span>
                  <input
                    type="number"
                    value={value}
                    onChange={e => onChange(Number(e.target.value))}
                    className="flex-1 py-2.5 text-sm bg-transparent text-portal-ink focus:outline-none"
                  />
                </div>
              </div>
            ))}
          </div>
          {/* Middle metrics */}
          <div className="space-y-3">
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-4">
              <p className="text-[12px] text-portal-ter mb-1">Leads captés (Qwillio)</p>
              <p className="text-xl font-medium tabular-nums text-portal-ink">{totalLeads}</p>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-4">
              <p className="text-[12px] text-portal-ter mb-1">Équivalent coût manuel</p>
              <p className="text-xl font-medium tabular-nums text-portal-ink">{leadsValue.toLocaleString('fr-FR')} €</p>
            </div>
          </div>
          {/* ROI result */}
          <div className="space-y-3">
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-4">
              <p className="text-[12px] text-portal-ter mb-1">Revenus potentiels</p>
              <p className="text-xl font-medium tabular-nums text-portal-ink">{Math.round(potentialRevenue).toLocaleString('fr-FR')} €</p>
            </div>
            {monthlyFee > 0 ? (
              <div className={`rounded-xl p-4 border ${roi >= 0 ? 'bg-emerald-400/[0.07] border-emerald-400/20' : 'bg-red-400/[0.07] border-red-400/20'}`}>
                <p className="text-[12px] text-portal-ter mb-1">
                  ROI estimé · abonnement {monthlyFee.toLocaleString('fr-FR')} €/mois
                </p>
                <p className={`text-2xl font-medium ${roi >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {roi >= 0 ? '+' : ''}{roi}%
                </p>
              </div>
            ) : (
              <div className="rounded-xl p-4 border border-white/[0.07] bg-white/[0.02]">
                <p className="text-[12px] text-portal-ter mb-1">ROI estimé</p>
                <p className="text-[12px] text-portal-ter leading-relaxed">
                  Disponible dès que votre abonnement est actif: le calcul se fait
                  sur son montant réel.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
