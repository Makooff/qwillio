import * as Sentry from '@sentry/node';
import express from 'express';
import { createServer } from 'http';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { getPlan } from './config/plans';
import { logger } from './config/logger';
import { prisma, basePrisma } from './config/database';
import { errorMiddleware } from './middleware/error.middleware';
import { resendRawBody } from './middleware/resend.middleware';
import { createApiLimiter, createVoiceCoreLimiter } from './middleware/rate-limits';
import { voiceCoreJson } from './middleware/voice-core.middleware';
import { tenantContextMiddleware } from './config/tenant-rls';
import { botLoop } from './jobs/bot-loop';
import { initSocket } from './config/socket';

// ─── Sentry Error Monitoring ────────────────────────────
if (env.SENTRY_DSN) {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    tracesSampleRate: env.NODE_ENV === 'production' ? 0.2 : 1.0,
    integrations: [
      Sentry.httpIntegration(),
      Sentry.expressIntegration(),
    ],
  });
  logger.info('Sentry error monitoring initialized');
}

// Routes
import authRoutes from './routes/auth.routes';
import publicApiRoutes from './routes/public-api.routes';
import { openApiSpec } from './openapi/qwillio-openapi';
import prospectsRoutes from './routes/prospects.routes';
import clientsRoutes from './routes/clients.routes';
import dashboardRoutes from './routes/dashboard.routes';
import botRoutes from './routes/bot.routes';
import campaignsRoutes from './routes/campaigns.routes';
import webhooksRoutes from './routes/webhooks.routes';
import clientPortalRoutes from './routes/client-portal.routes';
import onboardingRoutes from './routes/onboarding.routes';
import adminAnalyticsRoutes from './routes/admin-analytics.routes';
import myDashboardRoutes from './routes/my-dashboard.routes';
import publicCharactersRoutes from './routes/public-characters.routes';
import publicDemoRoutes from './routes/public-demo.routes';
import publicNotificationsRoutes from './routes/public-notifications.routes';
import publicAttendanceRoutes from './routes/public-attendance.routes';
import publicBookingPageRoutes from './routes/public-booking-page.routes';
import bookingBackendOauthRoutes from './routes/booking-backend-oauth.routes';
import trialRoutes from './routes/trial.routes';
import agentRoutes from './routes/agent.routes';
import crmRoutes from './routes/crm.routes';
import aiLearningRoutes from './routes/ai-learning.routes';
import prospectingRoutes from './routes/prospecting.routes';
import adminRoutes from './routes/admin.routes';
import adminAgentsRoutes from './routes/admin-agents.routes';
import clientApiRoutes from './routes/client-api.routes';
import voiceCoreRoutes, { assurerRepriseInbox } from './routes/voice-core.routes';
import autofixRoutes from './routes/autofix.routes';
import learningRoutes from './routes/learning.routes';
import closerRoutes from './routes/closer.routes';
import aiAgentsRoutes from './routes/ai-agents.routes';
import agencyRoutes from './routes/agency.routes';
import affiliateRoutes from './routes/affiliate.routes';
import teamRoutes from './routes/team.routes';
import chatWidgetRoutes, { serveWidgetScript } from './routes/chat-widget.routes';
import { clientPortalUrl } from './utils/urls';
import { allocateInboundNumber } from './services/voice/phone-allocation.service';
import { compressionMiddleware } from './middleware/compression.middleware';

const app = express();

// Render (and most PaaS) sit behind a reverse proxy — trust it so
// express-rate-limit can read the real client IP from X-Forwarded-For.
app.set('trust proxy', 1);

// Widget de chat public: AVANT helmet et cors, il vit sur le site du client
// et vérifie l'origine contre les domaines déclarés par ce client.
app.get('/widget.js', serveWidgetScript);
app.use('/api/chat-widget', chatWidgetRoutes);

// ─── Security ────────────────────────────────────────────
app.use(helmet());
// Compression des réponses (jamais les flux SSE ni le pont voice-core).
app.use(compressionMiddleware);
const allowedOrigins = new Set(env.FRONTEND_URL.split(',').map(o => o.trim()).filter(Boolean));
app.use(cors({
  // Le portail lit le nom des exports CSV dans Content-Disposition.
  exposedHeaders: ['Content-Disposition'],
  origin: (origin, callback) => {
    if (
      !origin ||
      allowedOrigins.has(origin) ||
      // Previews Vercel du SEUL projet Qwillio. L'ancien /\.vercel\.app$/
      // acceptait n'importe quel site hébergé chez Vercel, credentials inclus.
      /^https:\/\/qwillio[a-z0-9.-]*-makooffs-projects\.vercel\.app$/.test(origin) ||
      /^https?:\/\/(www\.)?qwillio\.(com|app|io)$/.test(origin) ||
      /^https?:\/\/localhost(:\d+)?$/.test(origin)
    ) {
      callback(null, true);
    } else {
      callback(new Error(`CORS: origin ${origin} not allowed`));
    }
  },
  credentials: true,
}));

// Rate limiting. Le pont voix et les webhooks sortent du limiteur par IP:
// voir middleware/rate-limits.ts (un seul worker parle pour tous les appels).
app.use('/api/voice-core', createVoiceCoreLimiter());
app.use('/api/', createApiLimiter());

const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: { error: 'Too many attempts, please try again in a minute' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);
app.use('/api/auth/reset-password', authLimiter);

// Public contact form: cap submissions to prevent inbox/Resend-quota abuse
const contactLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 5,
  message: { error: 'Too many requests, please try again in a minute' },
  standardHeaders: true,
  legacyHeaders: false,
});

// ─── Body Parsing ────────────────────────────────────────
// Stripe webhook needs raw body
app.use('/api/webhooks/stripe', express.raw({ type: 'application/json' }));
// Resend must verify the original bytes before JSON parsing (same as Stripe).
app.use('/api/webhooks/resend/events', resendRawBody);
// Le pont voice-core garde les octets reçus (signature HMAC du worker).
app.use('/api/voice-core', voiceCoreJson);
// Everything else uses JSON
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ─── Static assets ───────────────────────────────────────
app.use('/public', express.static(path.join(__dirname, '../public')));

// ─── Request Logging ─────────────────────────────────────
app.use((req, _res, next) => {
  if (!req.path.includes('/webhooks/')) {
    logger.debug(`${req.method} ${req.path}`);
  }
  next();
});

// ─── Contexte de locataire (RLS, docs/RLS-RUNBOOK.md) ────
// Simple `next()` tant que TENANT_RLS n'est pas `enforce`.
app.use(tenantContextMiddleware());

// ─── Routes ──────────────────────────────────────────────
/* API publique, authentifiée par clé et non par JWT. Montée avant les
   routes applicatives pour qu'aucun middleware de session ne s'y applique. */
app.use('/api/v1', publicApiRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/prospects', prospectsRoutes);
app.use('/api/clients', clientsRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/bot', botRoutes);
app.use('/api/campaigns', campaignsRoutes);
app.use('/api/webhooks', webhooksRoutes);
app.use('/api/client-portal', clientPortalRoutes);
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/admin-analytics', adminAnalyticsRoutes);
app.use('/api/my-dashboard', myDashboardRoutes);
app.get('/api/public/openapi.json', (_req, res) => { res.setHeader('Cache-Control', 'public, max-age=300'); res.json(openApiSpec); });
app.use('/api/public', publicCharactersRoutes);
app.use('/api/public', publicDemoRoutes);
app.use('/api/public', publicNotificationsRoutes);
app.use('/api/public', publicAttendanceRoutes);
app.use('/api/public', publicBookingPageRoutes);
app.use('/api/public', bookingBackendOauthRoutes);
app.use('/api/trial', trialRoutes);
app.use('/api/agent', agentRoutes);
app.use('/api/crm', crmRoutes);
app.use('/api/ai', aiLearningRoutes);
app.use('/api/prospecting', prospectingRoutes);
app.use('/api/admin/agents', adminAgentsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/client', clientApiRoutes);
/* Le pont vers qwillio-voice-core. ADDITIF : aucune route existante n'est
   touchee, et sans VOICE_CORE_API_KEY ces deux-la repondent 503. Rien ne
   s'execute tant qu'un numero ne pointe pas vers voice-core chez Twilio. */
app.use('/api/voice-core', voiceCoreRoutes);
app.use('/api/autofix', autofixRoutes);
app.use('/api/learning', learningRoutes);
app.use('/api/closer', closerRoutes);
app.use('/api/ai-agents', aiAgentsRoutes);
app.use('/api/agency', agencyRoutes);
app.use('/api/affiliate', affiliateRoutes);
// Équipe d'un client: membres, rôles, invitations (acceptation publique).
app.use('/api/team', teamRoutes);

// ─── Contact Form ─────────────────────────────────────
app.post('/api/contact', contactLimiter, async (req, res) => {
  try {
    const { name, email, subject, message, website } = req.body;
    if (!name || !email || !message) {
      res.status(400).json({ error: 'Missing required fields' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email))) {
      res.status(400).json({ error: 'Invalid email' });
      return;
    }
    /* Champ leurre, invisible pour un humain. On répond 200 sans rien envoyer:
       un robot qui voit une erreur réessaie. */
    if (website) {
      logger.info('Contact form ignored (honeypot filled)');
      res.json({ success: true });
      return;
    }
    // Escape user input before embedding in the notification email's HTML
    const esc = (s: unknown) => String(s ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    // Send via Resend
    const { resend } = await import('./config/resend');
    // Extract email address from "Name <email>" format if needed
    const fromEmail = env.RESEND_FROM_EMAIL.match(/<(.+)>/)?.[1] ?? env.RESEND_FROM_EMAIL;
    await resend.emails.send({
      from: `Qwillio Contact <${fromEmail}>`,
      to: 'hello@qwillio.com',
      replyTo: email,
      subject: `Contact Form — ${subject || 'General'} — ${name}`,
      html: `<p><strong>From:</strong> ${esc(name)} (${esc(email)})</p><p><strong>Subject:</strong> ${esc(subject || 'General')}</p><p><strong>Message:</strong></p><p>${esc(message).replace(/\n/g, '<br>')}</p>`,
    });
    logger.info(`Contact form submitted by ${email}`);
    res.json({ success: true });
  } catch (error) {
    logger.error('Contact form error:', error);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

// ─── Unsubscribe ────────────────────────────────────────
app.get('/api/unsubscribe/:token', async (req, res) => {
  try {
    const email = Buffer.from(req.params.token, 'base64url').toString('utf-8');
    if (!email || !email.includes('@')) {
      res.status(400).send('<html><body style="font-family:sans-serif;text-align:center;padding:60px;"><h2>Invalid link</h2></body></html>');
      return;
    }
    // Mark prospect as unsubscribed
    const updated = await prisma.prospect.updateMany({
      where: { email: { equals: email, mode: 'insensitive' } },
      data: { emailUnsubscribed: true, emailUnsubscribedAt: new Date() },
    });
    if (updated.count > 0) {
      logger.info(`Email unsubscribed: ${email}`);
    }
    res.send(`<html><body style="font-family:sans-serif;text-align:center;padding:60px;">
      <h2>You've been unsubscribed</h2>
      <p>You will no longer receive emails from Qwillio.</p>
      <p style="color:#888;margin-top:30px;">If this was a mistake, contact us at support@qwillio.com</p>
    </body></html>`);
  } catch (error) {
    logger.error('Unsubscribe error:', error);
    res.status(500).send('<html><body style="font-family:sans-serif;text-align:center;padding:60px;"><h2>Something went wrong</h2></body></html>');
  }
});

/* ─── Health Check ────────────────────────────────────────
   Le COMMIT servi est publié ici, et ce n'est pas une coquetterie: sans lui,
   « est-ce que le correctif est en ligne ? » n'a aucune réponse observable, et
   toute enquête recommence par cette incertitude. C'est arrivé le 09/09 sur le
   champ code promo, où rien ne permettait de distinguer « le code est mauvais »
   de « Render sert encore la version d'avant ».
   `RENDER_GIT_COMMIT` est posée par Render sur chaque déploiement. Ailleurs
   (poste local, conteneur), elle est absente et l'on dit « inconnu » plutôt que
   d'afficher une valeur qui pourrait passer pour vraie. Sept caractères: de quoi
   comparer à un `git log`, pas de quoi encombrer. */
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) || 'inconnu',
    timestamp: new Date().toISOString(),
  });
});

// Keep-warm probe for the voice path. Deliberately the cheapest endpoint in the
// service: no database, no auth, no JSON serialisation, no logging. It exists
// to be called every few minutes by an external scheduler so the instance is
// never cold when a call arrives — with the custom-LLM path on, a cold start is
// a silence the caller hears.
//
// It answers "is this process up", nothing more. /api/health is the readiness
// check, /api/auth/warmup is the one that proves the database is reachable.
app.get('/ping', (_req, res) => {
  res.type('text/plain').send('pong');
});

// Pre-synthesised greeting audio, fetched by Vapi as the assistant's
// firstMessage. Public by necessity: Vapi fetches it unauthenticated, and the
// content is a business greeting that is spoken to anyone who calls the number
// anyway. Cached hard — the bytes only change when the wording or voice does,
// and that path deletes the row rather than mutating it.
app.get('/api/voice/greeting/:clientId/:variant', async (req, res) => {
  try {
    const { greetingAudioService } = await import('./services/voice/greeting-audio.service');
    const variant = Number.parseInt(req.params.variant, 10);
    if (!Number.isInteger(variant) || variant < 0) return res.status(400).end();

    const row = await greetingAudioService.fetch(req.params.clientId, variant);
    if (!row) return res.status(404).end();

    res.setHeader('Content-Type', row.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    return res.send(row.data);
  } catch {
    // A failure here costs the latency optimisation, not the call: Vapi falls
    // back to synthesising the text firstMessage.
    return res.status(404).end();
  }
});

// Le rendez-vous de l'appelant, en fichier .ics: c'est le lien que le SMS de
// confirmation lui envoie. Public par nécessité (il n'a pas de compte), et
// l'identifiant est un UUID: rien à énumérer. Le contenu ne dit que ce que
// l'appelant sait déjà: son propre rendez-vous.
app.get('/api/public/booking/:id.ics', async (req, res) => {
  try {
    const { bookingIcs } = await import('./services/booking-ics');
    const ics = await bookingIcs(req.params.id);
    if (!ics) return res.status(404).end();
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rendez-vous.ics"');
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(ics);
  } catch {
    return res.status(404).end();
  }
});

/* LE lien du SMS de confirmation: « ajouter à l'agenda », en un geste, pour
   TOUT LE MONDE le gabarit Google Agenda, qui ouvre l'application (ou le site)
   avec le rendez-vous pré-rempli. Pas de branche iPhone: un lien https vers
   un .ics tapé depuis Messages y ouvre « Ajouter un calendrier avec
   abonnement », un flux à suivre et non un rendez-vous à enregistrer (vu le
   13/09 sur l'iPhone du testeur). Même règle d'accès que le .ics: public,
   UUID. */
app.get('/api/public/booking/:id/agenda', async (req, res) => {
  try {
    const { bookingEvent, googleCalendarTemplateUrl } = await import('./services/booking-ics');
    const event = await bookingEvent(req.params.id);
    if (!event) return res.status(404).end();
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.redirect(302, googleCalendarTemplateUrl(event));
  } catch {
    return res.status(404).end();
  }
});

/* Le lien d'une demande d'avis: compté puis redirigé vers le lien d'avis du
   commerce. Jeton aléatoire, rien à énumérer; un jeton inconnu rend 404. */
app.get('/api/public/review/:token', async (req, res) => {
  try {
    const { resolveReviewClick } = await import('./services/sms-automation/review-request.service');
    const url = await resolveReviewClick(String(req.params.token));
    if (!url) return res.status(404).end();
    res.setHeader('Cache-Control', 'no-store');
    return res.redirect(302, url);
  } catch {
    return res.status(404).end();
  }
});

// Neon keepalive, pinged every 5 minutes by .github/workflows/keepalive.yml
// (not Vercel cron, which needed a paid plan for sub-daily schedules).
//
// It keeps the database warm AND, as a side effect, keeps this service awake,
// which is what makes the in-process cron jobs run at all. That side effect is
// load-bearing and fragile: GitHub disables scheduled workflows after 60 days
// without repository activity, and the jobs would then stop silently. Moving
// the service off the free tier is what removes the dependency.
// Returns { ready: boolean } without exposing internal error details.
app.get('/api/auth/warmup', async (_req, res) => {
  try {
    await prisma.user.count();
    res.json({ ready: true });
  } catch {
    res.json({ ready: false });
  }
});

// ─── Error Handler ───────────────────────────────────────
if (env.SENTRY_DSN) {
  Sentry.setupExpressErrorHandler(app);
}
app.use(errorMiddleware);

// ─── Start Server ────────────────────────────────────────

/**
 * Applies any migration the database has not seen yet.
 *
 * `render.yaml` declares this as a preDeployCommand, but pre-deploy commands
 * only run on paid instance types — on the free plan a deploy can ship code
 * that expects tables the database does not have. Doing it here means a deploy
 * is enough on its own, with no manual step.
 *
 * `migrate deploy` never generates or resets anything: it replays the
 * committed migration files that are missing, and takes a Postgres advisory
 * lock, so repeated boots and parallel instances are both safe. A failure is
 * logged and swallowed — the previous schema is still serving traffic and
 * taking the API down would not fix the schema.
 */
async function applyPendingMigrations() {
  if (env.NODE_ENV !== 'production' || process.env.AUTO_MIGRATE === 'false') return;

  const execFileAsync = promisify(execFile);
  // `prisma` is a runtime dependency, so its bin is present in the deployed
  // node_modules — no npx, no network fetch.
  const prismaBin = path.join(process.cwd(), 'node_modules', '.bin', 'prisma');
  try {
    const { stdout } = await execFileAsync(prismaBin, ['migrate', 'deploy'], { timeout: 120_000 });
    logger.info(`[bootstrap] Migrations up to date\n${stdout.trim()}`);
  } catch (err: any) {
    logger.error(
      '[bootstrap] prisma migrate deploy failed (non-fatal):',
      (err?.stdout || err?.stderr || err?.message || '').toString().trim(),
    );
  }
}

async function runBootstrap() {
  // Wait for Neon to wake — probes every 5s, max 3 min.
  // Uses basePrisma (no retry middleware) so each probe fails fast.
  const DB_WAIT_MS = 3 * 60 * 1000;
  const POLL_MS    = 5000;
  const deadline   = Date.now() + DB_WAIT_MS;
  let dbReady = false;
  let attempt = 0;
  while (Date.now() < deadline) {
    attempt++;
    try {
      await prisma.user.count();
      dbReady = true;
      logger.info(`[bootstrap] Database ready (attempt ${attempt})`);
      break;
    } catch (e: any) {
      logger.warn(`[bootstrap] DB not ready yet (attempt ${attempt}): ${e?.message?.split('\n')[0]}`);
      await new Promise(r => setTimeout(r, POLL_MS));
    }
  }
  if (!dbReady) {
    logger.warn('[bootstrap] DB still unreachable after 3 min — skipping all bootstrap tasks');
    return;
  }

  // Bring the schema up to date before anything reads or writes through it.
  await applyPendingMigrations();
  assurerRepriseInbox();
  /* La veille du pouls du worker voice-core (crie si le worker se tait 5 min). */
  void import('./jobs/voice-core-heartbeat-watch')
    .then(({ startVoiceCoreHeartbeatWatch }) => startVoiceCoreHeartbeatWatch())
    .catch((e: Error) => logger.warn(`[bootstrap] veille du worker non démarrée: ${e.message}`));

  /* Reprendre la fenêtre de latence là où le déploiement précédent l'a laissée.
     La mesure de chaque appel est en base; seul l'agrégat vivait en mémoire, et
     Render redéploie plusieurs fois par jour — l'indicateur ne disait donc
     jamais autre chose que « depuis le dernier déploiement ». Non bloquant: un
     indicateur ne retarde pas un démarrage. */
  void import('./services/voice/voice-metrics.service')
    .then(({ voiceMetricsService }) => voiceMetricsService.hydrate())
    .catch(e => logger.warn(`[bootstrap] reprise des métriques voix impossible: ${e.message}`));

  // DB log persistence is currently disabled (see logger.ts comment).
  // The in-memory 500-entry ring buffer is what /admin/logs reads.

    // Seed/reset admin accounts — password comes from ADMIN_SEED_PASSWORD env.
    // No hardcoded credentials in source. If the env var is unset we skip the
    // reset entirely so existing accounts keep their current password.
    if (!env.ADMIN_SEED_PASSWORD) {
      logger.warn('[seed] ADMIN_SEED_PASSWORD not set — skipping admin password seed/reset');
    } else {
      try {
        const bcrypt = await import('bcryptjs');
        const passwordHash = await bcrypt.default.hash(env.ADMIN_SEED_PASSWORD, env.BCRYPT_ROUNDS);
        const admins: Array<[string, string]> = [
          ['makho.off@gmail.com', 'Mathieu'],
          ['admin@qwillio.com', 'Admin Qwillio'],
        ];
        for (const [email, name] of admins) {
          await prisma.user.upsert({
            where: { email },
            update: { passwordHash, role: 'admin', emailConfirmed: true, onboardingCompleted: true },
            create: { email, name, passwordHash, role: 'admin', emailConfirmed: true, onboardingCompleted: true },
          });
        }
        logger.info('Admin accounts seeded ✅');
      } catch (seedErr) {
        logger.error('Admin seed failed (non-fatal):', seedErr);
      }
    }

    // ── Bootstrap: auto-activate a test client from env vars ──
    // If BOOTSTRAP_ACTIVATE_EMAIL is set, upsert a fully-paid Client row
    // for that user on every boot. Lets the owner QA the client dashboard
    // from mobile without calling any admin API. Safe because only Render
    // env vars can trigger it.
    const bootstrapEmail = (process.env.BOOTSTRAP_ACTIVATE_EMAIL || '').trim().toLowerCase();
    const bootstrapPlan  = (process.env.BOOTSTRAP_ACTIVATE_PLAN  || 'pro').toLowerCase();
    if (bootstrapEmail) {
      try {
        const crypto = await import('crypto');
        const spec   = getPlan(bootstrapPlan);
        const user   = await prisma.user.findUnique({ where: { email: bootstrapEmail } });
        if (!user) {
          logger.warn(`[bootstrap] No user with email ${bootstrapEmail} — skipping test-activation`);
        } else {
          await prisma.user.update({
            where: { id: user.id },
            data: {
              onboardingCompleted: true,
              planType: bootstrapPlan,
              businessName: user.businessName ?? `${user.name || bootstrapEmail.split('@')[0]} — Test`,
            },
          });
          // Reuse the existing dashboard token so the link stays stable
          // across boots (bookmark-friendly).
          const existingClient = await prisma.client.findUnique({ where: { userId: user.id } });
          const dashboardToken = existingClient?.dashboardToken ?? crypto.randomBytes(24).toString('hex');
          const now = new Date();
          /* Le compte de test ne s'empare plus de la ligne partagée.
             Il la recopiait à chaque démarrage, si bien qu'un vrai client
             activé ensuite se retrouvait à deux sur le même numéro: les DEUX
             devenaient injoignables. Le compte de test n'a pas besoin de
             recevoir des appels entrants pour remplir son rôle, qui est de
             donner un portail peuplé.
             L'attribution passe par le MEME service que l'onboarding: un second
             contrôle écrit ici finirait par diverger de celui qui fait foi. Le
             client de test n'existe pas encore au premier démarrage, d'où
             l'identifiant vide qui n'exclut personne. */
          /* Une ligne DÉDIÉE déjà attribuée ne se reprend pas.
             Ce bloc rejoue à CHAQUE démarrage: sans cette garde, un numéro du
             stock donné au compte de test (`npm run phone:assign`) serait
             remplacé au redéploiement suivant par la ligne partagée, ou par
             `null`. La ligne du stock resterait réservée à ce client sans que
             sa fiche la porte: injoignable, et facturée. */
          const hasDedicatedLine =
            existingClient?.phoneSetupState === 'active' && !!existingClient?.vapiPhoneNumber;

          const bootstrapAllocation = hasDedicatedLine
            ? null
            : await allocateInboundNumber(existingClient?.id ?? '');
          const bootstrapPhone =
            bootstrapAllocation?.kind === 'allocated' ? bootstrapAllocation.number : null;
          if (hasDedicatedLine) {
            logger.info(
              `[bootstrap] ligne dédiée ${existingClient?.vapiPhoneNumber} conservée pour le compte de test.`,
            );
          } else if (!bootstrapPhone) {
            logger.warn(
              `[bootstrap] ${env.VAPI_PHONE_NUMBER || '(aucun numéro)'} indisponible — ` +
                'le compte de test reste sans ligne entrante.',
            );
          }
          const onboardingDataSeed = {
            businessType: user.industry ?? 'home_services',
            services: ['Appointment booking', '24/7 call answering', 'Lead capture'],
            hours: 'Mon-Fri 9h-18h',
            transferNumber: user.businessPhone ?? null,
            bootstrapped: true,
            bootstrappedAt: now.toISOString(),
          };
          const client = await prisma.client.upsert({
            where: { userId: user.id },
            create: {
              userId:                user.id,
              businessName:          user.businessName ?? `${user.name || bootstrapEmail.split('@')[0]} — Test`,
              businessType:          user.industry ?? 'home_services',
              contactName:           user.name ?? bootstrapEmail,
              contactEmail:          bootstrapEmail,
              contactPhone:          user.businessPhone ?? null,
              planType:              bootstrapPlan,
              setupFee:              0,
              monthlyFee:            spec.monthlyPriceEur,
              monthlyMinutesQuota:   spec.includedMinutes,
              currency:              'EUR',
              subscriptionStatus:    'active',
              onboardingStatus:      'completed',
              onboardingCompletedAt: now,
              activationDate:        now,
              dashboardToken,
              agentLanguage:         'en',
              agentName:             'Ashley',
              isTrial:               false,
              // Complete the row so the portal reads as a real paying client
              stripeCustomerId:      'cus_bootstrap_test',
              stripeSubscriptionId:  'sub_bootstrap_test',
              contractSignedAt:      now,
              transferNumber:        user.businessPhone ?? null,
              onboardingData:        onboardingDataSeed,
              vapiAssistantId:       env.VAPI_ASSISTANT_ID || null,
              vapiPhoneNumber:       bootstrapPhone,
              // Forwarding "verified" only makes sense when an actual transfer
              // number exists. Otherwise leave it null so the UI shows
              // "Non configuré" and the banner links to the config page.
              forwardingStatus:      user.businessPhone ? 'verified' : null,
              forwardingVerifiedAt:  user.businessPhone ? now : null,
            },
            update: {
              planType:              bootstrapPlan,
              monthlyFee:            spec.monthlyPriceEur,
              monthlyMinutesQuota:   spec.includedMinutes,
              subscriptionStatus:    'active',
              onboardingStatus:      'completed',
              onboardingCompletedAt: now,
              activationDate:        now,
              isTrial:               false,
              contractSignedAt:      now,
              stripeCustomerId:      'cus_bootstrap_test',
              stripeSubscriptionId:  'sub_bootstrap_test',
              vapiAssistantId:       env.VAPI_ASSISTANT_ID || undefined,
              /* `null` et non `undefined`: si la ligne PARTAGÉE est passée à un
                 vrai client, le compte de test doit la relâcher, pas la
                 conserver. Une ligne dédiée, elle, lui appartient: on n'y
                 touche pas (voir `hasDedicatedLine`). */
              vapiPhoneNumber:       hasDedicatedLine ? undefined : bootstrapPhone,
              forwardingStatus:      user.businessPhone ? 'verified' : undefined,
              forwardingVerifiedAt:  user.businessPhone ? now : undefined,
            },
          });
          logger.info(`[bootstrap] ✅ Test-activated client ${bootstrapEmail} (plan=${bootstrapPlan})`);
          logger.info(`[bootstrap] Client ID: ${client.id}`);
          logger.info(`[bootstrap] Dashboard URL: ${clientPortalUrl(client.id, dashboardToken)}`);
        }
      } catch (err) {
        logger.warn('[bootstrap] Test-activate failed (non-fatal):', err);
      }
    }

    // ── Bootstrap: closer (closeuse) account ──────────────────
    // Creates or updates the closer user so the team has a stable
    // login. Credentials come from env; defaults to emilie@qwillio.com.
    const closerEmail = (process.env.BOOTSTRAP_CLOSER_EMAIL || 'emilie@qwillio.com').trim().toLowerCase();
    // No hardcoded default: closer seed is skipped unless the password is in env.
    const closerPassword = (process.env.BOOTSTRAP_CLOSER_PASSWORD || '').toString();
    const closerName = (process.env.BOOTSTRAP_CLOSER_NAME || 'Emilie').toString();
    if (!closerPassword) {
      logger.warn('[bootstrap] BOOTSTRAP_CLOSER_PASSWORD not set — skipping closer account seed');
    } else if (closerEmail && closerPassword) {
      try {
        const bcrypt = await import('bcryptjs');
        const passwordHash = await bcrypt.hash(closerPassword, 10);
        await prisma.user.upsert({
          where: { email: closerEmail },
          create: {
            email: closerEmail,
            passwordHash,
            name: closerName,
            role: 'closer',
            emailConfirmed: true,
            onboardingCompleted: true,
            planType: 'closer',
          },
          update: {
            passwordHash,
            role: 'closer',
            emailConfirmed: true,
            onboardingCompleted: true,
          },
        });
        logger.info(`[bootstrap] ✅ Closer account ready: ${closerEmail}`);
      } catch (err) {
        logger.warn('[bootstrap] Closer seed failed (non-fatal):', err);
      }
    }

    // Scheduled jobs. Only the process that owns them starts them, so the API
    // can be redeployed without killing a reminder or a follow-up mid-run.
    // RUN_JOBS defaults to true: a single-service deploy is unchanged.
    if (!env.RUN_JOBS) {
      logger.info('Bot loop skipped: RUN_JOBS=false, this process serves the API only');
      return;
    }

    // Initialize bot loop (non-fatal — DB may still be waking up)
    try {
      await botLoop.initialize();
      logger.info('Bot loop initialized');
    } catch (initErr) {
      logger.warn('Bot loop init failed (non-fatal, will retry on first cron tick):', initErr);
    }

    // Auto-start bot loop in production
    if (env.NODE_ENV === 'production') {
      try {
        await botLoop.start();
        logger.info('Bot loop auto-started in production ✅');
      } catch (botErr) {
        logger.warn('Bot loop auto-start failed (non-fatal, will retry on first cron tick):', botErr);
      }
    }

    // Voices the characters actually speak with, read from ElevenLabs rather
    // than pasted in by hand. Backgrounded and non-fatal: a failure leaves the
    // hardcoded ids in place, which is the situation this replaces.
    void import('./services/voice/french-voices.service')
      .then(m => m.frenchVoicesService.loadOrBootstrap())
      .catch(err => logger.warn('French voice assignment skipped:', err));

}

// ─── Start Server ────────────────────────────────────────
// Bind the port FIRST so Render sees an open port immediately,
// then kick off bootstrap in the background (DB wait + seeds + bot loop).
async function startServer() {
  const server = createServer(app);
  initSocket(server);

  server.listen(env.PORT, () => {
    logger.info('═══════════════════════════════════════');
    logger.info(`  🚀 Qwillio API running on port ${env.PORT}`);
    logger.info(`  📊 Dashboard: ${env.FRONTEND_URL}`);
    logger.info(`  🔗 API: ${env.API_BASE_URL}`);
    logger.info(`  📦 Environment: ${env.NODE_ENV}`);
    logger.info('═══════════════════════════════════════');

    if (env.NODE_ENV === 'production') {
      if (env.RESEND_FROM_EMAIL.includes('resend.dev')) {
        logger.warn('⚠️  RESEND_FROM_EMAIL uses resend.dev test domain — emails will only reach verified addresses!');
      }
      if (!env.ANTHROPIC_API_KEY) {
        logger.warn('⚠️  ANTHROPIC_API_KEY missing — A/B challenger generation and script learning disabled');
      }
    }

    logger.info('');
    logger.info('  Endpoints:');
    logger.info('  POST /api/bot/start      → Start bot loop');
    logger.info('  POST /api/bot/stop       → Stop bot loop');
    logger.info('  GET  /api/bot/status      → Bot status');
    logger.info('  GET  /api/dashboard/stats → Dashboard');
    logger.info('  GET  /api/prospects       → Prospects list');
    logger.info('  GET  /api/clients         → Clients list');
    logger.info('  POST /api/webhooks/stripe → Stripe webhooks');
    logger.info('  POST /api/webhooks/vapi   → VAPI webhooks');
    logger.info('  GET  /api/client-portal/:id → Client dashboard');
    logger.info('');
  });

  // Keepalive: fire prisma.user.count() immediately on start + every 4min.
  // Fire-and-forget (no await) so event loop never blocks.
  // Goes through $allOperations retry middleware → survives cold-start.
  const doKeepalive = () => { prisma.user.count().catch(() => {}); };
  doKeepalive(); // wake Neon at boot — ready before first user arrives
  setInterval(doKeepalive, 4 * 60 * 1000);

  // Traces vocales: no-op tant qu'aucun collecteur n'est configuré, et jamais
  // attendu — une trace absente ne doit pas retarder la première requête.
  if (env.OTEL_EXPORTER_OTLP_ENDPOINT) {
    void import('./services/voice/voice-tracing').then(m =>
      m.voiceTracing.init({
        endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
        serviceName: env.OTEL_SERVICE_NAME,
        headers: env.OTEL_EXPORTER_OTLP_HEADERS,
      }),
    );
  }

  // Bootstrap runs async — never blocks port binding
  runBootstrap().catch(err => logger.warn('[bootstrap] Unexpected error:', err));
}

// Graceful shutdown
async function shutdown() {
  logger.info('Shutting down...');
  await botLoop.stop();
  /* Le lot de spans en attente part AVANT la fermeture: sans ce vidage, le
     dernier appel de chaque redéploiement n'a jamais de trace, et Render en
     fait plusieurs par jour. */
  if (env.OTEL_EXPORTER_OTLP_ENDPOINT) {
    await import('./services/voice/voice-tracing')
      .then(m => m.voiceTracing.shutdown())
      .catch(() => {});
  }
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

startServer();

export default app;
