// === FILE: ClientOverview.tsx ===
import { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Phone, Bot, Settings, ChevronRight, AlertCircle,
  Headphones, LineChart, PhoneForwarded,
} from '../../components/icons';
import { useAuthStore } from '../../stores/authStore';
import { fetchLive, peekLive, subscribeLive } from '../../services/liveData';
import { daysUntil } from '../../utils/format';
import OnboardingChecklist from '../../components/client/OnboardingChecklist';
import { knowsEnough, type SetupState } from '../../components/client/setup-state';
import {
  KpiSplit, HeroTrendPanel, TallyMeter, DetailCard,
  SegmentBar, InsightCard,
  type KpiCell, type Dir,
} from '../../components/dashboard/OverviewBlocks';

/** Shared with the launch-time preload, so both hit the same cache entry. */
const OVERVIEW_KEY = '/my-dashboard/overview';
const RECENT_CALLS_KEY = '/my-dashboard/calls?page=1&limit=6';

/* Les valeurs sont celles que l'analyse d'appel écrit réellement
   (`client-call.service.ts`). Les deux seules traduites jusqu'ici,
   `lead_captured` et `transferred`, n'en faisaient qu'une: les autres
   s'affichaient en brut, « BOOKING_MADE » dans la liste d'un client. */
const OUTCOME_LABELS: Record<string, string> = {
  booking_made: 'Rendez-vous',
  info_provided: 'Renseigné',
  message_taken: 'Message pris',
  transferred: 'Transféré',
  complaint: 'Réclamation',
  missed: 'Manqué',
  spam: 'Spam',
  lead_captured: 'Lead',
  other: 'Autre',
};

function outcomeLabel(outcome: string): string {
  return OUTCOME_LABELS[outcome] ?? 'Autre';
}

/* Une seule issue porte l'accent: celle qui rapporte, le rendez-vous. Les
   autres restent dans le gris du texte, l'échec en rouge sourd. */
function outcomePill(outcome: string): string {
  if (outcome === 'booking_made' || outcome === 'lead_captured') return 'bg-[#7a5fff]/[0.12] text-[#b9a8ff]';
  if (outcome === 'complaint' || outcome === 'missed') return 'bg-red-400/10 text-red-300/80';
  return 'bg-white/[0.05] text-white/50';
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m} min ${String(s).padStart(2, '0')}` : `${s} s`;
}

// Skeleton block
function Bone({ className }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-white/[0.06] ${className ?? ''}`} />;
}

/* Entrée en escalier, du haut-gauche vers le bas-droit: chaque section de la
   page apparaît dans l'ordre de lecture. `useReducedMotion` coupe le trajet
   (seul le fondu reste, immédiat). Même courbe que l'entête commune. */
const EASE = [0.16, 1, 0.3, 1] as const;

function Reveal({ i, className, children }: { i: number; className?: string; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, x: 6 }}
      animate={{ opacity: 1, y: 0, x: 0 }}
      transition={{ duration: 0.3, ease: EASE, delay: 0.04 + i * 0.06 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export default function ClientOverview() {
  const { checkAuth } = useAuthStore();
  const [searchParams, setSearchParams] = useSearchParams();
  // Seeded from the live cache, which the launch animation filled: coming back
  // to this tab shows the dashboard, not a spinner over a page that already
  // had its numbers a moment ago.
  const [data, setData] = useState<Record<string, unknown> | null>(
    () => peekLive<Record<string, unknown>>(OVERVIEW_KEY) ?? null,
  );
  const [calls, setCalls] = useState<Record<string, unknown>[]>(
    () => (peekLive<{ data?: Record<string, unknown>[] }>(RECENT_CALLS_KEY)?.data) ?? [],
  );
  const [loading, setLoading] = useState(() => peekLive(OVERVIEW_KEY) === undefined);
  const [error, setError] = useState<string | null>(null);
  const [paymentPending, setPaymentPending] = useState(false);
  const retryCount = useRef(0);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [ov, cl] = await Promise.all([
        fetchLive<Record<string, unknown>>(OVERVIEW_KEY, { force: true }),
        fetchLive<{ data?: Record<string, unknown>[] }>(RECENT_CALLS_KEY, { force: true })
          .catch(() => ({ data: [] })),
      ]);
      setData(ov);
      setCalls(cl?.data || []);
      setPaymentPending(false);
      retryCount.current = 0;
      checkAuth();
      if (searchParams.has('payment')) {
        searchParams.delete('payment');
        setSearchParams(searchParams, { replace: true });
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number; data?: { error?: string } } })?.response?.status;
      if ((status === 401 || status === 403 || status === 404) && retryCount.current < 6) {
        retryCount.current++;
        setPaymentPending(true);
        setTimeout(load, 2500);
        return;
      }
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [checkAuth, searchParams, setSearchParams]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const handler = () => load();
    window.addEventListener('ai-status-change', handler);
    return () => window.removeEventListener('ai-status-change', handler);
  }, [load]);

  // The background refresh pushes new numbers straight into the page. No
  // button, no reload: the dashboard is simply current whenever it is looked at.
  useEffect(() => {
    const stopOverview = subscribeLive<Record<string, unknown>>(OVERVIEW_KEY, next => {
      setData(next);
      setLoading(false);
    });
    const stopCalls = subscribeLive<{ data?: Record<string, unknown>[] }>(RECENT_CALLS_KEY, next => {
      setCalls(next?.data || []);
    });
    return () => { stopOverview(); stopCalls(); };
  }, []);

  // Derived values
  const c = (data as Record<string, unknown> & { client?: Record<string, unknown> })?.client ?? {};
  const isActive = c.subscriptionStatus === 'active' || c.subscriptionStatus === 'trialing';
  const isPaused = c.subscriptionStatus === 'paused';

  const calls_ = (data as Record<string, unknown> & { calls?: Record<string, number> })?.calls ?? {};
  const sentiment_ = (data as Record<string, unknown> & { sentiment?: Record<string, number> })?.sentiment ?? {};
  const leads_ = (data as Record<string, unknown> & { leads?: Record<string, number> })?.leads ?? {};
  const spam_ = (data as Record<string, unknown> & { spam?: Record<string, number> })?.spam ?? {};
  const spamBlockedMonth = (spam_ as Record<string, number>).blockedThisMonth ?? 0;

  const callsToday = (calls_ as Record<string, number>).today ?? 0;
  const callsYesterday = (calls_ as Record<string, number>).yesterday ?? 0;
  const callsMonth = (calls_ as Record<string, number>).thisMonth ?? 0;
  const leadsMonth = (leads_ as Record<string, number>).thisMonth ?? 0;
  const sentTotal = ((sentiment_ as Record<string, number>).positive ?? 0)
    + ((sentiment_ as Record<string, number>).neutral ?? 0)
    + ((sentiment_ as Record<string, number>).negative ?? 0);
  const positive = (sentiment_ as Record<string, number>).positive ?? 0;
  const convRate = callsMonth > 0 ? Math.round((leadsMonth / callsMonth) * 100) : 0;
  const positiveRate = sentTotal > 0 ? Math.round((positive / sentTotal) * 100) : 0;
  const callsTodayPct = callsYesterday > 0
    ? Math.abs(Math.round(((callsToday - callsYesterday) / callsYesterday) * 100))
    : 0;
  const callsTodayDir: Dir = callsToday > callsYesterday ? 'up' : callsToday < callsYesterday ? 'down' : 'flat';

  /* La courbe trace les VRAIS appels des 30 derniers jours (`dailyCalls`, ajouté
     à l'aperçu côté serveur). Elle traçait jusqu'ici une progression écrite en
     dur, la même pour tous les clients. Une série vide n'est pas un défaut à
     masquer: le panneau affiche alors qu'il n'y a pas encore eu d'appel. */
  const dailyCalls = ((data as Record<string, unknown> & {
    dailyCalls?: { date: string; count: number }[];
  })?.dailyCalls) ?? [];
  const callSeries = dailyCalls.map((d) => ({
    label: new Date(d.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }),
    value: d.count,
  }));

  // Per-minute billing: the quota gauge tracks INCLUDED MINUTES, not calls.
  const minutes_ = (data as Record<string, unknown> & { minutes?: Record<string, number> })?.minutes ?? {};
  const quotaUsed = (minutes_ as Record<string, number>).used ?? 0;
  const quotaTotal = (c.monthlyMinutesQuota as number) ?? (minutes_ as Record<string, number>).quota ?? 0;
  const quotaPct = (minutes_ as Record<string, number>).percent
    ?? (quotaTotal > 0 ? Math.min(100, Math.round((quotaUsed / quotaTotal) * 100)) : 0);

  const planLabel = c.planType
    ? `${(c.planType as string).charAt(0).toUpperCase()}${(c.planType as string).slice(1)}`
    : '—';

  // KPI row — three borderless figures
  const kpis: KpiCell[] = [
    {
      label: 'Taux de conversion',
      value: `${convRate}%`,
    },
    /* « Aujourd'hui » et pas « Appels traités » : le total du mois est déjà le
       grand chiffre juste en dessous, et il portait ici un écart « vs hier »,
       c'est-à-dire un total de trente jours comparé à une seule journée. */
    {
      label: 'Appels aujourd’hui',
      value: callsToday.toLocaleString('fr-FR'),
      delta: callsTodayPct > 0 ? { pct: callsTodayPct, dir: callsTodayDir } : undefined,
      deltaSuffix: 'vs hier',
    },
    {
      label: 'Score sentiment',
      value: sentTotal > 0 ? `${positiveRate}%` : '—',
    },
  ];

  /* « À traiter » a été RETIRÉ, pas déplacé ailleurs sur la page.
     Il vivait tout en bas du rail de droite, sous l'abonnement, c'est-à-dire
     sous la ligne de flottaison: la seule liste qui disait quoi faire était
     celle qu'on ne voyait pas. Et elle redisait ce que le bandeau « Démarrer
     avec Qwillio » dit déjà, en haut, en plus complet — deux listes des mêmes
     tâches, dont une invisible, se contredisent au premier écart.
     Ce qu'elle portait en propre n'était pas une tâche: la fin d'essai et la
     pause d'abonnement sont des ÉTATS, et ils se lisent dans la fiche
     Abonnement, à leur place. Ce qui était une tâche (numéro de transfert,
     renvoi d'appel) est une étape du bandeau, et l'étape du transfert se coche
     enfin sur le bon champ. */

  const insightText = sentTotal > 0
    ? <>Sentiment positif sur <strong className="font-semibold">{positiveRate}%</strong> des appels analysés, avec un taux de conversion de <strong className="font-semibold">{convRate}%</strong> ce mois.</>
    : <>Connectez votre ligne pour générer des analyses automatiques de vos appels et de leur sentiment.</>;

  const onboardingClient = {
    hasPhone: !!(c.transferNumber || c.vapiPhoneNumber),
    hasTestCall: !!c.hasTestCall,
    hasCustomConfig: !!c.hasCustomConfig,
    hasCallForwarding: c.forwardingStatus === 'verified' || !!c.forwardingVerifiedAt,
    forwardingStatus: c.forwardingStatus as string | undefined,
    forwardingVerifiedAt: c.forwardingVerifiedAt as string | undefined,
    isActive,
    transferNumber: c.transferNumber as string | undefined,
    vapiPhoneNumber: c.vapiPhoneNumber as string | undefined,
    subscriptionStatus: c.subscriptionStatus as string | undefined,
    businessName: c.businessName as string | undefined,
  };
  /* Le bandeau reste tant qu'il RESTE quelque chose, et les deux conditions
     ajoutées sont celles que « À traiter » portait: sans elles, un compte sans
     numéro de transfert et sans renvoi d'appel voyait le bandeau disparaître
     comme si tout était réglé, alors que les deux réglages qui font sonner le
     téléphone chez le bon interlocuteur manquaient encore. */
  /* Et ce que la réceptionniste SAIT (13/09/2026) : le bandeau reste tant
     qu'elle ne connaît pas assez son métier, ou qu'une question d'appelant
     attend une réponse. C'est le retour au client qui remplace l'invention. */
  const setup = (data as { setup?: SetupState } | null)?.setup ?? null;
  const onboardingDone = onboardingClient.hasTestCall && onboardingClient.hasCustomConfig
    && onboardingClient.isActive && !!onboardingClient.transferNumber
    && onboardingClient.hasCallForwarding
    && knowsEnough(setup) && (setup?.openGaps ?? 0) === 0;

  // --- Loading skeleton ---
  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        {paymentPending && (
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-5 py-3">
            <p className="text-sm text-white/70">Activation de votre compte en cours…</p>
          </div>
        )}
        <div className="space-y-2"><Bone className="h-7 w-44" /><Bone className="h-4 w-40" /></div>
        <div className="grid grid-cols-3 gap-6">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-2"><Bone className="h-3 w-24" /><Bone className="h-8 w-16" /></div>
          ))}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-5">
          <Bone className="h-[320px] rounded-2xl" />
          <Bone className="h-[320px] rounded-2xl" />
        </div>
      </div>
    );
  }

  // --- Error state ---
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center px-6">
        <div className="w-12 h-12 rounded-2xl bg-red-500/10 flex items-center justify-center mb-4">
          <AlertCircle className="w-5 h-5 text-red-400" />
        </div>
        <p className="text-sm text-white/60 mb-4">{error}</p>
        <button
          onClick={load}
          className="px-5 py-2 rounded-xl text-sm font-medium bg-white/[0.06] text-white hover:bg-white/[0.1] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25"
        >
          Réessayer
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <Reveal i={0}>
        <section className="flex items-start justify-between gap-4">
          <div>
            {/* Le titre nomme la page, comme sur toutes les autres. Il disait
                « Bonjour, Cabinet », c'est-à-dire le premier mot du nom de
                compte, et changeait selon l'heure. */}
            <h1 className="text-[22px] font-medium tracking-tight text-white/90">
              Vue d’ensemble
            </h1>
            <p className="text-[12.5px] mt-1 text-white/50">
              {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
              <span className="mx-1.5 text-white/20">·</span>
              <span className={isActive ? 'text-emerald-400' : isPaused ? 'text-amber-400' : 'text-red-400'}>
                {isActive ? 'Service actif' : isPaused ? 'En pause' : 'Inactif'}
              </span>
            </p>
          </div>
          {/* Trois boutons vivaient ici: un sélecteur « 30 derniers jours », une
              plage de dates et « Personnaliser ». Aucun n'avait de `onClick`: on
              cliquait, rien ne se passait. Trois boutons morts en haut de la
              première page du portail, c'est-à-dire au premier écran d'une
              démonstration. La période est fixe (l'aperçu serveur renvoie trente
              jours), alors elle est écrite, pas offerte au clic. */}
          <p className="hidden md:block text-[12.5px] tabular-nums text-white/55">
            {new Date(Date.now() - 29 * 864e5).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
            {' – '}
            {new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
            <span className="mx-1.5 text-white/20">·</span>
            30 derniers jours
          </p>
        </section>
      </Reveal>

      {/* Onboarding, score de complétude compris (13/09/2026) */}
      {!onboardingDone && (
        <Reveal i={1}>
          <OnboardingChecklist client={onboardingClient} setup={setup} />
        </Reveal>
      )}

      {/* KPI split row — borderless figures with a hairline under */}
      <Reveal i={2}>
        <section aria-label="Indicateurs clés" className="pb-6 border-b border-white/[0.06]">
          <KpiSplit items={kpis} />
        </section>
      </Reveal>


      {/* Main grid — content + right rail, separated by a vertical hairline */}
      <Reveal i={3}>
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] xl:divide-x divide-white/[0.06]">
        {/* Left column */}
        <div className="min-w-0 divide-y divide-white/[0.06] xl:pr-6">
          {/* Activité récente EN TÊTE (04/12/2026) : c'est ce que le client
              vient chercher en ouvrant l'accueil, qui a appelé et pour quoi.
              Elle arrivait après la courbe, l'analyse et les minutes, donc
              tout en bas au téléphone. */}
          <section aria-label="Appels récents" className="pb-6 pt-1">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-[12px] font-medium text-white/55">Activité récente</h2>
              <Link
                to="/dashboard/calls"
                className="text-[12px] font-medium text-white/55 hover:text-white/70 transition-colors flex items-center gap-1 focus:outline-none focus-visible:ring-1 focus-visible:ring-white/30 rounded py-3 -my-3"
              >
                Tout voir <ChevronRight size={12} />
              </Link>
            </div>
            <div className="-mx-2">
              {(calls as unknown[]).length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-white/55">
                  <Phone size={28} className="opacity-40 mb-3" />
                  <p className="text-[13px]">Aucun appel pour le moment</p>
                </div>
              ) : (
                <ul>
                  {(calls as Record<string, unknown>[]).map((call, i) => (
                    <li key={(call.id as string) || i}>
                      <Link
                        to={`/dashboard/calls?id=${call.id}`}
                        className="flex items-center gap-3 px-2 py-3 rounded-lg hover:bg-white/[0.02] transition-colors border-b border-white/[0.04] last:border-b-0 group focus:outline-none focus-visible:ring-inset focus-visible:ring-1 focus-visible:ring-white/30"
                      >
                        <div className="w-8 h-8 rounded-full bg-white/[0.05] flex items-center justify-center flex-shrink-0">
                          <Phone size={13} className="text-white/55" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-medium text-white/90 truncate">
                            {(call.callerName as string) || (call.callerNumber as string) || 'Numéro masqué'}
                          </p>
                          <p className="text-[12px] text-white/55">
                            {/* Les champs sont ceux de la ligne `ClientCall`: `phoneNumber`
                                et `duration` n'existent pas, la date tombait donc sur « — »
                                et la durée ne s'affichait jamais. */}
                            {(call.startedAt || call.createdAt)
                              ? new Date((call.startedAt || call.createdAt) as string).toLocaleString('fr-FR', {
                                  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                                })
                              : '—'}
                            {call.durationSeconds ? ` · ${formatDuration(call.durationSeconds as number)}` : ''}
                          </p>
                        </div>
                        {!!call.outcome && (
                          <span className={`text-[12px] font-medium px-2.5 py-0.5 rounded-full flex-shrink-0 ${outcomePill(call.outcome as string)}`}>
                            {outcomeLabel(call.outcome as string)}
                          </span>
                        )}
                        <ChevronRight size={13} className="text-white/55 group-hover:text-white/50 transition-colors flex-shrink-0" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
          <HeroTrendPanel
            value={callsMonth.toLocaleString('fr-FR')}
            label="Appels traités ce mois"
            delta={callsTodayPct > 0 ? { pct: callsTodayPct, dir: callsTodayDir } : undefined}
            deltaSuffix="sur 24 h"
            series={callSeries}
            unit="appels"
          />

          <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x divide-white/[0.06]">
            <div className="md:pr-6">
              <InsightCard
                kicker="Analyse du mois"
                icon={LineChart}
                action={{ label: 'Voir l’analyse', to: '/dashboard/analytics' }}
              >
                {insightText}
              </InsightCard>
            </div>
            <div className="md:pl-6">
              <SegmentBar
                title="Minutes consommées"
                value={quotaTotal > 0 ? `${quotaUsed.toLocaleString('fr-FR')}` : quotaUsed.toLocaleString('fr-FR')}
                hint={[
                  quotaTotal > 0 ? `sur ${quotaTotal.toLocaleString('fr-FR')} minutes incluses` : 'Aucun quota plafonné',
                  spamBlockedMonth > 0 ? `${spamBlockedMonth.toLocaleString('fr-FR')} appels indésirables filtrés` : '',
                ].filter(Boolean).join(' · ')}
                segments={quotaTotal > 0
                  ? [
                      { label: 'Utilisé', pct: quotaPct, bright: true },
                      { label: 'Restant', pct: 100 - quotaPct },
                    ]
                  : [{ label: 'Minutes', pct: 100, bright: true }]}
                action={{ label: 'Gérer', to: '/dashboard/billing' }}
              />
            </div>
          </div>

        </div>

        {/* Right rail — flat, divided by hairlines */}
        <div className="divide-y divide-white/[0.06] border-t border-white/[0.06] xl:border-t-0 xl:pl-6">
          {/* La jauge à graduations redisait les minutes que « Minutes
              consommées » affiche déjà dans la colonne de gauche: le même
              chiffre deux fois sur un écran. Le spam bloqué, seul fait qu'elle
              portait en propre, est passé sous la barre des minutes. */}
          <TallyMeter
            caption="Leads qualifiés ce mois"
            value={leadsMonth.toLocaleString('fr-FR')}
            pct={convRate}
            legend={[
              { label: 'des appels du mois', value: '', bright: true },
            ]}
          />

              {/* Entre « Leads qualifiés » et « Abonnement » (demande
                  utilisateur): ce qui se clique s'intercale avant ce qui
                  s'informe, sans quitter la colonne de droite. Tuiles empilées et
                  non sur trois colonnes: le rail fait 320 px. */}
              <section aria-label="Actions rapides" className="py-5">
            <h2 className="text-[12px] font-medium text-white/55 mb-3">Actions rapides</h2>
            <div className="grid grid-cols-1 divide-y divide-white/[0.06]">
              {[
                { icon: PhoneForwarded, label: 'Configurer le renvoi', desc: 'iPhone et Android, guide pas à pas', to: '/dashboard/setup/call-forwarding' },
                { icon: Bot, label: "Personnaliser l'IA", desc: 'Voix, scripts, transferts', to: '/dashboard/receptionist' },
                { icon: Settings, label: 'Paramètres du compte', desc: 'Profil, sécurité, notifications', to: '/dashboard/account' },
              ].map(({ icon: Icon, label, desc, to }) => (
                /* Une rangée par action: icône, texte, chevron, sur une ligne.
                   Le pas horizontal `sm:px-6 first:pl-0 last:pr-0` venait de
                   l'ancienne disposition sur trois colonnes, et décalait les
                   deux dernières tuiles une fois empilées. */
                <Link
                  key={to}
                  to={to}
                  className="group flex items-center gap-3 py-3 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25 rounded-lg"
                >
                  <div className="w-8 h-8 shrink-0 rounded-lg bg-white/[0.06] flex items-center justify-center">
                    <Icon size={14} className="text-white/70" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-white/90">{label}</p>
                    <p className="text-[12px] mt-0.5 text-white/55 truncate">{desc}</p>
                  </div>
                  <ChevronRight size={13} className="shrink-0 text-white/55 group-hover:text-white/60 transition-colors" />
                </Link>
              ))}
            </div>
          </section>

          <DetailCard
            title="Abonnement"
            rows={[
              { k: 'Plan', v: planLabel },
              { k: 'Statut', v: isActive ? (c.isTrial ? 'Essai' : 'Actif') : isPaused ? 'En pause' : 'Inactif', status: isActive ? 'ok' : isPaused ? 'warn' : 'bad' },
              { k: 'Numéro IA', v: (c.vapiPhoneNumber as string) || '—' },
              /* Le compte à rebours d'essai, qui vivait dans « À traiter ».
                 C'est un état, pas une tâche: il appartient à la fiche qui
                 porte déjà le plan et le statut, et il s'y lit sans avoir à
                 dérouler la page. */
              {
                k: c.isTrial ? 'Fin d’essai' : 'Renouvellement',
                v: c.trialEndDate
                  ? `${new Date(c.trialEndDate as string).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}`
                    + (c.isTrial ? ` (${daysUntil(c.trialEndDate as string)} j)` : '')
                  : '—',
              },
            ]}
            action={{ label: 'Gérer la facturation', to: '/dashboard/billing' }}
          />

          {/* « Ce que votre plan inclut » a rejoint Plan et usage: treize
              lignes cochées poussaient tout le reste de l'accueil sous la
              ligne de flottaison, pour une information qu'on consulte une
              fois, au moment de comparer les forfaits. */}

        </div>
      </div>
      </Reveal>


      {/* Support — frameless strip */}
      <Reveal i={4}>
        <section className="pt-5 border-t border-white/[0.06]">
          <div className="flex items-center gap-3">
            <Headphones size={15} className="text-white/55 flex-shrink-0" />
            <p className="text-[12.5px] text-white/70 flex-1">
              Besoin d'aide ? Notre équipe répond en moins d'une heure.
            </p>
            <Link
              to="/dashboard/support"
              className="text-[12px] font-medium text-white/70 hover:text-white whitespace-nowrap transition-colors flex items-center gap-1 focus:outline-none focus-visible:ring-1 focus-visible:ring-white/30 rounded py-3 -my-3"
            >
              Contacter le support <ChevronRight size={12} />
            </Link>
          </div>
        </section>
      </Reveal>

      <p className="text-center text-[12px] text-white/55 pb-2">
        Qwillio · Plan {planLabel}
        {' · '}Mis à jour {new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
      </p>
    </div>
  );
}
