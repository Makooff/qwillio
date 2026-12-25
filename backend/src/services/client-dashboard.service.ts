import { capturedMessages } from './captured-messages';
import { isNoCardTrial, trialMinutesUsed } from './trial-no-card.service';
import { SETUP_SERVICE_PRICE_EUR, setupServiceOffered } from '../config/setup-service';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { planFeatures } from '../config/plan-features';
import { getPlan, type BillingPeriod } from '../config/plans';
import { env } from '../config/env';
import { setupCompleteness } from './setup-completeness';
import { knowledgeGapService } from './voice/knowledge-gap.service';
import { phoneForms } from '../utils/phone-forms';
import {
  LEAD_STATUSES,
  clampLeadPage,
  groupLeadCalls,
  leadIdentityKey,
  leadPhoneFilterMatches,
  normalizeLeadPhone,
} from './lead-identity';

export class ClientDashboardService {

  // ═══════════════════════════════════════════════════════════
  // BILLING OVERVIEW - The plan, the quota and the minutes really used
  // ═══════════════════════════════════════════════════════════
  /**
   * What the billing page needs, and nothing else.
   *
   * It exists because the page had no such source: it read
   * `GET /my-dashboard/billing`, which returns a LIST OF PAYMENTS. Every field
   * it asked that array for — `plan`, `minutesUsed`, `isTrial`, `status` — came
   * back `undefined`, so the page fell through to its own defaults and showed
   * every client the Starter plan with a quota bar at zero. Nothing looked
   * broken, which is why it went unnoticed: the defaults were plausible.
   *
   * Minutes are derived, not stored: the quota is consumed by the sum of real
   * call durations for the current month, the same aggregate the overview and
   * the quota alerts use. Spam calls are excluded, as they are everywhere else
   * — a blocked call must not eat the quota it was blocked to protect.
   */
  async getBillingOverview(clientId: string) {
    const client = await prisma.client.findUnique({ where: { id: clientId } });
    if (!client) throw new Error('Client not found');

    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const minutesAgg = await prisma.clientCall.aggregate({
      where: { clientId, isSpam: false, startedAt: { gte: startOfMonth } },
      _sum: { durationSeconds: true },
    });
    const minutesUsed = Math.round((minutesAgg._sum.durationSeconds ?? 0) / 60);

    const plan = getPlan(client.planType);

    return {
      plan: client.planType || plan.id,
      status: client.subscriptionStatus,
      // Nothing on `Client` stores the next charge date, so it comes from
      // Stripe or not at all. A plausible-looking guess (activation date plus a
      // month) is exactly the kind of invented figure this method exists to
      // remove, so `null` is returned and the page hides the line.
      renewalDate: await this.nextRenewalDate(client),
      minutesUsed,
      // The client's own quota wins: it can be negotiated away from the plan's
      // standard allowance, and the catalogue is only the fallback.
      minutesLimit: client.monthlyMinutesQuota || plan.includedMinutes,
      trialEndsAt: client.trialEndDate,
      isTrial: client.isTrial,
      /* Mensuel ou annuel. La page affichait des prix mensuels quelle que soit
         la réalité du client, et n'avait aucun moyen de proposer le passage à
         l'annuel: sans cette valeur, un bouton « passer à l'annuel » ne saurait
         pas s'il doit exister. Le défaut est mensuel, comme partout ailleurs. */
      billingPeriod: (client.vapiConfig as any)?.billingPeriod === 'annual' ? 'annual' : 'monthly',
      /* LA CARTE ENREGISTRÉE. La page annonçait le forfait et son prix, mais
         jamais ce qui allait être débité: le client devait ouvrir le portail
         Stripe pour savoir quelle carte paie son abonnement. Chez Stripe,
         Linear ou ElevenLabs, cette ligne est toujours à l'écran. */
      ...(await this.defaultPaymentMethod(client)),
      /* L'essai SANS carte: le portail affiche le compte à rebours, le plafond
         de minutes et « Ajouter un moyen de paiement ». Les minutes se
         comptent depuis le début de l'essai, c'est ce que le plafond borne. */
      noCardTrial: isNoCardTrial(client),
      ...(isNoCardTrial(client)
        ? {
            trialMinutesUsed: await trialMinutesUsed(client.id, client.trialStartDate),
            trialMinutesLimit: plan.trialMinutes,
          }
        : {}),
      /* L'installation par nos soins: proposée tant qu'elle n'est pas achetée
         et que le propriétaire en a fixé le prix. */
      setupService: {
        offered: setupServiceOffered(),
        priceEur: setupServiceOffered() ? SETUP_SERVICE_PRICE_EUR : null,
        purchased: Boolean(
          await prisma.payment.findFirst({
            where: { clientId, paymentType: 'setup_service', status: 'succeeded' },
            select: { id: true },
          }),
        ),
      },
    };
  }

  /**
   * La carte par défaut du client, telle que Stripe la connaît.
   *
   * Rien n'est stocké chez nous, et c'est volontaire: un numéro tronqué et une
   * date d'expiration recopiés en base seraient une seconde vérité, périmée dès
   * que le client change de carte dans le portail. La source est Stripe, ou
   * rien.
   *
   * L'échec est silencieux, comme pour la date de renouvellement: une panne
   * Stripe ne doit pas emporter la page de facturation.
   */
  private async defaultPaymentMethod(client: any): Promise<{
    paymentMethod: { brand: string; last4: string; expMonth: number; expYear: number } | null;
    /* « Pas de carte » et « Stripe n'a pas répondu » ne se disent pas de la
       même façon au client: le premier appelle une action de sa part, le
       second n'en appelle aucune. Confondus, la page annonçait « aucune carte
       enregistrée » à un client qui en a une, ce qui inquiète pour rien. */
    paymentMethodUnavailable?: boolean;
  }> {
    if (!client.stripeCustomerId) return { paymentMethod: null };
    try {
      const { stripe } = await import('../config/stripe');
      const customer: any = await stripe.customers.retrieve(client.stripeCustomerId, {
        expand: ['invoice_settings.default_payment_method'],
      });
      let pm: any = customer?.invoice_settings?.default_payment_method;
      /* Un client qui n'a jamais changé de carte n'a pas de moyen de paiement
         « par défaut » posé sur sa fiche: la carte vit alors sur l'abonnement.
         Sans ce repli, la ligne restait vide pour la majorité des clients. */
      if (!pm && client.stripeSubscriptionId) {
        const sub: any = await stripe.subscriptions.retrieve(client.stripeSubscriptionId, {
          expand: ['default_payment_method'],
        });
        pm = sub?.default_payment_method;
      }
      if (!pm?.card) return { paymentMethod: null };
      return {
        paymentMethod: {
          brand: pm.card.brand,
          last4: pm.card.last4,
          expMonth: pm.card.exp_month,
          expYear: pm.card.exp_year,
        },
      };
    } catch (error: any) {
      logger.warn(`[BILLING] Stripe payment method unavailable for ${client.id}: ${error.message}`);
      return { paymentMethod: null, paymentMethodUnavailable: true };
    }
  }

  /**
   * The next charge date, straight from Stripe, or null.
   *
   * A trial has no Stripe period yet, so its end date IS the next billing
   * moment and is the honest answer. Any failure here is silent on purpose:
   * a Stripe outage must not take the whole billing page down with it.
   */
  private async nextRenewalDate(client: any): Promise<Date | null> {
    if (client.isTrial && client.trialEndDate) return client.trialEndDate;
    if (!client.stripeSubscriptionId) return null;
    try {
      const { stripe } = await import('../config/stripe');
      const sub: any = await stripe.subscriptions.retrieve(client.stripeSubscriptionId);
      return sub?.current_period_end ? new Date(sub.current_period_end * 1000) : null;
    } catch (error: any) {
      logger.warn(`[BILLING] Stripe renewal date unavailable for ${client.id}: ${error.message}`);
      return null;
    }
  }

  // ═══════════════════════════════════════════════════════════
  // CLIENT OVERVIEW - Main dashboard stats for a specific client
  // ═══════════════════════════════════════════════════════════
  async getClientOverview(clientId: string) {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay() + 1);
    startOfWeek.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    /* Série des 30 derniers jours, pour la courbe de l'aperçu (voir plus bas).
       UTC de bout en bout: la borne etait posee a minuit LOCAL alors que les
       cles sont derivees de `toISOString()`, donc en UTC. Sur un hote qui n'est
       pas en UTC, la serie commencait un jour trop tot et perdait les appels du
       jour courant. */
    const seriesEnd = new Date();
    seriesEnd.setUTCHours(0, 0, 0, 0);
    const seriesStart = new Date(seriesEnd);
    seriesStart.setUTCDate(seriesStart.getUTCDate() - 29);

    /* TOUT part en un seul lot: la fiche client, les compteurs, la série et
       les lacunes ouvertes ne dépendent pas les uns des autres. Les lire en
       trois vagues (fiche, compteurs, puis série et lacunes) coûtait trois
       allers-retours base à chaque ouverture du portail au lieu d'un. */
    const [
      client,
      seriesCalls,
      openGaps,
      totalCallsAllTime,
      callsThisMonth,
      callsToday,
      callsThisWeek,
      totalBookings,
      bookingsThisMonth,
      upcomingBookings,
      leadsThisMonth,
      avgCallDuration,
      sentimentBreakdown,
      spamBlockedThisMonth,
      spamBlockedTotal,
      minutesThisMonthAgg,
    ] = await Promise.all([
      prisma.client.findUnique({ where: { id: clientId } }),
      prisma.clientCall.findMany({
        where: { clientId, isSpam: false, createdAt: { gte: seriesStart } },
        select: { createdAt: true },
      }),
      knowledgeGapService.openCount(clientId),
      // Real-call metrics exclude spam so the client's numbers (and quota) only
      // reflect genuine calls. Spam is surfaced separately below.
      prisma.clientCall.count({ where: { clientId, isSpam: false } }),
      prisma.clientCall.count({ where: { clientId, isSpam: false, createdAt: { gte: startOfMonth } } }),
      prisma.clientCall.count({ where: { clientId, isSpam: false, createdAt: { gte: today } } }),
      prisma.clientCall.count({ where: { clientId, isSpam: false, createdAt: { gte: startOfWeek } } }),
      prisma.clientBooking.count({ where: { clientId } }),
      prisma.clientBooking.count({ where: { clientId, createdAt: { gte: startOfMonth } } }),
      prisma.clientBooking.count({ where: { clientId, bookingDate: { gte: now }, status: 'confirmed' } }),
      prisma.clientCall.count({ where: { clientId, isLead: true, isSpam: false, createdAt: { gte: startOfMonth } } }),
      prisma.clientCall.aggregate({
        where: { clientId, isSpam: false, durationSeconds: { not: null } },
        _avg: { durationSeconds: true },
      }),
      prisma.clientCall.groupBy({
        by: ['sentiment'],
        where: { clientId, isSpam: false, sentiment: { not: null } },
        _count: { id: true },
      }),
      prisma.clientCall.count({ where: { clientId, isSpam: true, createdAt: { gte: startOfMonth } } }),
      prisma.clientCall.count({ where: { clientId, isSpam: true } }),
      // Per-minute billing: minutes used this month = sum of real-call duration.
      prisma.clientCall.aggregate({
        where: { clientId, isSpam: false, startedAt: { gte: startOfMonth } },
        _sum: { durationSeconds: true },
      }),
    ]);
    if (!client) throw new Error('Client not found');

    const minutesUsedThisMonth = Math.round((minutesThisMonthAgg._sum.durationSeconds ?? 0) / 60);

    /* Série des 30 derniers jours, pour la courbe de l'aperçu.
       Elle n'existait pas: le tableau de bord traçait `buildDemoSeries()`, une
       courbe montante écrite en dur, à TOUS les clients. Le libellé disait bien
       « données de démonstration », mais un client paie pour voir SES appels, et
       un prospect à qui on montre l'écran voit une invention.
       Le regroupement se fait en mémoire: Prisma ne sait pas grouper par jour
       sans SQL brut, et trente jours d'appels d'un client tiennent largement.
       La lecture elle-même part avec les compteurs, plus haut. */
    const perDay = new Map<string, number>();
    for (const c of seriesCalls) {
      const key = c.createdAt.toISOString().slice(0, 10);
      perDay.set(key, (perDay.get(key) ?? 0) + 1);
    }
    /* Tous les jours, y compris les vides: sans eux la courbe raccourcirait les
       périodes creuses et mentirait sur la tendance. */
    const dailyCalls: { date: string; count: number }[] = [];
    for (let i = 0; i < 30; i++) {
      const d = new Date(seriesStart);
      d.setUTCDate(seriesStart.getUTCDate() + i);
      const key = d.toISOString().slice(0, 10);
      dailyCalls.push({ date: key, count: perDay.get(key) ?? 0 });
    }

    const sentimentMap: Record<string, number> = {};
    sentimentBreakdown.forEach(s => {
      if (s.sentiment) sentimentMap[s.sentiment] = s._count.id;
    });

    // Onboarding flags derived from existing data — marks steps done
    // as soon as the user has completed them, no separate boolean column.
    const cfg = (client.vapiConfig as any) || {};
    const hasCustomConfig = !!(
      (Array.isArray(cfg.items) && cfg.items.some((i: any) => i?.name)) ||
      (cfg.hours && typeof cfg.hours === 'object') ||
      (typeof cfg.personalityNotes === 'string' && cfg.personalityNotes.trim()) ||
      (typeof cfg.faq === 'string' && cfg.faq.trim())
    );
    const hasTestCall = totalCallsAllTime > 0 || (client.totalCallsMade ?? 0) > 0;

    /* Ce que la réceptionniste SAIT, par métier, et ce qu'on lui a demandé
       sans qu'elle sache répondre. `hasCustomConfig` se cochait dès un seul
       réglage ; ceci dit combien il en manque (13/09/2026). */
    const setup = setupCompleteness(
      { businessType: client.businessType, transferNumber: client.transferNumber, vapiConfig: client.vapiConfig },
      openGaps,
    );

    return {
      setup,
      client: {
        id: client.id,
        businessName: client.businessName,
        businessType: client.businessType,
        planType: client.planType,
        subscriptionStatus: client.subscriptionStatus,
        vapiPhoneNumber: client.vapiPhoneNumber,
        isTrial: client.isTrial,
        trialEndDate: client.trialEndDate,
        monthlyMinutesQuota: client.monthlyMinutesQuota,
        totalCallsMade: client.totalCallsMade,
        monthlyFee: Number(client.monthlyFee || 0),
        setupFee: Number(client.setupFee || 0),
        transferNumber: client.transferNumber || null,
        currency: client.currency,
        activationDate: client.activationDate,
        cancellationDate: client.cancellationDate,
        trialStartDate: client.trialStartDate,
        trialConvertedAt: client.trialConvertedAt,
        contactName: client.contactName,
        contactEmail: client.contactEmail,
        // Onboarding checklist flags
        hasCustomConfig,
        hasTestCall,
        forwardingStatus: client.forwardingStatus,
        forwardingVerifiedAt: client.forwardingVerifiedAt,
        // What this plan includes (packaging labels for display)
        planFeatures: planFeatures(client.planType),
      },
      calls: {
        total: totalCallsAllTime,
        thisMonth: callsThisMonth,
        thisWeek: callsThisWeek,
        today: callsToday,
        avgDuration: Math.round(avgCallDuration._avg.durationSeconds || 0),
      },
      // Per-minute billing: quota is expressed and tracked in minutes.
      minutes: {
        quota: client.monthlyMinutesQuota || 0,
        used: minutesUsedThisMonth,
        percent: client.monthlyMinutesQuota
          ? Math.round((minutesUsedThisMonth / client.monthlyMinutesQuota) * 100)
          : 0,
      },
      bookings: {
        total: totalBookings,
        thisMonth: bookingsThisMonth,
        upcoming: upcomingBookings,
      },
      leads: {
        thisMonth: leadsThisMonth,
      },
      // Trente jours d'appels réels, jour par jour. Vide tant qu'aucun appel
      // n'est arrivé, et l'interface doit alors le dire plutôt qu'inventer.
      dailyCalls,
      spam: {
        blockedThisMonth: spamBlockedThisMonth,
        blockedTotal: spamBlockedTotal,
      },
      sentiment: sentimentMap,
    };
  }

  // ═══════════════════════════════════════════════════════════
  // CALL HISTORY - Paginated list of client calls
  // ═══════════════════════════════════════════════════════════
  async getClientCalls(clientId: string, page = 1, limit = 20, filters?: ClientCallFilters) {
    const where = clientCallsWhere(clientId, filters);

    const [calls, total] = await Promise.all([
      prisma.clientCall.findMany({
        where,
        /* `metadata` reste en base: c'est le journal interne de l'appel
           (métriques de latence, coûts fournisseurs, file de reprise), qui
           pèse souvent plus lourd que le transcript, qu'aucun écran du
           portail ne lit, et qui n'a pas à voyager vers le navigateur d'un
           client. Le transcript, lui, reste: la fiche d'appel l'affiche. */
        omit: { metadata: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.clientCall.count({ where }),
    ]);

    /* Sans résumé : appel en cours, ou contenu effacé (rétention, demande de
       l'appelant). Un message effacé ne doit pas réapparaître ici. */
    const messages = await capturedMessages(clientId, calls.filter(c => c.summary !== null));
    return {
      data: calls.map(c => ({ ...c, message: messages.get(c.id) ?? null })),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Tous les appels qui répondent aux filtres de la page, pour l'export CSV.
   * Même WHERE que la liste (une seule fonction le construit), donc le fichier
   * contient exactement ce que l'écran filtre, sur toutes les pages.
   */
  async exportClientCalls(clientId: string, filters?: ClientCallFilters) {
    return prisma.clientCall.findMany({
      where: clientCallsWhere(clientId, filters),
      orderBy: { createdAt: 'desc' },
      take: EXPORT_MAX_ROWS,
      select: {
        createdAt: true, callerNumber: true, callerName: true, nameCollected: true,
        durationSeconds: true, status: true, sentiment: true, outcome: true,
        isLead: true, leadScore: true, bookingRequested: true, summary: true,
      },
    });
  }

  // ═══════════════════════════════════════════════════════════
  // BOOKINGS - Upcoming & past bookings for client
  // ═══════════════════════════════════════════════════════════
  async getClientBookings(
    clientId: string,
    page = 1,
    limit = 20,
    upcoming = true,
    range?: { from: Date; to: Date },
    /** Recherche libre: nom du client, sujet, ou numéro. */
    q?: string,
    locationId?: string,
  ) {
    const where = clientBookingsWhere(clientId, upcoming, range, q, locationId);
    const search = bookingSearch(q);

    const [bookings, total] = await Promise.all([
      prisma.clientBooking.findMany({
        where,
        /* Une recherche rend le plus RÉCENT d'abord (le rendez-vous à venir
           avant celui de l'an dernier); une plage se lit dans l'ordre du mois. */
        orderBy: search
          ? [{ bookingDate: 'desc' }, { bookingTime: 'desc' }]
          : range ? [{ bookingDate: 'asc' }, { bookingTime: 'asc' }] : { bookingDate: upcoming ? 'asc' : 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.clientBooking.count({ where }),
    ]);

    return {
      data: bookings,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Les rendez-vous que la page affiche (mois, recherche, ou à venir), pour l'export CSV. */
  async exportClientBookings(clientId: string, upcoming = true, range?: { from: Date; to: Date }, q?: string, locationId?: string) {
    return prisma.clientBooking.findMany({
      where: clientBookingsWhere(clientId, upcoming, range, q, locationId),
      orderBy: [{ bookingDate: 'asc' }, { bookingTime: 'asc' }],
      take: EXPORT_MAX_ROWS,
      select: {
        bookingDate: true, bookingTime: true, customerName: true, customerPhone: true,
        customerEmail: true, serviceType: true, status: true, notes: true, createdAt: true,
      },
    });
  }

  // ═══════════════════════════════════════════════════════════
  // LEADS - People who showed interest during calls
  // ═══════════════════════════════════════════════════════════
  /**
   * La liste des leads, GROUPÉE par identité de numéro — pas une ligne par
   * appel. Le symptôme rapporté: un même appelant qui épelle plusieurs noms
   * de test apparaissait autant de fois qu'il avait appelé, et le frontend
   * fusionnait côté client par les 9 derniers chiffres, confondant BE et FR.
   *
   * Le groupement se fait ICI, avant la pagination, sur la règle unique de
   * `lead-identity`: `callerNumber` (identité transport) d'abord, E.164 au
   * pays du tenant, `phoneCollected` seulement en l'absence de numéro
   * transport, et les anonymes restent par appel. Les appels ne sont JAMAIS
   * perdus: chaque ligne expose `callIds`/`callCount` et toutes les dates
   * d'interaction. Le total de pagination compte les groupes, pas les appels.
   */
  async getClientLeads(clientId: string, page = 1, limit = 20, phone?: string, locationId?: string) {
    const groups = await this.getClientLeadGroups(clientId, phone, locationId);
    const { page: p, limit: l } = clampLeadPage(page, limit);
    const total = groups.length;
    const rows = groups.slice((p - 1) * l, (p - 1) * l + l);
    /* Le message le plus récent de la personne, pas forcément du dernier appel :
       quelqu'un qui rappelle sans rien ajouter n'efface pas ce qu'il a laissé. */
    const messages = await capturedMessages(clientId, rows.filter(g => g.summary).flatMap(g => g.callIds.map(id => ({
      id, createdAt: id === g.id ? g.lastInteractionAt : g.firstInteractionAt,
    }))));
    return {
      /* `leadStatus` is the explicit contract for the frontend; `status` stays
         for older consumers. Rows are canonical groups — the frontend must
         NOT re-group: callIds/callCount/identityKey are already correct. */
      data: rows
        .map(g => ({
          ...g,
          message: [...g.callIds].reverse().map(id => messages.get(id)).find(Boolean) ?? null,
          leadStatus: g.status,
          callerName: g.name,
          nameCollected: g.name,
          callerNumber: g.phone,
          emailCollected: g.email,
          createdAt: g.lastInteractionAt,
        })),
      pagination: { total, page: p, limit: l, totalPages: Math.ceil(total / l) },
    };
  }

  /**
   * Tous les groupes de leads du client, filtrés par numéro si demandé. La
   * liste paginée et l'export CSV lisent ici: un export qui regrouperait à sa
   * façon rendrait un autre nombre de leads que l'écran.
   */
  async getClientLeadGroups(clientId: string, phone?: string, locationId?: string) {
    const where: any = { clientId, isLead: true, isSpam: false, status: 'completed' };
    if (locationId) where.locationId = locationId;
    /* La fiche, les appels leads et les contacts ne dépendent pas les uns des
       autres: une seule vague de lectures au lieu de trois à la suite. */
    const [client, leads, contacts] = await Promise.all([
      prisma.client.findUnique({ where: { id: clientId }, select: { id: true, country: true } }),
      prisma.clientCall.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          callerName: true,
          callerNumber: true,
          emailCollected: true,
          nameCollected: true,
          phoneCollected: true,
          summary: true,
          leadScore: true,
          bookingRequested: true,
          bookingDetails: true,
          sentiment: true,
          durationSeconds: true,
          status: true,
          createdAt: true,
          tags: true,
          metadata: true,
        },
      }),
      /* contactId uniquement sur égalité E.164 exacte après normalisation —
         jamais de rapprochement flou. */
      prisma.contact.findMany({
        where: { clientId },
        select: { id: true, phone: true },
      }),
    ]);
    if (!client) throw new Error('Client not found');
    /* Le pays du TENANT donne le contexte de normalisation. 'BE' n'est plus
       qu'un repli legacy quand le client n'a pas de pays enregistré. */
    const country = client.country || 'BE';
    const contactByPhone = new Map<string, string>();
    for (const c of contacts) {
      const normalized = normalizeLeadPhone(c.phone, country);
      if (normalized && !contactByPhone.has(normalized)) contactByPhone.set(normalized, c.id);
    }

    const links = leads.length ? await prisma.activity.findMany({
      where: { clientId, type: 'call', callId: { in: leads.map(c => c.id) } },
      select: { callId: true, contactId: true },
      orderBy: { createdAt: 'desc' },
    }) : [];
    const validContacts = new Set(contacts.map(c => c.id));
    const contactByCall = new Map<string, string>();
    for (const link of links) {
      if (link.callId && validContacts.has(link.contactId) && !contactByCall.has(link.callId)) contactByCall.set(link.callId, link.contactId);
    }
    let groups = groupLeadCalls(leads, country, contactByPhone).map(g => ({
      ...g,
      contactId: [...g.callIds].reverse().map(id => contactByCall.get(id)).find(Boolean)
        ?? (g.phoneCollected ? contactByPhone.get(g.phoneCollected) : undefined) ?? g.contactId,
    }));
    /* Le filtre numérique s'applique à l'identité du groupe, en écriture
       nationale comme internationale, et les identités anonymes n'en sortent
       jamais: un filtre ne peut pas faire fuiter des contacts non concernés. */
    if (phone && phone.trim()) {
      groups = groups.filter(g => leadPhoneFilterMatches(g.phone, phone, country));
    }
    return groups;
  }

  /**
   * PUT /my-dashboard/leads/:id/status — écrit le statut manuel sur toute
   * l'identité groupée, pas sur le seul appel cliqué.
   *
   * Le statut est décidé au niveau GROUPE (`resolveGroupStatus`): un appel
   * plus récent qui ne porte rien ne réinitialise donc jamais une décision
   * manuelle posée sur un appel plus ancien — c'était le défaut du statut
   * stocké en tag par appel. Le contact CRM exactement rattaché (même E.164)
   * est synchronisé sans toucher à ses notes ni à ses tags.
   *
   * L'énumération est validée AVANT toute écriture, et chaque écriture porte
   * le clientId: la portée tenant ne dépend pas d'une vérification séparée.
   */
  async updateLeadStatus(clientId: string, callId: string, status: string) {
    if (!(LEAD_STATUSES as readonly string[]).includes(status)) {
      return { ok: false as const, reason: 'invalid_status' };
    }
    const seed = await prisma.clientCall.findFirst({ where: { id: callId, clientId } });
    if (!seed) return { ok: false as const, reason: 'not_found' };

    const client = await prisma.client.findUnique({ where: { id: clientId }, select: { country: true } });
    const country = client?.country || 'BE';
    const key = leadIdentityKey(seed, country);

    /* Tous les appels leads du tenant; on groupe pour trouver les frères du
       seed. Le where reste tenant-scoped: un identifiant deviné hors scope
       retombe sur `not_found` ou ne rejoint aucun groupe. */
    const siblings = await prisma.clientCall.findMany({
      where: { clientId, isLead: true },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, callerNumber: true, phoneCollected: true,
        tags: true, metadata: true, createdAt: true,
      },
    });
    const group = siblings.filter(c => leadIdentityKey(c, country) === key);
    const targets = group.length > 0 ? group : [{ id: seed.id, tags: seed.tags || [], metadata: seed.metadata } as any];

    for (const target of targets) {
      const meta = (typeof target.metadata === 'object' && target.metadata !== null
        ? target.metadata
        : {}) as Record<string, unknown>;
      await prisma.clientCall.updateMany({
        where: { id: target.id, clientId },
        data: {
          /* Les tags statut anciens sont retirés, le tag manuel est posé;
             les autres tags (urgent, rappel…) sont conservés. */
          tags: {
            set: [
              ...(target.tags || []).filter((t: string) => !(LEAD_STATUSES as readonly string[]).includes(t as any)),
              status,
            ],
          },
          metadata: {
            ...meta,
            manualStatus: { status, updatedAt: new Date().toISOString() },
          },
        },
      });
    }

    /* Synchronisation CRM: uniquement le contact dont le numéro normalisé
       est EXACTEMENT l'identité du groupe, et seul le champ status — les
       notes, tags et métadonnées manuelles du contact ne sont pas touchés. */
    let syncedContactId: string | null = null;
    if (key.startsWith('phone:')) {
      const identity = key.slice('phone:'.length);
      const contacts = await prisma.contact.findMany({
        where: { clientId },
        select: { id: true, phone: true },
      });
      const links = await prisma.activity.findMany({
        where: { clientId, type: 'call', callId: { in: targets.map(t => t.id) } },
        select: { contactId: true },
        orderBy: { createdAt: 'desc' },
      });
      const linked = links.map(link => contacts.find(c => c.id === link.contactId)).find(Boolean);
      const callback = group.map(c => normalizeLeadPhone(c.phoneCollected, country)).find(Boolean) ?? identity;
      const match = linked ?? contacts.find(c => normalizeLeadPhone(c.phone, country) === callback);
      if (match) {
        await prisma.contact.updateMany({
          where: { id: match.id, clientId },
          data: { status },
        });
        syncedContactId = match.id;
      }
    }

    return { ok: true as const, status, updatedCalls: targets.length, contactId: syncedContactId };
  }

  /**
   * PUT /my-dashboard/leads/:id/notes — note manuelle sur l'appel.
   *
   * Stockée dans `metadata.clientNotes` comme avant (le schéma ne change
   * pas), mais la fusion préserve les autres clés du metadata: l'historique
   * de l'appel n'est pas écrasé par une note. Seul un texte est accepté.
   */
  async updateLeadNotes(clientId: string, callId: string, notes: unknown) {
    if (typeof notes !== 'string') return { ok: false as const, reason: 'invalid_notes' };
    const call = await prisma.clientCall.findFirst({ where: { id: callId, clientId } });
    if (!call) return { ok: false as const, reason: 'not_found' };

    const meta = (typeof call.metadata === 'object' && call.metadata !== null
      ? call.metadata
      : {}) as Record<string, unknown>;
    await prisma.clientCall.updateMany({
      where: { id: callId, clientId },
      data: {
        metadata: { ...meta, clientNotes: notes.slice(0, 5000) },
      },
    });
    return { ok: true as const };
  }

  // ═══════════════════════════════════════════════════════════
  // ANALYTICS - Detailed analytics for client dashboard
  // ═══════════════════════════════════════════════════════════
  async getClientAnalytics(clientId: string, days = 30) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    startDate.setHours(0, 0, 0, 0);

    // Daily breakdown
    const dailyStats = await prisma.clientAnalyticsDaily.findMany({
      where: {
        clientId,
        date: { gte: startDate },
      },
      orderBy: { date: 'asc' },
    });

    // Peak hours analysis (from raw call data)
    const calls = await prisma.clientCall.findMany({
      where: {
        clientId,
        createdAt: { gte: startDate },
        startedAt: { not: null },
      },
      select: { startedAt: true, durationSeconds: true, sentiment: true, isLead: true },
    });

    const hourDistribution: Record<number, number> = {};
    const dayDistribution: Record<number, number> = {};

    calls.forEach(call => {
      if (call.startedAt) {
        const hour = call.startedAt.getHours();
        const day = call.startedAt.getDay();
        hourDistribution[hour] = (hourDistribution[hour] || 0) + 1;
        dayDistribution[day] = (dayDistribution[day] || 0) + 1;
      }
    });

    // Conversion rate: leads / total calls
    const totalCalls = calls.length;
    const totalLeads = calls.filter(c => c.isLead).length;
    const conversionRate = totalCalls > 0 ? (totalLeads / totalCalls) * 100 : 0;

    // Average sentiment score
    const sentimentCounts = { positive: 0, neutral: 0, negative: 0 };
    calls.forEach(c => {
      if (c.sentiment === 'positive') sentimentCounts.positive++;
      else if (c.sentiment === 'negative') sentimentCounts.negative++;
      else sentimentCounts.neutral++;
    });

    const satisfactionScore = totalCalls > 0
      ? Math.round(((sentimentCounts.positive * 100) + (sentimentCounts.neutral * 50)) / totalCalls)
      : 0;

    return {
      period: { days, startDate, endDate: new Date() },
      summary: {
        totalCalls,
        totalLeads,
        conversionRate: Math.round(conversionRate * 10) / 10,
        satisfactionScore,
        avgCallDuration: totalCalls > 0
          ? Math.round(calls.reduce((sum, c) => sum + (c.durationSeconds || 0), 0) / totalCalls)
          : 0,
      },
      daily: dailyStats.map(d => ({
        date: d.date,
        calls: d.totalCalls,
        leads: d.leadsGenerated,
        bookings: d.bookingsMade,
        avgDuration: d.avgDuration,
        sentiment: {
          positive: d.sentimentPositive,
          neutral: d.sentimentNeutral,
          negative: d.sentimentNegative,
        },
      })),
      peakHours: hourDistribution,
      peakDays: dayDistribution,
      sentiment: sentimentCounts,
    };
  }

  // ═══════════════════════════════════════════════════════════
  // AGGREGATE DAILY CLIENT ANALYTICS - Called by CRON
  // ═══════════════════════════════════════════════════════════
  async aggregateClientAnalytics() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    // Get all active clients
    const activeClients = await prisma.client.findMany({
      where: { subscriptionStatus: { in: ['active', 'trialing'] } },
      select: { id: true, businessName: true },
    });

    let aggregated = 0;

    for (const client of activeClients) {
      try {
        const calls = await prisma.clientCall.findMany({
          where: {
            clientId: client.id,
            createdAt: { gte: today, lt: tomorrow },
          },
        });

        if (calls.length === 0) continue;

        const totalDuration = calls.reduce((sum, c) => sum + (c.durationSeconds || 0), 0);
        const answered = calls.filter(c => c.status === 'completed').length;
        const missed = calls.filter(c => c.status === 'missed' || c.status === 'no-answer').length;
        const leads = calls.filter(c => c.isLead).length;
        const emails = calls.filter(c => c.emailCollected).length;
        const bookings = calls.filter(c => c.bookingRequested).length;
        const positive = calls.filter(c => c.sentiment === 'positive').length;
        const neutral = calls.filter(c => c.sentiment === 'neutral').length;
        const negative = calls.filter(c => c.sentiment === 'negative').length;

        await prisma.clientAnalyticsDaily.upsert({
          where: { clientId_date: { clientId: client.id, date: today } },
          update: {
            totalCalls: calls.length,
            answeredCalls: answered,
            missedCalls: missed,
            totalDuration,
            avgDuration: calls.length > 0 ? Math.round(totalDuration / calls.length) : 0,
            leadsGenerated: leads,
            bookingsMade: bookings,
            emailsCollected: emails,
            sentimentPositive: positive,
            sentimentNeutral: neutral,
            sentimentNegative: negative,
          },
          create: {
            clientId: client.id,
            date: today,
            totalCalls: calls.length,
            answeredCalls: answered,
            missedCalls: missed,
            totalDuration,
            avgDuration: calls.length > 0 ? Math.round(totalDuration / calls.length) : 0,
            leadsGenerated: leads,
            bookingsMade: bookings,
            emailsCollected: emails,
            sentimentPositive: positive,
            sentimentNeutral: neutral,
            sentimentNegative: negative,
          },
        });

        aggregated++;
      } catch (error) {
        logger.error(`Failed to aggregate analytics for client ${client.businessName}:`, error);
      }
    }

    if (aggregated > 0) {
      logger.info(`[ANALYTICS] Aggregated daily stats for ${aggregated} client(s)`);
    }

    return aggregated;
  }
}

/**
 * Les écritures d'un même numéro dans la base: `normalizeNumber` ne garde que
 * les chiffres (clé d'attribution et de mémoire), les appels plus anciens ont
 * pu être écrits avec le « + ». Chercher les deux, jamais l'une.
 */
/**
 * Les conditions d'une recherche de rendez-vous: le nom du client, le sujet,
 * et le numéro. `null` quand il n'y a rien à chercher, pour que l'appelant
 * retombe sur son mois plutôt que sur la base entière.
 *
 * Le numéro se cherche sur ses CHIFFRES seuls: il est stocké tantôt
 * « 32483620980 », tantôt « +32483620980 », et l'utilisateur tape ce qu'il a
 * sous les yeux (« 0483 62 »). Comparer les chaînes telles quelles ne
 * trouverait qu'une écriture sur trois. Deux chiffres ne suffisent pas: ils
 * ramèneraient la moitié de la base.
 */
export function bookingSearch(q?: string | null): Array<Record<string, unknown>> | null {
  const term = String(q ?? '').trim();
  if (term.length < 2) return null;
  const or: Array<Record<string, unknown>> = [
    { customerName: { contains: term, mode: 'insensitive' } },
    { serviceType: { contains: term, mode: 'insensitive' } },
  ];
  const digits = term.replace(/\D/g, '');
  if (digits.length >= 3) {
    or.push({ customerPhone: { contains: digits } });
    /* Un numéro belge dicté « 0483… » est stocké « 32483… »: le zéro initial
       remplace l'indicatif. Sans cette seconde forme, taper son propre numéro
       tel qu'on l'écrit ne trouve rien. */
    if (digits.startsWith('0') && digits.length >= 4) or.push({ customerPhone: { contains: digits.slice(1) } });
  }
  return or;
}

/**
 * Un export porte au plus ce nombre de lignes. Au-delà, le fichier ne
 * s'ouvrirait plus confortablement dans un tableur et la requête tiendrait la
 * base trop longtemps; l'export des données complètes (RGPD) reste le JSON.
 */
export const EXPORT_MAX_ROWS = 10_000;

/** Les filtres de la page Appels, partagés par la liste et l'export. */
export interface ClientCallFilters {
  status?: string;
  sentiment?: string;
  isLead?: boolean;
  isSpam?: boolean;
  startDate?: Date;
  endDate?: Date;
  /** Les appels d'UN numéro, sous ses deux écritures (chiffres seuls, ou avec +). */
  phone?: string;
  /** Recherche libre: nom, numéro ou résumé, sur TOUS les appels et non sur la page chargée. */
  q?: string;
  /** Les appels d'UN site (multi-sites), déjà validé en uuid par l'appelant. */
  locationId?: string;
}

/**
 * Le WHERE de la page Appels, écrit une fois. `clientId` en tête, toujours:
 * c'est le jeton qui le fournit, jamais la requête.
 */
export function clientCallsWhere(clientId: string, filters?: ClientCallFilters): Record<string, any> {
  const where: Record<string, any> = { clientId };
  if (filters?.status) where.status = filters.status;
  if (filters?.sentiment) where.sentiment = filters.sentiment;
  if (filters?.phone) where.callerNumber = { in: phoneForms(filters.phone) };
  if (filters?.isLead !== undefined) where.isLead = filters.isLead;
  if (filters?.locationId) where.locationId = filters.locationId;
  // Default view hides spam; pass isSpam=true to see the spam-only list.
  where.isSpam = filters?.isSpam === true;
  if (filters?.startDate || filters?.endDate) {
    where.createdAt = {};
    if (filters.startDate) where.createdAt.gte = filters.startDate;
    if (filters.endDate) where.createdAt.lte = filters.endDate;
  }
  const search = callSearch(filters?.q);
  if (search) where.OR = search;
  return where;
}

/**
 * La recherche d'appels, côté SERVEUR. Elle filtrait la seule page chargée
 * (vingt appels): un appel de la semaine dernière répondait « aucun
 * résultat ». Même règle que les rendez-vous pour le numéro, cherché sur ses
 * chiffres, avec la forme sans zéro initial.
 */
export function callSearch(q?: string | null): Array<Record<string, unknown>> | null {
  const term = String(q ?? '').trim();
  if (term.length < 2) return null;
  const or: Array<Record<string, unknown>> = [
    { callerName: { contains: term, mode: 'insensitive' } },
    { nameCollected: { contains: term, mode: 'insensitive' } },
    { summary: { contains: term, mode: 'insensitive' } },
  ];
  const digits = term.replace(/\D/g, '');
  if (digits.length >= 3) {
    or.push({ callerNumber: { contains: digits } });
    if (digits.startsWith('0') && digits.length >= 4) or.push({ callerNumber: { contains: digits.slice(1) } });
  }
  return or;
}

/** Le WHERE de la page Rendez-vous, partagé par la liste et l'export. */
export function clientBookingsWhere(
  clientId: string,
  upcoming = true,
  range?: { from: Date; to: Date },
  q?: string,
  locationId?: string,
): Record<string, any> {
  const where: Record<string, any> = { clientId };
  if (locationId) where.locationId = locationId;
  const search = bookingSearch(q);
  /* Une RECHERCHE traverse les mois: chercher « Dupont » dans le seul mois
     affiché rendrait « aucun résultat » alors que le rendez-vous existe en
     novembre, et c'est exactement le piège que le filtre par numéro des
     pages Appels et Leads a déjà coûté. La plage et « à venir » sont donc
     ignorées tant qu'une recherche est posée; seuls les annulés sortent. */
  if (search) {
    where.OR = search;
    where.status = { not: 'cancelled' };
  } else if (range) {
    /* Une PLAGE (le calendrier du portail, 15/09/2026): tous les rendez-vous
       du mois, passés compris, sauf les annulés. « À venir » reste le défaut
       des autres lecteurs. */
    where.bookingDate = { gte: range.from, lte: range.to };
    where.status = { not: 'cancelled' };
  } else if (upcoming) {
    where.bookingDate = { gte: new Date() };
    where.status = 'confirmed';
  }
  return where;
}

export { phoneForms } from '../utils/phone-forms';

export const clientDashboardService = new ClientDashboardService();
