import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireCapability } from '../middleware/plan.middleware';
import { clientMiddleware, requireMemberRole } from '../middleware/auth.middleware';
import { clientDashboardController } from '../controllers/client-dashboard.controller';
import { bookingBackendsController } from '../controllers/booking-backends.controller';
import { knowledgeImportController } from '../controllers/knowledge-import.controller';
import { depositController } from '../controllers/deposit.controller';
import { smsAutomationController } from '../controllers/sms-automation.controller';
import { auditOnSuccess, listAuditLogHandler } from '../services/audit-log.service';
import webhookEndpointsRoutes from './webhook-endpoints.routes';
import clientLocationsRoutes from './client-locations.routes';
import chatPortalRoutes from './chat-portal.routes';
import { pushService } from '../services/push.service';
import { notificationCenter } from '../services/notification-center.service';
import { closuresController } from '../controllers/closures.controller';
import { publicErrorMessage } from '../utils/public-error';

const billingLimiter = rateLimit({
  windowMs: 60_000,
  max: 5,
  keyGenerator: (req: any) => req.clientId || req.ip,
  message: { error: 'Too many billing requests, please wait a minute.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Dictation fans out to a paid transcription API with multi-megabyte bodies,
// so it gets its own budget per client. Generous enough for normal dictation,
// tight enough that a runaway loop cannot bill the account dry.
const transcribeLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  keyGenerator: (req: any) => req.clientId || req.ip,
  message: { error: 'transcription_rate_limited' },
  standardHeaders: true,
  legacyHeaders: false,
});

const extractLimiter = rateLimit({
  windowMs: 60_000,
  max: 6,
  keyGenerator: (req: any) => req.clientId || req.ip,
  message: { error: 'extraction_rate_limited' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Import depuis un site ou un document: jusqu'à vingt pages lues et un appel de
// modèle par requête. Dix par heure et par client suffisent à corriger et
// relancer, pas à transformer le portail en robot d'aspiration.
const knowledgeImportLimiter = rateLimit({
  windowMs: 60 * 60_000,
  max: 10,
  keyGenerator: (req: any) => req.clientId || req.ip,
  message: { error: 'import_rate_limited' },
  standardHeaders: true,
  legacyHeaders: false,
});

const router = Router();

/* Facturation, clés d'API et export: propriétaire et administrateurs.
   Suppression du compte: propriétaire seul. Un simple membre de l'équipe
   utilise le portail sans engager d'argent ni emporter les données. */
const billingRoles = requireMemberRole('owner', 'admin');
const ownerOnly = requireMemberRole('owner');

// All routes require JWT auth + client role
router.use(authMiddleware);
router.use(clientMiddleware);

// ─── Dashboard data ─────────────────────────────────────
router.get('/overview', (req, res) => clientDashboardController.getMyOverview(req, res));
router.get('/setup', (req, res) => clientDashboardController.getMySetup(req, res));
router.get('/calls', (req, res) => clientDashboardController.getMyCalls(req, res));
/* Où les appelants s'arrêtent, découpé par index de tour (TST-9). Pas derrière
   `advancedAnalytics`: un abandon au premier tour est une panne d'installation,
   pas une finesse d'analyse, et c'est le petit forfait qui en a le plus besoin. */
router.get('/calls/abandonment', (req, res) => clientDashboardController.getCallAbandonment(req, res));
/* AVANT toute route `/calls/:id` : « live » est un segment, et Express prend
   la première qui correspond. */
router.get('/calls/live', (req, res) => clientDashboardController.getMyLiveCalls(req, res));
/* Exports CSV (point-virgule, BOM UTF-8, en-têtes en français), filtrés comme
   la page et lus sous le `clientId` du jeton. AVANT les routes `/:id`. */
router.get('/calls/export.csv', (req, res) => clientDashboardController.exportMyCallsCsv(req, res));
router.get('/leads/export.csv', (req, res) => clientDashboardController.exportMyLeadsCsv(req, res));
router.get('/bookings/export.csv', (req, res) => clientDashboardController.exportMyBookingsCsv(req, res));
/* L'enregistrement d'un appel, servi par nous avec le jeton du portail: une URL
   Vapi posée telle quelle dans un lecteur donnait 0:00 / 0:00 (12/09/2026). */
router.get('/calls/:id/recording', (req, res) => clientDashboardController.getMyCallRecording(req, res));
/* Ce que deviennent les transferts, et POURQUOI ils échouent (REL-7). Les
   compteurs existaient à l'échelle de la flotte, sur la route de santé: utile
   à qui exploite la plateforme, muet pour le gérant qui demande pourquoi
   l'agent ne lui a pas passé l'appel. */
router.get('/transfers', (req, res) => clientDashboardController.getTransferFunnel(req, res));
router.get('/bookings', (req, res) => clientDashboardController.getMyBookings(req, res));
router.get('/bookings/:id/context', (req, res) => clientDashboardController.getMyBookingContext(req, res));
router.post('/bookings/:id/cancel', (req, res) => clientDashboardController.cancelMyBooking(req, res));
router.post('/bookings/:id/attended', (req, res) => smsAutomationController.markAttended(req, res));
router.post('/bookings/:id/no-show', (req, res) => smsAutomationController.markNoShow(req, res));
router.get('/sms-automation', (req, res) => smsAutomationController.get(req, res));
/* L'acompte : seul le propriétaire choisit le compte Stripe qui reçoit l'argent. */
router.get('/deposit', billingRoles, (req, res) => depositController.get(req, res));
router.put('/deposit', billingRoles, requireCapability('growthAutomations'), (req, res) => depositController.update(req, res));
router.post('/deposit/connect', ownerOnly, requireCapability('growthAutomations'), (req, res) => depositController.connect(req, res));
router.put('/sms-automation', (req, res) => smsAutomationController.update(req, res));
router.get('/leads', (req, res) => clientDashboardController.getMyLeads(req, res));
/* « Analytiques avancées » est vendue à partir de Pro sur la page tarifs. La
   vue d'ensemble et la liste d'appels restent ouvertes à tous: c'est le socle. */
router.get('/analytics', requireCapability('advancedAnalytics'), (req, res) => clientDashboardController.getMyAnalytics(req, res));

// ─── Lead management ────────────────────────────────────
router.put('/leads/:id/status', (req, res) => clientDashboardController.updateLeadStatus(req, res));
router.put('/leads/:id/notes', (req, res) => clientDashboardController.updateLeadNotes(req, res));

// ─── Integrations ───────────────────────────────────────
router.get('/integrations/google-calendar/auth-url', (req, res) => clientDashboardController.getGoogleCalendarAuthUrl(req, res));
router.post('/integrations/google-calendar/callback', (req, res) => clientDashboardController.connectGoogleCalendar(req, res));
router.get('/integrations/google-calendar/status', (req, res) => clientDashboardController.googleCalendarStatus(req, res));
router.post('/integrations/google-calendar/test', (req, res) => clientDashboardController.testGoogleCalendar(req, res));
router.delete('/integrations/google-calendar', (req, res) => clientDashboardController.disconnectGoogleCalendar(req, res));
// ── Outlook / Microsoft 365 : mêmes gestes, même page de retour ──────────
router.get('/integrations/outlook-calendar/auth-url', (req, res) => clientDashboardController.getOutlookCalendarAuthUrl(req, res));
router.post('/integrations/outlook-calendar/callback', (req, res) => clientDashboardController.connectOutlookCalendar(req, res));
router.get('/integrations/outlook-calendar/status', (req, res) => clientDashboardController.outlookCalendarStatus(req, res));
router.post('/integrations/outlook-calendar/test', (req, res) => clientDashboardController.testOutlookCalendar(req, res));
router.delete('/integrations/outlook-calendar', (req, res) => clientDashboardController.disconnectOutlookCalendar(req, res));
// Calendly (OAuth) et Cal.com (clé d'API): `booking-backends.controller.ts`.
router.get('/integrations/calendly/auth-url', (req, res) => bookingBackendsController.calendlyAuthUrl(req, res));
router.post('/integrations/cal-com/connect', extractLimiter, (req, res) => bookingBackendsController.connectCalcom(req, res));
router.get('/integrations/:provider(calendly|cal-com)/event-types', (req, res) => bookingBackendsController.listEventTypes(req, res));
router.put('/integrations/:provider(calendly|cal-com)/event-type', (req, res) => bookingBackendsController.setEventType(req, res));
router.delete('/integrations/:provider(calendly|cal-com)', (req, res) => bookingBackendsController.disconnect(req, res));

// ─── Receptionist settings ──────────────────────────────
router.get('/settings', (req, res) => clientDashboardController.getMySettings(req, res));
router.put('/settings', auditOnSuccess('settings.updated', (req) => ({ metadata: { fields: Object.keys(req.body ?? {}).slice(0, 40) } })), (req, res) => clientDashboardController.updateMySettings(req, res));
router.get('/characters', (req, res) => clientDashboardController.getCharacters(req, res));
router.get('/characters/:id/preview', (req, res) => clientDashboardController.characterPreview(req, res));
// Fired by the settings page on open so the clips exist before anyone presses
// ▶. Rate-limited with the other paid fan-outs: a loop here would synthesise
// the catalog over and over.
router.post('/characters/warm', extractLimiter, (req, res) => clientDashboardController.warmCharacterPreviews(req, res));
router.get('/voices', (req, res) => clientDashboardController.listVoices(req, res));
/* Supprimer une voix clonée qui n'est plus la voix en service: sans cette
   route, un clone abandonné restait dans la liste sans moyen d'en sortir. La
   propriété est vérifiée côté serveur, le compte ElevenLabs étant partagé. */
router.delete('/voices/:voiceId', (req, res) => clientDashboardController.deleteCatalogVoice(req, res));

/* Clés d'API, réservées au forfait qui les annonce. La clé complète n'est
   renvoyée qu'à la création: la liste ne montre que le nom et l'usage. */
router.get('/api-keys', (req, res) => clientDashboardController.listApiKeys(req, res));
router.post('/api-keys', billingRoles, auditOnSuccess('api_key.created', (req) => ({ target: String(req.body?.name ?? '').slice(0, 120) || null })), (req, res) => clientDashboardController.createApiKey(req, res));
router.delete('/api-keys/:id', billingRoles, auditOnSuccess('api_key.revoked', (req) => ({ target: String(req.params.id) })), (req, res) => clientDashboardController.revokeApiKey(req, res));
router.use('/webhook-endpoints', webhookEndpointsRoutes);
/* Multi-sites (Enterprise): la porte du forfait est dans le routeur. */
router.use('/locations', clientLocationsRoutes);
router.use('/chat', chatPortalRoutes);

/* Lignes supplémentaires (multi-sites), reserve au forfait qui les annonce. */
router.get('/phone-numbers', (req, res) => clientDashboardController.listPhoneNumbers(req, res));
router.post('/phone-numbers', (req, res) => clientDashboardController.addPhoneNumber(req, res));
router.put('/phone-numbers/:id', (req, res) => clientDashboardController.updatePhoneNumber(req, res));
router.delete('/phone-numbers/:id', (req, res) => clientDashboardController.removePhoneNumber(req, res));
// Voice cloning. Same budget as dictation — a multi-megabyte body going to a
// paid API, and a retry loop here would both bill the account and litter it
// with dead voices.
router.post('/voice-clone', transcribeLimiter, (req, res) => clientDashboardController.createVoiceClone(req, res));
router.delete('/voice-clone', (req, res) => clientDashboardController.deleteVoiceClone(req, res));
router.post('/assistant/chat', (req, res) => clientDashboardController.assistantChat(req, res));
router.post('/assistant/chat/stream', (req, res) => clientDashboardController.assistantChatStream(req, res));
router.post('/assistant/transcribe', transcribeLimiter, (req, res) => clientDashboardController.assistantTranscribe(req, res));
// Vision costs more per call than transcription, hence the tighter budget.
router.post('/assistant/extract-items', extractLimiter, (req, res) => clientDashboardController.assistantExtractItems(req, res));
router.get('/voice/live-config', (req, res) => clientDashboardController.voiceLiveConfig(req, res));
// Pourquoi l'appel de test vient-il de se couper ? Le SDK web ne le sait pas:
// il voit une salle fermée (« Meeting has ended »), pas la raison. Seul
// l'enregistrement d'appel chez Vapi porte `endedReason`.
// Sans identifiant: le SDK ne le rend qu'une fois `start()` tenue, et l'echec
// le devance. Le controleur retrouve alors l'appel dans les recents.
router.get('/voice/live-diagnosis', (req, res) => clientDashboardController.voiceLiveDiagnosis(req, res));
router.get('/voice/live-diagnosis/:callId', (req, res) => clientDashboardController.voiceLiveDiagnosis(req, res));
// Talk to the SETUP assistant by voice. Same voice quality as the receptionist,
// different job: it changes settings, it does not answer callers.
router.get('/assistant/voice-config', (req, res) => clientDashboardController.assistantVoiceConfig(req, res));
router.post('/pause', (req, res) => clientDashboardController.pauseAgent(req, res));
router.post('/resume', (req, res) => clientDashboardController.resumeAgent(req, res));

// ─── Account ────────────────────────────────────────────
router.put('/profile', auditOnSuccess('profile.updated', (req) => ({ metadata: { fields: Object.keys(req.body ?? {}).slice(0, 10) } })), (req, res) => clientDashboardController.updateProfile(req, res));
router.put('/password', (req, res) => clientDashboardController.changePassword(req, res));
/* Changement d'adresse de connexion, et suppression du compte. Les deux sont
   sous le limiteur de facturation, le plus strict en place: ils touchent
   l'abonnement Stripe et envoient un courriel, deux choses qu'on ne veut pas
   voir marteler. */
router.put('/email', billingLimiter, (req, res) => clientDashboardController.requestEmailChange(req, res));
router.delete('/account', ownerOnly, billingLimiter, (req, res) => clientDashboardController.deleteMyAccount(req, res));
/* Export des données personnelles (RGPD art. 20). Sous le limiteur de
   facturation: la requête lit plusieurs tables en entier, et n'a aucune raison
   d'être appelée plus d'une poignée de fois par heure. */
router.get('/export', billingRoles, billingLimiter, auditOnSuccess('data.exported'), (req, res) => clientDashboardController.exportMyData(req, res));
router.get('/billing', billingRoles, (req, res) => clientDashboardController.getBilling(req, res));
router.get('/payments', billingRoles, (req, res) => clientDashboardController.getPayments(req, res));
/* Adresse de la facture chez Stripe. Sous le limiteur de facturation: chaque
   appel interroge Stripe. */
router.get('/payments/:id/invoice', billingRoles, billingLimiter, (req, res) => clientDashboardController.getInvoiceUrl(req, res));
router.post('/cancel', billingRoles, (req, res) => clientDashboardController.cancelSubscription(req, res));
router.post('/upgrade', billingRoles, billingLimiter, (req, res) => clientDashboardController.upgradeSubscription(req, res));
/* Sous le MEME limiteur que l'upgrade: la route crée une session chez Stripe à
   chaque appel, donc elle coûte un aller-retour externe et mérite le même
   garde-fou que les autres routes de facturation. */
router.post('/billing-portal', billingRoles, billingLimiter, (req, res) => clientDashboardController.createBillingPortal(req, res));
// L'installation par nos soins, achetée seule (paiement unique chez Stripe).
router.post('/setup-service/checkout', billingRoles, billingLimiter, (req, res) => clientDashboardController.createSetupServiceCheckout(req, res));
/* Même limiteur, même raison: la route modifie un abonnement chez Stripe, donc
   un aller-retour externe par appel. C'est aussi une route qui ENGAGE de
   l'argent, ce qui vaut bien le garde-fou des autres routes de facturation. */

// ─── Base de connaissance (chemin d'écriture du RAG) ────
router.get('/knowledge', (req, res) => clientDashboardController.listKnowledge(req, res));
router.post('/knowledge', (req, res) => clientDashboardController.createKnowledge(req, res));
router.put('/knowledge/:id', (req, res) => clientDashboardController.updateKnowledge(req, res));
router.delete('/knowledge/:id', (req, res) => clientDashboardController.deleteKnowledge(req, res));
/* L'import de préset écrit jusqu'à ~10 entrées et déclenche une génération
   d'embeddings: même budget que les autres fan-outs payants. */
router.post('/knowledge/import-preset', extractLimiter, (req, res) => clientDashboardController.importKnowledgePreset(req, res));
/* Propositions seulement: rien n'est écrit, le gérant valide puis le PUT
   partiel de /settings enregistre. */
router.post('/knowledge/import/url', knowledgeImportLimiter, (req, res) => knowledgeImportController.fromUrl(req, res));
router.post('/knowledge/import/document', knowledgeImportLimiter, (req, res) => knowledgeImportController.fromDocument(req, res));
/* Les questions restées sans réponse, et leur fermeture.
   Déclarées APRÈS `/knowledge/:id`? Non: Express prend la première route qui
   correspond, et `/knowledge/gaps` correspondrait à `/knowledge/:id` avec
   `id = 'gaps'`. Elles doivent donc précéder, ou porter un préfixe qui ne
   collisionne pas. Ici le verbe les sépare (GET `/knowledge/:id` n'existe
   pas), mais les deux POST imbriqués, eux, sont sans ambiguïté. */
router.get('/knowledge/gaps', (req, res) => clientDashboardController.listKnowledgeGaps(req, res));
router.post('/knowledge/gaps/:id/answer', (req, res) => clientDashboardController.answerKnowledgeGap(req, res));
router.post('/knowledge/gaps/:id/dismiss', (req, res) => clientDashboardController.dismissKnowledgeGap(req, res));

// ─── Notifications du membre connecté ───────────────────
/* Chaque membre règle SES alertes et lit SA cloche: tout est lu sous le
   `clientId` ET le `userId` du jeton, jamais sous un identifiant envoyé. */
router.get('/notification-prefs', async (req: any, res) => {
  try {
    res.json(await notificationCenter.getPrefs(req.clientId, req.userId));
  } catch (error: any) {
    res.status(500).json({ error: 'prefs_unavailable' });
  }
});
router.put('/notification-prefs', auditOnSuccess('notifications.updated'), async (req: any, res) => {
  try {
    res.json(await notificationCenter.updatePrefs(req.clientId, req.userId, req.body ?? {}));
  } catch (error: any) {
    if (error?.status === 400) return res.status(400).json({ error: publicErrorMessage(error) });
    res.status(500).json({ error: 'prefs_save_failed' });
  }
});
/* Les téléphones abonnés de CE membre. */
router.get('/push/key', (_req, res) => res.json({ publicKey: pushService.publicKey() }));
router.post('/push/subscribe', async (req: any, res) => {
  try {
    await pushService.subscribe(req.clientId, req.userId, req.body ?? {});
    res.json({ ok: true });
  } catch (error: any) {
    res.status(error?.status === 400 ? 400 : 500).json({ error: error?.status === 400 ? error.message : 'push_subscribe_failed' });
  }
});
router.post('/push/unsubscribe', async (req: any, res) => {
  try {
    await pushService.unsubscribe(req.clientId, req.userId, String(req.body?.endpoint ?? ''));
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'push_unsubscribe_failed' });
  }
});
router.post('/push/test', async (req: any, res) => {
  res.json({ sent: await pushService.sendTest(req.clientId, req.userId) });
});
router.get('/inbox', async (req: any, res) => {
  try {
    res.json(await notificationCenter.inbox(req.clientId, req.userId, Number(req.query.limit) || 30));
  } catch {
    res.status(500).json({ error: 'inbox_unavailable' });
  }
});
router.post('/inbox/read-all', async (req: any, res) => {
  try {
    res.json({ updated: await notificationCenter.markAllRead(req.clientId, req.userId) });
  } catch {
    res.status(500).json({ error: 'inbox_update_failed' });
  }
});
router.post('/inbox/:id/read', async (req: any, res) => {
  try {
    const ok = await notificationCenter.markRead(req.clientId, req.userId, String(req.params.id));
    res.json({ ok });
  } catch {
    res.status(500).json({ error: 'inbox_update_failed' });
  }
});

// ─── Fermetures exceptionnelles et congés ───────────────
router.get('/closures', (req, res) => closuresController.get(req, res));
router.put('/closures', auditOnSuccess('closures.updated'), (req, res) => closuresController.update(req, res));

// ─── Rétention des données (RGPD) ───────────────────────
router.get('/retention', (req, res) => clientDashboardController.getRetention(req, res));
router.put('/retention', (req, res) => clientDashboardController.updateRetention(req, res));
/* Effacement d'un appelant (droit du sujet de données). Sous le limiteur de
   facturation: chaque appel peut déclencher des suppressions chez Vapi. */
router.delete('/callers/:number', billingLimiter, (req, res) => clientDashboardController.eraseCaller(req, res));

// ─── Agent modules ──────────────────────────────────────
router.put('/agent-modules', (req, res) => clientDashboardController.updateAgentModules(req, res));

// ─── Notifications ──────────────────────────────────────
router.put('/notifications', (req, res) => clientDashboardController.updateNotifications(req, res));

// ─── Journal d'activité ─────────────────────────────────
/* Propriétaire et administrateurs: le journal nomme les gestes de chacun,
   adresses IP comprises. Lu sous le `clientId` du jeton, jamais d'un paramètre. */
router.get('/audit-log', billingRoles, listAuditLogHandler);

// ─── Support ────────────────────────────────────────────
router.post('/support', (req, res) => clientDashboardController.sendSupport(req, res));

export default router;
