import { useEffect, useState } from 'react';
import api from '../services/api';
import TodayPanel, { type TodayBriefing } from '../components/dashboard/TodayPanel';
import { AlertCircle } from '../components/icons';
import { pro } from '../styles/pro-theme';
import { PrimaryBtn } from '../components/pro/ProBlocks';
import { useDashboardData } from '../hooks/useDashboardData';
import {
  KpiSplit, HeroTrendPanel, DetailCard,
  type KpiCell, type Dir,
} from '../components/dashboard/OverviewBlocks';

interface TodayNumbers {
  clientsActifs?: number; essaisEnCours?: number; mrrEur?: number;
  appelsRecusParLesClients30j?: number; appelsRecusParLesClientsAujourdhui?: number; leadsChauds7j?: number;
}

function SkeletonCard({ h = 'h-24' }: { h?: string }) {
  return (
    <div
      className={`animate-pulse rounded-2xl ${h}`}
      style={{ background: pro.panel, border: `1px solid ${pro.border}` }}
    />
  );
}

export default function Dashboard() {
  const { stats, callsChart, loading, error, refetch } = useDashboardData(60_000);

  /* Le point du jour : ce qui demande une action, et les chiffres qui comptent.
     Rafraîchi toutes les deux minutes, il ne bouge pas à la seconde. */
  const [today, setToday] = useState<{ briefing: TodayBriefing | null; numbers: TodayNumbers | null }>({ briefing: null, numbers: null });
  const [todayLoading, setTodayLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    const read = () => api.get('/admin/today')
      .then(({ data }) => { if (alive) setToday({ briefing: data?.briefing ?? null, numbers: data?.numbers ?? null }); })
      .catch(() => { /* l'accueil reste utilisable sans le point du jour */ })
      .finally(() => { if (alive) setTodayLoading(false); });
    void read();
    const id = window.setInterval(read, 120_000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);

  if (loading) {
    return (
      <div className="space-y-4 admin-page">
        <SkeletonCard h="h-36" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map(i => <SkeletonCard key={i} />)}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-3"><SkeletonCard h="h-56" /></div>
          <div className="lg:col-span-2"><SkeletonCard h="h-56" /></div>
        </div>
      </div>
    );
  }

  if (error && !stats) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center px-6">
        <AlertCircle className="w-9 h-9 mb-3" style={{ color: pro.bad }} />
        <p className="text-[13px] mb-4" style={{ color: pro.textSec }}>{error}</p>
        <PrimaryBtn onClick={refetch}>Réessayer</PrimaryBtn>
      </div>
    );
  }

  const n = today.numbers;
  const mrr = n?.mrrEur ?? stats?.revenue?.mrr ?? 0;
  const activeClients = n?.clientsActifs ?? stats?.clients?.totalActive ?? 0;
  const prospectsTotal = stats?.prospects?.total ?? 0;
  const newProspects = stats?.prospects?.newThisMonth ?? 0;

  const callsTotal = callsChart.reduce((s, d) => s + d.calls, 0);
  const heroSeries = callsChart.map((d) => ({
    label: new Date(d.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }),
    value: d.calls,
  }));
  const hMid = Math.floor(callsChart.length / 2);
  const h1 = callsChart.slice(0, hMid).reduce((s, d) => s + d.calls, 0);
  const h2 = callsChart.slice(hMid).reduce((s, d) => s + d.calls, 0);
  const heroPct = h1 > 0 ? Math.abs(Math.round(((h2 - h1) / h1) * 100)) : 0;
  const heroDir: Dir = h2 > h1 ? 'up' : h2 < h1 ? 'down' : 'flat';

  const kpis: KpiCell[] = [
    { label: 'MRR', value: `${mrr.toLocaleString('fr-FR')} €`, hint: `${activeClients} client${activeClients > 1 ? 's' : ''} actif${activeClients > 1 ? 's' : ''}` },
    { label: 'Essais', value: (n?.essaisEnCours ?? 0).toLocaleString('fr-FR'), hint: 'en cours' },
    { label: 'Appels reçus, 30 j', value: (n?.appelsRecusParLesClients30j ?? 0).toLocaleString('fr-FR'), hint: `${n?.appelsRecusParLesClientsAujourdhui ?? 0} aujourd’hui` },
    { label: 'Prospects', value: prospectsTotal.toLocaleString('fr-FR'), hint: newProspects > 0 ? `+${newProspects} ce mois` : `${n?.leadsChauds7j ?? 0} chauds sur 7 j` },
  ];

  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'Bonsoir' : hour < 18 ? 'Bonjour' : 'Bonsoir';

  /* Une grille, trois zones. Téléphone : « À faire » d'abord, puis les chiffres
     et le reste, à la suite. Ordinateur : le contenu à gauche, « À faire » et
     la plateforme dans la colonne de droite, qui reste visible au défilement. */
  return (
    <div className="admin-page">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h1 className="text-[24px] sm:text-[26px] font-semibold tracking-tight" style={{ color: pro.text }}>{greeting}</h1>
          <p className="text-[12.5px] mt-0.5 first-letter:uppercase" style={{ color: pro.textSec }}>
            {new Date().toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5 xl:gap-6 items-start">
        <div className="xl:col-start-2 xl:row-start-1">
          <TodayPanel briefing={today.briefing} loading={todayLoading} />
        </div>

        <div className="min-w-0 space-y-5 xl:col-start-1 xl:row-start-1 xl:row-span-2">
          <section aria-label="Indicateurs clés" className="rounded-2xl px-4 sm:px-6 py-5" style={{ background: pro.panel, border: `1px solid ${pro.border}` }}>
            <KpiSplit items={kpis} />
          </section>

          <div className="rounded-2xl px-4 sm:px-6" style={{ background: pro.panel, border: `1px solid ${pro.border}` }}>
            <HeroTrendPanel
              value={callsTotal.toLocaleString('fr-FR')}
              label="Appels reçus par les clients, 30 derniers jours"
              delta={heroPct > 0 ? { pct: heroPct, dir: heroDir } : undefined}
              deltaSuffix="sur la période"
              series={heroSeries}
              unit="appels"
            />
          </div>
        </div>

        <div className="space-y-5 xl:col-start-2 xl:row-start-2 xl:sticky xl:top-6">
          <div className="rounded-2xl px-4 sm:px-5 divide-y divide-portal-line" style={{ background: pro.panel, border: `1px solid ${pro.border}` }}>
            <DetailCard
              title="Plateforme"
              rows={[
                { k: 'MRR', v: `${mrr.toLocaleString('fr-FR')} €` },
                { k: 'Clients actifs', v: activeClients.toLocaleString('fr-FR') },
                { k: 'Essais en cours', v: (n?.essaisEnCours ?? 0).toLocaleString('fr-FR') },
                { k: 'Prospects', v: prospectsTotal.toLocaleString('fr-FR') },
              ]}
              action={{ label: 'Facturation', to: '/admin/billing' }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
