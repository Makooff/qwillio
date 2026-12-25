import type Stripe from 'stripe';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { stripe } from '../config/stripe';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { planAllows } from '../config/plan-features';
import { businessTimezone } from '../utils/zoned-time';
import { bookingInstant } from './booking-reminder.service';
import { smsTemplates, type Lang } from './sms-templates';
import { smsService } from './sms.service';
import { frontendBaseUrl } from '../utils/urls';

/**
 * L'ACOMPTE d'un rendez-vous, demandé par SMS.
 *
 * L'argent ne passe jamais par Qwillio : le paiement est créé SUR le compte
 * Stripe du commerce (Stripe Connect, compte « standard »), qui l'encaisse, paie
 * ses frais et rembourse lui-même.
 *
 * L'état « payé » est toujours RELU chez Stripe, au retour du client puis par
 * une tâche horaire : jamais déduit d'une adresse ouverte dans un navigateur.
 *
 * Un acompte impayé n'annule rien. Le commerce le voit sur le rendez-vous et
 * décide.
 */

export const MIN_CENTS = 100;
export const MAX_CENTS = 50_000;
const SWEEP_DAYS = 3;

export type DepositState = 'not_connected' | 'incomplete' | 'ready';
export type OpenResult = { kind: 'redirect'; url: string } | { kind: 'paid' | 'closed' | 'missing' };

export const formatEuros = (cents: number, lang: Lang) =>
  new Intl.NumberFormat(lang === 'nl' ? 'nl-BE' : lang === 'en' ? 'en-IE' : 'fr-BE', {
    style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0,
    /* L'espace insécable ferait passer le SMS en Unicode, donc en deux morceaux. */
  }).format(cents / 100).replace(/[\u00a0\u202f]/g, ' ');

const linkOf = (id: string) => `${env.API_BASE_URL}/api/public/deposit/${id}`;

class DepositService {
  private async accountReady(accountId: string | null | undefined): Promise<boolean> {
    if (!accountId) return false;
    return (await stripe.accounts.retrieve(accountId)).charges_enabled === true;
  }

  async view(clientId: string) {
    const row = await prisma.depositSettings.findUnique({ where: { clientId } });
    let state: DepositState = 'not_connected';
    if (row?.stripeAccountId) {
      const ready = await this.accountReady(row.stripeAccountId).catch((error) => {
        logger.warn(`[Acompte] compte Stripe illisible: ${(error as Error).message}`);
        return false;
      });
      state = ready ? 'ready' : 'incomplete';
    }
    return { enabled: row?.enabled ?? false, amountCents: row?.amountCents ?? 2000, state, minCents: MIN_CENTS, maxCents: MAX_CENTS };
  }

  async update(clientId: string, body: Record<string, unknown>): Promise<{ ok: true } | { ok: false; error: string }> {
    const data: { enabled?: boolean; amountCents?: number } = {};
    if (body.amountCents !== undefined) {
      const n = Number(body.amountCents);
      if (!Number.isInteger(n) || n < MIN_CENTS || n > MAX_CENTS) return { ok: false, error: 'invalid_amount' };
      data.amountCents = n;
    }
    if (body.enabled !== undefined) {
      data.enabled = body.enabled === true;
      if (data.enabled && (await this.view(clientId)).state !== 'ready') return { ok: false, error: 'stripe_not_ready' };
    }
    await prisma.depositSettings.upsert({ where: { clientId }, update: data, create: { clientId, ...data } });
    return { ok: true };
  }

  /** L'adresse où le commerce crée ou termine son compte Stripe. */
  async connectUrl(clientId: string): Promise<string> {
    const row = await prisma.depositSettings.upsert({ where: { clientId }, update: {}, create: { clientId } });
    let account = row.stripeAccountId;
    if (!account) {
      const created = await stripe.accounts.create(
        { type: 'standard', metadata: { clientId } },
        /* Deux clics rapprochés donnent le même compte, pas deux. */
        { idempotencyKey: `deposit-account-${clientId}` },
      );
      account = created.id;
      await prisma.depositSettings.update({ where: { clientId }, data: { stripeAccountId: account } });
    }
    const back = `${frontendBaseUrl()}/dashboard/receptionist#rappels-avis`;
    const link = await stripe.accountLinks.create({ account, type: 'account_onboarding', refresh_url: back, return_url: back });
    return link.url;
  }

  /** Après une réservation : une demande par rendez-vous, et rien si le commerce n'en veut pas. */
  async request(clientId: string, bookingId: string, phone: string, lang: Lang): Promise<boolean> {
    const settings = await prisma.depositSettings.findUnique({
      where: { clientId },
      include: { client: { select: { businessName: true, planType: true, subscriptionStatus: true } } },
    });
    if (!settings?.enabled || !settings.stripeAccountId) return false;
    if (!planAllows(settings.client.planType, 'growthAutomations')) return false;
    if (!['active', 'trialing'].includes(String(settings.client.subscriptionStatus))) return false;
    /* Un lien vers un compte que Stripe a suspendu ne mènerait qu'à une erreur. */
    if (!(await this.accountReady(settings.stripeAccountId))) {
      logger.warn(`[Acompte] compte Stripe non prêt pour ${clientId}, aucune demande envoyée`);
      return false;
    }
    let deposit: { id: string };
    try {
      deposit = await prisma.bookingDeposit.create({
        data: { clientId, bookingId, amountCents: settings.amountCents, stripeAccountId: settings.stripeAccountId },
        select: { id: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false;
      throw error;
    }
    const body = smsTemplates.depositRequest({
      businessName: settings.client.businessName, amount: formatEuros(settings.amountCents, lang), link: linkOf(deposit.id), lang,
    });
    const sent = await smsService.sendSMS(phone, body, { clientId, messageType: 'deposit_request' });
    if (sent.success) await prisma.bookingDeposit.updateMany({ where: { id: deposit.id, clientId }, data: { smsSent: true } });
    return sent.success;
  }

  private async markPaid(id: string, clientId: string): Promise<void> {
    await prisma.bookingDeposit.updateMany({ where: { id, clientId, status: { not: 'paid' } }, data: { status: 'paid', paidAt: new Date() } });
  }

  private session(id: string, account: string): Promise<Stripe.Checkout.Session> {
    return stripe.checkout.sessions.retrieve(id, {}, { stripeAccount: account });
  }

  /** Le lien du SMS : la page de paiement, ou ce qu'il y a à dire à la place. */
  async open(id: string, now: Date = new Date()): Promise<OpenResult> {
    const d = await prisma.bookingDeposit.findUnique({
      where: { id },
      include: {
        booking: { select: { status: true, bookingDate: true, bookingTime: true } },
        client: { select: { businessName: true, agentLanguage: true, country: true, city: true, onboardingData: true } },
      },
    });
    if (!d) return { kind: 'missing' };
    if (d.status === 'paid') return { kind: 'paid' };

    const previous = d.sessionId ? await this.session(d.sessionId, d.stripeAccountId) : null;
    if (previous?.payment_status === 'paid') {
      await this.markPaid(d.id, d.clientId);
      return { kind: 'paid' };
    }
    /* Bancontact ou virement encore en cours : ouvrir une seconde page ferait payer deux fois. */
    if (previous?.status === 'complete') return { kind: 'paid' };

    const start = bookingInstant(d.booking, businessTimezone(d.client));
    if (d.status === 'closed' || d.booking.status !== 'confirmed' || (start && start < now)) return { kind: 'closed' };
    if (previous?.status === 'open' && previous.url) return { kind: 'redirect', url: previous.url };

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{
        quantity: 1,
        price_data: { currency: 'eur', unit_amount: d.amountCents, product_data: { name: `Acompte / Voorschot / Deposit, ${d.client.businessName}`.slice(0, 250) } },
      }],
      metadata: { bookingId: d.bookingId, depositId: d.id },
      success_url: linkOf(d.id),
      cancel_url: `${linkOf(d.id)}?retour=1`,
      /* Deux ouvertures simultanées rendent la même page de paiement. */
    }, { stripeAccount: d.stripeAccountId, idempotencyKey: `deposit-${d.id}-${d.sessionId ?? 'first'}` });
    if (!session.url) return { kind: 'missing' };
    await prisma.bookingDeposit.updateMany({ where: { id: d.id, clientId: d.clientId }, data: { sessionId: session.id } });
    return { kind: 'redirect', url: session.url };
  }

  /** Rendez-vous annulé : le lien ne doit plus encaisser. Un acompte payé se rembourse chez Stripe. */
  async close(clientId: string, bookingId: string): Promise<void> {
    const d = await prisma.bookingDeposit.findFirst({ where: { clientId, bookingId, status: 'pending' } });
    if (!d) return;
    if (d.sessionId) {
      const session = await this.session(d.sessionId, d.stripeAccountId);
      if (session.payment_status === 'paid') return this.markPaid(d.id, clientId);
      if (session.status === 'open') await stripe.checkout.sessions.expire(d.sessionId, {}, { stripeAccount: d.stripeAccountId });
    }
    await prisma.bookingDeposit.updateMany({ where: { id: d.id, clientId, status: 'pending' }, data: { status: 'closed' } });
  }

  /** Toutes les heures : relit chez Stripe les paiements commencés et pas encore constatés. */
  async sweep(now: Date = new Date()): Promise<number> {
    const rows = await prisma.bookingDeposit.findMany({
      where: { status: 'pending', sessionId: { not: null }, updatedAt: { gte: new Date(now.getTime() - SWEEP_DAYS * 86_400_000) } },
      take: 200,
    });
    let paid = 0;
    for (const d of rows) {
      try {
        if ((await this.session(d.sessionId!, d.stripeAccountId)).payment_status !== 'paid') continue;
        await this.markPaid(d.id, d.clientId);
        paid++;
      } catch (error) {
        logger.warn(`[Acompte] paiement illisible (${d.id}): ${(error as Error).message}`);
      }
    }
    return paid;
  }
}

export const depositService = new DepositService();
