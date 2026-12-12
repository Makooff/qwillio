/**
 * Les deux courriels de l'essai SANS carte: J-3 et le jour J.
 *
 * Ils disent la seule chose vraie: sans moyen de paiement, la ligne cesse de
 * répondre à la fin de l'essai, et rien n'est prélevé. Le bouton mène à la
 * page Facturation, d'où part la caisse de conversion (`createUpgradeCheckout`).
 */
import { resend } from '../config/resend';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { formatDate } from '../utils/helpers';
import { frontendBaseUrl } from '../utils/urls';
import { brandWrap, brandTitle, brandText, brandButton, brandSmall } from './email-template';
import type { Lang } from './email-renderers';

export type NoCardStage = 'd3' | 'd0';

export function billingPageUrl(): string {
  return `${frontendBaseUrl()}/dashboard/billing`;
}

export function renderNoCardTrialEmail(data: {
  stage: NoCardStage;
  contactName: string;
  businessName: string;
  trialEndDate: Date;
  lang: Lang;
}): { subject: string; html: string } {
  const url = billingPageUrl();
  const { stage, contactName: who, businessName: biz, lang } = data;
  const date = formatDate(data.trialEndDate, lang);

  if (lang === 'nl') {
    const subject = stage === 'd3'
      ? `Uw proefperiode eindigt over 3 dagen - ${biz}`
      : `Uw proefperiode eindigt vandaag - ${biz}`;
    return {
      subject,
      html: brandWrap({
        lang,
        title: subject,
        preheader: `Voeg een betaalmiddel toe om uw lijn actief te houden na ${date}.`,
        body: [
          brandTitle(stage === 'd3' ? 'Nog 3 dagen proefperiode' : 'Uw proefperiode eindigt vandaag'),
          brandText(`Goeiedag ${who}, de proefperiode van <strong>${biz}</strong> eindigt op <strong>${date}</strong>.`),
          brandText('Zonder betaalmiddel neemt uw receptionist daarna niet meer op. Er wordt niets afgeschreven zonder uw akkoord.'),
          brandButton('Een betaalmiddel toevoegen', url),
          brandSmall('U kunt maandelijks opzeggen vanuit uw dashboard.'),
        ].join(''),
      }),
    };
  }
  if (lang === 'en') {
    const subject = stage === 'd3'
      ? `Your trial ends in 3 days - ${biz}`
      : `Your trial ends today - ${biz}`;
    return {
      subject,
      html: brandWrap({
        lang,
        title: subject,
        preheader: `Add a payment method to keep your line answering after ${date}.`,
        body: [
          brandTitle(stage === 'd3' ? '3 days left in your trial' : 'Your trial ends today'),
          brandText(`Hello ${who}, the trial for <strong>${biz}</strong> ends on <strong>${date}</strong>.`),
          brandText('Without a payment method, your receptionist stops answering after that. Nothing is charged without your consent.'),
          brandButton('Add a payment method', url),
          brandSmall('Monthly plans can be cancelled from your dashboard.'),
        ].join(''),
      }),
    };
  }
  const subject = stage === 'd3'
    ? `Votre essai se termine dans 3 jours - ${biz}`
    : `Votre essai se termine aujourd'hui - ${biz}`;
  return {
    subject,
    html: brandWrap({
      lang: 'fr',
      title: subject,
      preheader: `Ajoutez un moyen de paiement pour que votre ligne réponde après le ${date}.`,
      body: [
        brandTitle(stage === 'd3' ? "Plus que 3 jours d'essai" : "Votre essai se termine aujourd'hui"),
        brandText(`Bonjour ${who}, l'essai de <strong>${biz}</strong> se termine le <strong>${date}</strong>.`),
        brandText("Sans moyen de paiement, votre réceptionniste cesse ensuite de répondre. Rien n'est prélevé sans votre accord."),
        brandButton('Ajouter un moyen de paiement', url),
        brandSmall('En mensuel, vous résiliez depuis votre tableau de bord.'),
      ].join(''),
    }),
  };
}

export async function sendNoCardTrialEmail(data: {
  to: string;
  stage: NoCardStage;
  contactName: string;
  businessName: string;
  trialEndDate: Date;
  lang: Lang;
}): Promise<void> {
  const { subject, html } = renderNoCardTrialEmail(data);
  await resend.emails.send({
    from: env.RESEND_FROM_EMAIL,
    to: data.to,
    subject,
    html,
    replyTo: env.RESEND_REPLY_TO,
    tags: [{ name: 'campaign', value: `trial_nocard_${data.stage}` }],
  });
  logger.info(`[trial-no-card] courriel ${data.stage} envoyé à ${data.to}`);
}
