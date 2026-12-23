import crypto from 'crypto';
import { signupAgentLanguage, emailLocale } from '../utils/client-locale';
import { prisma } from '../config/database';
import { stripe } from '../config/stripe';
import { logger } from '../config/logger';
import { affiliateService } from './affiliate.service';
import { env } from '../config/env';
import { getPlan, annualPriceEur, type BillingPeriod, type Plan, type PlanId } from '../config/plans';
import { discordService } from './discord.service';
import { emailService } from './email.service';
import { onboardingService } from './onboarding.service';
import { releaseClientNumbers } from './voice/phone-stock.service';
import { SETUP_SERVICE_LOOKUP_KEY, SETUP_SERVICE_PRICE_EUR, setupServiceOffered } from '../config/setup-service';
import { isNoCardTrial } from './trial-no-card.service';
import { checkoutTaxParams, subscriptionTaxParams, vatNumberFromSession } from './stripe-tax';

/** Les centimes d'installation portés par une facture (lignes du prix unique). */
export function setupServiceCents(invoice: any): number {
  const lines: any[] = invoice?.lines?.data ?? [];
  return lines
    .filter((l) => l?.price?.lookup_key === SETUP_SERVICE_LOOKUP_KEY || l?.price?.metadata?.kind === 'setup_service')
    .reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
}

const STRIPE_MIN_TRIAL_END_MS = 48 * 3_600_000;

/**
 * La fin d'essai à reporter sur l'abonnement d'un essai SANS carte qui se
 * convertit, ou `null` (essai avec carte, essai fini, ou moins de 48 h).
 */
export function noCardTrialEndToKeep(
  client: { isTrial?: boolean | null; stripeSubscriptionId?: string | null; vapiConfig?: unknown; trialEndDate?: Date | string | null },
  now: Date = new Date(),
): Date | null {
  if (!isNoCardTrial(client) || !client.trialEndDate) return null;
  const end = new Date(client.trialEndDate);
  return end.getTime() - now.getTime() >= STRIPE_MIN_TRIAL_END_MS ? end : null;
}

export class StripeService {
  async handleCheckoutCompleted(session: any) {
    logger.info(`Payment received! Session: ${session.id}`);

    // ── Self-onboarding flow: card registered → create Client + start trial ──
    if (session.metadata?.source === 'self-onboarding') {
      await this.handleSelfOnboardingCheckout(session);
      return;
    }

    // ── Plan upgrade via Checkout (trial clients upgrading to a different plan) ──
    if (session.metadata?.source === 'plan-upgrade') {
      await this.handlePlanUpgradeCheckout(session);
      return;
    }

    /* Rejeu: on ne garde que si la session PORTE une intention de paiement.
       En SQL, `WHERE colonne = NULL` ne matche rien, mais Prisma traduit
       `{ stripePaymentIntentId: null }` en `IS NULL` — et une session en mode
       abonnement n'a pas d'intention de paiement, elle a une facture. La
       requête retrouvait donc la première ligne de paiement venue (toutes sont
       écrites sans intention, seulement avec un identifiant de facture) et
       déclarait « déjà traitée » une session qui ne l'était pas. Dès la
       première mensualité encaissée de la flotte, ce chemin refusait toutes les
       conversions d'essai, en silence, avec un journal qui disait le contraire.
       La protection contre le rejeu de ce chemin-là ne venait de toute façon
       pas d'ici: il n'écrit aucune ligne de paiement. C'est `isTrial` qui la
       porte, ci-dessous — la conversion le passe à faux, donc un rejeu ne
       rentre plus. */
    if (typeof session.payment_intent === 'string' && session.payment_intent) {
      const existingPayment = await prisma.payment.findFirst({
        where: { stripePaymentIntentId: session.payment_intent },
      });
      if (existingPayment) {
        logger.info(`Session ${session.id} already processed (payment ${existingPayment.id}), skipping`);
        return;
      }
    }

    /* L'installation par nos soins, achetée seule depuis la Facturation. APRÈS
       le contrôle de rejeu ci-dessus: c'est une session en mode paiement, elle
       porte une intention de paiement, et la contrainte d'unicité de
       `stripePaymentIntentId` ferme la course entre deux livraisons. */
    if (session.metadata?.source === 'setup-service') {
      await this.handleSetupServiceCheckout(session);
      return;
    }

    const referenceId = session.client_reference_id || session.metadata?.quote_id;
    if (!referenceId) {
      logger.error('No reference ID in checkout session');
      return;
    }

    // Check if this is a trial client converting to paid
    const existingClient = await prisma.client.findUnique({
      where: { id: referenceId },
    });

    if (existingClient && existingClient.isTrial) {
      await this.handleTrialConversion(existingClient, session);
      return;
    }

    // No matching flow — log warning and return
    logger.warn(`Unhandled checkout session ${session.id} — not self-onboarding, not trial conversion, no quote`);
  }

  // ═══════════════════════════════════════════════════════════════
  // SELF-ONBOARDING: Stripe card registered → Create Client record
  // Flow: Register → Confirm email → Onboard (info+plan) → Stripe → HERE
  // ═══════════════════════════════════════════════════════════════
  private async handleSelfOnboardingCheckout(session: any) {
    const userId = session.metadata?.userId || session.client_reference_id;
    if (!userId) {
      logger.error('Self-onboarding checkout: no userId in metadata');
      return;
    }

    // Idempotency: check if Client already exists for this user
    const existingClient = await prisma.client.findUnique({ where: { userId } });
    if (existingClient) {
      logger.info(`Self-onboarding: Client already exists for userId ${userId} — skipping creation`);
      /* Un premier passage a pu créer le client puis tomber avant d'écrire
         l'installation: le rejeu la rattrape ici, sans double écriture. */
      await this.recordSignupSetupService(existingClient, session);
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      logger.error(`Self-onboarding: User ${userId} not found`);
      return;
    }

    const planType = session.metadata?.planType || user.planType || 'pro';
    /* Le pays vient de la session Stripe, validé à l'ouverture de la caisse.
       Les sessions antérieures au champ n'en portent pas: repli EXPLICITE sur
       'BE' — la seule valeur historique — jamais une supposition depuis la
       langue du site (A5). */
    const country: 'BE' | 'FR' = session.metadata?.country === 'FR' ? 'FR' : 'BE';
    /* La période vient de la session Stripe, pas d'une supposition: c'est elle
       qui décide du montant réellement prélevé et de ce que la facturation
       affiche ensuite. */
    const billingPeriod: BillingPeriod = session.metadata?.billingPeriod === 'annual' ? 'annual' : 'monthly';
    const businessName = session.metadata?.businessName || user.businessName || 'My Business';
    const businessPhone = session.metadata?.businessPhone || user.businessPhone || null;
    const industry = session.metadata?.industry || user.industry || 'other';

    const plan = getPlan(planType);
    const dashboardToken = crypto.randomBytes(32).toString('hex');
    const trialEnd = new Date();
    trialEnd.setDate(trialEnd.getDate() + plan.trialDays);

    // Create Client record — trial starts NOW
    const client = await prisma.client.create({
      data: {
        userId: user.id,
        businessName,
        businessType: industry,
        contactName: user.name,
        contactEmail: user.email,
        contactPhone: businessPhone,
        country,
        /* La langue choisie sur le site, à la caisse ou à l'inscription; le
           pays (le VRAI, porté par la session) ne tranche que si aucune des
           deux n'est connue. C'est la seule chose qui décide de la langue du
           premier appel, et elle reste modifiable dans Paramètres. */
        agentLanguage: signupAgentLanguage({
          siteLanguage: session.metadata?.language ?? user.language,
          country,
        }),
        planType,
        setupFee: 0,
        /* En annuel, la mensualité EFFECTIVE est remisée de 20 %: reporter le
           tarif mensuel plein ici gonflerait le revenu récurrent de ce client
           d'un cinquième dans tous les tableaux de bord. */
        monthlyFee: billingPeriod === 'annual' ? Math.round(annualPriceEur(plan) / 12) : plan.monthlyPriceEur,
        currency: 'EUR',
        dashboardToken,
        onboardingStatus: 'pending',
        subscriptionStatus: 'trialing',
        isTrial: true,
        trialStartDate: new Date(),
        trialEndDate: trialEnd,
        monthlyMinutesQuota: plan.includedMinutes,
        stripeCustomerId: session.customer || null,
        stripeSubscriptionId: session.subscription || null,
        /* Le numéro de TVA saisi à la caisse. Stripe l'a déjà rangé sur le
           Customer (donc sur les factures); le garder ici fait qu'il s'affiche
           dans Paramètres au lieu d'y paraître vide. */
        vatNumber: vatNumberFromSession(session),
        vapiConfig: { billingPeriod },
      },
    });

    // Deliberately NOT setting User.onboardingCompleted here. The card is only
    // the second gate: the owner still has to configure the receptionist, and
    // that final step is what marks onboarding done. It is also what
    // grandfathers existing customers, who already carry the flag.

    // Update analytics
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    await prisma.analyticsDaily.upsert({
      where: { date: today },
      update: { newClients: { increment: 1 } },
      create: { date: today, newClients: 1 },
    });

    await discordService.notify(
      `💳 CARD REGISTERED — trial started\n\nBusiness: ${businessName}\nEmail: ${user.email}\nPlan: ${planType.toUpperCase()}\nTrial: ${plan.trialDays} days free\nClient ID: ${client.id}`
    );

    logger.info(`Card registered for ${user.email} — clientId: ${client.id}, plan: ${planType}, trial ${plan.trialDays}d`);

    await this.recordSignupSetupService(client, session);

    // VAPI provisioning is deliberately NOT started here. The assistant is built
    // from the receptionist config (hours, services, voice, transfer number),
    // none of which exists yet — the owner fills it in during onboarding, and
    // authController.onboard triggers onboardClient once it does. The retry cron
    // only picks up `retry_pending`, so a client left at `pending` stays put.
  }

  /**
   * Donne sa ligne dédiée à un client qui vient de devenir payant.
   *
   * Passe par `ensureLine`, la MÊME fonction que l'inscription: le stock
   * d'abord, l'achat automatique ensuite s'il est activé, la ligne partagée en
   * dernier recours. Une seconde règle d'attribution écrite ici finirait par
   * diverger de celle qui fait foi.
   *
   * N'échoue jamais vers l'appelant: un webhook Stripe qui lève est rejoué par
   * Stripe, et une panne Vapi ferait alors reconvertir l'abonnement en boucle.
   * Le client garde sa ligne partagée en attendant, et `npm run phone:assign`
   * rattrape le cas — c'est exactement ce pour quoi ce script existe.
   */
  private async provisionLineAfterPayment(clientId: string, businessName: string): Promise<void> {
    try {
      const { phoneSetupService } = await import('./voice/phone-setup.service');
      const line = await phoneSetupService.ensureLine(clientId);
      if (line.state === 'active' && line.number) {
        logger.info(`[Stripe] ${businessName}: ligne dédiée ${line.number} attribuée après paiement`);
      } else {
        /* Pas une erreur: stock vide, achat automatique éteint, ou assistant
           pas encore créé. Le client est joignable, mais sur la ligne
           partagée, et il PAIE. C'est un rattrapage à faire, donc c'est dit. */
        logger.warn(
          `[Stripe] ${businessName}: pas de ligne dédiée après paiement (${line.state})` +
            `${line.reason ? ` — ${line.reason}` : ''}. Rattrapage: npm run phone:assign`,
        );
      }
    } catch (error) {
      logger.error(`[Stripe] ${businessName}: attribution de ligne impossible: ${(error as Error).message}`);
    }
  }

  private async handleTrialConversion(client: any, session: any) {
    logger.info(`Trial conversion for ${client.businessName}`);

    const plan = getPlan(client.planType);

    // Update client to active paid subscription
    await prisma.client.update({
      where: { id: client.id },
      data: {
        isTrial: false,
        subscriptionStatus: 'active',
        trialConvertedAt: new Date(),
        stripeCustomerId: session.customer || null,
        setupFee: 0,
        monthlyMinutesQuota: plan.includedMinutes,
      },
    });

    /* La ligne dédiée, MAINTENANT qu'il paie.
       C'était le trou: `ensureLine` n'est appelée qu'à l'inscription, où le
       client est encore en essai et reçoit donc la ligne PARTAGÉE. La
       conversion passait le statut à `active` et s'arrêtait là. Le client
       payait, un numéro du stock l'attendait en base, et il restait sur la
       ligne partagée pour toujours — jusqu'à ce que quelqu'un pense à lancer
       `phone:assign` à la main.
       Attendue et non détachée: obtenir sa ligne fait partie de devenir
       client, et un numéro attribué trente secondes plus tard vaut mieux
       qu'une réponse Stripe trente millisecondes plus tôt.
       Le `catch` est là parce qu'un webhook Stripe qui lève est rejoué: une
       panne Vapi ferait alors reconvertir l'abonnement en boucle. `ensureLine`
       est idempotente, donc le rejeu la reprend sans risque. */
    await this.provisionLineAfterPayment(client.id, client.businessName);

    // Cancel all pending trial reminders
    await prisma.reminder.updateMany({
      where: { targetId: client.id, targetType: 'client', status: 'pending' },
      data: { status: 'canceled' },
    });

    // Create Stripe subscription for monthly payments
    if (session.customer) {
      try {
        const priceId = await this.resolveMonthlyPriceId(client.planType);
        if (priceId) {
          const subscription = await stripe.subscriptions.create({
            customer: session.customer,
            items: [{ price: priceId }],
            ...subscriptionTaxParams(env.STRIPE_TAX_ENABLED),
            metadata: {
              client_id: client.id,
              business_name: client.businessName,
            },
          });

          await prisma.client.update({
            where: { id: client.id },
            data: { stripeSubscriptionId: subscription.id },
          });
        }
      } catch (error) {
        logger.error('Failed to create subscription for trial conversion:', error);
        // Revert to past_due so we can retry — don't leave client in limbo
        await prisma.client.update({
          where: { id: client.id },
          data: { subscriptionStatus: 'past_due' },
        });
        await discordService.notify(
          `⚠️ SUBSCRIPTION CREATION FAILED (trial conversion)\n\nClient: ${client.businessName}\nSetup fee paid but subscription failed\nStatus: past_due\nError: ${(error as Error).message}`
        );
      }
    }

    // No setup fee in the per-minute model — record the plan activation
    // only if a setup fee is ever configured (kept 0 during transition).
    if (plan.monthlyPriceEur > 0) {
      // Update analytics with the first monthly charge as recurring revenue.
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      await prisma.analyticsDaily.upsert({
        where: { date: today },
        update: {
          revenueSubscriptions: { increment: plan.monthlyPriceEur },
        },
        create: {
          date: today,
          revenueSubscriptions: plan.monthlyPriceEur,
        },
      });
    }

    await discordService.notify(
      `💰 TRIAL CONVERTED TO PAID!\n\nClient: ${client.businessName}\nPlan: ${plan.name}\nMonthly: ${plan.monthlyPriceEur} €/mo · ${plan.includedMinutes} min incluses`
    );

    logger.info(`Trial converted to paid: ${client.businessName} (${client.planType})`);
  }

  async handleInvoicePaid(invoice: any) {
    const subscriptionId = invoice.subscription;
    if (!subscriptionId) return;

    const client = await prisma.client.findFirst({
      where: { stripeSubscriptionId: subscriptionId },
    });

    if (!client) return;

    // Idempotency: Stripe may deliver invoice.paid more than once (retries).
    // Without this guard we'd record the payment twice and double-count revenue.
    if (invoice.id) {
      const already = await prisma.payment.findFirst({ where: { stripeInvoiceId: invoice.id } });
      if (already) {
        logger.info(`Invoice ${invoice.id} already recorded — skipping duplicate`);
        return;
      }
    }

    /* L'installation par nos soins n'est PAS du revenu récurrent. Elle arrive
       sur la première facture d'un abonnement souscrit avec elle, et c'est le
       passage en caisse (`recordSignupSetupService`) qui l'enregistre et
       prévient l'équipe. Ici on ne compte que la part récurrente: sinon le
       revenu mensuel gonflerait d'un montant unique, et la commission
       d'affiliation (30 % du récurrent) serait versée dessus. */
    const setupCents = setupServiceCents(invoice);
    if (setupCents > 0) {
      const recurringCents = Math.max(0, (invoice.amount_paid ?? 0) - setupCents);
      if (recurringCents === 0) {
        logger.info(`Invoice ${invoice.id}: installation seule, enregistrée par la caisse`);
        return;
      }
      invoice = { ...invoice, amount_paid: recurringCents };
    }

    await prisma.payment.create({
      data: {
        clientId: client.id,
        stripeInvoiceId: invoice.id,
        amount: invoice.amount_paid / 100,
        paymentType: 'monthly_subscription',
        status: 'succeeded',
        paidAt: new Date(),
        description: `Monthly subscription - ${client.planType.toUpperCase()}`,
      },
    });

    // Update analytics
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    await prisma.analyticsDaily.upsert({
      where: { date: today },
      update: { revenueSubscriptions: { increment: invoice.amount_paid / 100 } },
      create: { date: today, revenueSubscriptions: invoice.amount_paid / 100 },
    });

    // Referral commission, if this customer came through an affiliate. Keyed on
    // the invoice id, so a retried webhook cannot credit it twice. Recorded
    // only — no payout is automated.
    await affiliateService.recordCommission(client.id, invoice.id, invoice.amount_paid / 100);

    logger.info(`Invoice paid for ${client.businessName}: ${invoice.amount_paid / 100}€`);
  }

  async handlePaymentFailed(invoice: any) {
    const subscriptionId = invoice.subscription;
    if (!subscriptionId) return;

    const client = await prisma.client.findFirst({
      where: { stripeSubscriptionId: subscriptionId },
    });

    if (!client) return;

    await prisma.client.update({
      where: { id: client.id },
      data: { subscriptionStatus: 'past_due' },
    });

    await prisma.payment.create({
      data: {
        clientId: client.id,
        stripeInvoiceId: invoice.id,
        amount: invoice.amount_due / 100,
        paymentType: 'monthly_subscription',
        status: 'failed',
        failedAt: new Date(),
        failureReason: 'Payment failed',
      },
    });

    await discordService.notify(
      `⚠️ PAYMENT FAILED\n\nClient: ${client.businessName}\nAmount: $${invoice.amount_due / 100}\nAction: Automatic retry scheduled`
    );

    // Notify client via email with payment update link
    await emailService.sendPaymentFailedEmail({
      to: client.contactEmail,
      contactName: client.contactName,
      businessName: client.businessName,
      amount: invoice.amount_due / 100,
      paymentLink: invoice.hosted_invoice_url || null,
      lang: emailLocale(client),
    });

    // Create payment failed reminder
    await prisma.reminder.create({
      data: {
        targetType: 'client',
        targetId: client.id,
        reminderType: 'payment_failed',
        scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
  }

  async handleSubscriptionCreated(subscription: any) {
    logger.info(`Subscription created: ${subscription.id}`);
    const client = await prisma.client.findFirst({ where: { stripeSubscriptionId: subscription.id } });
    if (client) {
      await prisma.client.update({ where: { id: client.id }, data: { subscriptionStatus: subscription.status } });
    }
  }

  async handleSubscriptionUpdated(subscription: any) {
    logger.info(`Subscription updated: ${subscription.id} → ${subscription.status}`);
    const client = await prisma.client.findFirst({ where: { stripeSubscriptionId: subscription.id } });
    if (!client) return;
    const status = subscription.status === 'active' ? 'active'
      : subscription.status === 'past_due' ? 'past_due'
      : subscription.status;

    /* Un abonnement qui passe à `active` met fin à l'essai, et personne ne le
       disait: `isTrial` restait vrai après conversion. Le client apparaissait
       donc en essai dans le portail, continuait de recevoir les relances de fin
       d'essai, et surtout restait à portée du cron d'expiration, qui pouvait
       supprimer l'assistant Vapi d'un client qui venait de payer. */
    const converting = status === 'active' && client.isTrial;
    if (converting) {
      logger.info(`[Stripe] essai converti pour ${client.businessName}`);
    }

    await prisma.client.update({
      where: { id: client.id },
      data: {
        subscriptionStatus: status,
        ...(converting ? { isTrial: false, trialConvertedAt: new Date() } : {}),
      },
    });

    /* Meme geste que `handleTrialConversion`: sans lui, un client qui vient de
       payer continue de recevoir les relances de fin d'essai. */
    if (converting) {
      await prisma.reminder.updateMany({
        where: { targetId: client.id, targetType: 'client', status: 'pending' },
        data: { status: 'canceled' },
      });
    }
  }

  async handleSubscriptionDeleted(subscription: any) {
    logger.info(`Subscription deleted: ${subscription.id}`);
    const client = await prisma.client.findFirst({ where: { stripeSubscriptionId: subscription.id } });
    if (!client) return;
    await prisma.client.update({
      where: { id: client.id },
      data: { subscriptionStatus: 'canceled', cancellationDate: new Date() },
    });

    /* Le numéro belge retourne au stock. Sans ce geste, chaque résiliation
       retirerait une ligne du lot pour toujours: elle resterait facturée chez
       Twilio, attribuée à un client parti, et invisible dans le compte des
       numéros libres. Le numéro n'est PAS rendu à Twilio — il est déjà payé et
       déjà couvert par le dossier réglementaire, il sert au client suivant. */
    let released = 0;
    try {
      released = await releaseClientNumbers(client.id);
    } catch (error) {
      /* Une résiliation ne doit jamais échouer pour cette raison: le paiement
         est déjà arrêté côté Stripe, et un numéro coincé se rattrape à la main
         (`npm run phone:stock` le montre). */
      logger.error(`[Stripe] libération du numéro de ${client.id} échouée: ${(error as Error).message}`);
    }

    await discordService.notify(
      `❌ SUBSCRIPTION CANCELED\n\nClient: ${client.businessName}\nPlan: ${client.planType}\nSubscription: ${subscription.id}` +
        (released > 0 ? `\nNuméro(s) rendu(s) au stock: ${released}` : ''),
    );
  }

  // ═══════════════════════════════════════════════════════════
  // OVERAGE BILLING — Reports excess call usage to Stripe
  // Creates a one-time invoice item for calls beyond quota
  // ═══════════════════════════════════════════════════════════
  /**
   * Le supplément du mode parole-à-parole, facturé à la minute réellement
   * passée dans ce mode.
   *
   * Ne fait rien tant que `VOICE_REALTIME_SURCHARGE_EUR` vaut 0: l'option
   * n'est alors pas vendue, et poser ce prix est le seul geste qui la met en
   * vente. Le même réglage fait résoudre `auto` en classique, pour qu'aucun
   * client ne découvre l'option sur sa facture.
   */
  private async reportRealtimeSurcharge(input: {
    clientId: string;
    customerId: string | null;
    businessName: string;
    billedMonth: string;
    billedMonthStart: Date;
    monthStart: Date;
  }): Promise<void> {
    const rate = env.VOICE_REALTIME_SURCHARGE_EUR;
    if (rate <= 0 || !input.customerId) return;

    const agg = await prisma.clientCall.aggregate({
      where: {
        clientId: input.clientId,
        isSpam: false,
        voiceMode: 'realtime',
        createdAt: { gte: input.billedMonthStart, lt: input.monthStart },
      },
      _sum: { durationSeconds: true },
    });
    const minutes = Math.round((agg._sum.durationSeconds ?? 0) / 60);
    if (minutes <= 0) return;

    logger.info(
      `Realtime surcharge for ${input.businessName} (${input.billedMonth}): ${minutes} min x €${rate} = €${(minutes * rate).toFixed(2)}`,
    );

    try {
      await stripe.invoiceItems.create(
        {
          customer: input.customerId,
          amount: Math.round(minutes * rate * 100), // centimes
          currency: 'eur',
          description: `Voix temps réel ${input.billedMonth} : ${minutes} minutes x €${rate}/min`,
        },
        // Distincte de celle du dépassement: les deux lignes coexistent sur la
        // même facture, et un cron rejoué ne doit dupliquer ni l'une ni l'autre.
        { idempotencyKey: `realtime-${input.clientId}-${input.billedMonth}` },
      );
    } catch (err) {
      logger.error(`Failed to create realtime surcharge invoice for ${input.businessName}:`, err);
    }
  }

  async reportOverageUsage(clientId: string) {
    const client = await prisma.client.findUnique({ where: { id: clientId } });
    if (!client || !client.stripeSubscriptionId) return;

    const plan = getPlan(client.planType);
    const includedMinutes = client.monthlyMinutesQuota ?? plan.includedMinutes;
    if (!includedMinutes) return;

    /* Fenêtre facturée: le mois PRÉCÉDENT, en entier.
     *
     * Le cron tourne le 1er à 06:00. L'ancienne version sommait depuis le 1er
     * du mois COURANT, c'est-à-dire six heures d'appels: l'overage ne
     * facturait jamais rien. On fige [1er du mois précédent, 1er du mois
     * courant), et cette borne devient aussi la clé d'idempotence — un cron
     * relancé (retry, double instance) ne peut plus produire deux lignes de
     * facture pour le même mois. */
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const billedMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const billedMonth = `${billedMonthStart.getFullYear()}-${String(billedMonthStart.getMonth() + 1).padStart(2, '0')}`;

    // Sum real call minutes for the billed month (spam excluded — it never
    // counts against the client). Duration is stored in seconds on ClientCall.
    const agg = await prisma.clientCall.aggregate({
      where: { clientId, isSpam: false, createdAt: { gte: billedMonthStart, lt: monthStart } },
      _sum: { durationSeconds: true },
    });
    const minutesUsed = Math.round((agg._sum.durationSeconds ?? 0) / 60);

    /* Le supplément « temps réel », AVANT le retour anticipé du dépassement.
     *
     * C'est une option à la minute, pas un dépassement: un client qui reste
     * sous son quota la doit quand même, sinon l'option ne serait facturée
     * qu'aux gros consommateurs. Les deux lignes sont donc indépendantes, avec
     * chacune sa clé d'idempotence.
     *
     * On somme `voiceMode: 'realtime'`, c'est-à-dire le moteur RÉELLEMENT
     * utilisé, consigné appel par appel. Les appels antérieurs à cette colonne
     * valent `null` et ne sont pas facturés: une facture ne se fonde pas sur
     * une reconstitution. */
    await this.reportRealtimeSurcharge({
      clientId,
      customerId: client.stripeCustomerId,
      businessName: client.businessName,
      billedMonth,
      billedMonthStart,
      monthStart,
    });

    const overage = minutesUsed - includedMinutes;
    if (overage <= 0) return;

    const rate = plan.overagePerMinuteEur;
    logger.info(`Overage for ${client.businessName} (${billedMonth}): ${overage} min x €${rate} = €${(overage * rate).toFixed(2)}`);

    // Create a one-time invoice item for the overage minutes.
    if (client.stripeCustomerId) {
      try {
        await stripe.invoiceItems.create(
          {
            customer: client.stripeCustomerId,
            amount: Math.round(overage * rate * 100), // cents
            currency: 'eur',
            description: `Dépassement ${billedMonth} : ${overage} minutes x €${rate}/min`,
          },
          { idempotencyKey: `overage-${clientId}-${billedMonth}` },
        );
        logger.info(`Overage invoice item created for ${client.businessName}`);
      } catch (err) {
        logger.error(`Failed to create overage invoice for ${client.businessName}:`, err);
      }
    }
  }

  /**
   * Annule l'abonnement que le nouveau remplace.
   *
   * Le passage en caisse d'un changement d'offre crée un SECOND abonnement
   * chez Stripe. Le client gardait donc les deux: l'essai (sa carte, son plan
   * d'origine) et le nouveau. À la fin de l'essai, Stripe facturait les deux.
   * Qwillio, lui, ne pointait plus que le second, donc aucun chemin du produit
   * n'aurait annulé le premier ni même signalé son existence: seule une
   * lecture du tableau de bord Stripe l'aurait montré, après le prélèvement.
   *
   * L'ORDRE fait la moitié du correctif et n'est pas interchangeable.
   * `customer.subscription.deleted` retrouve le client par son
   * `stripeSubscriptionId`: annuler AVANT la mise à jour ferait donc trouver
   * CE client, passerait son statut à `canceled` et RENDRAIT SON NUMÉRO AU
   * STOCK, quelques secondes après le lui avoir attribué. Annulé après,
   * l'ancien identifiant ne désigne plus personne et l'événement est ignoré,
   * ce qui est précisément ce qu'on veut.
   *
   * Rejeu: Stripe rejoue ses webhooks. Au second passage, le client pointe
   * déjà le nouvel abonnement, les deux identifiants sont égaux, et rien n'est
   * annulé.
   */
  private async cancelSupersededSubscription(
    previousId: string | null | undefined,
    nextId: string | null | undefined,
    businessName: string,
  ): Promise<void> {
    if (!previousId || !nextId || previousId === nextId) return;
    try {
      await stripe.subscriptions.cancel(previousId);
      logger.info(
        `[Stripe] ${businessName}: ancien abonnement ${previousId} annulé, remplacé par ${nextId}`,
      );
    } catch (error) {
      /* Ne fait pas échouer le webhook: Stripe le rejouerait, et le rejeu
         reconvertirait un client déjà converti. Un abonnement déjà annulé
         tombe ici aussi, et n'est pas un incident. Ce qui compte, c'est que le
         cas où il RESTE facturable soit écrit noir sur blanc. */
      logger.error(
        `[Stripe] ${businessName}: annulation de l'ancien abonnement ${previousId} impossible: ` +
          `${(error as Error).message}. À annuler à la main dans Stripe, sinon il sera ` +
          'facturé à la fin de l\'essai.',
      );
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // PLAN UPGRADE — Via Stripe Checkout (trial clients)
  // ═══════════════════════════════════════════════════════════════
  private async handlePlanUpgradeCheckout(session: any) {
    const clientId = session.metadata?.clientId || session.client_reference_id;
    const planType = session.metadata?.planType;
    if (!clientId || !planType) {
      logger.error('Plan upgrade checkout: missing clientId or planType in metadata');
      return;
    }

    const VALID_PLANS = ['solo', 'starter', 'pro', 'enterprise'] as const;
    if (!(VALID_PLANS as readonly string[]).includes(planType)) {
      logger.error(`Plan upgrade: invalid planType "${planType}" in metadata — aborting to prevent DB corruption`);
      return;
    }

    const client = await prisma.client.findUnique({ where: { id: clientId } });
    if (!client) {
      logger.error(`Plan upgrade: client ${clientId} not found`);
      return;
    }

    const nextSubscriptionId = session.subscription || client.stripeSubscriptionId;

    await prisma.client.update({
      where: { id: clientId },
      data: {
        planType,
        monthlyMinutesQuota: getPlan(planType).includedMinutes,
        isTrial: false,
        /* Essai sans carte converti AVANT sa fin: la caisse a gardé les jours
           restants (`trial_end`), donc Stripe ne prélève qu'à leur terme.
           `isTrial` passe à faux quand même: la carte est là, et le cron
           d'expiration ne doit plus toucher ce client. */
        subscriptionStatus: session.metadata?.keepsTrial === 'true' ? 'trialing' : 'active',
        trialConvertedAt: new Date(),
        stripeCustomerId: session.customer || client.stripeCustomerId,
        stripeSubscriptionId: nextSubscriptionId,
        /* Seulement s'il a été saisi: une caisse sans numéro n'efface pas
           celui que le client a déjà donné dans Paramètres. */
        ...(vatNumberFromSession(session) ? { vatNumber: vatNumberFromSession(session) } : {}),
      },
    });

    /* L'essai que ce passage en caisse vient de remplacer. APRÈS la mise à
       jour, jamais avant: voir le commentaire de la méthode. */
    await this.cancelSupersededSubscription(
      client.stripeSubscriptionId,
      nextSubscriptionId,
      client.businessName,
    );

    // Même raison qu'à la conversion: un client qui monte d'offre depuis un
    // essai devient payant, et devait déjà repartir sans sa ligne dédiée.
    await this.provisionLineAfterPayment(clientId, client.businessName);

    await prisma.reminder.updateMany({
      where: { targetId: clientId, targetType: 'client', status: 'pending' },
      data: { status: 'canceled' },
    });

    await discordService.notify(
      `🔄 PLAN UPGRADED (checkout)\n\nClient: ${client.businessName}\nNew plan: ${planType.toUpperCase()}\nPrev plan: ${client.planType.toUpperCase()}`
    );

    logger.info(`Plan upgrade completed: ${client.businessName} → ${planType}`);
  }

  // ═══════════════════════════════════════════════════════════════
  // CREATE UPGRADE CHECKOUT — For billing page plan change button
  // Returns null for paid clients (subscription updated inline);
  // returns Stripe Checkout URL for trial clients.
  // ═══════════════════════════════════════════════════════════════
  /**
   * Sign-up checkout: registers a card and opens the free trial.
   *
   * `payment_method_collection: 'always'` is the point of the whole thing —
   * with a trial Stripe defaults to 'if_required' and lets the customer through
   * without a card, which is exactly the hole this closes. Nothing is charged
   * until the trial ends.
   *
   * Completing this session fires `checkout.session.completed`, which
   * `handleSelfOnboardingCheckout` turns into the Client row.
   */
  async createSelfOnboardingCheckout(
    user: { id: string; email: string },
    planType: string,
    businessName: string,
    industry?: string | null,
    period: BillingPeriod = 'monthly',
    /* La langue du site: portée par la session, relue par le webhook qui crée
       le client. Sans elle, l'agent naissait en anglais pour tout le monde. */
    language: string | null = null,
    /* Le pays choisi sur le formulaire de souscription. Défaut 'BE' pour les
       appelants plus anciens qui ne le passent pas encore: c'est le repli
       historique, posé explicitement — jamais déduit de la langue. */
    country: 'BE' | 'FR' = 'BE',
    /* « Installation par nos soins »: une ligne UNIQUE ajoutée à la caisse,
       prélevée tout de suite (l'essai ne porte que sur l'abonnement). Ignorée
       tant que l'offre est fermée (`SETUP_SERVICE_PRICE_EUR` à 0). */
    withSetup = false,
  ): Promise<string | null> {
    const plan = getPlan(planType);
    const priceId = await this.resolvePriceId(planType, period);
    if (!priceId) throw new Error(`No Stripe price configured for plan: ${planType}`);
    await this.assertPriceMatchesPlan(priceId, plan, period);
    const setupPriceId = withSetup && setupServiceOffered() ? await this.resolveSetupPriceId() : null;

    const frontendUrl = env.FRONTEND_URL.split(',')[0].trim();
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer_email: user.email,
      line_items: [
        { price: priceId, quantity: 1 },
        ...(setupPriceId ? [{ price: setupPriceId, quantity: 1 }] : []),
      ],
      subscription_data: { trial_period_days: plan.trialDays, metadata: { billingPeriod: period } },
      payment_method_collection: 'always',
      /* Adresse, numéro de TVA et, si activée, TVA calculée: voir
         `stripe-tax.ts`. Aucun Customer existant ici (`customer_email`). */
      ...checkoutTaxParams({ existingCustomer: false, taxEnabled: env.STRIPE_TAX_ENABLED }),
      /* Le champ code promo à la caisse.
         Deux usages, et le second est la raison de l'écrire aujourd'hui: une
         remise commerciale sur un prospect, et un compte de test qui suit le
         VRAI parcours sans qu'un euro bouge. Un coupon à 100 % vaut mieux
         qu'un prix à 0 € créé pour l'occasion: il ne vit que sur ce client-là,
         il expire, et il ne peut pas être choisi par quelqu'un d'autre dans la
         liste des tarifs.
         Le parcours reste identique en tout point: même caisse, mêmes
         webhooks, même conversion, même attribution de ligne. C'est ce qui en
         fait un test et pas une imitation. */
      allow_promotion_codes: true,
      success_url: `${frontendUrl}/onboard?payment=success`,
      cancel_url: `${frontendUrl}/subscribe?payment=cancelled`,
      client_reference_id: user.id,
      metadata: {
        source: 'self-onboarding',
        userId: user.id,
        planType: plan.id,
        // Repris par le webhook pour retenir la période choisie: sans ça, un
        // abonnement annuel serait indiscernable d'un mensuel côté Qwillio.
        billingPeriod: period,
        businessName,
        industry: industry || 'other',
        /* Le pays RÉEL choisi à la caisse. Le webhook le reprend tel quel pour
           `Client.country`: c'est la métadonnée qui fait foi, pas une
           supposition faite à la création (A5). */
        country,
        ...(language ? { language } : {}),
        /* Ce que la caisse PORTE, pas ce qui a été demandé: une installation
           demandée mais offre fermée ne doit rien déclencher au webhook. */
        ...(setupPriceId ? { setupService: 'true' } : {}),
      },
    });

    logger.info(`Self-onboarding checkout created for ${user.email} — plan ${plan.id}, trial ${plan.trialDays}d`);
    return session.url;
  }

  async createUpgradeCheckout(
    client: any,
    planType: string,
    requestedPeriod?: BillingPeriod,
  ): Promise<string | null> {
    /* Un client déjà annuel qui change de forfait RESTE annuel. Résoudre le
       prix en mensuel d'office le ferait basculer sans rien lui demander, et
       lui ferait perdre sa remise au passage.
       Mais la période stockée ne peut pas être le dernier mot: sans choix
       possible, un client mensuel n'avait AUCUN chemin vers l'annuel, dans un
       produit qui vend l'annuel sur sa page tarifs. Le choix explicite gagne
       donc, et son absence retombe sur ce que le client a déjà. */
    const stored: BillingPeriod = client.vapiConfig?.billingPeriod === 'annual' ? 'annual' : 'monthly';
    const period: BillingPeriod = requestedPeriod ?? stored;
    const priceId = await this.resolvePriceId(planType, period);
    if (!priceId) throw new Error(`No Stripe price configured for plan: ${planType}`);
    await this.assertPriceMatchesPlan(priceId, getPlan(planType), period);

    // Paid client with active subscription → update subscription directly, no checkout
    const isActivePaid = client.stripeSubscriptionId &&
      !client.isTrial &&
      client.subscriptionStatus !== 'canceled' &&
      client.subscriptionStatus !== 'cancelled';
    if (isActivePaid) {
      const subscription = await stripe.subscriptions.retrieve(client.stripeSubscriptionId);
      const itemId = subscription.items.data[0]?.id;
      if (itemId) {
        await stripe.subscriptions.update(client.stripeSubscriptionId, {
          items: [{ id: itemId, price: priceId }],
          metadata: { client_id: client.id, plan_type: planType },
        });
      }
      await prisma.client.update({
        where: { id: client.id },
        data: { planType, monthlyMinutesQuota: getPlan(planType).includedMinutes },
      });
      await discordService.notify(
        `🔄 PLAN UPGRADED (inline)\n\nClient: ${client.businessName}\nNew plan: ${planType.toUpperCase()}\nPrev plan: ${client.planType.toUpperCase()}`
      );
      logger.info(`Inline plan upgrade: ${client.businessName} → ${planType}`);
      return null;
    }

    // Trial or no subscription → Stripe Checkout session
    const frontendUrl = env.FRONTEND_URL.split(',')[0].trim();
    /* ESSAI SANS CARTE: ajouter sa carte ne doit pas lui faire perdre les
       jours d'essai qui restent. On les reporte sur l'abonnement (`trial_end`),
       et Stripe ne prélève qu'à leur terme. Stripe exige une fin d'essai à 48 h
       au moins: en dessous, l'abonnement démarre et se paie tout de suite. */
    const keepTrialUntil = noCardTrialEndToKeep(client);
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      ...(client.stripeCustomerId
        ? { customer: client.stripeCustomerId }
        : client.contactEmail ? { customer_email: client.contactEmail } : {}),
      line_items: [{ price: priceId, quantity: 1 }],
      ...(keepTrialUntil
        ? { subscription_data: { trial_end: Math.floor(keepTrialUntil.getTime() / 1000) } }
        : {}),
      /* Les MÊMES paramètres de TVA qu'à l'inscription: le nouvel abonnement
         remplace l'essai, ses factures doivent porter le même numéro. */
      ...checkoutTaxParams({
        existingCustomer: Boolean(client.stripeCustomerId),
        taxEnabled: env.STRIPE_TAX_ENABLED,
      }),
      // Même raison qu'à l'inscription: c'est CE passage en caisse qui
      // déclenche la conversion d'un essai en client payant.
      allow_promotion_codes: true,
      success_url: `${frontendUrl}/dashboard/billing?payment=success`,
      cancel_url: `${frontendUrl}/dashboard/billing`,
      metadata: {
        source: 'plan-upgrade',
        clientId: client.id,
        planType,
        ...(keepTrialUntil ? { keepsTrial: 'true' } : {}),
      },
      client_reference_id: client.id,
    });

    return session.url;
  }

  // ═══════════════════════════════════════════════════════════════
  // INSTALLATION PAR NOS SOINS — prix unique, créé depuis la config
  // ═══════════════════════════════════════════════════════════════

  /**
   * Le prix Stripe de l'installation, créé depuis `config/setup-service.ts`
   * et retrouvé par sa clé de recherche. Un prix retrouvé qui ne vaut plus le
   * montant du code (le propriétaire l'a changé) est REMPLACÉ, la clé passant
   * au nouveau: c'est le montant affiché qui doit être prélevé.
   */
  async resolveSetupPriceId(): Promise<string> {
    if (!setupServiceOffered()) throw new Error('setup_service_closed');
    const cents = Math.round(SETUP_SERVICE_PRICE_EUR * 100);
    const cached = this.priceIdCache.get(SETUP_SERVICE_LOOKUP_KEY);
    if (cached) return cached;

    const existing = await stripe.prices.list({ lookup_keys: [SETUP_SERVICE_LOOKUP_KEY], active: true, limit: 1 });
    const found = existing.data[0];
    if (found && found.unit_amount === cents && found.currency === 'eur' && !found.recurring) {
      this.priceIdCache.set(SETUP_SERVICE_LOOKUP_KEY, found.id);
      return found.id;
    }
    const price = await stripe.prices.create({
      currency: 'eur',
      unit_amount: cents,
      lookup_key: SETUP_SERVICE_LOOKUP_KEY,
      transfer_lookup_key: true,
      metadata: { kind: 'setup_service' },
      product_data: { name: 'Qwillio, installation par nos soins' },
    });
    this.priceIdCache.set(SETUP_SERVICE_LOOKUP_KEY, price.id);
    logger.info(`Auto-created Stripe setup Price ${price.id} (${SETUP_SERVICE_PRICE_EUR}€ une fois)`);
    return price.id;
  }

  /** Déjà achetée et encaissée par ce client: on ne la revend pas. */
  private async setupAlreadyPurchased(clientId: string): Promise<boolean> {
    const paid = await prisma.payment.findFirst({
      where: { clientId, paymentType: 'setup_service', status: 'succeeded' },
      select: { id: true },
    });
    return Boolean(paid);
  }

  /**
   * L'installation achetée SEULE, depuis la Facturation: une caisse en mode
   * paiement, sans abonnement. Le webhook la reconnaît par `metadata.source`.
   */
  async createSetupServiceCheckout(client: {
    id: string; stripeCustomerId: string | null; contactEmail: string | null;
  }): Promise<string> {
    if (!setupServiceOffered()) throw new Error('setup_service_closed');
    if (await this.setupAlreadyPurchased(client.id)) throw new Error('setup_service_already_purchased');
    const priceId = await this.resolveSetupPriceId();
    const frontendUrl = env.FRONTEND_URL.split(',')[0].trim();
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      ...(client.stripeCustomerId
        ? { customer: client.stripeCustomerId }
        : client.contactEmail ? { customer_email: client.contactEmail } : {}),
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${frontendUrl}/dashboard/billing?setup=success`,
      cancel_url: `${frontendUrl}/dashboard/billing`,
      client_reference_id: client.id,
      metadata: { source: 'setup-service', clientId: client.id },
    });
    if (!session.url) throw new Error('checkout_unavailable');
    return session.url;
  }

  private async handleSetupServiceCheckout(session: any): Promise<void> {
    const clientId = session.metadata?.clientId || session.client_reference_id;
    if (!clientId) {
      logger.error(`Setup service checkout ${session.id}: pas de client`);
      return;
    }
    if (session.payment_status !== 'paid') {
      logger.warn(`Setup service checkout ${session.id}: paiement ${session.payment_status}, rien n'est enregistré`);
      return;
    }
    const client = await prisma.client.findUnique({ where: { id: clientId } });
    if (!client) {
      logger.error(`Setup service checkout ${session.id}: client ${clientId} introuvable`);
      return;
    }
    const amountEur = (session.amount_total ?? 0) / 100;
    try {
      await prisma.payment.create({
        data: {
          clientId: client.id,
          stripePaymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : null,
          amount: amountEur,
          paymentType: 'setup_service',
          status: 'succeeded',
          paidAt: new Date(),
          description: 'Installation par nos soins',
          metadata: { checkoutSessionId: session.id, setupTask: 'to_do' },
        },
      });
    } catch (error: any) {
      // Deux livraisons simultanées: la contrainte d'unicité a tranché.
      if (error?.code === 'P2002') {
        logger.info(`Setup service checkout ${session.id} déjà enregistré`);
        return;
      }
      throw error;
    }
    await this.afterSetupPurchased(client, amountEur);
  }

  /**
   * L'installation achetée AVEC l'abonnement, à l'inscription. La première
   * facture porte la ligne unique; on l'enregistre ici, une fois, repérée par
   * la session de caisse (rejeu) ou la facture (doublon avec invoice.paid).
   */
  private async recordSignupSetupService(client: any, session: any): Promise<void> {
    if (session.metadata?.setupService !== 'true') return;
    const amountEur = (session.amount_total ?? 0) / 100;
    if (amountEur <= 0) return;
    const invoiceId = typeof session.invoice === 'string' ? session.invoice : null;
    const already = await prisma.payment.findFirst({
      where: {
        clientId: client.id,
        paymentType: 'setup_service',
        OR: [
          { metadata: { path: ['checkoutSessionId'], equals: session.id } },
          ...(invoiceId ? [{ stripeInvoiceId: invoiceId }] : []),
        ],
      },
      select: { id: true },
    });
    if (already) return;
    await prisma.payment.create({
      data: {
        clientId: client.id,
        stripeInvoiceId: invoiceId,
        amount: amountEur,
        paymentType: 'setup_service',
        status: 'succeeded',
        paidAt: new Date(),
        description: 'Installation par nos soins (inscription)',
        metadata: { checkoutSessionId: session.id, setupTask: 'to_do' },
      },
    });
    await this.afterSetupPurchased(client, amountEur);
  }

  /** Revenu unique, et la tâche pour l'équipe. Ne lève jamais: le paiement est écrit. */
  private async afterSetupPurchased(client: any, amountEur: number): Promise<void> {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      await prisma.analyticsDaily.upsert({
        where: { date: today },
        update: { revenueSetupFees: { increment: amountEur } },
        create: { date: today, revenueSetupFees: amountEur },
      });
    } catch (error) {
      logger.error(`[setup] analytique non mise à jour: ${(error as Error).message}`);
    }
    const details =
      `Client: ${client.businessName}\nContact: ${client.contactName ?? ''} <${client.contactEmail ?? ''}>\n` +
      `Téléphone: ${client.contactPhone ?? 'non renseigné'}\nMétier: ${client.businessType ?? ''}\n` +
      `Forfait: ${String(client.planType ?? '').toUpperCase()}\nMontant: ${amountEur} €\nClient ID: ${client.id}`;
    try {
      await discordService.notify(`🛠️ INSTALLATION PAR NOS SOINS à faire\n\n${details}`);
    } catch (error) {
      logger.error(`[setup] alerte Discord échouée: ${(error as Error).message}`);
    }
    try {
      await emailService.sendAdminSetupTaskEmail({ details });
    } catch (error) {
      logger.error(`[setup] courriel à l'équipe échoué: ${(error as Error).message}`);
    }
  }

  /**
   * Le portail de facturation Stripe, pour que le client gère SA carte.
   *
   * Le portail est hébergé par Stripe, et c'est tout l'intérêt: changer une
   * carte veut dire saisir un numéro de carte, donc entrer dans le périmètre
   * PCI. En redirigeant vers Stripe, aucun numéro ne touche jamais nos pages
   * ni nos serveurs. Reconstruire un formulaire de carte côté Qwillio serait
   * la seule vraie mauvaise réponse à ce besoin.
   *
   * Renvoie `null` quand le client n'a pas de `stripeCustomerId`: c'est le cas
   * d'un compte créé à la main ou d'un essai jamais passé par Stripe. Il n'y a
   * alors aucun moyen de paiement à gérer, et l'appelant doit le dire plutôt
   * que d'ouvrir un portail vide.
   */
  async createBillingPortalSession(client: { stripeCustomerId: string | null }): Promise<string | null> {
    if (!client.stripeCustomerId) return null;

    /* Même découpe que les autres redirections: `FRONTEND_URL` peut contenir
       plusieurs origines séparées par des virgules, et Stripe refuse une URL
       de retour qui en contiendrait deux. */
    const frontendUrl = env.FRONTEND_URL.split(',')[0].trim();

    /* La configuration n'est envoyée QUE si elle est renseignée. Vide, Stripe
       applique celle par défaut du compte — le comportement historique, qui
       marche dès que le portail est activé. Renseignée, elle épingle celle
       qu'on a réglée, pour qu'une seconde configuration créée plus tard ne
       change pas le portail en silence. */
    const session = await stripe.billingPortal.sessions.create({
      customer: client.stripeCustomerId,
      return_url: `${frontendUrl}/dashboard/billing`,
      ...(env.STRIPE_PORTAL_CONFIGURATION_ID
        ? { configuration: env.STRIPE_PORTAL_CONFIGURATION_ID }
        : {}),
    });

    return session.url;
  }

  /**
   * Résilier l'abonnement, CHEZ STRIPE.
   *
   * `POST /my-dashboard/cancel` ne faisait que basculer `subscriptionStatus`
   * en base. Le client lisait « Résilié », et Stripe continuait de prélever le
   * mois suivant: la pire panne possible, parce qu'elle est invisible des deux
   * côtés jusqu'au relevé bancaire, et qu'elle se termine en litige.
   *
   * `cancel_at_period_end` et non une suppression immédiate: le mois est payé,
   * il est dû. Le client garde sa réceptionniste jusqu'au terme, ce que dit
   * d'ailleurs la page de facturation.
   *
   * `immediately` existe pour un seul appelant, la suppression de compte: on
   * ne peut pas laisser courir un abonnement dont plus personne ne possède le
   * compte.
   *
   * Renvoie la date de fin quand Stripe la donne, `null` quand il n'y a rien à
   * résilier (compte créé à la main, essai jamais passé par Stripe). L'appelant
   * doit savoir faire la différence entre « annulé » et « il n'y avait rien ».
   */
  async cancelSubscription(
    client: { id: string; stripeSubscriptionId: string | null },
    opts: { immediately?: boolean } = {},
  ): Promise<{ cancelled: boolean; endsAt: Date | null }> {
    if (!client.stripeSubscriptionId) return { cancelled: false, endsAt: null };

    try {
      const sub = opts.immediately
        ? await stripe.subscriptions.cancel(client.stripeSubscriptionId)
        : await stripe.subscriptions.update(client.stripeSubscriptionId, { cancel_at_period_end: true });

      /* `current_period_end` est en secondes. Absent sur un abonnement déjà
         terminé, d'où le repli sur `null` plutôt qu'une date de 1970. */
      const end = (sub as any).current_period_end;
      return { cancelled: true, endsAt: end ? new Date(end * 1000) : null };
    } catch (error: any) {
      /* Un abonnement déjà annulé chez Stripe n'est pas une erreur pour nous:
         l'état voulu est atteint. Tout le reste remonte, parce qu'une
         résiliation qu'on croit faite et qui ne l'est pas est exactement le
         défaut qu'on corrige ici. */
      if (error?.code === 'resource_missing') {
        logger.warn(`[CANCEL] Abonnement ${client.stripeSubscriptionId} introuvable chez Stripe`);
        return { cancelled: false, endsAt: null };
      }
      throw error;
    }
  }

  /**
   * L'adresse de la facture hébergée par Stripe, pour un paiement donné.
   *
   * Le portail proposait un lien « PDF » vers `/api/invoices/:id/pdf`, une route
   * qui n'existe pas: chaque ligne de l'historique portait donc un 404. Stripe
   * héberge déjà la facture et son PDF, et c'est la seule version qui fasse foi
   * comptablement; on renvoie donc la sienne plutôt que d'en imprimer une.
   */
  async getInvoiceUrl(stripeInvoiceId: string): Promise<string | null> {
    const invoice = await stripe.invoices.retrieve(stripeInvoiceId);
    return invoice.hosted_invoice_url ?? invoice.invoice_pdf ?? null;
  }

  // Optional manual override per plan (kept for backward compat). When set, it
  // wins over auto-provisioning so the founder can still pin a specific Price.
  /* Prix VÉRIFIÉS pendant la vie du processus: une fois par identifiant suffit,
     un prix Stripe ne change pas sous nos pieds. */
  private verifiedPrices = new Set<string>();

  /**
   * Le prix facturé doit être celui que le site annonce.
   *
   * Ce sont DEUX objets sans lien: `config/plans.ts` décide de ce qui s'affiche,
   * un objet Price chez Stripe décide de ce qui est prélevé. Rien ne les tenait
   * ensemble, et `STRIPE_PRICE_<PLAN>_MONTHLY` court-circuite même le tarif du
   * code sans rien vérifier. Le 09/09, la caisse annonçait « Qwillio Pro,
   * 1297,00 € par mois » sous une page qui affichait 599 €: la variable
   * d'environnement pointait un prix d'une tarification précédente.
   *
   * Un client aurait signé pour 599 et payé 1297. Ce n'est pas un défaut
   * d'affichage, c'est le mauvais montant sur une vraie carte, et personne ne
   * l'aurait vu avant le premier relevé.
   *
   * On REFUSE donc d'ouvrir la caisse plutôt que de facturer un montant que la
   * page n'a pas annoncé. Une inscription bloquée se répare en une minute
   * (corriger la variable), un prélèvement de trop se répare en remboursement,
   * en excuse, et en confiance perdue.
   */
  private async assertPriceMatchesPlan(
    priceId: string,
    plan: Plan,
    period: BillingPeriod,
  ): Promise<void> {
    if (this.verifiedPrices.has(priceId)) return;

    const attendu = Math.round((period === 'annual' ? annualPriceEur(plan) : plan.monthlyPriceEur) * 100);
    const intervalleAttendu = period === 'annual' ? 'year' : 'month';

    const price = await stripe.prices.retrieve(priceId);
    const ecarts: string[] = [];
    if (price.unit_amount !== attendu) {
      ecarts.push(`montant ${(price.unit_amount ?? 0) / 100} € au lieu de ${attendu / 100} €`);
    }
    if (price.currency !== 'eur') {
      ecarts.push(`devise ${price.currency} au lieu de eur`);
    }
    if (price.recurring?.interval !== intervalleAttendu) {
      ecarts.push(`période ${price.recurring?.interval ?? 'aucune'} au lieu de ${intervalleAttendu}`);
    }

    if (!ecarts.length) {
      this.verifiedPrices.add(priceId);
      return;
    }

    const message =
      `Le prix Stripe ${priceId} ne correspond pas au plan ${plan.id} (${period}): ${ecarts.join(', ')}.`;
    logger.error(`[Stripe] ${message}`);
    await discordService.notify(
      `🚨 TARIF INCOHÉRENT\n\n${message}\n\n` +
        `La caisse est REFUSÉE tant que ce n'est pas corrigé: un client paierait un montant ` +
        `que la page ne lui a pas annoncé.\n` +
        `Corriger \`${plan.stripePriceEnv}\` sur Render, ou la retirer pour que le prix soit ` +
        `créé depuis config/plans.ts.`,
    );
    throw new Error(message);
  }

  private envPriceOverride(planId: string): string {
    switch (planId) {
      case 'solo':                 return env.STRIPE_PRICE_SOLO_MONTHLY;
      case 'starter': case 'basic': return env.STRIPE_PRICE_BASIC_MONTHLY;
      case 'pro':                  return env.STRIPE_PRICE_PRO_MONTHLY;
      case 'enterprise':           return env.STRIPE_PRICE_ENTERPRISE_MONTHLY;
      default:                     return '';
    }
  }

  // In-process cache so we hit Stripe at most once per plan per boot.
  private priceIdCache = new Map<string, string>();

  /**
   * Resolve the recurring monthly Stripe Price id for a plan, creating it in
   * EUR from config/plans.ts if it does not exist yet. Idempotent via a stable
   * lookup_key, so no manual Stripe dashboard setup is required — only
   * STRIPE_SECRET_KEY (already needed for all billing). An explicit
   * STRIPE_PRICE_<PLAN>_MONTHLY env var, if set, overrides this.
   */
  private async resolveMonthlyPriceId(planType: string): Promise<string> {
    return this.resolvePriceId(planType, 'monthly');
  }

  /**
   * Same, for either period.
   *
   * The annual Price is created with the SAME mechanism as the monthly one,
   * from `config/plans.ts`: 12 × monthly × 0.8, charged once a year. Before
   * this, the pricing page offered an annual toggle that no Stripe Price
   * backed, so picking "annual" silently subscribed the customer monthly at
   * full rate. The env override only ever covered the monthly price, so it is
   * deliberately ignored for the annual one rather than mapped to a monthly
   * Price id, which would re-create exactly that bug.
   */
  private async resolvePriceId(planType: string, period: BillingPeriod): Promise<string> {
    const plan = getPlan(planType);
    const planId = plan.id;

    if (period === 'monthly') {
      const override = this.envPriceOverride(planId);
      if (override) return override;
    }

    const cacheKey = `${planId}_${period}`;
    const cached = this.priceIdCache.get(cacheKey);
    if (cached) return cached;

    const lookupKey = `qwillio_${planId}_${period}_eur`;

    // 1. Reuse an existing Price with our lookup key (created on a prior boot).
    const existing = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
    if (existing.data[0]?.id) {
      this.priceIdCache.set(cacheKey, existing.data[0].id);
      return existing.data[0].id;
    }

    // 2. Otherwise create it from the plan definition (EUR).
    const amountEur = period === 'annual' ? annualPriceEur(plan) : plan.monthlyPriceEur;
    const price = await stripe.prices.create({
      currency: 'eur',
      unit_amount: Math.round(amountEur * 100),
      recurring: { interval: period === 'annual' ? 'year' : 'month' },
      lookup_key: lookupKey,
      transfer_lookup_key: true,
      product_data: { name: `Qwillio ${plan.name}` },
    });
    this.priceIdCache.set(cacheKey, price.id);
    /* Créé À L'INSTANT depuis `config/plans.ts`: il porte le montant du plan par
       construction. Le relire chez Stripe pour le vérifier ne prouverait rien et
       coûterait un aller-retour. Ce que le garde-fou surveille, c'est l'autre
       chemin: un identifiant posé en variable d'environnement, ou un prix
       retrouvé par clé de recherche et créé sous une tarification précédente. */
    this.verifiedPrices.add(price.id);
    logger.info(
      `Auto-created Stripe Price ${price.id} for plan ${planId} (${amountEur}€/${period === 'annual' ? 'an' : 'mo'})`
    );
    return price.id;
  }
}

export const stripeService = new StripeService();
