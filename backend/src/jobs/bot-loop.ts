import { isNoCardTrial } from '../services/trial-no-card.service';
import cron from 'node-cron';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { env } from '../config/env';
import { jobGuard } from '../utils/job-guard';
import { reminderService } from '../services/reminder.service';
import { analyticsService } from '../services/analytics.service';
import { discordService } from '../services/discord.service';
import { onboardingService } from '../services/onboarding.service';
import { clientDashboardService } from '../services/client-dashboard.service';
import { bookingReminderService } from '../services/booking-reminder.service';
import { optimizationService } from '../services/optimization.service';
import { phoneValidationService } from '../services/phone-validation.service';
import { agentPaymentsService } from '../services/agent-payments.service';
import { agentAccountingService } from '../services/agent-accounting.service';
import { agentInventoryService } from '../services/agent-inventory.service';
import { agentEmailService } from '../services/agent-email.service';
import { crmSyncService } from '../services/crm-sync.service';
import { outboundWebhookService } from '../services/webhooks/outbound-webhook.service';
import { receptionistLearningService } from '../services/voice/receptionist-learning.service';
import { callPostmortemService } from '../services/voice/call-postmortem.service';
import { callPatternsService } from '../services/voice/call-patterns.service';
import { followUpSequencesService } from '../services/follow-up-sequences.service';
import { prospectScoringService } from '../services/prospect-scoring.service';
import { stripeService } from '../services/stripe.service';
import { trackAction } from '../utils/bot-activity';

class BotLoop {
  private remindersJob: cron.ScheduledTask | null = null;
  private analyticsJob: cron.ScheduledTask | null = null;
  private dailyResetJob: cron.ScheduledTask | null = null;
  private trialCheckJob: cron.ScheduledTask | null = null;
  private onboardingRetryJob: cron.ScheduledTask | null = null;
  private bookingRemindersJob: cron.ScheduledTask | null = null;
  private clientAnalyticsJob: cron.ScheduledTask | null = null;
  private optimizationJob: cron.ScheduledTask | null = null;
  private phoneValidationJob: cron.ScheduledTask | null = null;
  private staleCallCleanupJob: cron.ScheduledTask | null = null;
  private keepAliveJob: cron.ScheduledTask | null = null;
  // Agent AI module jobs
  private agentPaymentsJob: cron.ScheduledTask | null = null;
  private agentAccountingJob: cron.ScheduledTask | null = null;
  private agentInventoryAlertJob: cron.ScheduledTask | null = null;
  private agentInventoryForecastJob: cron.ScheduledTask | null = null;
  private agentEmailSyncJob: cron.ScheduledTask | null = null;
  private agentEmailFollowUpJob: cron.ScheduledTask | null = null;
  private agentEmailDigestJob: cron.ScheduledTask | null = null;
  private agentNoShowJob: cron.ScheduledTask | null = null;
  // ─── Prospecting Engine cron jobs ─────────────────────
  private receptionistLearningJob: cron.ScheduledTask | null = null;
  private callPostmortemJob: cron.ScheduledTask | null = null;
  private callPatternsJob: cron.ScheduledTask | null = null;
  private followUpJob: cron.ScheduledTask | null = null;
  private rescoreJob: cron.ScheduledTask | null = null;
  // ─── Additional operational cron jobs ─────────────────
  private crmSyncJob: cron.ScheduledTask | null = null;
  private webhookDeliveryJob: cron.ScheduledTask | null = null;
  private forwardingVerificationJob: cron.ScheduledTask | null = null;
  private overageJob: cron.ScheduledTask | null = null;
  private quotaAlertJob: cron.ScheduledTask | null = null;
  private backupJob: cron.ScheduledTask | null = null;
  private dataRetentionJob: cron.ScheduledTask | null = null;
  private calendarReconcileJob: cron.ScheduledTask | null = null;

  async initialize() {
    // Ensure bot_status record exists
    const existing = await prisma.botStatus.findFirst();
    if (!existing) {
      await prisma.botStatus.create({
        data: {
          isActive: false,
          callsToday: 0,
          callsQuotaDaily: env.CALLS_PER_DAY,
        },
      });
      logger.info('Bot status record created (inactive by default)');
    }

    // ── Cleanup orphaned "queued" calls ─────────────────────
    // Call rows can be left in "queued" status if the request to VAPI
    // failed after the DB row was created but before it transitioned to
    // "in-progress". They stay forever otherwise.
    try {
      const { count: removed } = await prisma.call.deleteMany({
        where: { status: 'queued' },
      });
      if (removed > 0) {
        logger.info(`[cleanup] Removed ${removed} orphaned "queued" call(s)`);
      }
    } catch (e) {
      logger.warn('[cleanup] Could not purge queued calls:', e);
    }
  }

  async start() {
    await this.initialize();

    const botStatus = await prisma.botStatus.findFirst();
    if (!botStatus) return;

    await prisma.botStatus.update({
      where: { id: botStatus.id },
      data: { isActive: true },
    });

    logger.info('Qwillio: taches planifiees demarrees (aucun appel sortant vers des prospects).');



    // ═══════════════════════════════════════════════════════════
    // CRON 3: FOLLOW-UPS - Every hour
    // ═══════════════════════════════════════════════════════════
    this.remindersJob = cron.schedule('0 * * * *', () => jobGuard.run('reminders', async () => {
      logger.info('📧 [CRON] Processing reminders...');
      trackAction('Traitement rappels & follow-ups');
      try {
        const count = await reminderService.processReminders();
        if (count > 0) {
          trackAction(`${count} rappel(s) traité(s)`);
          logger.info(`[CRON] ${count} reminders processed`);
        }
      } catch (error) {
        logger.error('[CRON] Reminders processing failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // CRON 4: ANALYTICS - Every day at 23h55
    // ═══════════════════════════════════════════════════════════
    this.analyticsJob = cron.schedule('55 23 * * *', () => jobGuard.run('analytics', async () => {
      logger.info('📊 [CRON] Aggregating daily analytics...');
      trackAction('Agrégation analytics quotidienne');
      try {
        await analyticsService.aggregateDaily();
      } catch (error) {
        logger.error('[CRON] Analytics aggregation failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // CRON 5: DAILY RESET - Every day at 00:01
    // ═══════════════════════════════════════════════════════════
    this.dailyResetJob = cron.schedule('1 0 * * *', () => jobGuard.run('daily-reset', async () => {
      logger.info('🔄 [CRON] Daily reset...');
      trackAction('Reset quota appels journalier');
      try {
        const botStatusRecord = await prisma.botStatus.findFirst();
        if (botStatusRecord) {
          await prisma.botStatus.update({
            where: { id: botStatusRecord.id },
            data: { callsToday: 0 },
          });
        }
        logger.info('[CRON] Daily call counter reset to 0');
      } catch (error) {
        logger.error('[CRON] Daily reset failed:', error);
      }

      // Purge bot_log entries older than 7 days so the table stays small
      try {
        const { purgeOldLogs } = await import('../config/db-log-store');
        const removed = await purgeOldLogs(7);
        if (removed > 0) logger.info(`[CRON] bot_log purge — removed ${removed} entries older than 7 days`);
      } catch (err) {
        logger.warn('[CRON] bot_log purge failed (non-fatal):', err);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // CRON 6: TRIAL EXPIRY CHECK - Every day at 8h
    // ═══════════════════════════════════════════════════════════
    this.trialCheckJob = cron.schedule('0 8 * * *', () => jobGuard.run('trial-check', async () => {
      logger.info('⏰ [CRON] Checking trial expirations...');
      trackAction('Vérification expiration essais gratuits');
      try {
        // Find trials that expired but weren't caught by reminders
        const expiredTrials = await prisma.client.findMany({
          where: {
            isTrial: true,
            subscriptionStatus: 'trialing',
            trialEndDate: { lte: new Date() },
          },
        });

        for (const client of expiredTrials) {
          /* Une RESERVATION, pas une relecture. La liste a été bâtie plus haut,
             et entre les deux un paiement a pu arriver: supprimer l'assistant
             Vapi d'un client qui vient de payer est irréversible pour lui (ses
             appels tombent) et coûteux pour nous (il résilie). Une simple
             lecture laisserait la fenêtre ouverte entre le contrôle et la
             coupure; l'écriture conditionnelle la ferme, parce que c'est la
             base qui arbitre. Zéro ligne touchée signifie « quelqu'un est passé
             avant », et on n'y touche pas. */
          const claimed = await prisma.client.updateMany({
            where: { id: client.id, isTrial: true, subscriptionStatus: 'trialing' },
            data: { subscriptionStatus: 'trial_expired', cancellationDate: new Date() },
          });
          if (claimed.count === 0) {
            logger.info(`Trial expiry skipped: ${client.businessName} n'est plus en essai`);
            continue;
          }

          logger.info(`Trial expired (cron catch): ${client.businessName}`);

          /* L'essai SANS carte garde sa ligne: le commerce y a souvent déjà
             renvoyé ses appels, et la rendre au stock ferait sonner les
             appelants chez le prochain client. Le décroché lit la suspension
             (`serviceSuspended` du contexte voice-core) et dit un message
             poli; la conversion par la facturation rallume tout sans nouveau
             numéro. */
          if (isNoCardTrial(client)) {
            await discordService.notify(
              `⏰ ESSAI SANS CARTE terminé\n\nClient: ${client.businessName}\nLigne conservée, appels en message de suspension`,
            );
            continue;
          }

          // Deactivate VAPI assistant + release phone number
          try {
            await onboardingService.deactivateClient(client.id);
          } catch (err) {
            logger.warn(`Could not deactivate VAPI for ${client.businessName}:`, err);
          }

          await discordService.notify(
            `⏰ TRIAL EXPIRED (auto-check)\n\nClient: ${client.businessName}\nVAPI Assistant deleted\nShared number preserved`
          );
        }

        if (expiredTrials.length > 0) {
          logger.info(`[CRON] ${expiredTrials.length} expired trials deactivated`);
        }
      } catch (error) {
        logger.error('[CRON] Trial check failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // CRON 7: ONBOARDING RETRY - Every 5 minutes
    // Retries failed onboardings (VAPI assistant creation)
    // ═══════════════════════════════════════════════════════════
    this.onboardingRetryJob = cron.schedule('*/5 * * * *', () => jobGuard.run('onboarding-retry', async () => {
      try {
        const retried = await onboardingService.retryFailedOnboardings();
        if (retried > 0) {
          logger.info(`[CRON] Retried ${retried} failed onboarding(s)`);
        }
      } catch (error) {
        logger.error('[CRON] Onboarding retry failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // CRON 8: BOOKING REMINDERS - Every hour
    // Sends email reminders to customers 24h before appointments
    // PRO & ENTERPRISE feature
    // ═══════════════════════════════════════════════════════════
    this.bookingRemindersJob = cron.schedule('30 * * * *', () => jobGuard.run('booking-reminders', async () => {
      try {
        const sent = await bookingReminderService.processBookingReminders();
        if (sent > 0) {
          logger.info(`[CRON] ${sent} booking reminder(s) sent`);
        }
        // Plus de constat d'absence automatique (13/12/2026): le commerce
        // clique « Absent », et la relance part à ce moment-là
        // (`bookingReminderService.markNoShow`).
        // Le récapitulatif du soir AVANT les avis: « quelqu'un n'est pas venu ? »
        // entre 19 h et 23 h du commerce, et les demandes d'avis des rendez-vous
        // non signalés attendent le lendemain 10 h.
        const { processAttendanceRecaps } = await import('../services/sms-automation/attendance-recap.service');
        const recaps = await processAttendanceRecaps();
        if (recaps > 0) {
          logger.info(`[CRON] ${recaps} attendance recap(s) sent`);
        }
        const { processReviewRequests } = await import('../services/sms-automation/review-request.service');
        const reviews = await processReviewRequests();
        if (reviews > 0) {
          logger.info(`[CRON] ${reviews} review request(s) sent`);
        }
        // Les SMS que le commerce allume lui-même (éteints par défaut) :
        // rappel de retour et relance d'un appel sans rendez-vous. Chacun
        // isolé : l'échec de l'un n'empêche pas l'autre.
        // Un acompte payé dont le client a fermé la page avant le retour.
        const { depositService } = await import('../services/deposit.service');
        await depositService.sweep().catch((e) => { logger.error('[CRON] Deposits failed:', e); return 0; });
        const { processRecalls } = await import('../services/sms-automation/recall.service');
        const recalls = await processRecalls().catch((e) => { logger.error('[CRON] Recalls failed:', e); return 0; });
        if (recalls > 0) logger.info(`[CRON] ${recalls} recall SMS sent`);
        const { processCallFollowUps } = await import('../services/sms-automation/follow-up.service');
        const followUps = await processCallFollowUps().catch((e) => { logger.error('[CRON] Call follow-ups failed:', e); return 0; });
        if (followUps > 0) logger.info(`[CRON] ${followUps} call follow-up SMS sent`);
      } catch (error) {
        logger.error('[CRON] Booking reminders failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // CRON 9: CLIENT ANALYTICS AGGREGATION - Every day at 23h50
    // Aggregates daily call stats per client
    // ═══════════════════════════════════════════════════════════
    this.clientAnalyticsJob = cron.schedule('50 23 * * *', () => jobGuard.run('client-analytics', async () => {
      logger.info('📊 [CRON] Aggregating client analytics...');
      try {
        const count = await clientDashboardService.aggregateClientAnalytics();
        if (count > 0) {
          logger.info(`[CRON] Client analytics aggregated for ${count} client(s)`);
        }
      } catch (error) {
        logger.error('[CRON] Client analytics aggregation failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // CRON 10: AI OPTIMIZATION - Every Sunday at midnight
    // Auto-tunes Enterprise client assistants based on call data
    // Enterprise-only filter applied inside optimizationService.runWeeklyOptimization()
    // ═══════════════════════════════════════════════════════════
    this.optimizationJob = cron.schedule('0 0 * * 0', () => jobGuard.run('optimization', async () => {
      logger.info('🔧 [CRON] Running weekly AI optimization (enterprise-only)...');
      trackAction('Optimisation IA assistants vocaux');
      try {
        const count = await optimizationService.runWeeklyOptimization();
        trackAction(`${count} assistant(s) optimisé(s)`);
        logger.info(`[CRON] ${count} assistant(s) optimized`);
      } catch (error) {
        logger.error('[CRON] AI optimization failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // CRON 11: PHONE VALIDATION - Every 10 minutes
    // Validates unvalidated prospect phone numbers via Twilio Lookup
    // ═══════════════════════════════════════════════════════════
    this.phoneValidationJob = cron.schedule('*/10 * * * *', () => jobGuard.run('phone-validation', async () => {
      if (!env.PROSPECTION_ENABLED) return; // outbound prospection paused
      try {
        const validated = await phoneValidationService.validateBatch(10);
        if (validated > 0) {
          trackAction(`Validation Twilio — ${validated} numéro(s) vérifié(s)`);
          logger.info(`[CRON] ${validated} phone number(s) validated`);
        }
      } catch (error) {
        logger.error('[CRON] Phone validation failed:', error);
      }
    }), { timezone: env.TZ });


    // ═══════════════════════════════════════════════════════════
    // CRON 13.5: STALE CALL CLEANUP - Every 15 minutes
    // Marks calls stuck in 'in-progress' for >15min as 'failed'
    // ═══════════════════════════════════════════════════════════
    this.staleCallCleanupJob = cron.schedule('*/15 * * * *', () => jobGuard.run('stale-call-cleanup', async () => {
      try {
        const fifteenMinAgo = new Date(Date.now() - 15 * 60 * 1000);
        const staleCalls = await prisma.call.updateMany({
          where: {
            status: 'in-progress',
            startedAt: { lt: fifteenMinAgo },
          },
          data: {
            status: 'failed',
            endedAt: new Date(),
            summary: 'Auto-closed: call stuck in-progress for >15 minutes',
          },
        });
        if (staleCalls.count > 0) {
          trackAction(`Nettoyage ${staleCalls.count} appel(s) bloqué(s)`);
          logger.warn(`[CRON] Cleaned up ${staleCalls.count} stale in-progress call(s)`);
          await discordService.notify(`🧹 Cleaned ${staleCalls.count} stale call(s) stuck in-progress`);
        }
      } catch (error) {
        logger.error('[CRON] Stale call cleanup failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // CRON 14: KEEP-ALIVE PING - Every 10 minutes
    // Prevents Render free tier from sleeping (cold start ~50s)
    // ═══════════════════════════════════════════════════════════
    // ═══════════════════════════════════════════════════════════
    // AGENT AI: Payments — process overdue invoices every hour
    // ═══════════════════════════════════════════════════════════
    this.agentPaymentsJob = cron.schedule('15 * * * *', () => jobGuard.run('agent-payments', async () => {
      try {
        await agentPaymentsService.processOverdueInvoices();
      } catch (error) {
        logger.error('[CRON] Agent payments processing failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // AGENT AI: Accounting — monthly reports on the 1st at 2 AM
    // ═══════════════════════════════════════════════════════════
    this.agentAccountingJob = cron.schedule('0 2 1 * *', () => jobGuard.run('agent-accounting', async () => {
      try {
        await agentAccountingService.processAllMonthlyReports();
      } catch (error) {
        logger.error('[CRON] Agent accounting reports failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // AGENT AI: Inventory — low stock alerts every 6 hours
    // ═══════════════════════════════════════════════════════════
    this.agentInventoryAlertJob = cron.schedule('0 */6 * * *', () => jobGuard.run('agent-inventory-alert', async () => {
      try {
        await agentInventoryService.processAutoReorders();
      } catch (error) {
        logger.error('[CRON] Agent inventory reorder failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // AGENT AI: Inventory — demand forecasting daily at 3 AM
    // ═══════════════════════════════════════════════════════════
    this.agentInventoryForecastJob = cron.schedule('0 3 * * *', () => jobGuard.run('agent-inventory-forecast', async () => {
      try {
        await agentInventoryService.processAllForecasts();
      } catch (error) {
        logger.error('[CRON] Agent inventory forecast failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // AGENT AI: Email — sync Gmail every 10 minutes
    // ═══════════════════════════════════════════════════════════
    this.agentEmailSyncJob = cron.schedule('*/10 * * * *', () => jobGuard.run('agent-email-sync', async () => {
      try {
        await agentEmailService.syncAllClients();
      } catch (error) {
        logger.error('[CRON] Agent email sync failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // AGENT AI: Email — process follow-ups every hour
    // ═══════════════════════════════════════════════════════════
    this.agentEmailFollowUpJob = cron.schedule('30 * * * *', () => jobGuard.run('agent-email-follow-up', async () => {
      try {
        await agentEmailService.processFollowUps();
      } catch (error) {
        logger.error('[CRON] Agent email follow-ups failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // AGENT AI: Email — daily digest at 8 AM
    // ═══════════════════════════════════════════════════════════
    this.agentEmailDigestJob = cron.schedule('0 8 * * *', () => jobGuard.run('agent-email-digest', async () => {
      logger.info('[CRON] Email AI daily digest...');
      try {
        const configs = await prisma.agentEmailConfig.findMany({
          where: { active: true },
          include: { client: true },
        });
        for (const config of configs) {
          try {
            const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
            const emails = await prisma.agentEmail.findMany({
              where: { clientId: config.clientId, receivedAt: { gte: yesterday } },
              orderBy: { receivedAt: 'desc' },
            });
            if (emails.length === 0) continue;

            const urgent = emails.filter(e => e.classification === 'urgent').length;
            const appointment = emails.filter(e => e.classification === 'appointment').length;
            const payment = emails.filter(e => e.classification === 'payment').length;
            const autoReplied = emails.filter(e => e.autoReplied).length;
            const needsReview = emails.filter(e => !e.autoReplied && e.classification !== 'spam').length;

            // Send digest via email service
            const { emailService } = await import('../services/email.service');
            await emailService.sendDigestEmail({
              to: config.client.contactEmail,
              contactName: config.client.contactName,
              businessName: config.client.businessName,
              totalEmails: emails.length,
              urgent,
              appointment,
              payment,
              autoReplied,
              needsReview,
            });
            logger.info(`Email digest sent to ${config.client.contactEmail}`);
          } catch (err) {
            logger.warn(`Email digest failed for client ${config.clientId}:`, err);
          }
        }
      } catch (error) {
        logger.error('[CRON] Email digest error:', error);
      }
    }), { timezone: env.TZ || 'America/New_York' });

    // ═══════════════════════════════════════════════════════════
    // AGENT AI: Payments — no-show fee processing every hour
    // ═══════════════════════════════════════════════════════════
    this.agentNoShowJob = cron.schedule('45 * * * *', () => jobGuard.run('agent-no-show', async () => {
      try {
        const count = await agentPaymentsService.processNoShows();
        if (count > 0) {
          logger.info(`[CRON] Processed ${count} no-show(s)`);
        }
      } catch (error) {
        logger.error('[CRON] Agent no-show processing failed:', error);
      }
    }), { timezone: env.TZ || 'America/New_York' });









    // ═══════════════════════════════════════════════════════════
    // RECEPTIONIST LEARNING — Sunday 2am UTC
    //
    // Reads the real-time signals the inbound pipeline records (per-stage
    // latency, hard barge-ins, deflection rate, caller mood, tool failures)
    // and reports what they imply. Separate from script-learning above, which
    // owns the OUTBOUND prospecting scripts — this adds a source, it does not
    // replace one.
    // ═══════════════════════════════════════════════════════════
    this.receptionistLearningJob = cron.schedule('0 2 * * 0', () => jobGuard.run('receptionist-learning', async () => {
      logger.info('🎧 [CRON] Analysing receptionist real-time signals...');
      try {
        const reports = await receptionistLearningService.runWeekly();
        const warned = reports.filter(r => r.findings.some(f => f.severity === 'warn'));
        if (warned.length) {
          /* Le FAIT, pas le code (LAT-9). L'alerte nommait `slow_turns` à côté
             d'un identifiant de client, donc elle disait qu'il fallait aller
             chercher — sans dire quoi, ni où, ni si ça valait le déplacement.
             Une alerte qu'on doit instruire avant de savoir si elle compte est
             une alerte qu'on finit par ne plus ouvrir, ce qui est le mode
             d'échec de tous les avertissements de ce dépôt.
             Le détail porte déjà le chiffre et l'étage fautif, et l'action dit
             quoi faire: les trois voyagent ensemble ou pas du tout. */
          const names = await prisma.client.findMany({
            where: { id: { in: warned.slice(0, 10).map(r => r.clientId) } },
            select: { id: true, businessName: true },
          });
          const nameOf = new Map(names.map(n => [n.id, n.businessName]));
          await discordService.notify(
            `🎧 RECEPTIONIST LEARNING\n\n${warned.length} client(s) with findings:\n` +
              warned
                .slice(0, 10)
                .map(r => {
                  const lines = r.findings
                    .filter(f => f.severity === 'warn')
                    .map(f => `   ${f.detail}${f.action ? `\n   → ${f.action}` : ''}`)
                    .join('\n');
                  return `• ${nameOf.get(r.clientId) ?? r.clientId} (${r.callsAnalysed} appels)\n${lines}`;
                })
                .join('\n\n')
          );
        }
      } catch (error) {
        logger.error('[CRON] Receptionist learning failed:', error);
      }
    }), { timezone: 'UTC' });

    // ═══════════════════════════════════════════════════════════
    // CALL POST-MORTEM — every 5 minutes
    //
    // Le maillon qui manquait : la boucle hebdomadaire ci-dessus ne conclut
    // rien sous huit appels, et rien du tout sur le chemin voice-core. Ici
    // chaque appel reçoit son verdict en quelques minutes, et un défaut
    // réparable devient une proposition relue au lieu d'attendre dimanche.
    // Voir `services/voice/call-postmortem.ts` pour la doctrine.
    // ═══════════════════════════════════════════════════════════
    this.callPostmortemJob = cron.schedule('*/5 * * * *', () => jobGuard.run('call-postmortem', async () => {
      try {
        await callPostmortemService.run();
      } catch (error) {
        logger.error('[CRON] Call post-mortem failed:', error);
      }
    }), { timezone: 'UTC' });

    // ═══════════════════════════════════════════════════════════
    // CALL PATTERNS — every 5 minutes, après le post-mortem
    //
    // Le post-mortem juge avec des règles ; ce balayage LIT les transcripts
    // des appels perfectibles et agrège ce qu'ils enseignent dans
    // `learning_pattern`. Un pattern vu trois fois devient un signal
    // Discord, et le synthétiseur local en fait une règle prompts.py en PR
    // brouillon. C'est le maillon « le core apprend de chaque appel ».
    // ═══════════════════════════════════════════════════════════
    this.callPatternsJob = cron.schedule('*/5 * * * *', () => jobGuard.run('call-patterns', async () => {
      try {
        await callPatternsService.run();
      } catch (error) {
        logger.error('[CRON] Call patterns failed:', error);
      }
    }), { timezone: 'UTC' });

    // ═══════════════════════════════════════════════════════════
    // Anomaly Detection — every hour at :30
    // ═══════════════════════════════════════════════════════════
    cron.schedule('30 * * * *', () => jobGuard.run('anomaly-detection', async () => {
      try {
        const { anomalyDetectionService } = await import('../services/anomaly-detection.service');
        await anomalyDetectionService.runAnomalyCheck();
      } catch (error) {
        logger.error('[CRON] Anomaly detection failed:', error);
      }
    }), { timezone: 'UTC' });


    // ═══════════════════════════════════════════════════════════
    // PROSPECTING ENGINE — CRON P6: Follow-up sequences — every 30 min
    // ═══════════════════════════════════════════════════════════
    this.followUpJob = cron.schedule('*/30 * * * *', () => jobGuard.run('follow-up-sequences', async () => {
      try {
        const sent = await followUpSequencesService.processDue();
        if (sent > 0) {
          trackAction(`${sent} follow-up(s) envoyé(s)`);
          logger.info(`[CRON] Follow-up sequences: ${sent} sent`);
        }
      } catch (error) {
        logger.error('[CRON] Follow-up sequences failed:', error);
      }
    }), { timezone: env.TZ });

    // ═══════════════════════════════════════════════════════════
    // PROSPECTING ENGINE — CRON P7: Re-score prospects — daily 3am UTC
    // ═══════════════════════════════════════════════════════════
    this.rescoreJob = cron.schedule('0 3 * * *', () => jobGuard.run('rescore', async () => {
      try {
        const updated = await prospectScoringService.rescoreUnscored(1000);
        if (updated > 0) {
          trackAction(`Re-scoring ${updated} prospects`);
          logger.info(`[CRON] Re-scored ${updated} prospects`);
        }
      } catch (error) {
        logger.error('[CRON] Prospect re-scoring failed:', error);
      }
    }), { timezone: 'UTC' });

    // ═══════════════════════════════════════════════════════════
    // CRM SYNC — Every 15 minutes
    // Syncs active CRM integrations (placeholder per-provider logic)
    // ═══════════════════════════════════════════════════════════
    // ═══════════════════════════════════════════════════════════
    // WEBHOOKS SORTANTS, chaque minute
    // Les essais échus (1 min, 10 min, 1 h, 6 h, 16 h après un échec). Le
    // premier essai part à l'émission; ce battement ne porte que les reprises.
    // ═══════════════════════════════════════════════════════════
    this.webhookDeliveryJob = cron.schedule('* * * * *', () => jobGuard.run('webhook-delivery', async () => {
      try {
        const n = await outboundWebhookService.processDue();
        if (n > 0) logger.debug(`[CRON] webhooks: ${n} essai(s)`);
      } catch (error) {
        logger.error('[CRON] webhooks error:', error);
      }
    }), { timezone: 'UTC' });

    this.crmSyncJob = cron.schedule('*/15 * * * *', () => jobGuard.run('crm-sync', async () => {
      logger.debug('[CRON] CRM sync running...');
      try {
        const integrations = await prisma.crmIntegration.findMany({
          where: { syncStatus: { not: 'disabled' } },
        });
        if (integrations.length === 0) return;

        let synced = 0;
        for (const integration of integrations) {
          try {
            await crmSyncService.syncIntegration(integration);
            await prisma.crmIntegration.update({
              where: { id: integration.id },
              data: { lastSync: new Date(), syncStatus: 'synced' },
            });
            synced++;
          } catch (err) {
            logger.warn(`[CrmSync] Failed for ${integration.provider} (client ${integration.clientId}): ${(err as Error).message}`);
            await prisma.crmIntegration.update({
              where: { id: integration.id },
              data: { syncStatus: 'error' },
            });
          }
        }
        if (synced > 0) logger.info(`[CRON] CRM sync: ${synced}/${integrations.length} integrations synced`);
      } catch (error) {
        logger.error('[CRON] CRM sync error:', error);
      }
    }), { timezone: env.TZ || 'America/New_York' });

    // ═══════════════════════════════════════════════════════════
    // RENVOI NON PROUVÉ — tous les jours à 9 h
    //
    // Ce cron ÉCRIVAIT `forwardingVerifiedAt` sur tous les clients actifs,
    // après avoir seulement journalisé un numéro: il n'a jamais passé le
    // moindre appel, et la case « renvoi vérifié » de la liste d'installation
    // était donc verte par construction, pour tout le monde (REL-10). Une
    // colonne fausse est pire qu'une colonne vide: elle ferme la question.
    //
    // La preuve se relève maintenant là où elle existe — un appel entrant qui
    // porte un en-tête de diversion nommant la ligne du client
    // (`forwarding-proof.service.ts`). Il ne reste ici qu'à NOMMER les clients
    // qui n'en ont produit aucune, ce qui est le seul travail que ce cron peut
    // honnêtement faire.
    // ═══════════════════════════════════════════════════════════
    this.forwardingVerificationJob = cron.schedule('0 9 * * *', () => jobGuard.run('forwarding-verification', async () => {
      try {
        const stale = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const clients = await prisma.client.findMany({
          where: {
            subscriptionStatus: 'active',
            OR: [{ forwardingVerifiedAt: null }, { forwardingVerifiedAt: { lt: stale } }],
          },
          select: { id: true, businessName: true, forwardingStatus: true, forwardingVerifiedAt: true },
        });
        for (const client of clients) {
          const declared = client.forwardingStatus === 'verified' ? 'déclaré par le client' : 'non déclaré';
          logger.warn(`[CRON] renvoi non prouvé — ${client.businessName} (${declared}, aucun appel renvoyé depuis 7 jours)`);
        }
        if (clients.length) logger.info(`[CRON] ${clients.length} client(s) sans preuve de renvoi`);
      } catch (error) {
        logger.error('[CRON] Forwarding verification error:', error);
      }
      /* Ce qui se VOIT, et que le constat ci-dessus ne fait que supposer : une
         ligne qui recevait et ne reçoit plus, ou qui n'a jamais reçu. Discord,
         au palier de 4, 7 et 14 jours, pas chaque matin. */
      try {
        const { alertAtRiskClients } = await import('../services/client-health.service');
        await alertAtRiskClients();
      } catch (error) {
        logger.error('[CRON] At-risk clients alert error:', error);
      }
    }), { timezone: env.TZ || 'America/New_York' });

    // ═══════════════════════════════════════════════════════════
    // OVERAGE BILLING — Monthly, 1st of month at 6 AM
    // Reports overage call usage to Stripe for active clients
    // ═══════════════════════════════════════════════════════════
    this.overageJob = cron.schedule('0 6 1 * *', () => jobGuard.run('overage', async () => {
      logger.info('[CRON] Monthly overage calculation...');
      try {
        const activeClients = await prisma.client.findMany({ where: { subscriptionStatus: 'active' } });
        for (const client of activeClients) {
          await stripeService.reportOverageUsage(client.id);
        }
      } catch (error) {
        logger.error('[CRON] Overage calculation error:', error);
      }
    }), { timezone: env.TZ || 'America/New_York' });



    // ═══════════════════════════════════════════════════════════
    // ROI DIGEST — Every Monday 9 AM UTC
    // ═══════════════════════════════════════════════════════════
    cron.schedule('0 9 * * 1', () => jobGuard.run('roi-digest', async () => {
      logger.info('[Cron] Weekly summary → running');
      const { weeklySummaryService } = await import('../services/weekly-summary.service');
      await weeklySummaryService.sendAll().catch(e => logger.error('[Cron] Weekly summary failed', e));
    }), { timezone: 'UTC' });

    // The old "monthly report" cron re-sent the same weekly digest on the 1st
    // and was removed. The monthly report below says what the week cannot:
    // calls answered outside opening hours, what the SMS automations caught,
    // and the trend against the previous month (`monthly-report.service.ts`).
    cron.schedule('0 8 1 * *', () => jobGuard.run('monthly-report', async () => {
      const { monthlyReportService } = await import('../services/monthly-report.service');
      await monthlyReportService.sendAll().catch(e => logger.error('[Cron] Monthly report failed', e));
    }), { timezone: 'UTC' });

    // ═══════════════════════════════════════════════════════════
    // QUOTA ALERTS — Hourly, notifies clients at 80% / 95% / 100%
    // of their monthly call quota. State is per-client, so the same
    // threshold never fires twice in the same month.
    // ═══════════════════════════════════════════════════════════
    this.quotaAlertJob = cron.schedule('0 * * * *', () => jobGuard.run('quota-alert', async () => {
      logger.info('[CRON] Quota alerts → running');
      const { quotaAlertService } = await import('../services/quota-alert.service');
      await quotaAlertService.runOnce()
        .catch(e => logger.error('[CRON] Quota alerts failed', e));
    }), { timezone: 'UTC' });

    // ═══════════════════════════════════════════════════════════
    // CALL BACKUP — Nightly at 03:30 UTC, snapshots the last 48h
    // of call + prospect activity to gzipped JSONL. Optional
    // upload via BACKUP_UPLOAD_URL_TEMPLATE env var.
    // ═══════════════════════════════════════════════════════════
    this.backupJob = cron.schedule('30 3 * * *', () => jobGuard.run('backup', async () => {
      logger.info('[CRON] Call backup → running');
      const { runCallBackup } = await import('./backup-calls');
      await runCallBackup()
        .catch(e => logger.error('[CRON] Call backup failed', e));
    }), { timezone: 'UTC' });

    // ═══════════════════════════════════════════════════════════
    // DATA RETENTION — Daily at 04:15 UTC. Applique la durée de
    // conservation promise (90 j par défaut, configurable par client):
    // purge transcripts / enregistrements (suppression Vapi incluse) /
    // mémoire d'appelant au-delà de la rétention.
    // ═══════════════════════════════════════════════════════════
    this.dataRetentionJob = cron.schedule('15 4 * * *', () => jobGuard.run('data-retention', async () => {
      logger.info('[CRON] Data retention purge → running');
      const { dataRetentionService } = await import('../services/data-retention.service');
      await dataRetentionService.purgeExpiredCallData()
        .catch(e => logger.error('[CRON] Data retention purge failed', e));
    }), { timezone: 'UTC' });

    // ═══════════════════════════════════════════════════════════
    // RÉCONCILIATION CALENDRIER — toutes les heures, à la 25e minute.
    // L'écriture Google se fait hors du chemin de l'appel; quand elle
    // échoue, le rendez-vous existe en base mais pas dans l'agenda du
    // client. Ce job reprend les rendez-vous À VENIR restés en attente.
    // ═══════════════════════════════════════════════════════════
    this.calendarReconcileJob = cron.schedule('25 * * * *', () => jobGuard.run('calendar-reconcile', async () => {
      const { bookingCalendarReconcileService } = await import('../services/booking-calendar-reconcile.service');
      await bookingCalendarReconcileService.reconcilePendingSyncs()
        .catch(e => logger.error('[CRON] Calendar reconcile failed', e));
    }), { timezone: 'UTC' });

    // ═══════════════════════════════════════════════════════════
    // PROSPECTION — lecture des sites (par petits lots), rappels de
    // rendez-vous la veille, classement chaque nuit.
    // ═══════════════════════════════════════════════════════════
    cron.schedule('4-59/10 * * * *', () => jobGuard.run('prospect-enrich', async () => {
      const { enrichPending } = await import('../services/prospecting/enrich-queue.service');
      await enrichPending(15).catch(e => logger.error('[CRON] Prospect enrichment failed', e));
    }), { timezone: 'UTC' });

    cron.schedule('12 * * * *', () => jobGuard.run('demo-reminders', async () => {
      const { sendReminders } = await import('../services/prospecting/appointments.service');
      await sendReminders().catch(e => logger.error('[CRON] Demo reminders failed', e));
    }), { timezone: 'UTC' });

    cron.schedule('40 3 * * *', () => jobGuard.run('prospect-heat', async () => {
      const { refreshAllHeat } = await import('../services/prospecting/heat.service');
      const { purgeVisits } = await import('../services/prospecting/page.service');
      await refreshAllHeat().catch(e => logger.error('[CRON] Prospect ranking failed', e));
      await purgeVisits().catch(e => logger.error('[CRON] Prospect visits purge failed', e));
    }), { timezone: 'UTC' });

    this.keepAliveJob = cron.schedule('*/10 * * * *', () => jobGuard.run('keep-alive', async () => {
      try {
        const url = env.API_BASE_URL || `http://localhost:${env.PORT}`;
        await fetch(`${url}/api/health`);
      } catch (_) {
        // Ignore — the point is just to keep the process alive
      }
    }));

    await discordService.notifyAlerts('🤖 Qwillio started! All 33 cron jobs active (incl. 6 Agent AI + 7 Prospecting Engine + 3 Operational + 2 ROI Digest + Quota Alerts + Nightly Backup).');
    logger.info('🤖 All 33 cron jobs started. Bot is running in automatic loop.');
  }

  async stop() {
    this.remindersJob?.stop(); this.remindersJob = null;
    this.analyticsJob?.stop(); this.analyticsJob = null;
    this.dailyResetJob?.stop(); this.dailyResetJob = null;
    this.trialCheckJob?.stop(); this.trialCheckJob = null;
    this.onboardingRetryJob?.stop(); this.onboardingRetryJob = null;
    this.bookingRemindersJob?.stop(); this.bookingRemindersJob = null;
    this.clientAnalyticsJob?.stop(); this.clientAnalyticsJob = null;
    this.optimizationJob?.stop(); this.optimizationJob = null;
    this.phoneValidationJob?.stop(); this.phoneValidationJob = null;
    this.staleCallCleanupJob?.stop(); this.staleCallCleanupJob = null;
    this.keepAliveJob?.stop(); this.keepAliveJob = null;
    this.agentPaymentsJob?.stop(); this.agentPaymentsJob = null;
    this.agentAccountingJob?.stop(); this.agentAccountingJob = null;
    this.agentInventoryAlertJob?.stop(); this.agentInventoryAlertJob = null;
    this.agentInventoryForecastJob?.stop(); this.agentInventoryForecastJob = null;
    this.agentEmailSyncJob?.stop(); this.agentEmailSyncJob = null;
    this.agentEmailFollowUpJob?.stop(); this.agentEmailFollowUpJob = null;
    this.agentEmailDigestJob?.stop(); this.agentEmailDigestJob = null;
    this.agentNoShowJob?.stop(); this.agentNoShowJob = null;
    // Additional operational
    this.crmSyncJob?.stop(); this.crmSyncJob = null;
    this.webhookDeliveryJob?.stop(); this.webhookDeliveryJob = null;
    this.forwardingVerificationJob?.stop(); this.forwardingVerificationJob = null;
    this.overageJob?.stop(); this.overageJob = null;
    this.quotaAlertJob?.stop(); this.quotaAlertJob = null;
    this.backupJob?.stop(); this.backupJob = null;
    this.dataRetentionJob?.stop(); this.dataRetentionJob = null;
    this.calendarReconcileJob?.stop(); this.calendarReconcileJob = null;
    this.receptionistLearningJob?.stop(); this.receptionistLearningJob = null;
    this.callPostmortemJob?.stop(); this.callPostmortemJob = null;
    this.callPatternsJob?.stop(); this.callPatternsJob = null;
    this.followUpJob?.stop(); this.followUpJob = null;
    this.rescoreJob?.stop(); this.rescoreJob = null;

    const botStatus = await prisma.botStatus.findFirst();
    if (botStatus) {
      await prisma.botStatus.update({
        where: { id: botStatus.id },
        data: { isActive: false },
      });
    }

    await discordService.notifyAlerts('🛑 Qwillio stopped. All cron jobs halted.');
    logger.info('🛑 Qwillio stopped. All cron jobs halted.');
  }

  /** Etat des taches planifiees, pour la page Parametres de l'admin. */
  async getStatus() {
    const botStatus = await prisma.botStatus.findFirst();
    const isActive = botStatus?.isActive || false;
    const cronState = (job: cron.ScheduledTask | null) =>
      job ? 'active' : (isActive ? 'idle' : 'inactive');

    return {
      isRunning: isActive,
      isActive,
      crons: {
        reminders: cronState(this.remindersJob),
        analytics: cronState(this.analyticsJob),
        dailyReset: cronState(this.dailyResetJob),
        trialCheck: cronState(this.trialCheckJob),
        onboardingRetry: cronState(this.onboardingRetryJob),
        bookingReminders: cronState(this.bookingRemindersJob),
        clientAnalytics: cronState(this.clientAnalyticsJob),
        optimization: cronState(this.optimizationJob),
        phoneValidation: cronState(this.phoneValidationJob),
        agentPayments: cronState(this.agentPaymentsJob),
        agentAccounting: cronState(this.agentAccountingJob),
        agentInventoryAlerts: cronState(this.agentInventoryAlertJob),
        agentInventoryForecast: cronState(this.agentInventoryForecastJob),
        agentEmailSync: cronState(this.agentEmailSyncJob),
        agentEmailFollowUp: cronState(this.agentEmailFollowUpJob),
        agentEmailDigest: cronState(this.agentEmailDigestJob),
        agentNoShow: cronState(this.agentNoShowJob),
        receptionistLearning: cronState(this.receptionistLearningJob),
        callPostmortem: cronState(this.callPostmortemJob),
        callPatterns: cronState(this.callPatternsJob),
        followUpSequences: cronState(this.followUpJob),
        rescoreProspects: cronState(this.rescoreJob),
        crmSync: cronState(this.crmSyncJob),
        webhookDelivery: cronState(this.webhookDeliveryJob),
        forwardingVerification: cronState(this.forwardingVerificationJob),
        overageBilling: cronState(this.overageJob),
        quotaAlert: cronState(this.quotaAlertJob),
        callBackup: cronState(this.backupJob),
      },
    };
  }

  /** Lancement manuel d'une tache, depuis l'admin. Aucune n'appelle de prospect. */
  async triggerJob(name: string) {
    const jobMap: Record<string, () => Promise<any>> = {
      reminders: () => reminderService.processReminders(),
      analytics: () => analyticsService.aggregateDaily(),
      bookingReminders: () => bookingReminderService.processBookingReminders(),
      clientAnalytics: () => clientDashboardService.aggregateClientAnalytics(),
      optimization: () => optimizationService.runWeeklyOptimization(),
      phoneValidation: () => phoneValidationService.validateBatch(10),
      receptionistLearning: () => receptionistLearningService.runWeekly(),
      callPostmortem: () => callPostmortemService.run(),
      callPatterns: () => callPatternsService.run(),
      followUp: () => followUpSequencesService.processDue(),
      rescore: () => prospectScoringService.rescoreUnscored(1000),
    };

    const jobFn = jobMap[name];
    if (!jobFn) {
      throw new Error(`Unknown job: ${name}. Available: ${Object.keys(jobMap).join(', ')}`);
    }

    logger.info(`[MANUAL] Triggering job: ${name}`);
    await jobFn();
    logger.info(`[MANUAL] Job ${name} completed`);
  }
}

export const botLoop = new BotLoop();
