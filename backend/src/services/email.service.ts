import { resend } from '../config/resend';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { PACKAGES } from '../types';
import { PLANS } from '../config/plans';

/* La duree d'essai vient de `PLANS`, jamais d'un nombre ecrit ici. */
const ESSAI_JOURS = PLANS.solo.trialDays;
import { formatDate } from '../utils/helpers';
import { formatEur } from '../utils/money';
import { brandWrap, brandTitle, brandText, brandButton, brandList, brandSmall, brandLink } from './email-template';
import {
  brandHighlight,
  renderQuoteTemplate, renderFollowUpTemplate, renderWelcomeTemplate,
  renderTrialWelcomeTemplate, renderTrialEndingTemplate, renderTrialExpiredTemplate,
  renderCallback3MonthsTemplate, renderBookingReminderTemplate, renderRescheduleTemplate,
  renderPasswordResetTemplate,
  renderEmailChangeTemplate,
  type Lang,
} from './email-renderers';

/**
 * La langue d'un e-mail, quand l'appelant n'en a pas fourni.
 *
 * Le défaut valait « français », hérité d'un lancement québécois qui n'est plus
 * le marché. Conséquence relevée le 11/09/2026: le portail répondait en anglais
 * au même client dont les e-mails arrivaient en français, parce que les deux
 * surfaces tranchaient la question chacune dans leur coin.
 *
 * Le repli reste le français, mais il ne DEVRAIT plus servir: tout appelant qui
 * connaît le client passe par `emailLocale(client)`, la règle partagée. Ce
 * défaut n'est là que pour les envois qui ne visent aucun client connu, une
 * réinitialisation de mot de passe sur une adresse inconnue par exemple.
 */
function L(lang?: Lang): Lang {
  return lang === 'en' || lang === 'nl' ? lang : 'fr';
}

export class EmailService {
  /**
   * Generate unsubscribe link for a given email address
   */
  private getUnsubscribeUrl(email: string): string {
    const token = Buffer.from(email).toString('base64url');
    return `${env.API_BASE_URL}/api/unsubscribe/${token}`;
  }

  /**
   * Inject unsubscribe link into rendered HTML.
   * Injects before the closing body tag when present; otherwise appends,
   * so fragment HTML (e.g. quota alert emails) still gets the footer.
   */
  private injectUnsubscribeLink(html: string, email: string, lang?: Lang): string {
    const url = this.getUnsubscribeUrl(email);
    /* Le libellé suit la langue du courriel: celle passée, sinon l'attribut
       `lang` que pose `brandWrap`. Un courriel néerlandais ne finit plus sur
       un mot anglais. */
    const docLang = lang ?? (/<html lang="(fr|nl|en)"/.exec(html)?.[1] as Lang | undefined);
    const label = docLang === 'fr' ? 'Se désabonner' : docLang === 'nl' ? 'Uitschrijven' : 'Unsubscribe';
    const footer = `<div style="text-align:center;padding:12px 0 28px 0;background:#FDFCFC;"><a href="${url}" style="color:#777169;font-family:'Outfit',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:11px;text-decoration:underline;">${label}</a></div>`;
    if (html.includes('</body>')) {
      return html.replace('</body>', `${footer}</body>`);
    }
    return `${html}${footer}`;
  }

  /**
   * Send an ad-hoc transactional email. Use only for messages that do not
   * have a dedicated typed helper below — quota alerts, one-off notifications,
   * admin escalations. Wraps the raw HTML with the standard unsubscribe footer.
   */
  /* `from` est réservé aux appelants qui tiennent leur PROPRE liste fermée
     d'expéditeurs (la prospection manuelle). Sans lui, l'adresse de la
     plateforme s'applique, comme avant. */
  async send(data: { to: string; subject: string; html: string; replyTo?: string; from?: string; tags?: { name: string; value: string }[]; lang?: Lang; attachments?: { filename: string; path?: string; content?: Buffer }[] }) {
    const html = this.injectUnsubscribeLink(data.html, data.to, data.lang);
    try {
      const result = await resend.emails.send({
        from: data.from ?? env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: data.subject,
        html,
        replyTo: data.replyTo ?? env.RESEND_REPLY_TO,
        headers: { 'List-Unsubscribe': `<${this.getUnsubscribeUrl(data.to)}>` },
        tags: data.tags,
        ...(data.attachments?.length ? { attachments: data.attachments } : {}),
      });
      /* Resend ne lève pas sur un refus HTTP: elle le rend dans `error`.
         Le prendre pour un succès annonçait « envoyé » pour un e-mail qui ne
         partait jamais — le succès fictif du support. On lève une erreur
         SANITISÉE: le message brut du fournisseur peut nommer la clé API, et
         il ne doit pas franchir la frontière de la route. */
      if (result.error) {
        logger.error(`ad-hoc email to ${data.to} rejected by provider: ${result.error.name ?? 'unknown'}`);
        throw new Error('email_send_failed');
      }
      logger.info(`ad-hoc email sent to ${data.to} (ID: ${result.data?.id})`);
      return { ok: true, id: result.data?.id };
    } catch (err) {
      logger.error(`ad-hoc email to ${data.to} failed:`, err);
      throw err;
    }
  }

  async sendQuoteEmail(data: {
    to: string;
    contactName: string;
    businessName: string;
    packageType: string;
    setupPrice: number;
    monthlyPrice: number;
    features: string[];
    validUntil: Date;
    paymentLink: string;
    quoteId: string;
    lang?: Lang;
  }) {
    const lang = L(data.lang);
    const rawHtml = renderQuoteTemplate(data);
    const html = this.injectUnsubscribeLink(rawHtml, data.to);

    try {
      const result = await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: lang === 'nl' ? `Uw offerte van Qwillio - ${data.businessName}` : lang === 'fr' ? `Votre devis Qwillio - ${data.businessName}` : `Your Qwillio Quote - ${data.businessName}`,
        html,
        replyTo: env.RESEND_REPLY_TO,
        headers: { 'List-Unsubscribe': `<${this.getUnsubscribeUrl(data.to)}>` },
        tags: [
          { name: 'campaign', value: 'quote' },
          { name: 'package', value: data.packageType },
        ],
      });

      logger.info(`Quote email sent to ${data.to} (ID: ${result.data?.id})`);
      return result;
    } catch (error) {
      logger.error('Failed to send quote email:', error);
      throw error;
    }
  }

  async sendFollowUpEmail(data: {
    to: string;
    contactName: string;
    businessName: string;
    packageName: string;
    monthlyPrice: number;
    setupPrice: number;
    paymentLink: string;
    type: 'day1' | 'day3' | 'day7';
    lang?: Lang;
  }) {
    const lang = L(data.lang);
    const rawHtml = renderFollowUpTemplate(data);
    const html = this.injectUnsubscribeLink(rawHtml, data.to);
    const subjects: Record<string, string> = lang === 'nl'
      ? {
          day1: `${data.contactName}, uw voorstel staat nog klaar`,
          day3: `Nog 4 dagen voor uw aanbod van Qwillio - ${data.businessName}`,
          day7: `Laatste kans: uw aanbod loopt vandaag af`,
        }
      : lang === 'fr'
      ? {
          day1: `${data.contactName}, votre proposition est toujours disponible`,
          day3: `Plus que 4 jours pour votre offre Qwillio - ${data.businessName}`,
          day7: `DERNIÈRE CHANCE - Votre offre expire aujourd'hui !`,
        }
      : {
          day1: `${data.contactName}, your proposal is still available`,
          day3: `Only 4 days left for your Qwillio offer - ${data.businessName}`,
          day7: `LAST CHANCE - Your offer expires today!`,
        };

    try {
      const result = await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: subjects[data.type],
        html,
        replyTo: env.RESEND_REPLY_TO,
        headers: { 'List-Unsubscribe': `<${this.getUnsubscribeUrl(data.to)}>` },
        tags: [
          { name: 'campaign', value: `followup_${data.type}` },
        ],
      });

      logger.info(`Follow-up ${data.type} email sent to ${data.to}`);
      return result;
    } catch (error) {
      logger.error(`Failed to send follow-up ${data.type} email:`, error);
      throw error;
    }
  }

  async sendWelcomeEmail(data: {
    to: string;
    contactName: string;
    businessName: string;
    planType: string;
    vapiPhoneNumber: string;
    dashboardUrl: string;
    lang?: Lang;
  }) {
    const lang = L(data.lang);
    const rawHtml = renderWelcomeTemplate(data);
    const html = this.injectUnsubscribeLink(rawHtml, data.to);

    try {
      const result = await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: lang === 'nl' ? `Welkom bij Qwillio - ${data.businessName}` : lang === 'fr' ? `Bienvenue chez Qwillio - ${data.businessName} !` : `Welcome to Qwillio - ${data.businessName}!`,
        html,
        replyTo: env.RESEND_REPLY_TO,
        tags: [{ name: 'campaign', value: 'welcome' }],
      });

      logger.info(`Welcome email sent to ${data.to}`);
      return result;
    } catch (error) {
      logger.error('Failed to send welcome email:', error);
      throw error;
    }
  }

  async sendTrialWelcomeEmail(data: {
    to: string;
    contactName: string;
    businessName: string;
    packageType: string;
    trialEndDate: Date;
    trialMinutes: number;
    lang?: Lang;
  }) {
    const lang = L(data.lang);
    const rawHtml = renderTrialWelcomeTemplate(data);
    const html = this.injectUnsubscribeLink(rawHtml, data.to);

    try {
      const result = await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: lang === 'nl' ? `Uw gratis proefperiode bij Qwillio loopt - ${data.businessName}` : lang === 'fr' ? `Votre essai gratuit Qwillio est actif - ${data.businessName} !` : `Your free Qwillio trial is active - ${data.businessName}!`,
        html,
        replyTo: env.RESEND_REPLY_TO,
        tags: [
          { name: 'campaign', value: 'trial_welcome' },
          { name: 'package', value: data.packageType },
        ],
      });

      logger.info(`Trial welcome email sent to ${data.to} (ID: ${result.data?.id})`);
      return result;
    } catch (error) {
      logger.error('Failed to send trial welcome email:', error);
      throw error;
    }
  }

  async sendTrialEndingEmail(data: {
    to: string;
    contactName: string;
    businessName: string;
    packageType: string;
    daysLeft: number;
    trialEndDate: Date;
    paymentLink: string;
    monthlyPrice: number;
    lang?: Lang;
  }) {
    const lang = L(data.lang);
    const rawHtml = renderTrialEndingTemplate(data);
    const html = this.injectUnsubscribeLink(rawHtml, data.to);
    const subjects: Record<number, string> = lang === 'nl'
      ? {
          7: `${data.contactName}, nog 7 dagen gratis proefperiode`,
          1: `MORGEN eindigt uw gratis proefperiode - ${data.businessName}`,
        }
      : lang === 'fr'
      ? {
          7: `${data.contactName}, plus que 7 jours d'essai gratuit !`,
          1: `DEMAIN votre essai gratuit se termine - ${data.businessName}`,
        }
      : {
          7: `${data.contactName}, only 7 days left in your free trial!`,
          1: `TOMORROW your free trial ends - ${data.businessName}`,
        };

    try {
      const result = await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: subjects[data.daysLeft] || (lang === 'nl' ? `Uw gratis proefperiode loopt binnenkort af` : lang === 'fr' ? `Votre essai gratuit se termine bientôt` : `Your free trial is ending soon`),
        html,
        replyTo: env.RESEND_REPLY_TO,
        tags: [
          { name: 'campaign', value: `trial_ending_${data.daysLeft}d` },
        ],
      });

      logger.info(`Trial ending (${data.daysLeft}d) email sent to ${data.to}`);
      return result;
    } catch (error) {
      logger.error(`Failed to send trial ending email:`, error);
      throw error;
    }
  }

  /** La tâche « installation par nos soins » pour l'équipe Qwillio (ADMIN_EMAIL). */
  async sendAdminSetupTaskEmail(data: { details: string }) {
    const html = brandWrap({
      lang: 'fr',
      title: 'Installation par nos soins à faire',
      body: [
        brandTitle('Installation par nos soins à faire'),
        brandText(data.details.split('\n').map((l) => l.replace(/</g, '&lt;')).join('<br>')),
      ].join(''),
    });
    await resend.emails.send({
      from: env.RESEND_FROM_EMAIL,
      to: env.ADMIN_EMAIL,
      subject: 'Installation par nos soins à faire',
      html,
      tags: [{ name: 'campaign', value: 'setup_service_task' }],
    });
  }

  async sendTrialExpiredEmail(data: {
    to: string;
    contactName: string;
    businessName: string;
    packageType: string;
    paymentLink: string;
    monthlyPrice: number;
    lang?: Lang;
  }) {
    const lang = L(data.lang);
    const rawHtml = renderTrialExpiredTemplate(data);
    const html = this.injectUnsubscribeLink(rawHtml, data.to);

    try {
      const result = await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: lang === 'nl' ? `Uw gratis proefperiode is afgelopen - ${data.businessName}` : lang === 'fr' ? `Votre essai gratuit est terminé - ${data.businessName}` : `Your free trial has ended - ${data.businessName}`,
        html,
        replyTo: env.RESEND_REPLY_TO,
        tags: [
          { name: 'campaign', value: 'trial_expired' },
        ],
      });

      logger.info(`Trial expired email sent to ${data.to}`);
      return result;
    } catch (error) {
      logger.error('Failed to send trial expired email:', error);
      throw error;
    }
  }

  async sendCallback3MonthsEmail(data: {
    to: string;
    contactName: string;
    businessName: string;
    lang?: Lang;
  }) {
    const lang = L(data.lang);
    const rawHtml = renderCallback3MonthsTemplate(data);
    const html = this.injectUnsubscribeLink(rawHtml, data.to);

    try {
      const result = await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: lang === 'nl' ? `${data.contactName}, nieuws van Qwillio` : lang === 'fr' ? `${data.contactName}, ça fait un moment ! Des nouvelles de Qwillio` : `${data.contactName}, it's been a while! News from Qwillio`,
        html,
        replyTo: env.RESEND_REPLY_TO,
        tags: [{ name: 'campaign', value: 'callback_3months' }],
      });

      logger.info(`3-month callback email sent to ${data.to}`);
      return result;
    } catch (error) {
      logger.error('Failed to send 3-month callback email:', error);
      throw error;
    }
  }

  // ═══════════════════════════════════════════════════════════
  // ONBOARDING EMAIL - Welcome + form link + dashboard link
  // ═══════════════════════════════════════════════════════════
  async sendOnboardingEmail(data: {
    to: string; contactName: string; businessName: string; businessType: string;
    planType: string; isTrial: boolean; trialEndDate: Date | null;
    formUrl: string; dashboardUrl: string; vapiPhoneNumber: string;
    lang?: Lang;
  }) {
    const lang = L(data.lang);
    const pkg = PACKAGES[data.planType] || PACKAGES.basic;
    const html = lang === 'nl'
      ? (() => {
          const planLabel = data.isTrial ? `gratis proefperiode van ${ESSAI_JOURS} dagen` : `formule ${pkg.name}`;
          return brandWrap({
            lang,
            title: 'Stel uw AI-receptionist in',
            preheader: `Uw ${planLabel} voor ${data.businessName} is nu actief.`,
            body: [
              brandTitle('Welkom bij Qwillio'),
              brandText(`Dag ${data.contactName}, uw <strong>${planLabel}</strong> voor <strong>${data.businessName}</strong> is nu actief.`),
              brandHighlight('Uw AI-nummer', data.vapiPhoneNumber, 22),
              brandText('Drie korte stappen:'),
              brandList([
                '<strong>Vul uw instellingsformulier in</strong> (5 min), zodat uw AI-receptionist juist antwoordt.',
                `<strong>Test het.</strong> Bel naar ${data.vapiPhoneNumber} en hoor hoe uw receptionist opneemt.`,
                `<strong>Open uw dashboard</strong> via ${brandLink('uw dashboard', data.dashboardUrl)} om uw oproepen op te volgen en instellingen aan te passen.`,
              ]),
              brandButton('Formulier invullen', data.formUrl),
              data.isTrial && data.trialEndDate
                ? brandSmall(`Uw gratis proefperiode eindigt op <strong>${formatDate(data.trialEndDate, 'nl')}</strong>. Tot dan betaalt u niets.`)
                : '',
              brandSmall('Na de installatie krijgt u een persoonlijke rondleiding in video. Het Qwillio-team'),
            ].join(''),
          });
        })()
      : lang === 'fr'
      ? (() => {
          const planLabel = data.isTrial ? 'essai gratuit de 7 jours' : `forfait ${pkg.name}`;
          return brandWrap({
            lang,
            title: 'Configurez votre réceptionniste IA',
            preheader: `Votre ${planLabel} pour ${data.businessName} est maintenant actif.`,
            body: [
              brandTitle('Bienvenue chez Qwillio'),
              brandText(`Bonjour ${data.contactName}, votre <strong>${planLabel}</strong> pour <strong>${data.businessName}</strong> est maintenant actif.`),
              brandHighlight('Votre numéro IA', data.vapiPhoneNumber, 22),
              brandText('Trois étapes rapides :'),
              brandList([
                '<strong>Complétez votre formulaire de configuration</strong> (5 min) pour que votre IA réponde avec précision.',
                `<strong>Testez-la.</strong> Appelez le ${data.vapiPhoneNumber} pour écouter votre IA en action.`,
                `<strong>Ouvrez votre tableau de bord</strong> sur ${brandLink('votre tableau de bord', data.dashboardUrl)} pour suivre vos appels et ajuster les réglages.`,
              ]),
              brandButton('Compléter le formulaire', data.formUrl),
              data.isTrial && data.trialEndDate
                ? brandSmall(`Votre essai gratuit se termine le <strong>${formatDate(data.trialEndDate, 'fr')}</strong>. Aucun paiement avant.`)
                : '',
              brandSmall('Après la configuration, vous recevrez une vidéo de présentation personnalisée. L\'équipe Qwillio'),
            ].join(''),
          });
        })()
      : (() => {
          const planLabel = data.isTrial ? `${ESSAI_JOURS}-day free trial` : `${pkg.name} plan`;
          return brandWrap({
            lang,
            title: 'Set up your AI receptionist',
            preheader: `Your ${planLabel} for ${data.businessName} is now active.`,
            body: [
              brandTitle('Welcome to Qwillio'),
              brandText(`Hi ${data.contactName}, your <strong>${planLabel}</strong> for <strong>${data.businessName}</strong> is now active.`),
              brandHighlight('Your AI phone number', data.vapiPhoneNumber, 22),
              brandText('Three quick steps:'),
              brandList([
                '<strong>Complete your setup form</strong> (5 min) so your AI can answer accurately.',
                `<strong>Test it.</strong> Call ${data.vapiPhoneNumber} to hear your AI in action.`,
                `<strong>Open your dashboard</strong> at ${brandLink('your dashboard', data.dashboardUrl)} to track calls and tweak settings.`,
              ]),
              brandButton('Complete setup form', data.formUrl),
              data.isTrial && data.trialEndDate
                ? brandSmall(`Your free trial ends on <strong>${formatDate(data.trialEndDate, 'en')}</strong>. No payment until then.`)
                : '',
              brandSmall('After setup, you will receive a personalized walkthrough video. The Qwillio Team'),
            ].join(''),
          });
        })();
    try {
      await resend.emails.send({
        from: env.RESEND_FROM_EMAIL, to: data.to,
        subject: lang === 'nl'
          ? `Welkom bij Qwillio: we stellen uw AI-receptionist voor ${data.businessName} in`
          : lang === 'fr'
          ? `Bienvenue chez Qwillio - configurons votre réceptionniste IA pour ${data.businessName}`
          : `Welcome to Qwillio - let's set up your AI receptionist for ${data.businessName}`,
        html, replyTo: env.RESEND_REPLY_TO,
        tags: [{ name: 'campaign', value: 'onboarding_welcome' }],
      });
      logger.info(`Onboarding email sent to ${data.to}`);
    } catch (error) { logger.error('Failed to send onboarding email:', error); throw error; }
  }

  // ═══════════════════════════════════════════════════════════
  // LOOM VIDEO EMAIL - After onboarding form completed
  // ═══════════════════════════════════════════════════════════
  async sendLoomVideoEmail(data: { to: string; contactName: string; businessName: string; dashboardUrl: string; lang?: Lang; }) {
    const lang = L(data.lang);
    const html = lang === 'nl'
      ? brandWrap({
          lang,
          title: 'Uw installatie is klaar',
          preheader: 'Uw AI-receptionist is volledig op maat ingesteld.',
          body: [
            brandTitle('Uw installatie is klaar'),
            brandText(`Dag ${data.contactName}, uw AI-receptionist voor <strong>${data.businessName}</strong> is nu volledig ingesteld met de gegevens van uw zaak.`),
            brandButton('Mijn dashboard openen', data.dashboardUrl),
            brandText('Iemand van ons team neemt een persoonlijke rondleiding in video op: u ontvangt ze binnen 24 uur.'),
            brandText('Uw AI-receptionist kent nu:'),
            brandList([
              'Uw openingsuren en adres',
              'Uw diensten, prijzen en veelgestelde vragen',
              'Hoe afspraken bij u gemaakt worden',
              'Wat te doen bij dringende oproepen',
              'De eigenheden van uw sector',
            ]),
            brandSmall('Het Qwillio-team'),
          ].join(''),
        })
      : lang === 'fr'
      ? brandWrap({
          lang,
          title: 'Votre configuration est terminée',
          preheader: 'Votre réceptionniste IA est entièrement personnalisée.',
          body: [
            brandTitle('Votre configuration est terminée'),
            brandText(`Bonjour ${data.contactName}, votre réceptionniste IA pour <strong>${data.businessName}</strong> est maintenant entièrement configurée avec les informations de votre entreprise.`),
            brandButton('Ouvrir mon tableau de bord', data.dashboardUrl),
            brandText("Un membre de l'équipe enregistre une vidéo de présentation personnalisée : vous la recevrez sous 24 heures."),
            brandText('Votre IA connaît désormais :'),
            brandList([
              'Vos horaires et votre emplacement',
              'Vos services, tarifs et FAQ',
              'Vos protocoles de réservation',
              'La gestion des appels urgents',
              'Les spécificités de votre secteur',
            ]),
            brandSmall('L\'équipe Qwillio'),
          ].join(''),
        })
      : brandWrap({
          lang,
          title: 'Your setup is complete',
          preheader: 'Your AI receptionist is fully personalized.',
          body: [
            brandTitle('Your setup is complete'),
            brandText(`Hi ${data.contactName}, your AI receptionist for <strong>${data.businessName}</strong> is now fully configured with your business information.`),
            brandButton('Open my dashboard', data.dashboardUrl),
            brandText("A teammate is recording a personalized walkthrough video: you'll receive it within 24 hours."),
            brandText('Your AI now knows:'),
            brandList([
              'Business hours & location',
              'Services, pricing and FAQ',
              'Booking protocols',
              'Urgent call handling',
              'Industry-specific knowledge',
            ]),
            brandSmall('The Qwillio Team'),
          ].join(''),
        });
    try {
      await resend.emails.send({
        from: env.RESEND_FROM_EMAIL, to: data.to,
        subject: lang === 'nl' ? `Uw AI-receptionist staat klaar - ${data.businessName}` : lang === 'fr' ? `Votre réceptionniste IA est prête - ${data.businessName}` : `Your AI receptionist is ready - ${data.businessName}`,
        html, replyTo: env.RESEND_REPLY_TO,
        tags: [{ name: 'campaign', value: 'loom_video' }],
      });
      logger.info(`Loom video email sent to ${data.to}`);
    } catch (error) { logger.error('Failed to send Loom video email:', error); }
  }

  // ═══════════════════════════════════════════════════════════
  // TRIAL END INVOICE - Stats + invoice + payment link
  // ═══════════════════════════════════════════════════════════
  async sendTrialEndInvoiceEmail(data: {
    to: string; contactName: string; businessName: string; planType: string;
    packageName: string; monthlyPrice: number; setupPrice: number;
    paymentLink: string; dashboardUrl: string;
    trialStats: { totalCalls: number; totalBookings: number; totalLeads: number };
    lang?: Lang;
  }) {
    const lang = L(data.lang);
    /* Aucun frais d'installation n'existe dans la grille (`config/plans.ts`):
       `setupPrice` reste accepté pour ne pas casser les appelants, mais il
       n'est plus ni affiché ni ajouté au premier paiement. */
    const total = data.monthlyPrice;
    const html = lang === 'nl'
      ? brandWrap({
          lang,
          title: 'Resultaten van uw proefperiode en factuur',
          preheader: `Overzicht van uw proefperiode voor ${data.businessName}, plus de eerste betaling.`,
          body: [
            brandTitle('Resultaten van uw proefperiode'),
            brandText(`Dag ${data.contactName}, uw proefperiode van ${ESSAI_JOURS} dagen voor <strong>${data.businessName}</strong> is afgelopen. Dit heeft uw AI-receptionist gedaan:`),
            brandList([
              `<strong>${data.trialStats.totalCalls}</strong> oproepen beantwoord`,
              `<strong>${data.trialStats.totalBookings}</strong> afspraken gemaakt`,
              `<strong>${data.trialStats.totalLeads}</strong> leads genoteerd`,
            ]),
            brandText(`Factuur voor de formule <strong>${data.packageName}</strong>:`),
            brandList([
              `Maandabonnement: <strong>${formatEur(data.monthlyPrice)}/maand</strong>`,
            ]),
            brandHighlight('Eerste betaling', formatEur(total), 28),
            brandButton('Abonneren en mijn AI-receptionist houden', data.paymentLink),
            brandSmall('Zonder betaling binnen 7 dagen worden uw AI-receptionist en de toegang tot het dashboard uitgeschakeld. Het Qwillio-team'),
          ].join(''),
        })
      : lang === 'fr'
      ? brandWrap({
          lang,
          title: 'Vos résultats d\'essai et votre facture',
          preheader: `Bilan de fin d'essai pour ${data.businessName} + premier paiement.`,
          body: [
            brandTitle('Vos résultats d\'essai'),
            brandText(`Bonjour ${data.contactName}, votre essai de ${ESSAI_JOURS} jours pour <strong>${data.businessName}</strong> est terminé. Voici ce que votre IA a accompli :`),
            brandList([
              `<strong>${data.trialStats.totalCalls}</strong> appels traités`,
              `<strong>${data.trialStats.totalBookings}</strong> rendez-vous créés`,
              `<strong>${data.trialStats.totalLeads}</strong> leads captés`,
            ]),
            brandText(`Facture pour le forfait <strong>${data.packageName}</strong> :`),
            brandList([
              `Abonnement mensuel : <strong>${formatEur(data.monthlyPrice)}/mois</strong>`,
            ]),
            brandHighlight('Premier paiement', formatEur(total), 28),
            brandButton('M\'abonner et garder mon IA', data.paymentLink),
            brandSmall('Sans paiement sous 7 jours, votre réceptionniste IA et l\'accès au tableau de bord seront désactivés. Marie, Qwillio'),
          ].join(''),
        })
      : brandWrap({
          lang,
          title: 'Your trial results & invoice',
          preheader: `Recap of your ${ESSAI_JOURS}-day trial for ${data.businessName}, plus the first payment.`,
          body: [
            brandTitle('Your trial results'),
            brandText(`Hi ${data.contactName}, your ${ESSAI_JOURS}-day trial for <strong>${data.businessName}</strong> has ended. Here is what your AI accomplished:`),
            brandList([
              `<strong>${data.trialStats.totalCalls}</strong> calls handled`,
              `<strong>${data.trialStats.totalBookings}</strong> bookings created`,
              `<strong>${data.trialStats.totalLeads}</strong> leads captured`,
            ]),
            brandText(`Invoice for the <strong>${data.packageName}</strong> plan:`),
            brandList([
              `Monthly subscription: <strong>${formatEur(data.monthlyPrice)}/mo</strong>`,
            ]),
            brandHighlight('First payment', formatEur(total), 28),
            brandButton('Subscribe & keep my AI', data.paymentLink),
            brandSmall('Without payment within 7 days, your AI receptionist and dashboard access will be deactivated. Ashley, Qwillio'),
          ].join(''),
        });
    try {
      await resend.emails.send({
        from: env.RESEND_FROM_EMAIL, to: data.to,
        subject: lang === 'nl' ? `Resultaten van uw proefperiode + factuur - ${data.businessName}` : lang === 'fr' ? `Résultats d'essai + facture - ${data.businessName}` : `Trial results + invoice - ${data.businessName}`,
        html, replyTo: env.RESEND_REPLY_TO,
        tags: [{ name: 'campaign', value: 'trial_end_invoice' }],
      });
      logger.info(`Trial end invoice sent to ${data.to}`);
    } catch (error) { logger.error('Failed to send trial end invoice:', error); throw error; }
  }

  // ═══════════════════════════════════════════════════════════
  // ACCOUNT DEACTIVATED EMAIL - 7 days no payment
  // ═══════════════════════════════════════════════════════════
  async sendAccountDeactivatedEmail(data: { to: string; contactName: string; businessName: string; lang?: Lang; }) {
    const lang = L(data.lang);
    const reactivateMail = `mailto:${env.RESEND_REPLY_TO}?subject=${lang === 'fr' ? 'Reactivation' : lang === 'nl' ? 'Heractivering' : 'Reactivate'}%20${encodeURIComponent(data.businessName)}`;
    const html = lang === 'nl'
      ? brandWrap({
          lang,
          title: 'Account uitgeschakeld',
          preheader: `Uw account bij Qwillio voor ${data.businessName} is uitgeschakeld.`,
          body: [
            brandTitle('Account uitgeschakeld'),
            brandText(`Dag ${data.contactName}, uw AI-receptionist van Qwillio voor <strong>${data.businessName}</strong> is uitgeschakeld omdat de betaling uitbleef.`),
            brandText('Wat dat betekent:'),
            brandList([
              'De AI-receptionist neemt niet meer op',
              'De toegang tot het dashboard is ingetrokken',
              'Herinneringen en analyses staan op pauze',
            ]),
            brandButton('Contact opnemen om te heractiveren', reactivateMail),
            brandSmall('We bewaren uw instellingen 30 dagen, daarna worden ze definitief verwijderd. Het Qwillio-team'),
          ].join(''),
        })
      : lang === 'fr'
      ? brandWrap({
          lang,
          title: 'Compte désactivé',
          preheader: `Votre compte Qwillio pour ${data.businessName} a été désactivé.`,
          body: [
            brandTitle('Compte désactivé'),
            brandText(`Bonjour ${data.contactName}, votre réceptionniste IA Qwillio pour <strong>${data.businessName}</strong> a été désactivée pour défaut de paiement.`),
            brandText('Ce que cela signifie :'),
            brandList([
              'Réceptionniste IA arrêtée',
              'Accès au tableau de bord révoqué',
              'Rappels et analyses en pause',
            ]),
            brandButton('Nous contacter pour réactiver', reactivateMail),
            brandSmall('Votre configuration est conservée 30 jours, puis supprimée définitivement. Marie, Qwillio'),
          ].join(''),
        })
      : brandWrap({
          lang,
          title: 'Account deactivated',
          preheader: `Your Qwillio account for ${data.businessName} has been deactivated.`,
          body: [
            brandTitle('Account deactivated'),
            brandText(`Hi ${data.contactName}, your Qwillio AI receptionist for <strong>${data.businessName}</strong> has been deactivated due to non-payment.`),
            brandText('What this means:'),
            brandList([
              'AI receptionist stopped',
              'Dashboard access revoked',
              'Reminders & analytics paused',
            ]),
            brandButton('Contact us to reactivate', reactivateMail),
            brandSmall('Your configuration is saved for 30 days, then permanently deleted. Ashley, Qwillio'),
          ].join(''),
        });
    try {
      await resend.emails.send({
        from: env.RESEND_FROM_EMAIL, to: data.to,
        subject: lang === 'nl' ? `Account uitgeschakeld - ${data.businessName}` : lang === 'fr' ? `Compte désactivé - ${data.businessName}` : `Account deactivated - ${data.businessName}`,
        html, tags: [{ name: 'campaign', value: 'account_deactivated' }],
      });
    } catch (error) { logger.error('Failed to send deactivation email:', error); }
  }

  // ═══════════════════════════════════════════════════════════
  // PAYMENT LINK AFTER CONTRACT SIGNATURE
  // ═══════════════════════════════════════════════════════════
  async sendPaymentLinkAfterSignature(data: {
    to: string;
    contactName: string;
    businessName: string;
    packageType: string;
    setupFee: number;
    monthlyFee: number;
    paymentLink: string;
    lang?: Lang;
  }) {
    const lang = L(data.lang);
    /* Même raison que la facture de fin d'essai: aucun frais d'installation
       dans la grille, `setupFee` est ignoré. */
    const total = data.monthlyFee;
    const html = lang === 'nl'
      ? brandWrap({
          lang,
          title: 'Contract ondertekend',
          preheader: `Nog één stap om ${data.businessName} te activeren.`,
          body: [
            brandTitle('Contract ondertekend'),
            brandText(`Dag ${data.contactName}, uw dienstverleningsovereenkomst voor <strong>${data.businessName}</strong> is ondertekend. Nog één stap: rond de betaling af en uw AI-receptionist wordt meteen actief.`),
            brandText('Uw formule:'),
            brandList([
              `Formule <strong>${data.packageType.toUpperCase()}</strong>`,
              `Maandelijks: <strong>${formatEur(data.monthlyFee)}/maand</strong>`,
            ]),
            brandHighlight('Eerste betaling', formatEur(total), 28),
            brandButton('Betaling afronden', data.paymentLink),
            brandSmall('Zodra de betaling binnen is, stellen we uw AI-receptionist in en mailen we u binnen enkele minuten uw gegevens. Het Qwillio-team'),
          ].join(''),
        })
      : lang === 'fr'
      ? brandWrap({
          lang,
          title: 'Contrat signé',
          preheader: `Une dernière étape pour activer ${data.businessName}.`,
          body: [
            brandTitle('Contrat signé'),
            brandText(`Bonjour ${data.contactName}, votre entente de service pour <strong>${data.businessName}</strong> a été signée. Une dernière étape : complétez le paiement pour activer votre réceptionniste IA immédiatement.`),
            brandText('Votre forfait :'),
            brandList([
              `Forfait <strong>${data.packageType.toUpperCase()}</strong>`,
              `Mensuel : <strong>${formatEur(data.monthlyFee)}/mois</strong>`,
            ]),
            brandHighlight('Premier paiement', formatEur(total), 28),
            brandButton('Compléter le paiement', data.paymentLink),
            brandSmall("Dès réception du paiement, nous configurons votre réceptionniste IA et vous envoyons vos détails d'intégration en quelques minutes. L'équipe Qwillio"),
          ].join(''),
        })
      : brandWrap({
          lang,
          title: 'Contract signed',
          preheader: `One last step to activate ${data.businessName}.`,
          body: [
            brandTitle('Contract signed'),
            brandText(`Hi ${data.contactName}, your service agreement for <strong>${data.businessName}</strong> has been signed. One last step: complete payment to activate your AI receptionist immediately.`),
            brandText('Your plan:'),
            brandList([
              `<strong>${data.packageType.toUpperCase()}</strong> package`,
              `Monthly: <strong>${formatEur(data.monthlyFee)}/mo</strong>`,
            ]),
            brandHighlight('First payment', formatEur(total), 28),
            brandButton('Complete payment', data.paymentLink),
            brandSmall("Once payment clears, we'll set up your AI receptionist and email your onboarding details within minutes. The Qwillio Team"),
          ].join(''),
        });
    try {
      await resend.emails.send({
        from: env.RESEND_FROM_EMAIL, to: data.to,
        subject: lang === 'nl' ? `Contract ondertekend: rond uw installatie af voor ${data.businessName}` : lang === 'fr' ? `Contrat signé : complétez votre configuration pour ${data.businessName}` : `Contract signed: complete your setup for ${data.businessName}`,
        html, replyTo: env.RESEND_REPLY_TO,
        tags: [{ name: 'campaign', value: 'contract_signed_payment' }],
      });
      logger.info(`Payment link after signature email sent to ${data.to}`);
    } catch (error) { logger.error('Failed to send payment link after signature email:', error); }
  }

  // ═══════════════════════════════════════════════════════════
  // PAYMENT FAILED EMAIL - Notify client to update payment
  // ═══════════════════════════════════════════════════════════
  async sendPaymentFailedEmail(data: { to: string; contactName: string; businessName: string; amount: number; paymentLink?: string | null; lang?: Lang; }) {
    const lang = L(data.lang);
    const html = lang === 'nl'
      ? brandWrap({
          lang,
          title: 'Probleem met uw betaling',
          preheader: `Werk uw betaalmethode bij zodat ${data.businessName} actief blijft.`,
          body: [
            brandTitle('Probleem met uw betaling'),
            brandText(`Dag ${data.contactName}, we konden uw betaling van <strong>${formatEur(data.amount)}</strong> voor ${data.businessName} niet verwerken.`),
            data.paymentLink ? brandButton('Betaalmethode bijwerken', data.paymentLink) : '',
            brandText('Uw AI-receptionist is nog actief, maar werk uw betaalmethode bij om een onderbreking te vermijden.'),
            !data.paymentLink
              ? brandText('Stripe probeert de betaling over enkele dagen automatisch opnieuw. Wilt u uw kaart nu al bijwerken? Antwoord op deze e-mail en we sturen u een beveiligde link.')
              : '',
            brandText('Vaak voorkomende redenen voor een geweigerde betaling:'),
            brandList(['Vervallen kaart', 'Onvoldoende saldo', 'Kaart geblokkeerd door uw bank', 'Verouderd facturatieadres']),
            brandSmall('Het Qwillio-team'),
          ].join(''),
        })
      : lang === 'fr'
      ? brandWrap({
          lang,
          title: 'Problème de paiement',
          preheader: `Mettez à jour votre moyen de paiement pour garder ${data.businessName} actif.`,
          body: [
            brandTitle('Problème de paiement'),
            brandText(`Bonjour ${data.contactName}, nous n'avons pas pu traiter votre paiement de <strong>${formatEur(data.amount)}</strong> pour ${data.businessName}.`),
            data.paymentLink ? brandButton('Mettre à jour le paiement', data.paymentLink) : '',
            brandText('Votre réceptionniste IA est encore active, mais nous avons besoin que vous mettiez à jour votre moyen de paiement pour éviter toute interruption de service.'),
            !data.paymentLink
              ? brandText('Stripe réessaiera automatiquement le paiement dans quelques jours. Pour mettre à jour votre carte maintenant, répondez à ce courriel et nous vous enverrons un lien sécurisé.')
              : '',
            brandText('Raisons fréquentes d\'un paiement refusé :'),
            brandList(['Carte expirée', 'Fonds insuffisants', 'Carte bloquée par votre banque', 'Adresse de facturation périmée']),
            brandSmall('L\'équipe Qwillio'),
          ].join(''),
        })
      : brandWrap({
          lang,
          title: 'Payment issue',
          preheader: `Update your payment method to keep ${data.businessName} active.`,
          body: [
            brandTitle('Payment issue'),
            brandText(`Hi ${data.contactName}, we were unable to process your payment of <strong>${formatEur(data.amount)}</strong> for ${data.businessName}.`),
            data.paymentLink
              ? brandButton('Update payment method', data.paymentLink)
              : '',
            brandText('Your AI receptionist is still active, but we need you to update your payment method to avoid any service interruption.'),
            !data.paymentLink
              ? brandText('Stripe will automatically retry the payment in a few days. If you\'d like to update your card now, reply to this email and we\'ll send a secure link.')
              : '',
            brandText('Common reasons for failed payments:'),
            brandList(['Expired credit card', 'Insufficient funds', 'Card blocked by your bank', 'Outdated billing address']),
            brandSmall('The Qwillio Team'),
          ].join(''),
        });
    try {
      await resend.emails.send({
        from: env.RESEND_FROM_EMAIL, to: data.to,
        subject: lang === 'nl' ? `Betaling mislukt - ${data.businessName}` : lang === 'fr' ? `Paiement refusé - ${data.businessName}` : `Payment failed - ${data.businessName}`,
        html, replyTo: env.RESEND_REPLY_TO,
        tags: [{ name: 'campaign', value: 'payment_failed' }],
      });
      logger.info(`Payment failed email sent to ${data.to}`);
    } catch (error) { logger.error('Failed to send payment failed email:', error); }
  }

  // ═══════════════════════════════════════════════════════════
  // BOOKING REMINDER EMAIL - Sent 24h before appointment
  // (For the client's customers, not for our prospects)
  // ═══════════════════════════════════════════════════════════
  async sendBookingReminderEmail(data: {
    to: string;
    customerName: string;
    businessName: string;
    bookingDate: Date;
    bookingTime: string;
    serviceType: string;
    specialRequests: string | null;
    businessPhone: string;
    lang?: Lang;
  }) {
    const lang = L(data.lang);
    const html = renderBookingReminderTemplate(data);
    try {
      await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: lang === 'nl' ? `Herinnering: uw afspraak bij ${data.businessName} morgen` : lang === 'fr' ? `Rappel : votre rendez-vous chez ${data.businessName} demain` : `Reminder: Your appointment at ${data.businessName} tomorrow`,
        html,
        tags: [{ name: 'campaign', value: 'booking_reminder' }],
      });
      logger.info(`Booking reminder email sent to ${data.to}`);
    } catch (error) {
      logger.error(`Failed to send booking reminder to ${data.to}:`, error);
      throw error;
    }
  }

  // ═══════════════════════════════════════════════════════════
  // RESCHEDULE EMAIL - Sent when a customer no-shows
  // ═══════════════════════════════════════════════════════════
  async sendRescheduleEmail(data: {
    to: string;
    customerName: string;
    businessName: string;
    originalDate: Date;
    businessPhone: string;
    lang?: Lang;
  }) {
    const lang = L(data.lang);
    const html = renderRescheduleTemplate(data);
    try {
      await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: lang === 'nl' ? `We hebben u gemist bij ${data.businessName}: maak een nieuwe afspraak` : lang === 'fr' ? `On vous a manqué chez ${data.businessName} - Reprenons rendez-vous !` : `We missed you at ${data.businessName} - Let's reschedule!`,
        html,
        tags: [{ name: 'campaign', value: 'reschedule' }],
      });
      logger.info(`Reschedule email sent to ${data.to}`);
    } catch (error) {
      logger.error(`Failed to send reschedule email to ${data.to}:`, error);
    }
  }

  // ═══════════════════════════════════════════════════════════
  // EMAIL CONFIRMATION — Sent 30s after call to verify address
  // ═══════════════════════════════════════════════════════════
  async sendEmailConfirmation(data: {
    to: string;
    contactName: string;
    businessName: string;
    prospectId: string;
    lang?: Lang;
  }): Promise<{ success: boolean; emailId?: string }> {
    const lang = L(data.lang);
    const demoUrl = `${env.FRONTEND_URL?.split(',')[0] || 'https://qwillio.com'}/demo.html`;
    const html = lang === 'nl'
      ? brandWrap({
          lang,
          title: 'Bedankt voor het gesprek',
          preheader: `Uw demo van Qwillio voor ${data.businessName}, 2 minuten.`,
          body: [
            brandTitle('Bedankt voor het gesprek'),
            brandText(`Dag ${data.contactName || ''}, fijn dat we over <strong>${data.businessName}</strong> konden praten. Zoals beloofd: een korte demo van 2 minuten van uw AI-receptionist aan het werk.`.replace('Dag ,', 'Dag,')),
            brandButton('Demo bekijken', demoUrl),
            brandSmall('Zo weten we ook dat we het juiste adres hebben: u hoeft niets te doen. We nemen binnenkort opnieuw contact op. Het Qwillio-team'),
          ].join(''),
        })
      : lang === 'fr'
      ? brandWrap({
          lang,
          title: 'Merci pour votre échange avec Marie',
          preheader: `Votre démo Qwillio de 2 minutes pour ${data.businessName}.`,
          body: [
            brandTitle('Merci pour votre échange'),
            brandText(`Bonjour ${data.contactName || 'à vous'}, ravie d'avoir discuté de <strong>${data.businessName}</strong>. Comme promis, voici une courte démo de 2 minutes de votre réceptionniste IA en action.`),
            brandButton('Voir la démo', demoUrl),
            brandSmall(`Ceci confirme aussi que nous avons la bonne adresse : aucune action requise. Nous reviendrons vers vous bientôt avec plus de détails. Marie, Qwillio`),
          ].join(''),
        })
      : brandWrap({
          lang,
          title: 'Thanks for chatting with Ashley',
          preheader: `Your 2-minute Qwillio demo for ${data.businessName}.`,
          body: [
            brandTitle('Thanks for chatting'),
            brandText(`Hi ${data.contactName || 'there'}, great talking with you about <strong>${data.businessName}</strong>. As promised, here is a quick 2-minute demo of your AI receptionist in action.`),
            brandButton('Watch the demo', demoUrl),
            brandSmall(`This also confirms we have the right address for you: no action needed. We'll follow up with more details soon. Ashley, Qwillio`),
          ].join(''),
        });

    try {
      const result = await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: lang === 'nl'
          ? `Bedankt voor het gesprek${data.contactName ? `, ${data.contactName}` : ''}. Hier is uw demo`
          : lang === 'fr'
          ? `Merci pour votre échange, ${data.contactName || ''} ! Voici votre démo`
          : `Thanks for chatting, ${data.contactName || 'there'}! Here's your demo`,
        html,
        replyTo: env.RESEND_REPLY_TO,
        tags: [
          { name: 'campaign', value: 'email_confirmation' },
          { name: 'prospect_id', value: data.prospectId },
        ],
      });

      logger.info(`Confirmation email sent to ${data.to} (ID: ${result.data?.id})`);
      return { success: true, emailId: result.data?.id || undefined };
    } catch (error) {
      logger.error('Failed to send confirmation email:', error);
      return { success: false };
    }
  }
  // ═══════════════════════════════════════════════════════════
  // ACCOUNT CONFIRMATION — Sent on signup to verify email
  // ═══════════════════════════════════════════════════════════
  async sendPasswordResetEmail(data: {
    to: string;
    name: string;
    resetUrl: string;
    lang?: Lang;
  }): Promise<{ success: boolean }> {
    const lang = L(data.lang);
    const firstName = (data.name || '').split(' ')[0] || data.name;
    const html = renderPasswordResetTemplate({ firstName, resetUrl: data.resetUrl, lang });
    try {
      await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: lang === 'nl' ? 'Stel uw wachtwoord van Qwillio opnieuw in' : lang === 'fr' ? 'Réinitialisez votre mot de passe Qwillio' : 'Reset your Qwillio password',
        html,
        replyTo: env.RESEND_REPLY_TO,
        tags: [{ name: 'campaign', value: 'password_reset' }],
      });
      logger.info(`Password reset email sent to ${data.to}`);
      return { success: true };
    } catch (error) {
      logger.error('Failed to send password reset email:', error);
      return { success: false };
    }
  }

  /**
   * Le lien de confirmation d'un CHANGEMENT d'adresse, envoyé à la nouvelle.
   *
   * Le résultat est RENDU à l'appelant, pas avalé: la route doit pouvoir dire
   * « nous n'avons pas pu envoyer le courriel » plutôt qu'un succès menteur qui
   * laisserait le client attendre un lien qui n'arrivera jamais.
   */
  async sendEmailChangeEmail(data: {
    to: string;
    name: string;
    confirmUrl: string;
    lang?: Lang;
  }): Promise<{ success: boolean }> {
    const lang = L(data.lang);
    const firstName = (data.name || '').split(' ')[0] || data.name;
    const html = renderEmailChangeTemplate({ firstName, newEmail: data.to, confirmUrl: data.confirmUrl, lang });
    try {
      await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: lang === 'nl' ? 'Bevestig uw nieuwe adres bij Qwillio' : lang === 'fr' ? 'Confirmez votre nouvelle adresse Qwillio' : 'Confirm your new Qwillio address',
        html,
        replyTo: env.RESEND_REPLY_TO,
        tags: [{ name: 'campaign', value: 'email_change' }],
      });
      logger.info(`Email change confirmation sent to ${data.to}`);
      return { success: true };
    } catch (error) {
      logger.error('Failed to send email change confirmation:', error);
      return { success: false };
    }
  }

  async sendConfirmationEmail(data: {
    to: string;
    name: string;
    confirmUrl: string;
    lang?: Lang;
  }): Promise<{ success: boolean; emailId?: string }> {
    const lang = L(data.lang);
    const firstName = data.name.split(' ')[0] || data.name;

    const html = lang === 'nl'
      ? brandWrap({
          lang,
          title: 'Bevestig uw account bij Qwillio',
          preheader: 'Eén klik om uw gratis proefperiode te starten.',
          body: [
            brandTitle('Bevestig uw e-mailadres'),
            brandText(`Dag ${firstName}, bedankt voor uw inschrijving bij Qwillio. Bevestig uw e-mailadres om uw account te activeren en uw gratis proefperiode te starten.`),
            brandButton('Mijn e-mailadres bevestigen', data.confirmUrl),
            brandSmall(`Of plak deze link in uw browser:<br><span style="word-break:break-all;color:#44403B;">${data.confirmUrl}</span>`),
            brandSmall('Hebt u dit account niet zelf aangemaakt? Dan mag u deze e-mail negeren.'),
          ].join(''),
        })
      : lang === 'fr'
      ? brandWrap({
          lang,
          title: 'Confirmez votre compte Qwillio',
          preheader: 'Un clic pour activer votre essai gratuit.',
          body: [
            brandTitle('Confirmez votre courriel'),
            brandText(`Bonjour ${firstName}, merci de votre inscription à Qwillio. Confirmez votre courriel pour activer votre compte et démarrer votre essai gratuit.`),
            brandButton('Confirmer mon courriel', data.confirmUrl),
            brandSmall(`Ou collez ce lien dans votre navigateur :<br><span style="word-break:break-all;color:#44403B;">${data.confirmUrl}</span>`),
            brandSmall("Si vous n'êtes pas à l'origine de ce compte, vous pouvez ignorer ce courriel."),
          ].join(''),
        })
      : brandWrap({
          lang,
          title: 'Confirm your Qwillio account',
          preheader: 'One click to activate your free trial.',
          body: [
            brandTitle('Confirm your email'),
            brandText(`Hi ${firstName}, thanks for signing up for Qwillio. Confirm your email to activate your account and start your free trial.`),
            brandButton('Confirm my email', data.confirmUrl),
            brandSmall(`Or paste this link into your browser:<br><span style="word-break:break-all;color:#44403B;">${data.confirmUrl}</span>`),
            brandSmall("If you didn't create this account, you can safely ignore this email."),
          ].join(''),
        });

    try {
      const result = await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: lang === 'nl' ? 'Bevestig uw account bij Qwillio' : lang === 'fr' ? 'Confirmez votre compte Qwillio' : 'Confirm your Qwillio account',
        html,
        replyTo: env.RESEND_REPLY_TO,
        tags: [
          { name: 'campaign', value: 'account_confirmation' },
        ],
      });

      logger.info(`Account confirmation email sent to ${data.to} (ID: ${result.data?.id})`);
      return { success: true, emailId: result.data?.id || undefined };
    } catch (error) {
      logger.error('Failed to send account confirmation email:', error);
      return { success: false };
    }
  }
  async sendDigestEmail(data: { to: string; contactName: string; businessName: string; totalEmails: number; urgent: number; appointment: number; payment: number; autoReplied: number; needsReview: number }) {
    const dashboardUrl = `${env.FRONTEND_URL?.split(',')[0] || 'https://qwillio.com'}/dashboard/agent/email`;
    const rawHtml = brandWrap({
      /* Ce courriel n'a pas de paramètre de langue et son corps est écrit en
         français de bout en bout: le pied de page l'est donc aussi. */
      lang: 'fr',
      title: `${data.businessName} : Daily Email Digest`,
      preheader: `Résumé des dernières 24h pour ${data.businessName}.`,
      body: [
        brandTitle('Récap des dernières 24h'),
        brandText(`Bonjour ${data.contactName}, voici le résumé de vos emails pour <strong>${data.businessName}</strong>.`),
        brandHighlight('Emails reçus', String(data.totalEmails), 32),
        brandList([
          `<strong>${data.urgent}</strong> urgents`,
          `<strong>${data.appointment}</strong> rendez-vous`,
          `<strong>${data.payment}</strong> paiements`,
          `<strong>${data.autoReplied}</strong> traités automatiquement`,
          `<strong>${data.needsReview}</strong> en attente de votre revue`,
        ]),
        brandButton('Voir dans le dashboard', dashboardUrl),
        brandSmall('Qwillio AI'),
      ].join(''),
    });
    const html = this.injectUnsubscribeLink(rawHtml, data.to);
    try {
      await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        subject: `${data.businessName} : Daily Email Digest`,
        html,
        replyTo: env.RESEND_REPLY_TO,
        headers: { 'List-Unsubscribe': `<${this.getUnsubscribeUrl(data.to)}>` },
        tags: [{ name: 'campaign', value: 'digest' }],
      });
      return { success: true };
    } catch (error) {
      logger.error('Failed to send digest email:', error);
      return { success: false };
    }
  }
  async sendRegistrationInvite(data: { to: string; contactName: string; businessName: string; registrationUrl: string; recommendedPlan: string; lang?: Lang }) {
    try {
      const lang = L(data.lang);
      const planNames: Record<string, string> = { starter: 'Starter', pro: 'Pro', enterprise: 'Enterprise' };
      const planName = planNames[data.recommendedPlan] || 'Pro';
      const rawHtml = lang === 'nl'
        ? brandWrap({
            lang,
            title: 'Uw AI-receptionist staat klaar',
            preheader: `${ESSAI_JOURS} dagen gratis voor ${data.businessName}.`,
            body: [
              brandTitle('Uw AI-receptionist staat klaar'),
              brandText(`Dag ${data.contactName}, fijn dat we even konden praten. Qwillio neemt uw inkomende oproepen dag en nacht op: beantwoordt vragen, maakt afspraken en noteert leads, terwijl u met uw zaak bezig bent.`),
              brandText(`Voor <strong>${data.businessName}</strong> raden we de formule <strong>${planName}</strong> aan. Uw eerste ${ESSAI_JOURS} dagen zijn gratis. Kaart nodig bij inschrijving, op elk moment opzegbaar.`),
              brandHighlight('Gratis proefperiode', `${ESSAI_JOURS} dagen`, 28),
              brandButton('Mijn gratis proefperiode starten', data.registrationUrl),
              brandSmall('De installatie duurt minder dan 5 minuten. Het Qwillio-team'),
            ].join(''),
          })
        : lang === 'fr'
        ? brandWrap({
            lang,
            title: 'Votre réceptionniste IA est prête',
            preheader: `${ESSAI_JOURS} jours gratuits pour ${data.businessName}.`,
            body: [
              brandTitle('Votre IA est prête'),
              brandText(`Bonjour ${data.contactName}, ravie de notre échange. Qwillio gère vos appels entrants 24 h/24 : répond aux questions, prend les rendez-vous et qualifie les leads pendant que vous vous concentrez sur votre entreprise.`),
              brandText(`Nous recommandons le forfait <strong>${planName}</strong> pour <strong>${data.businessName}</strong>. Vos ${ESSAI_JOURS} premiers jours sont gratuits. Carte requise à l'inscription, annulable à tout moment.`),
              brandHighlight('Essai gratuit', `${ESSAI_JOURS} jours`, 28),
              brandButton('Démarrer mon essai gratuit', data.registrationUrl),
              brandSmall('La configuration prend moins de 5 minutes. Marie, Qwillio IA'),
            ].join(''),
          })
        : brandWrap({
            lang,
            title: 'Your AI receptionist is ready',
            preheader: `${ESSAI_JOURS} days free for ${data.businessName}.`,
            body: [
              brandTitle('Your AI is ready'),
              brandText(`Hi ${data.contactName}, great speaking with you. Qwillio handles your incoming calls 24/7: answering questions, booking appointments and qualifying leads while you focus on your business.`),
              brandText(`We recommend the <strong>${planName}</strong> plan for <strong>${data.businessName}</strong>. Your first ${ESSAI_JOURS} days are completely free. Cancel anytime before they end.`),
              brandHighlight('Free trial', `${ESSAI_JOURS} days`, 28),
              brandButton('Start your free trial', data.registrationUrl),
              brandSmall('Setup takes less than 5 minutes. Card required at sign-up, nothing is charged during the trial. Ashley, Qwillio AI'),
            ].join(''),
          });
      const html = this.injectUnsubscribeLink(rawHtml, data.to);

      await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: data.to,
        replyTo: env.RESEND_REPLY_TO,
        subject: lang === 'nl'
          ? `${data.contactName}, uw AI-receptionist staat klaar: ${ESSAI_JOURS} dagen gratis`
          : lang === 'fr'
          ? `${data.contactName}, votre réceptionniste IA est prête : ${ESSAI_JOURS} jours gratuits`
          : `${data.contactName}, your AI receptionist is ready: ${ESSAI_JOURS} days free`,
        html,
        headers: { 'List-Unsubscribe': `<${this.getUnsubscribeUrl(data.to)}>` },
        tags: [{ name: 'campaign', value: 'registration_invite' }],
      });
      logger.info(`Registration invite sent to ${data.to}`);
      return { success: true };
    } catch (error) {
      logger.error('Failed to send registration invite:', error);
      return { success: false };
    }
  }
}

export const emailService = new EmailService();
