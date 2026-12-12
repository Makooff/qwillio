/**
 * L'essai SANS carte, derrière `TRIAL_NO_CARD` (éteint par défaut).
 *
 * Éteint, rien ne change: l'inscription passe par la caisse Stripe, qui
 * enregistre une carte et ouvre l'essai (`createSelfOnboardingCheckout`).
 * Allumé, un inscrit peut démarrer l'essai sans caisse. Le client naît alors
 * ICI, sans client ni abonnement Stripe, avec:
 *   - la durée d'essai du plan (`PLANS[plan].trialDays`), pas un nombre écrit ici;
 *   - un PLAFOND de minutes, `PLANS[plan].trialMinutes`, appliqué au décroché:
 *     sans carte, rien ne sera jamais facturé, donc le dépassement n'existe pas
 *     et la seule borne possible est l'arrêt;
 *   - les empreintes de `trial-abuse.service` vérifiées AVANT la création et
 *     marquées « essai utilisé » à la création: sans carte, l'essai est
 *     consommé dès qu'il démarre, pas à la conversion.
 *
 * LA CONVERSION ne crée jamais d'abonnement ici. Elle passe par la caisse de
 * changement d'offre (`createUpgradeCheckout`, `metadata.source =
 * 'plan-upgrade'`), qui crée l'UNIQUE abonnement de ce client: il n'en avait
 * aucun, donc `cancelSupersededSubscription` n'a rien à annuler (6undecies).
 *
 * LE MARQUEUR `vapiConfig.trialNoCard` n'est PAS un droit facturé: il ne donne
 * rien, il retire (un plafond). Le PUT du portail fusionne `vapiConfig`, donc
 * un client pourrait l'effacer; c'est pourquoi la règle lit AUSSI l'absence
 * d'abonnement Stripe, que le navigateur ne peut pas écrire (`isNoCardTrial`).
 */
import crypto from 'crypto';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { getPlan, type PlanId } from '../config/plans';
import { signupAgentLanguage } from '../utils/client-locale';
import { trialAbuseService } from './trial-abuse.service';
import { discordService } from './discord.service';

export const NO_CARD_REMINDER_D3 = 'trial_nocard_d3';
export const NO_CARD_REMINDER_D0 = 'trial_nocard_d0';

const DAY_MS = 86_400_000;

type TrialClientLike = {
  isTrial?: boolean | null;
  stripeSubscriptionId?: string | null;
  vapiConfig?: unknown;
};

/** Un essai sans carte: en essai, sans abonnement Stripe, et né sans carte. */
export function isNoCardTrial(client: TrialClientLike | null | undefined): boolean {
  if (!client || !client.isTrial || client.stripeSubscriptionId) return false;
  const cfg = (client.vapiConfig ?? {}) as Record<string, unknown>;
  return cfg.trialNoCard === true;
}

export type ServiceState =
  | { suspended: false }
  | { suspended: true; reason: 'trial_ended' | 'trial_minutes_exhausted' };

/**
 * La ligne répond-elle encore. Pure, pour être testée sans base.
 *
 * Ne suspend QUE deux cas, tous deux propres à l'essai sans carte, plus
 * l'essai déjà déclaré expiré par le cron:
 *   - essai terminé (`trial_expired`, ou date passée sans abonnement);
 *   - plafond de minutes d'essai atteint, essai sans carte seulement.
 * `past_due` n'est JAMAIS une suspension: Stripe retente le prélèvement
 * pendant trois semaines, et couper la ligne pendant ce temps ferait perdre
 * des appels à un client qui va payer.
 */
export function serviceState(
  client: TrialClientLike & {
    subscriptionStatus?: string | null;
    trialEndDate?: Date | null;
    planType?: string | null;
  },
  trialMinutesUsed: number,
  now: Date = new Date(),
): ServiceState {
  if (client.subscriptionStatus === 'trial_expired' && client.isTrial) {
    return { suspended: true, reason: 'trial_ended' };
  }
  if (!isNoCardTrial(client)) return { suspended: false };
  if (client.trialEndDate && client.trialEndDate.getTime() <= now.getTime()) {
    return { suspended: true, reason: 'trial_ended' };
  }
  const cap = getPlan(client.planType).trialMinutes;
  if (trialMinutesUsed >= cap) return { suspended: true, reason: 'trial_minutes_exhausted' };
  return { suspended: false };
}

/**
 * Ce que l'appelant entend quand la ligne est suspendue. Il ne parle ni
 * d'essai ni de paiement: l'appelant est le client du commerce, pas le nôtre.
 */
export function suspendedMessage(language: string | null | undefined, business: string): string {
  const name = business?.trim() || '';
  if (language === 'nl') {
    return `Goeiedag, u belt${name ? ` ${name}` : ''}. Wij kunnen uw oproep op dit moment niet beantwoorden. Probeer het later opnieuw. Dank u en tot ziens.`;
  }
  if (language === 'en') {
    return `Hello, you have reached${name ? ` ${name}` : ' us'}. We cannot take your call right now. Please call back later. Thank you, goodbye.`;
  }
  return `Bonjour, vous êtes bien${name ? ` chez ${name}` : ''}. Nous ne pouvons pas prendre votre appel pour le moment. Merci de rappeler plus tard. Au revoir.`;
}

/** Les minutes consommées depuis le début de l'essai (spam exclu). */
export async function trialMinutesUsed(clientId: string, since: Date | null): Promise<number> {
  const agg = await prisma.clientCall.aggregate({
    where: { clientId, isSpam: false, ...(since ? { createdAt: { gte: since } } : {}) },
    _sum: { durationSeconds: true },
  });
  return Math.ceil((agg._sum.durationSeconds ?? 0) / 60);
}

export interface NoCardSignals {
  deviceFingerprint?: string;
  ipAddress?: string;
  ipCountry?: string;
  vpnDetected?: boolean;
  formSubmitTime?: number;
  honeypotFilled?: boolean;
}

export type StartNoCardResult =
  | { ok: true; clientId: string; created: boolean; trialEndDate: Date; trialMinutes: number }
  | { ok: false; error: 'trial_blocked'; reason?: string };

export async function startNoCardTrial(input: {
  user: { id: string; email: string; name: string; language?: string | null };
  planId: PlanId;
  businessName: string;
  industry: string | null;
  businessPhone: string | null;
  country: 'BE' | 'FR';
  language: string | null;
  signals: NoCardSignals;
}): Promise<StartNoCardResult> {
  /* Rejeu (double clic, onglet rechargé): le client existe déjà, on le rend
     tel quel. Jamais un second client, jamais un second essai. */
  const existing = await prisma.client.findUnique({ where: { userId: input.user.id } });
  if (existing) {
    return {
      ok: true,
      clientId: existing.id,
      created: false,
      trialEndDate: existing.trialEndDate ?? new Date(),
      trialMinutes: getPlan(existing.planType).trialMinutes,
    };
  }

  const abuse = await trialAbuseService.checkSignals({
    email: input.user.email,
    phone: input.businessPhone || undefined,
    ...input.signals,
  });
  if (!abuse.allowed || abuse.blocked) {
    logger.warn(`[trial-no-card] essai refusé pour ${input.user.email}: ${abuse.matchedSignals.join(',')}`);
    return { ok: false, error: 'trial_blocked', reason: abuse.reason };
  }

  const plan = getPlan(input.planId);
  const now = new Date();
  const trialEnd = new Date(now.getTime() + plan.trialDays * DAY_MS);

  const client = await prisma.client.create({
    data: {
      userId: input.user.id,
      businessName: input.businessName,
      businessType: input.industry || 'other',
      contactName: input.user.name,
      contactEmail: input.user.email,
      contactPhone: input.businessPhone,
      country: input.country,
      agentLanguage: signupAgentLanguage({
        siteLanguage: input.language ?? input.user.language,
        country: input.country,
      }),
      planType: plan.id,
      setupFee: 0,
      monthlyFee: plan.monthlyPriceEur,
      currency: 'EUR',
      dashboardToken: crypto.randomBytes(32).toString('hex'),
      onboardingStatus: 'pending',
      subscriptionStatus: 'trialing',
      isTrial: true,
      trialStartDate: now,
      trialEndDate: trialEnd,
      /* Le plafond d'essai, pas le forfait: sans carte, aucune minute
         au-delà ne peut être facturée. */
      monthlyMinutesQuota: plan.trialMinutes,
      vapiConfig: { billingPeriod: 'monthly', trialNoCard: true },
    },
  });

  try {
    await trialAbuseService.recordSignals(client.id, {
      email: input.user.email,
      phone: input.businessPhone || undefined,
      ...input.signals,
    });
    await trialAbuseService.markTrialUsed(client.id);
  } catch (error) {
    // L'essai est créé: un enregistrement d'empreinte raté ne le défait pas,
    // mais il doit se voir, c'est la seule barrière contre le second essai.
    logger.error(`[trial-no-card] empreintes non enregistrées pour ${client.id}: ${(error as Error).message}`);
  }

  const d3 = new Date(trialEnd.getTime() - 3 * DAY_MS);
  const d0 = new Date(trialEnd.getTime() - 12 * 3_600_000);
  await prisma.reminder.createMany({
    data: [
      ...(d3.getTime() > now.getTime()
        ? [{ targetType: 'client', targetId: client.id, reminderType: NO_CARD_REMINDER_D3, scheduledAt: d3 }]
        : []),
      { targetType: 'client', targetId: client.id, reminderType: NO_CARD_REMINDER_D0, scheduledAt: d0 },
    ],
  });

  await discordService.notify(
    `🆓 ESSAI SANS CARTE démarré\n\nBusiness: ${input.businessName}\nEmail: ${input.user.email}\n` +
      `Plan: ${plan.id.toUpperCase()}\nEssai: ${plan.trialDays} jours, ${plan.trialMinutes} min max\nClient ID: ${client.id}`,
  );

  return { ok: true, clientId: client.id, created: true, trialEndDate: trialEnd, trialMinutes: plan.trialMinutes };
}
