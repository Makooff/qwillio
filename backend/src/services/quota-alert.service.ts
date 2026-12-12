import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { getPlan } from '../config/plans';
import { emailService } from './email.service';
import { discordService } from './discord.service';
import { frontendBaseUrl } from '../utils/urls';
import { formatEur } from '../utils/money';
import { emailLocale, type EmailLang } from '../utils/client-locale';
import { notificationCenter } from './notification-center.service';

// Notify at these usage thresholds. Values are exclusive lower bounds:
// a client at 80.5 % triggers the 80 % notice once, then 95 % once, then
// 100 % once. State is stored on the client record so a run can not
// double-fire on retry or restart.
const THRESHOLDS = [80, 95, 100] as const;
export type Threshold = typeof THRESHOLDS[number];

interface QuotaAlertState {
  month: string;                 // YYYY-MM key
  firedAt: Partial<Record<Threshold, string>>;
}

function monthKey(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function startOfMonthUtc(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

function loadState(client: any, key: string): QuotaAlertState {
  const cfg = (client.vapiConfig as any) || {};
  const raw = cfg.quotaAlert as QuotaAlertState | undefined;
  if (raw && raw.month === key) return raw;
  return { month: key, firedAt: {} };
}

export class QuotaAlertService {
  // Iterate active clients, count calls used this month, notify on threshold.
  // Safe to call from a cron every hour: state is persisted per client so we
  // never double-fire, and clients under 80 % are a no-op.
  async runOnce(now: Date = new Date()): Promise<{ scanned: number; notified: number }> {
    const key = monthKey(now);
    const monthStart = startOfMonthUtc(now);

    const clients = await prisma.client.findMany({
      where: {
        onboardingStatus: 'completed',
        subscriptionStatus: { not: 'cancelled' },
      },
      select: {
        id: true,
        businessName: true,
        contactEmail: true,
        contactName: true,
        planType: true,
        agentLanguage: true,
        country: true,
        monthlyMinutesQuota: true,
        vapiConfig: true,
        userId: true,
        contactPhone: true,
      },
    });

    let notified = 0;

    for (const client of clients) {
      const plan = getPlan(client.planType);
      const quota = client.monthlyMinutesQuota ?? plan.includedMinutes;
      if (!quota) continue;

      // Usage is measured in minutes now (spam excluded — never counts).
      const agg = await prisma.clientCall.aggregate({
        where: {
          clientId: client.id,
          isSpam: false,
          startedAt: { gte: monthStart },
        },
        _sum: { durationSeconds: true },
      });
      const used = Math.round((agg._sum.durationSeconds ?? 0) / 60);

      const pct = Math.floor((used / quota) * 100);
      const state = loadState(client, key);

      /* Les seuils franchis depuis le dernier passage. Un client qui saute de
         70 % à 105 % entre deux passages reçoit UN mail (« quota atteint »),
         pas trois d'affilée: les seuils inférieurs sont marqués sans envoi. */
      const crossed = THRESHOLDS.filter((t) => pct >= t && !state.firedAt[t]);
      if (!crossed.length) continue;

      const stamp = now.toISOString();
      for (const t of crossed) state.firedAt[t] = stamp;

      /* L'état est écrit AVANT l'envoi. Dans l'autre ordre, un plantage ou un
         redémarrage entre l'envoi et l'écriture renvoyait le même mail au
         passage suivant. Un mail perdu sur incident se rattrape par le
         tableau de bord; un mail de facturation reçu deux fois fait croire à
         une double facturation.
         Re-lu juste avant l'écriture: d'autres services écrivent la même
         colonne JSON entre la lecture initiale et ici. */
      const fresh = await prisma.client.findUnique({
        where: { id: client.id },
        select: { vapiConfig: true },
      });
      const freshCfg = (fresh?.vapiConfig as any) || {};
      await prisma.client.update({
        where: { id: client.id },
        data: { vapiConfig: { ...freshCfg, quotaAlert: state } },
      });

      await this.notifyThreshold({
        clientId: client.id,
        client: {
          id: client.id,
          userId: client.userId ?? null,
          contactEmail: client.contactEmail,
          contactPhone: client.contactPhone ?? null,
          vapiConfig: client.vapiConfig,
          agentLanguage: client.agentLanguage,
          country: client.country,
        },
        businessName: client.businessName,
        contactEmail: client.contactEmail,
        contactName: client.contactName || '',
        language: emailLocale(client),
        plan: plan.name,
        quota,
        used,
        threshold: crossed[crossed.length - 1],
        overageRateEur: plan.overagePerMinuteEur,
      });
      notified += 1;
    }

    logger.info(`quota-alert: scanned ${clients.length} clients, notified ${notified}`);
    return { scanned: clients.length, notified };
  }

  private async notifyThreshold(params: {
    clientId: string;
    client?: {
      id: string; userId: string | null; contactEmail: string | null; contactPhone: string | null;
      vapiConfig: unknown; agentLanguage?: string | null; country?: string | null;
    };
    businessName: string;
    contactEmail: string;
    contactName: string;
    language: EmailLang;
    plan: string;
    quota: number;
    used: number;
    threshold: Threshold;
    overageRateEur: number;
  }): Promise<void> {
    const { businessName, contactEmail, contactName, language, plan, quota, used, threshold, overageRateEur } = params;

    /* `/client-dashboard` n'existe pas (voir utils/urls.ts). Le changement de
       forfait se fait depuis la page Facturation, qui affiche aussi la
       consommation: un seul lien utile. */
    const billingUrl = `${frontendBaseUrl()}/dashboard/billing`;
    const upgradeUrl = billingUrl;
    const dashboardUrl = billingUrl;
    const rate = formatEur(overageRateEur);

    const { subject, html: body } = renderQuotaAlert({
      lang: language, businessName, contactName, plan, quota, used, threshold, upgradeUrl, dashboardUrl, rate,
    });

    /* Les préférences de chaque membre décident (95 % suit le choix « 80 % »:
       c'est le même avertissement, plus pressant). Sans fiche complète, le
       contact de la fiche reste joint comme avant. */
    const event = threshold === 100 ? 'quota100' : 'quota80';
    let sentViaCenter = false;
    if (params.client) {
      try {
        await notificationCenter.dispatch(params.client, event, {
          data: { threshold, used, quota },
          link: '/dashboard/billing',
          email: () => ({ subject, html: body }),
        });
        sentViaCenter = true;
      } catch (err) {
        logger.error(`quota-alert: dispatch failed for ${params.clientId}`, err);
      }
    }
    if (!sentViaCenter) {
      try {
        await emailService.send({
          to: contactEmail,
          subject,
          html: body,
          lang: language,
        });
      } catch (err) {
        logger.error(`quota-alert: failed to email ${contactEmail}`, err);
      }
    }

    try {
      await discordService.notify(
        `📊 Quota ${threshold}% — ${businessName} (${plan}) — ${used}/${quota} min`,
      );
    } catch (err) {
      logger.warn(`quota-alert: discord notify failed for ${businessName}`, err);
    }
  }
}

export const quotaAlertService = new QuotaAlertService();

/**
 * Le courriel d'un seuil de quota, dans la langue du client. Pur, pour que
 * chaque langue se teste sans base ni envoi.
 */
export function renderQuotaAlert(p: {
  lang: EmailLang;
  businessName: string;
  contactName: string;
  plan: string;
  quota: number;
  used: number;
  threshold: Threshold;
  upgradeUrl: string;
  dashboardUrl: string;
  rate: string;
}): { subject: string; html: string } {
  const { lang, businessName, contactName, plan, quota, used, threshold, upgradeUrl, dashboardUrl, rate } = p;
  const left = Math.max(0, quota - used);
  const full = threshold === 100;
  const copy = {
    fr: {
      subject: full ? `Quota de minutes atteint pour ${businessName}` : `${threshold}% de votre quota de minutes utilisé`,
      hello: `Bonjour${contactName ? ` ${contactName}` : ''},`,
      intro: full
        ? `Vous avez atteint votre quota mensuel de minutes sur le forfait <strong>${plan}</strong>.`
        : `Vous êtes à <strong>${threshold}%</strong> de votre quota mensuel de minutes sur le forfait <strong>${plan}</strong>.`,
      usage: `Consommation ce mois : ${used} minutes sur ${quota}.`,
      overage: full
        ? `Les minutes supplémentaires de ce mois sont facturées ${rate} la minute, sur votre prochaine facture.`
        : `Il vous reste ${left} minutes incluses ce mois. Au-delà, chaque minute est facturée ${rate}.`,
      view: 'Voir votre consommation',
      upgrade: 'Changer de forfait',
      sign: "L'équipe Qwillio",
    },
    nl: {
      subject: full ? `Belminuten op voor ${businessName}` : `${threshold}% van uw belminuten gebruikt`,
      hello: `Dag${contactName ? ` ${contactName}` : ''},`,
      intro: full
        ? `U hebt uw maandelijkse belminuten in de formule <strong>${plan}</strong> opgebruikt.`
        : `U hebt <strong>${threshold}%</strong> van uw maandelijkse belminuten in de formule <strong>${plan}</strong> gebruikt.`,
      usage: `Verbruik deze maand: ${used} van de ${quota} minuten.`,
      overage: full
        ? `Extra minuten deze maand kosten ${rate} per minuut en komen op uw volgende factuur.`
        : `U hebt deze maand nog ${left} inbegrepen minuten. Daarna kost elke minuut ${rate}.`,
      view: 'Uw verbruik bekijken',
      upgrade: 'Van formule veranderen',
      sign: 'Het Qwillio-team',
    },
    en: {
      subject: full ? `Minute quota reached for ${businessName}` : `${threshold}% of your minute quota used`,
      hello: `Hi${contactName ? ` ${contactName}` : ''},`,
      intro: full
        ? `You have reached your monthly minute quota on the <strong>${plan}</strong> plan.`
        : `You are at <strong>${threshold}%</strong> of your monthly minute quota on the <strong>${plan}</strong> plan.`,
      usage: `Usage this month: ${used} of ${quota} minutes.`,
      overage: full
        ? `Additional minutes this month are billed at ${rate} per minute, on your next invoice.`
        : `You have ${left} included minutes left this month. Beyond that, each minute is billed at ${rate}.`,
      view: 'View your usage',
      upgrade: 'Change your plan',
      sign: 'The Qwillio team',
    },
  }[lang];
  const html = `
      <p>${copy.hello}</p>
      <p>${copy.intro}</p>
      <p>${copy.usage}</p>
      <p>${copy.overage}</p>
      <p>
        <a href="${dashboardUrl}">${copy.view}</a> ·
        <a href="${upgradeUrl}">${copy.upgrade}</a>
      </p>
      <p>${copy.sign}</p>
    `.trim();
  return { subject: copy.subject, html };
}
