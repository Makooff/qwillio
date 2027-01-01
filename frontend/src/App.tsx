import { useEffect, useMemo, useState, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from './stores/authStore';
import ErrorBoundary from './components/ErrorBoundary';
import SplashScreen, { isStandaloneApp } from './components/SplashScreen';
import { LocaleGate, LocaleScope } from './components/v2/LocaleRoutes';
import { reportView } from './lib/page-view';
import { PREFIXED_LOCALES } from './lib/locale';
const Layout = lazy(() => import('./components/layout/Layout'));
// Portail client V2 « instrument » (DA/v2-direction.md, addendum produit)
const ClientLayout = lazy(() => import('./components/layout/ClientLayout'));
const CloserLayout = lazy(() => import('./components/layout/CloserLayout'));
// Eager-loaded entry points (Login, Register, ConfirmEmail), accès clients V2
import Login from './pages/v2/auth/Login';
import Register from './pages/v2/auth/Register';
import ForgotPassword from './pages/v2/auth/ForgotPassword';
import ResetPassword from './pages/v2/auth/ResetPassword';
import ConfirmEmail from './pages/v2/auth/ConfirmEmail';
import { skyFallback } from './components/v2/signal/skyFallback';
import ConfirmEmailChange from './pages/v2/auth/ConfirmEmailChange';
// Marketing V2 « Papier & Signal » (DA/v2-direction.md). Les pages V1
// restent dans pages/ pour rollback, seules les routes pointent vers v2/.
const Landing = lazy(() => import('./pages/v2/Receptionist'));
const Home = lazy(() => import('./pages/v2/Home'));
// Admin pages (lazy loaded)
const Dashboard = lazy(() => import('./pages/Dashboard'));
const AdminClients = lazy(() => import('./pages/Clients'));
const AdminLeads = lazy(() => import('./pages/admin/Leads'));
const AdminCallList = lazy(() => import('./pages/admin/CallList'));
const AdminProspection = lazy(() => import('./pages/admin/Prospection'));
const AdminBilling = lazy(() => import('./pages/admin/Billing'));
const AdminSettings = lazy(() => import('./pages/admin/AdminSettings'));
const VoiceLab = lazy(() => import('./pages/admin/VoiceLab'));
const Lignes = lazy(() => import('./pages/admin/Lignes'));
const AdminNotFound = lazy(() => import('./pages/admin/NotFound'));
// Client portal pages (lazy loaded)
const ClientPortal = lazy(() => import('./pages/ClientPortal'));
const OnboardingPage = lazy(() => import('./pages/Onboarding'));
const SelfOnboard = lazy(() => import('./pages/SelfOnboard'));
const Subscribe = lazy(() => import('./pages/v2/auth/Subscribe'));
const VerifyEmail = lazy(() => import('./pages/v2/auth/VerifyEmail'));
const ClientOverview = lazy(() => import('./pages/client/ClientOverview'));
const ClientCalls = lazy(() => import('./pages/client/ClientCalls'));
const ClientLeads = lazy(() => import('./pages/client/ClientLeads'));
const ClientReceptionist = lazy(() => import('./pages/client/ClientReceptionist'));
const ClientAccount = lazy(() => import('./pages/client/ClientAccount'));
const ClientSecurity = lazy(() => import('./pages/client/ClientSecurity'));
const ClientTeam = lazy(() => import('./pages/client/ClientTeam'));
const ClientSites = lazy(() => import('./pages/client/ClientSites'));
const ClientNotifications = lazy(() => import('./pages/client/ClientNotifications'));
const AcceptInvitation = lazy(() => import('./pages/v2/auth/AcceptInvitation'));
const BookingPage = lazy(() => import('./pages/v2/BookingPage'));
const MeetingPage = lazy(() => import('./pages/v2/MeetingPage'));
const ProspectPage = lazy(() => import('./pages/v2/ProspectPage'));
const ChatPage = lazy(() => import('./pages/v2/ChatPage'));
const ClientSetupForwarding = lazy(() => import('./pages/client/ClientSetupForwarding'));
const ClientSetupGuide = lazy(() => import('./pages/client/ClientSetupGuide'));
const ClientBookings = lazy(() => import('./pages/client/ClientBookings'));
const ClientConversations = lazy(() => import('./pages/client/ClientConversations'));
const ClientSetupCustomize  = lazy(() => import('./pages/client/ClientSetupCustomize'));
const ClientSupport = lazy(() => import('./pages/client/ClientSupport'));
const ClientIntegrations = lazy(() => import('./pages/client/ClientIntegrations'));
const ClientDeveloperDocs = lazy(() => import('./pages/client/ClientDeveloperDocs'));
const ClientAnalytics = lazy(() => import('./pages/client/ClientAnalytics'));
const ClientBilling = lazy(() => import('./pages/client/ClientBilling'));
// Agent IA pages (lazy loaded)
const AgentDashboard = lazy(() => import('./pages/client/AgentDashboard'));
// Ces pages ONT un backend (`/api/agent/<module>/*`, monté et cloisonné par
// client). Ce qui manquait était la route côté navigateur, pas le serveur.
const AgentMarketing = lazy(() => import('./pages/client/AgentMarketing'));
const AgentReputation = lazy(() => import('./pages/client/AgentReputation'));
const AgentScheduling = lazy(() => import('./pages/client/AgentScheduling'));
const AgentSupport = lazy(() => import('./pages/client/AgentSupport'));
const AgentCrm = lazy(() => import('./pages/client/AgentCrm'));
const AgentDocument = lazy(() => import('./pages/client/AgentDocument'));
const AgentLocalSeo = lazy(() => import('./pages/client/AgentLocalSeo'));
const AgentLeadGen = lazy(() => import('./pages/client/AgentLeadGen'));
const AgentAnalytics = lazy(() => import('./pages/client/AgentAnalytics'));
// CRM pages (lazy loaded)
const CrmDeals = lazy(() => import('./pages/client/CrmDeals'));
const CrmActivities = lazy(() => import('./pages/client/CrmActivities'));
const CrmContactDetail = lazy(() => import('./pages/client/CrmContactDetail'));
// Legal pages (lazy loaded)
const Privacy = lazy(() => import('./pages/v2/legal/Privacy'));
const Terms = lazy(() => import('./pages/v2/legal/Terms'));
const About = lazy(() => import('./pages/v2/About'));
const HowItWorks = lazy(() => import('./pages/v2/HowItWorks'));
const Press = lazy(() => import('./pages/v2/Press'));
const Changelog = lazy(() => import('./pages/v2/Changelog'));
const Contact = lazy(() => import('./pages/v2/Contact'));
const Gdpr = lazy(() => import('./pages/v2/legal/Gdpr'));
const Sla = lazy(() => import('./pages/v2/legal/Sla'));
const Securite = lazy(() => import('./pages/v2/legal/Securite'));
const Dpa = lazy(() => import('./pages/v2/legal/Dpa'));
const MentionsLegales = lazy(() => import('./pages/v2/legal/MentionsLegales'));
const Cookies = lazy(() => import('./pages/v2/legal/Cookies'));
const SousTraitants = lazy(() => import('./pages/v2/legal/SousTraitants'));
const Accessibilite = lazy(() => import('./pages/v2/legal/Accessibilite'));
const Divulgation = lazy(() => import('./pages/v2/legal/Divulgation'));
const TransparenceIa = lazy(() => import('./pages/v2/legal/TransparenceIa'));
const Confiance = lazy(() => import('./pages/v2/legal/Confiance'));
const NotFound = lazy(() => import('./pages/v2/NotFound'));
// Public pages (lazy loaded)
const AgentPage = lazy(() => import('./pages/v2/Agent'));
const PricingPage = lazy(() => import('./pages/v2/Pricing'));
const BlogPage = lazy(() => import('./pages/v2/Blog'));
const BlogArticlePage = lazy(() => import('./pages/v2/BlogArticle'));
const ComparisonPage = lazy(() => import('./pages/v2/ComparisonPage'));
const AffiliatePage = lazy(() => import('./pages/v2/Affiliate'));
const AffiliateDashboardPage = lazy(() => import('./pages/v2/AffiliateDashboard'));
const Partenaires = lazy(() => import('./pages/v2/Partenaires'));
const Vertical = lazy(() => import('./pages/v2/Vertical'));
const Faq = lazy(() => import('./pages/v2/Faq'));
const City = lazy(() => import('./pages/v2/City'));

function VerticalWrap({ secteur }: { secteur: string }) {
  return <Vertical secteur={secteur} />;
}

const VERTICALS = [
  'plombier', 'dentiste', 'notaire', 'garagiste', 'kine',
  'avocat', 'restaurant', 'immobilier', 'coiffeur', 'fiduciaire',
] as const;

const pub = (node: React.ReactNode) => <Suspense fallback={<PublicSpinner />}>{node}</Suspense>;

/** Relative marketing routes, mounted un-prefixed and under /fr and /nl. */
function marketingRoutes() {
  return [
    <Route key="privacy" path="privacy" element={pub(<Privacy />)} />,
    <Route key="terms" path="terms" element={pub(<Terms />)} />,
    <Route key="about" path="about" element={pub(<About />)} />,
    <Route key="how-it-works" path="how-it-works" element={pub(<HowItWorks />)} />,
    <Route key="press" path="press" element={pub(<Press />)} />,
    <Route key="changelog" path="changelog" element={pub(<Changelog />)} />,
    <Route key="contact" path="contact" element={pub(<Contact />)} />,
    <Route key="gdpr" path="gdpr" element={pub(<Gdpr />)} />,
    <Route key="sla" path="sla" element={pub(<Sla />)} />,
    <Route key="securite" path="securite" element={pub(<Securite />)} />,
    <Route key="security" path="security" element={<Navigate to="../securite" relative="path" replace />} />,
    <Route key="dpa" path="dpa" element={pub(<Dpa />)} />,
    <Route key="mentions-legales" path="mentions-legales" element={pub(<MentionsLegales />)} />,
    <Route key="cookies" path="cookies" element={pub(<Cookies />)} />,
    <Route key="sous-traitants" path="sous-traitants" element={pub(<SousTraitants />)} />,
    <Route key="accessibilite" path="accessibilite" element={pub(<Accessibilite />)} />,
    <Route key="divulgation-responsable" path="divulgation-responsable" element={pub(<Divulgation />)} />,
    <Route key="transparence-ia" path="transparence-ia" element={pub(<TransparenceIa />)} />,
    <Route key="confiance" path="confiance" element={pub(<Confiance />)} />,
    <Route key="trust" path="trust" element={<Navigate to="../confiance" relative="path" replace />} />,
    <Route key="receptionist" path="receptionist" element={pub(<Landing />)} />,
    <Route key="pricing" path="pricing" element={pub(<PricingPage />)} />,
    <Route key="blog" path="blog" element={pub(<BlogPage />)} />,
    <Route key="blog-slug" path="blog/:slug" element={pub(<BlogArticlePage />)} />,
    <Route key="vs" path="vs/:slug" element={pub(<ComparisonPage />)} />,
    <Route key="affiliate" path="affiliate" element={pub(<AffiliatePage />)} />,
    <Route key="faq" path="faq" element={pub(<Faq />)} />,
    <Route key="ville" path="ville/:ville" element={pub(<City />)} />,
    <Route key="partenaires" path="partenaires-fiduciaires" element={pub(<Partenaires />)} />,
    ...VERTICALS.map((v) => (
      <Route key={v} path={v} element={pub(<VerticalWrap secteur={v} />)} />
    )),
  ];
}

// AI Agents admin pages (lazy loaded)
const ListProductAgents = lazy(() => import('./pages/admin/agents/ListProductAgents'));
const AdminAgentEmail = lazy(() => import('./pages/admin/agents/AdminAgentEmail'));
const AdminAgentAccounting = lazy(() => import('./pages/admin/agents/AdminAgentAccounting'));
const AdminAgentInventory = lazy(() => import('./pages/admin/agents/AdminAgentInventory'));
const AdminAgentPayments = lazy(() => import('./pages/admin/agents/AdminAgentPayments'));
const AdminAgentMarketing = lazy(() => import('./pages/admin/agents/AdminAgentMarketing'));
const AdminAgentReputation = lazy(() => import('./pages/admin/agents/AdminAgentReputation'));
const AdminAgentScheduling = lazy(() => import('./pages/admin/agents/AdminAgentScheduling'));
const AdminAgentSupport = lazy(() => import('./pages/admin/agents/AdminAgentSupport'));
const AdminAgentCrm = lazy(() => import('./pages/admin/agents/AdminAgentCrm'));
const AdminAgentDocument = lazy(() => import('./pages/admin/agents/AdminAgentDocument'));
const AdminAgentLocalSeo = lazy(() => import('./pages/admin/agents/AdminAgentLocalSeo'));
const AdminAgentLeadGen = lazy(() => import('./pages/admin/agents/AdminAgentLeadGen'));
const AdminAgentAnalytics = lazy(() => import('./pages/admin/agents/AdminAgentAnalytics'));
const Agency = lazy(() => import('./pages/admin/Agency'));

// Closer (closeuse)
const CloserSession        = lazy(() => import('./pages/closer/CloserSession'));
const CloserProspects      = lazy(() => import('./pages/closer/CloserProspects'));
const CloserFollowUps      = lazy(() => import('./pages/closer/CloserFollowUps'));
const CloserAccount        = lazy(() => import('./pages/closer/CloserAccount'));

// Tell the browser to stop restoring previous scroll positions on
// back / forward / route change, we manage scroll ourselves below.
if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
  try { window.history.scrollRestoration = 'manual'; } catch { /* empty */ }
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { reportView(pathname); }, [pathname]);
  useEffect(() => {
    // Force every possible scrolling element back to the top.
    // iOS Safari / Chrome can scroll the document when the URL bar collapses,
    // so window.scrollTo alone isn't always enough.  We also re-scroll any
    // element that opted into being a scroll container (data-scroll-root).
    const jump = () => {
      window.scrollTo(0, 0);
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
      document.querySelectorAll<HTMLElement>('[data-scroll-root]').forEach(el => {
        el.scrollTop = 0;
        el.scrollLeft = 0;
      });
    };
    jump();
    // Run again on the next frame so it wins the race against the freshly
    // mounted page's layout.
    const r1 = requestAnimationFrame(jump);
    // And once more after layout/paint settles (covers iOS URL-bar collapses).
    const r2 = window.setTimeout(jump, 60);
    return () => {
      cancelAnimationFrame(r1);
      window.clearTimeout(r2);
    };
  }, [pathname]);
  return null;
}

function Spinner() {
  // No visible loader on arrival/refresh, just the dark surface, seamless into content.
  return <div style={{ minHeight: '100dvh', background: '#0a0a0a' }} aria-hidden="true" />;
}

/* L'attente de la route d'accueil peint déjà le ciel du hero : avec le fond
   noir des autres routes, l'arrivée sur le site passait par un écran noir
   d'une demi-seconde avant le ciel (retour du 18/12/2026). */
function HomeSpinner() {
  return <div style={{ minHeight: '100dvh', background: skyFallback() }} aria-hidden="true" />;
}

function PublicSpinner() {
  // Marketing V2 loads on the cream canvas: a dark flash here would break the
  // register, so the fallback matches --q2-canvas.
  return <div style={{ minHeight: '100dvh', background: '#fdfcfc' }} aria-hidden="true" />;
}

function homeRoute(user: { role: string }) {
  if (user.role === 'admin')  return '/admin';
  if (user.role === 'closer') return '/closer';
  return '/dashboard';
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuthStore();
  if (isLoading) return <Spinner />;
  if (!user) return <Navigate to="/login" />;
  if (!user.onboardingCompleted) return <Navigate to={signupStep(user)} />;
  if (user.role !== 'admin') return <Navigate to={homeRoute(user)} />;
  return <>{children}</>;
}

function ClientRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuthStore();
  if (isLoading) return <Spinner />;
  if (!user) return <Navigate to="/login" />;
  // No `?payment=success` escape hatch: it used to wave anyone through on a
  // query string alone. Sign-up now returns to /onboard, and customers upgrading
  // a plan already carry `onboardingCompleted`, so nothing needs the bypass.
  if (!user.onboardingCompleted) return <Navigate to={signupStep(user)} />;
  if (user.role !== 'client') return <Navigate to={homeRoute(user)} />;
  return <>{children}</>;
}

function CloserRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuthStore();
  if (isLoading) return <Spinner />;
  if (!user) return <Navigate to="/login" />;
  if (user.role !== 'closer' && user.role !== 'admin') return <Navigate to={homeRoute(user)} />;
  return <>{children}</>;
}

/**
 * Where an account that has not finished signing up belongs.
 *
 * Three gates, in order: a confirmed address, a card on file, then the
 * receptionist config. Existing customers carry `onboardingCompleted` already,
 * so they never enter this function and are never asked for a card they were
 * not asked for when they signed up.
 */
function signupStep(user: { emailConfirmed?: boolean; hasSubscription?: boolean }) {
  if (!user.emailConfirmed) return '/verify-email';
  if (!user.hasSubscription) return '/subscribe';
  return '/onboard';
}

/**
 * L'ATTENTE DU WEBHOOK, QUI N'EST PAS UN LAISSEZ-PASSER.
 *
 * Stripe renvoie le navigateur sur /onboard?payment=success à l'instant où la
 * caisse se ferme. Le webhook `checkout.session.completed` est un appel HTTP
 * SÉPARÉ, et c'est lui qui écrit la ligne `clients` et le
 * `stripeSubscriptionId` dont /api/auth/me déduit `hasSubscription`. Le
 * navigateur gagne la course — d'autant plus si le backend sort de veille —
 * donc `hasSubscription` est encore faux, et le garde renvoyait l'inscrit sur
 * /subscribe: la page qu'il venait de payer, et sans même le paramètre qui
 * aurait expliqué pourquoi, puisque `Navigate` ne le transporte pas.
 *
 * On attend donc, au lieu de trancher sur la première lecture. Ce n'est PAS
 * le laissez-passer sur `?payment=success` qui a été retiré de `ClientRoute`,
 * et à raison: le droit reste exactement celui que le serveur accorde, on lui
 * laisse seulement le temps d'arriver. Si rien ne vient dans le délai, on
 * renvoie sur /subscribe — mais après avoir vraiment demandé.
 */
const ATTENTE_WEBHOOK_MS = 25000;
const RELANCE_WEBHOOK_MS = 2000;

function useAttenteAbonnement(actif: boolean) {
  const { checkAuth } = useAuthStore();
  const [abandon, setAbandon] = useState(false);
  useEffect(() => {
    if (!actif) return;
    let vivant = true;
    let minuteur = 0;
    const debut = Date.now();
    const tick = async () => {
      if (!vivant) return;
      if (Date.now() - debut > ATTENTE_WEBHOOK_MS) { setAbandon(true); return; }
      await checkAuth();
      if (vivant) minuteur = window.setTimeout(tick, RELANCE_WEBHOOK_MS);
    };
    minuteur = window.setTimeout(tick, RELANCE_WEBHOOK_MS);
    return () => { vivant = false; window.clearTimeout(minuteur); };
  }, [actif, checkAuth]);
  return abandon;
}

function OnboardRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuthStore();
  const { search } = useLocation();
  const retourDeCaisse = new URLSearchParams(search).get('payment') === 'success';
  /* Les crochets se déclarent avant toute sortie anticipée: c'est la règle
     des hooks, et `enAttente` reste faux tant qu'il n'y a pas d'utilisateur. */
  const enAttente = Boolean(user) && !user!.onboardingCompleted
    && signupStep(user!) === '/subscribe' && retourDeCaisse;
  const abandon = useAttenteAbonnement(enAttente);

  if (isLoading) return <Spinner />;
  if (!user) return <Navigate to="/login" />;
  if (user.onboardingCompleted) return <Navigate to={homeRoute(user)} />;
  const step = signupStep(user);
  if (step !== '/onboard') {
    if (enAttente && !abandon) return <Spinner />;
    return <Navigate to={step} />;
  }
  return <>{children}</>;
}

function SubscribeRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuthStore();
  if (isLoading) return <Spinner />;
  if (!user) return <Navigate to="/login" />;
  if (user.onboardingCompleted) return <Navigate to={homeRoute(user)} />;
  const step = signupStep(user);
  if (step !== '/subscribe') return <Navigate to={step} />;
  return <>{children}</>;
}

function VerifyEmailRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuthStore();
  if (isLoading) return <Spinner />;
  if (!user) return <Navigate to="/login" />;
  if (user.onboardingCompleted) return <Navigate to={homeRoute(user)} />;
  if (user.emailConfirmed) return <Navigate to={signupStep(user)} />;
  return <>{children}</>;
}

function PublicOrDashboard() {
  const { user, isLoading } = useAuthStore();
  if (isLoading) return <HomeSpinner />;
  if (user) {
    if (!user.onboardingCompleted) return <Navigate to={signupStep(user)} />;
    return <Navigate to={homeRoute(user)} />;
  }
  // Launched from the home screen, someone has already chosen Qwillio: send
  // them to sign-in rather than to the marketing page they installed from.
  if (isStandaloneApp()) return <Navigate to="/login" replace />;
  return <Suspense fallback={<HomeSpinner />}><Home /></Suspense>;
}

/**
 * sessionStorage throws outright when storage is disabled or the app runs in a
 * restricted webview. The read below happens during App's own render, before
 * the ErrorBoundary can mount, so an unguarded access takes the whole app down.
 */
function safeSessionGet(key: string): string | null {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function safeSessionSet(key: string, value: string): void {
  try { sessionStorage.setItem(key, value); } catch { /* splash replays next launch, harmless */ }
}

export default function App() {
  const { checkAuth } = useAuthStore();
  // The launch animation belongs to the installed app, and to one launch only:
  // it must not replay on client-side navigation within the session.
  const [splashDone, setSplashDone] = useState(
    () => !isStandaloneApp() || safeSessionGet('qw.splashShown') === '1',
  );

  useEffect(() => {
    checkAuth();
  }, []);

  /**
   * The dashboard loads under the animation rather than after it, so the fade
   * ends on a populated screen whose chart has numbers to animate. Started once
   * and only for a signed-in client — the launch screen is the only moment in
   * the app where a second of loading is already budgeted for.
   */
  const boot = useMemo(() => {
    if (typeof window === 'undefined') return undefined;
    try { if (!localStorage.getItem('token')) return undefined; } catch { return undefined; }
    return import('./services/appBoot').then(m => m.bootClientApp()).catch(() => undefined);
  }, []);

  return (
    <ErrorBoundary>
      {!splashDone && (
        <SplashScreen
          waitFor={boot}
          onDone={() => {
            safeSessionSet('qw.splashShown', '1');
            setSplashDone(true);
          }}
        />
      )}
      {/* GoogleOAuthProvider n'enveloppe plus l'app: voir GoogleAuthV2 (AuthShell). */}
      <BrowserRouter>
      <ScrollToTop />
      <Routes>
        {/* Public routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        {/* La page de réservation d'un commerce: publique, sans navigation du site. */}
        <Route path="/reserver/:key" element={<Suspense fallback={<Spinner />}><BookingPage /></Suspense>} />
        {/* Rendez-vous avec Qwillio, et la page faite pour un prospect. */}
        <Route path="/rdv" element={<Suspense fallback={<PublicSpinner />}><MeetingPage /></Suspense>} />
        <Route path="/rdv/:token" element={<Suspense fallback={<PublicSpinner />}><MeetingPage /></Suspense>} />
        <Route path="/p/:token" element={<Suspense fallback={<PublicSpinner />}><ProspectPage /></Suspense>} />
        <Route path="/chat/:key" element={<Suspense fallback={<Spinner />}><ChatPage /></Suspense>} />
        <Route path="/invitation/:token" element={<Suspense fallback={<Spinner />}><AcceptInvitation /></Suspense>} />
        <Route path="/auth/confirm" element={<ConfirmEmail />} />
        {/* Confirmation d'un CHANGEMENT d'adresse. Publique: le lien s'ouvre
            depuis une boîte mail, parfois sur un autre appareil que celui où la
            session est ouverte. */}
        <Route path="/auth/confirm-email-change" element={<ConfirmEmailChange />} />
        {/* Marketing pages exist three times: /fr/..., /nl/..., and the
            un-prefixed URL, which sends a French or Dutch reader to the
            prefixed page and serves the English one. Old links never 404. */}
        {/* L'aperçu « Signal » est devenu l'accueil le 18/12/2026 : l'ancien lien y mène. */}
        <Route path="/apercu/accueil" element={<Navigate to="/" replace />} />
        <Route element={<LocaleGate />}>
          <Route path="/" element={<PublicOrDashboard />} />
          {marketingRoutes()}
        </Route>
        {PREFIXED_LOCALES.map((l) => (
          <Route key={l} path={`/${l}`} element={<LocaleScope locale={l} />}>
            <Route index element={<PublicOrDashboard />} />
            {marketingRoutes()}
          </Route>
        ))}
        <Route path="/affiliate/dashboard" element={<Suspense fallback={<PublicSpinner />}><AffiliateDashboardPage /></Suspense>} />
        {/* Qwillio Agent n'est pas ouvert au public (décision utilisateur): la
            page existe dans le dépôt mais n'est plus routée, et le menu se
            contente d'annoncer « bientôt ». Une URL devinée retombe sur
            l'accueil plutôt que sur une page qui promettrait un produit
            achetable. */}
        <Route path="/agent" element={<Navigate to="/" replace />} />
        <Route path="/partenaires" element={<Navigate to="/partenaires-fiduciaires" replace />} />
        {/* Sign-up funnel, in order: confirm the address, register a card, then
            configure the receptionist. Each guard sends the account to whichever
            of the three it still owes. */}
        <Route
          path="/verify-email"
          element={
            <VerifyEmailRoute>
              <Suspense fallback={<Spinner />}><VerifyEmail /></Suspense>
            </VerifyEmailRoute>
          }
        />
        <Route
          path="/subscribe"
          element={
            <SubscribeRoute>
              <Suspense fallback={<Spinner />}><Subscribe /></Suspense>
            </SubscribeRoute>
          }
        />
        <Route
          path="/onboard"
          element={
            <OnboardRoute>
              <Suspense fallback={<Spinner />}><SelfOnboard /></Suspense>
            </OnboardRoute>
          }
        />

        {/* Client dashboard (JWT-protected, client role, nested layout) */}
        <Route
          path="/dashboard"
          element={
            <ClientRoute>
              <Suspense fallback={<Spinner />}><ClientLayout /></Suspense>
            </ClientRoute>
          }
        >
          <Route index element={<Suspense fallback={<Spinner />}><ClientOverview /></Suspense>} />
          <Route path="calls" element={<Suspense fallback={<Spinner />}><ClientCalls /></Suspense>} />
          <Route path="leads" element={<Suspense fallback={<Spinner />}><ClientLeads /></Suspense>} />
          <Route path="bookings" element={<Suspense fallback={<Spinner />}><ClientBookings /></Suspense>} />
          <Route path="conversations" element={<Suspense fallback={<Spinner />}><ClientConversations /></Suspense>} />
          <Route path="receptionist" element={<Suspense fallback={<Spinner />}><ClientReceptionist /></Suspense>} />
          <Route path="analytics" element={<Suspense fallback={<Spinner />}><ClientAnalytics /></Suspense>} />
          <Route path="billing" element={<Suspense fallback={<Spinner />}><ClientBilling /></Suspense>} />
          <Route path="account" element={<Suspense fallback={<Spinner />}><ClientAccount /></Suspense>} />
          <Route path="security" element={<Suspense fallback={<Spinner />}><ClientSecurity /></Suspense>} />
          <Route path="team" element={<Suspense fallback={<Spinner />}><ClientTeam /></Suspense>} />
          <Route path="sites" element={<Suspense fallback={<Spinner />}><ClientSites /></Suspense>} />
          <Route path="notifications" element={<Suspense fallback={<Spinner />}><ClientNotifications /></Suspense>} />
          <Route path="closures" element={<Navigate to="/dashboard/receptionist#fermetures" replace />} />
          <Route path="setup/call-forwarding" element={<Suspense fallback={<Spinner />}><ClientSetupForwarding /></Suspense>} />
          <Route path="setup/customize"       element={<Suspense fallback={<Spinner />}><ClientSetupCustomize /></Suspense>} />
          {/* Le parcours guidé : ce qui manque au métier, une question à la fois (13/09/2026). */}
          <Route path="setup/guide"           element={<Suspense fallback={<Spinner />}><ClientSetupGuide /></Suspense>} />
          <Route path="support" element={<Suspense fallback={<Spinner />}><ClientSupport /></Suspense>} />
          <Route path="integrations" element={<Suspense fallback={<Spinner />}><ClientIntegrations /></Suspense>} />
          <Route path="developers" element={<Suspense fallback={<Spinner />}><ClientDeveloperDocs /></Suspense>} />
          {/* Agent IA — OUVERT module par module, jamais en bloc.
              Le catch-all renvoyait tout vers le tableau de bord: la carte
              « CRM AI » existait, sa page existait, ses neuf routes serveur
              existaient, et cliquer dessus vous ramenait à l'accueil. Le
              module n'était pas cassé, il était inatteignable.
              Le CRM s'ouvre parce que ses deux appels (`/agent/crm/dashboard`
              et `/agent/crm/activity`) lisent des tables réelles. Les autres
              restent fermés tant que je ne les ai pas vérifiés un par un:
              ouvrir treize écrans à l'aveugle est ce qui a produit ce
              catch-all. */}
          <Route path="agent/crm" element={<Suspense fallback={<Spinner />}><AgentCrm /></Suspense>} />
          <Route path="agent/*" element={<Navigate to="/dashboard" replace />} />

          {/* CRM */}
          {/* Contacts et Leads ont fusionné: la liste unique vit sur Leads,
              qui rapatrie les fiches CRM. L'ancienne adresse redirige plutôt
              que de disparaître, elle est dans des favoris et des liens. */}
          <Route path="crm" element={<Navigate to="/dashboard/leads" replace />} />
          <Route path="crm/deals" element={<Suspense fallback={<Spinner />}><CrmDeals /></Suspense>} />
          <Route path="crm/activities" element={<Suspense fallback={<Spinner />}><CrmActivities /></Suspense>} />
          <Route path="crm/:id" element={<Suspense fallback={<Spinner />}><CrmContactDetail /></Suspense>} />
        </Route>

        {/* Client-facing routes (token-protected, no JWT needed) */}
        <Route path="/portal" element={<Suspense fallback={<Spinner />}><ClientPortal /></Suspense>} />
        <Route path="/onboarding" element={<Suspense fallback={<Spinner />}><OnboardingPage /></Suspense>} />

        {/* Admin routes (JWT-protected, admin role) */}
        <Route
          path="/admin"
          element={
            <AdminRoute>
              <Suspense fallback={<Spinner />}><Layout /></Suspense>
            </AdminRoute>
          }
        >
          <Route index element={<Suspense fallback={<Spinner />}><Dashboard /></Suspense>} />
          <Route path="clients" element={<Suspense fallback={<Spinner />}><AdminClients /></Suspense>} />
          <Route path="settings" element={<Suspense fallback={<Spinner />}><AdminSettings /></Suspense>} />
          <Route path="calls" element={<Navigate to="/admin" replace />} />
          <Route path="leads" element={<Suspense fallback={<Spinner />}><AdminLeads /></Suspense>} />
          <Route path="prospection" element={<Suspense fallback={<Spinner />}><AdminProspection /></Suspense>} />
          <Route path="call-list" element={<Suspense fallback={<Spinner />}><AdminCallList /></Suspense>} />
          <Route path="billing" element={<Suspense fallback={<Spinner />}><AdminBilling /></Suspense>} />
          <Route path="agents" element={<Suspense fallback={<Spinner />}><ListProductAgents /></Suspense>} />
          <Route path="agents/email-ai" element={<Suspense fallback={<Spinner />}><AdminAgentEmail /></Suspense>} />
          <Route path="agents/accounting-ai" element={<Suspense fallback={<Spinner />}><AdminAgentAccounting /></Suspense>} />
          <Route path="agents/inventory-ai" element={<Suspense fallback={<Spinner />}><AdminAgentInventory /></Suspense>} />
          <Route path="agents/payments-ai" element={<Suspense fallback={<Spinner />}><AdminAgentPayments /></Suspense>} />
          <Route path="agents/marketing-ai" element={<Suspense fallback={<Spinner />}><AdminAgentMarketing /></Suspense>} />
          <Route path="agents/reputation-ai" element={<Suspense fallback={<Spinner />}><AdminAgentReputation /></Suspense>} />
          <Route path="agents/scheduling-ai" element={<Suspense fallback={<Spinner />}><AdminAgentScheduling /></Suspense>} />
          <Route path="agents/support-ai" element={<Suspense fallback={<Spinner />}><AdminAgentSupport /></Suspense>} />
          <Route path="agents/crm-ai" element={<Suspense fallback={<Spinner />}><AdminAgentCrm /></Suspense>} />
          <Route path="agents/document-ai" element={<Suspense fallback={<Spinner />}><AdminAgentDocument /></Suspense>} />
          <Route path="agents/local-seo-ai" element={<Suspense fallback={<Spinner />}><AdminAgentLocalSeo /></Suspense>} />
          <Route path="agents/lead-gen-ai" element={<Suspense fallback={<Spinner />}><AdminAgentLeadGen /></Suspense>} />
          <Route path="agents/analytics-ai" element={<Suspense fallback={<Spinner />}><AdminAgentAnalytics /></Suspense>} />
          {/* Le banc d'essai des réceptionnistes: régler, appeler, voir ce que
              ça aurait déclenché. Admin seulement, et il n'écrit rien. */}
          <Route path="lab" element={<Suspense fallback={<Spinner />}><VoiceLab /></Suspense>} />
          {/* Les lignes entrantes qui demandent une action. Admin seulement:
              elle affiche la raison TECHNIQUE, celle qui nomme les variables
              d'environnement et l'existence des autres clients. */}
          <Route path="lignes" element={<Suspense fallback={<Spinner />}><Lignes /></Suspense>} />
          <Route path="learning-agents" element={<Navigate to="/admin" replace />} />
          <Route path="agency" element={<Suspense fallback={<Spinner />}><Agency /></Suspense>} />
          {/* Old routes → redirect to new locations */}
          <Route path="prospects" element={<Navigate to="/admin/leads" replace />} />
          <Route path="prospecting" element={<Navigate to="/admin/prospection" replace />} />
          <Route path="ai-learning" element={<Navigate to="/admin/agents" replace />} />
          <Route path="ai-decisions" element={<Navigate to="/admin/agents" replace />} />
          <Route path="analytics" element={<Navigate to="/admin" replace />} />
          <Route path="notifications" element={<Navigate to="/admin" replace />} />
          <Route path="monitor" element={<Navigate to="/admin/agents" replace />} />
          <Route path="system" element={<Navigate to="/admin/settings" replace />} />
          <Route path="logs" element={<Navigate to="/admin/settings" replace />} />
          <Route path="campaigns" element={<Navigate to="/admin/settings" replace />} />
          <Route path="followups" element={<Navigate to="/admin/settings" replace />} />
          <Route path="costs" element={<Navigate to="/admin/settings" replace />} />
          <Route path="retention" element={<Navigate to="/admin/settings" replace />} />
          <Route path="phone-validation" element={<Navigate to="/admin/settings" replace />} />
          <Route path="agents/work-planner" element={<Navigate to="/admin/agents" replace />} />
          <Route path="agents/business-plan" element={<Navigate to="/admin/agents" replace />} />
          <Route path="agents/branding" element={<Navigate to="/admin/agents" replace />} />
          <Route path="agents/evolution" element={<Navigate to="/admin/agents" replace />} />
          <Route path="*" element={<Suspense fallback={<Spinner />}><AdminNotFound /></Suspense>} />
        </Route>

        {/* Closer routes (JWT-protected, closer role) */}
        <Route
          path="/closer"
          element={
            <CloserRoute>
              <Suspense fallback={<Spinner />}><CloserLayout /></Suspense>
            </CloserRoute>
          }
        >
          <Route index            element={<Suspense fallback={<Spinner />}><CloserSession /></Suspense>} />
          <Route path="prospects" element={<Suspense fallback={<Spinner />}><CloserProspects /></Suspense>} />
          <Route path="followups" element={<Suspense fallback={<Spinner />}><CloserFollowUps /></Suspense>} />
          <Route path="account"   element={<Suspense fallback={<Spinner />}><CloserAccount /></Suspense>} />
        </Route>

        {/* Une adresse inconnue répond une vraie 404, plus une redirection muette vers l'accueil. */}
        <Route path="*" element={<Suspense fallback={<PublicSpinner />}><NotFound /></Suspense>} />
      </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
