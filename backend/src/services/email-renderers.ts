import { env } from '../config/env';
import { formatDate, DISPLAY_LOCALE } from '../utils/helpers';
import { brandWrap, brandTitle, brandText, brandButton, brandList, brandSmall } from './email-template';

export type Lang = 'fr' | 'nl' | 'en';

/** Le français quand l'appelant n'a rien passé. Tout appelant qui connaît le
 *  client passe `emailLocale(client)`, la règle partagée. */
function L(lang?: Lang): Lang {
  return lang === 'en' || lang === 'nl' ? lang : 'fr';
}

/** Bloc mis en avant (numéro, prix, date) : plaque taupe V2, libellé en
 *  eyebrow indigo, valeur en Outfit léger et chiffres tabulaires. */
export function brandHighlight(label: string, value: string, valueSize = 24): string {
  const font = "'Outfit',-apple-system,BlinkMacSystemFont,'Segoe UI','Helvetica Neue',Arial,sans-serif";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 28px 0;"><tr><td bgcolor="#F6F6F5" style="background:#F6F6F5;border:1px solid #E0E0DE;border-radius:16px;padding:22px 24px;">
    <p style="margin:0 0 6px 0;font-family:${font};font-size:13px;font-weight:500;color:#504B45;">${label}</p>
    <p style="margin:0;font-family:${font};font-size:${valueSize + 4}px;font-weight:500;letter-spacing:-0.02em;line-height:1.2;color:#1D1D1F;font-variant-numeric:tabular-nums;font-feature-settings:'tnum';">${value}</p>
  </td></tr></table>`;
}

export function renderQuoteTemplate(data: {
  contactName: string;
  businessName: string;
  packageType: string;
  setupPrice: number;
  monthlyPrice: number;
  features: string[];
  validUntil: Date;
  paymentLink: string;
  lang?: Lang;
}): string {
  const lang = L(data.lang);
  const name = data.contactName || (lang === 'fr' ? 'bonjour' : 'there');
  if (lang === 'fr') {
    return brandWrap({
      lang,
      title: 'Votre devis Qwillio',
      preheader: `Devis personnalisé pour ${data.businessName}.`,
      body: [
        brandTitle('Votre devis personnalisé'),
        brandText(`Bonjour ${name}, suite à notre échange, voici votre devis pour <strong>${data.businessName}</strong>.`),
        brandHighlight(`Forfait ${data.packageType.toUpperCase()}`, `${data.monthlyPrice} €/mois`, 28),
        brandText(`<strong>Sans frais d'installation.</strong> Sans engagement.`),
        brandText('Ce qui est inclus :'),
        brandList(data.features),
        brandHighlight('Offre valable jusqu\'au', formatDate(data.validUntil, 'fr'), 18),
        brandButton('Compléter mon inscription', data.paymentLink),
        brandSmall('Installation complétée dans les 48 h suivant le paiement. Répondez à ce courriel pour toute question. Marie, Qwillio'),
      ].join(''),
    });
  }
  if (lang === 'nl') {
    return brandWrap({
      lang,
      title: 'Uw offerte van Qwillio',
      preheader: `Offerte op maat voor ${data.businessName}.`,
      body: [
        brandTitle('Uw offerte op maat'),
        brandText(`Dag ${data.contactName || ''}, zoals besproken vindt u hier uw offerte voor <strong>${data.businessName}</strong>.`.replace('Dag ,', 'Dag,')),
        brandHighlight(`Formule ${data.packageType.toUpperCase()}`, `€ ${data.monthlyPrice}/maand`, 28),
        brandText(`<strong>Geen installatiekosten.</strong> Geen verbintenis.`),
        brandText('Wat inbegrepen is:'),
        brandList(data.features),
        brandHighlight('Aanbod geldig tot', formatDate(data.validUntil, 'nl'), 18),
        brandButton('Mijn inschrijving afronden', data.paymentLink),
        brandSmall('De installatie is klaar binnen 48 uur na betaling. Vragen? Antwoord gewoon op deze e-mail. Het Qwillio-team'),
      ].join(''),
    });
  }
  return brandWrap({
    lang,
    title: 'Your Qwillio quote',
    preheader: `Personalized quote for ${data.businessName}.`,
    body: [
      brandTitle('Your personalized quote'),
      brandText(`Hi ${name}, following our conversation, here is your quote for <strong>${data.businessName}</strong>.`),
      brandHighlight(`${data.packageType.toUpperCase()} package`, `€${data.monthlyPrice}/mo`, 28),
      brandText(`<strong>No setup fee.</strong> No commitment.`),
      brandText("What's included:"),
      brandList(data.features),
      brandHighlight('Offer valid until', formatDate(data.validUntil, 'en'), 18),
      brandButton('Complete my signup', data.paymentLink),
      brandSmall('Setup completed within 48 hours of payment. Reply to this email if you have questions. Ashley, Qwillio'),
    ].join(''),
  });
}

export function renderFollowUpTemplate(data: {
  contactName: string;
  businessName: string;
  packageName: string;
  monthlyPrice: number;
  setupPrice: number;
  paymentLink: string;
  type: 'day1' | 'day3' | 'day7';
  lang?: Lang;
}): string {
  const lang = L(data.lang);

  if (lang === 'fr') {
    if (data.type === 'day1') {
      return brandWrap({
        lang,
        title: 'Votre offre est toujours disponible',
        preheader: `Petit suivi de votre proposition Qwillio pour ${data.businessName}.`,
        body: [
          brandTitle('Toujours là pour vous'),
          brandText(`Bonjour ${data.contactName}, je voulais m'assurer que vous aviez bien vu notre proposition pour <strong>${data.businessName}</strong>.`),
          brandHighlight(`Forfait ${data.packageName}`, `${data.monthlyPrice} €/mois`, 28),
          brandText(`Sans frais d'installation, sans engagement. Notre IA fait en sorte que vous ne manquiez plus jamais un appel client.`),
          brandButton('Voir mon offre', data.paymentLink),
          brandSmall('Marie, Qwillio'),
        ].join(''),
      });
    }
    if (data.type === 'day3') {
      return brandWrap({
        lang,
        title: 'Plus que 4 jours',
        preheader: `Votre offre Qwillio pour ${data.businessName} se termine bientôt.`,
        body: [
          brandTitle('Plus que 4 jours'),
          brandText(`Bonjour ${data.contactName}, votre offre personnalisée pour <strong>${data.businessName}</strong> se termine dans 4 jours.`),
          brandText('Ce que disent nos clients :'),
          brandList([
            '95 % de taux de satisfaction',
            '40 appels manqués récupérés par mois en moyenne',
            'Rentabilité dès le 2e mois',
          ]),
          brandButton('Compléter mon inscription', data.paymentLink),
          brandSmall('Marie, Qwillio'),
        ].join(''),
      });
    }
    return brandWrap({
      lang,
      title: 'Dernière chance',
      preheader: `Votre offre Qwillio pour ${data.businessName} expire aujourd'hui.`,
      body: [
        brandTitle('Dernière chance'),
        brandText(`Bonjour ${data.contactName}, c'est aujourd'hui le dernier jour pour profiter de votre offre personnalisée pour <strong>${data.businessName}</strong>.`),
        brandText('Nos clients constatent une hausse moyenne de <strong>25 % des réservations</strong> avec notre réceptionniste IA.'),
        brandHighlight(`Forfait ${data.packageName}`, `${data.monthlyPrice} €/mois`, 28),
        brandText(`Sans frais d'installation, sans engagement.`),
        brandButton('Profiter de mon offre', data.paymentLink),
        brandSmall("Cette offre ne sera plus disponible après aujourd'hui. Marie, Qwillio"),
      ].join(''),
    });
  }

  if (lang === 'nl') {
    if (data.type === 'day1') {
      return brandWrap({
        lang,
        title: 'Uw aanbod staat nog klaar',
        preheader: `Even opvolgen: uw voorstel van Qwillio voor ${data.businessName}.`,
        body: [
          brandTitle('We staan nog voor u klaar'),
          brandText(`Dag ${data.contactName}, ik wou even nagaan of u ons voorstel voor <strong>${data.businessName}</strong> goed ontvangen hebt.`),
          brandHighlight(`Formule ${data.packageName}`, `€ ${data.monthlyPrice}/maand`, 28),
          brandText(`Geen installatiekosten, geen verbintenis. Uw AI-receptionist neemt de oproepen op die u nu mist.`),
          brandButton('Mijn aanbod bekijken', data.paymentLink),
          brandSmall('Het Qwillio-team'),
        ].join(''),
      });
    }
    if (data.type === 'day3') {
      return brandWrap({
        lang,
        title: 'Nog 4 dagen',
        preheader: `Uw aanbod van Qwillio voor ${data.businessName} loopt binnenkort af.`,
        body: [
          brandTitle('Nog 4 dagen'),
          brandText(`Dag ${data.contactName}, uw aanbod op maat voor <strong>${data.businessName}</strong> loopt over 4 dagen af.`),
          brandButton('Mijn inschrijving afronden', data.paymentLink),
          brandSmall('Het Qwillio-team'),
        ].join(''),
      });
    }
    return brandWrap({
      lang,
      title: 'Laatste kans',
      preheader: `Uw aanbod van Qwillio voor ${data.businessName} loopt vandaag af.`,
      body: [
        brandTitle('Laatste kans'),
        brandText(`Dag ${data.contactName}, vandaag is de laatste dag van uw aanbod op maat voor <strong>${data.businessName}</strong>.`),
        brandHighlight(`Formule ${data.packageName}`, `€ ${data.monthlyPrice}/maand`, 28),
        brandText(`Geen installatiekosten, geen verbintenis.`),
        brandButton('Mijn aanbod gebruiken', data.paymentLink),
        brandSmall('Na vandaag is dit aanbod niet meer beschikbaar. Het Qwillio-team'),
      ].join(''),
    });
  }

  if (data.type === 'day1') {
    return brandWrap({
      lang,
      title: 'Your offer is still available',
      preheader: `Quick follow-up on your Qwillio proposal for ${data.businessName}.`,
      body: [
        brandTitle('Still here for you'),
        brandText(`Hi ${data.contactName}, just making sure you saw our proposal for <strong>${data.businessName}</strong>.`),
        brandHighlight(`${data.packageName} package`, `€${data.monthlyPrice}/mo`, 28),
        brandText(`No setup fee, no commitment. Our AI ensures you never miss a customer call again.`),
        brandButton('View my offer', data.paymentLink),
        brandSmall('Ashley, Qwillio'),
      ].join(''),
    });
  }

  if (data.type === 'day3') {
    return brandWrap({
      lang,
      title: '4 days left',
      preheader: `Your Qwillio offer for ${data.businessName} closes soon.`,
      body: [
        brandTitle('Only 4 days left'),
        brandText(`Hi ${data.contactName}, your personalized offer for <strong>${data.businessName}</strong> closes in 4 days.`),
        brandText('What our clients say:'),
        brandList([
          '95% customer satisfaction rate',
          '40 missed calls saved per month on average',
          'Positive ROI within the 2nd month',
        ]),
        brandButton('Complete my signup', data.paymentLink),
        brandSmall('Ashley, Qwillio'),
      ].join(''),
    });
  }

  return brandWrap({
    lang,
    title: 'Last chance',
    preheader: `Your Qwillio offer for ${data.businessName} expires today.`,
    body: [
      brandTitle('Last chance'),
      brandText(`Hi ${data.contactName}, today is the final day to claim your personalized offer for <strong>${data.businessName}</strong>.`),
      brandText('Our clients see an average <strong>25% increase in bookings</strong> with our AI receptionist.'),
      brandHighlight(`${data.packageName} package`, `€${data.monthlyPrice}/mo`, 28),
      brandText(`No setup fee, no commitment.`),
      brandButton('Claim my offer now', data.paymentLink),
      brandSmall('This offer will no longer be available after today. Ashley, Qwillio'),
    ].join(''),
  });
}

export function renderWelcomeTemplate(data: {
  contactName: string;
  businessName: string;
  planType: string;
  vapiPhoneNumber: string;
  dashboardUrl: string;
  lang?: Lang;
}): string {
  const lang = L(data.lang);
  /* Un client peut n'avoir PAS ENCORE de ligne entrante (voir
     phone-allocation.service.ts): le bloc « votre numéro » afficherait alors un
     encadré vide, et les instructions demanderaient d'appeler le néant. Sans
     numéro, on n'en parle pas. */
  const phone = (data.vapiPhoneNumber || '').trim();
  if (lang === 'fr') {
    return brandWrap({
      lang,
      title: 'Bienvenue chez Qwillio',
      preheader: `Votre réceptionniste IA pour ${data.businessName} est en ligne.`,
      body: [
        brandTitle('Votre IA est en ligne'),
        brandText(`Bonjour ${data.contactName}, votre réceptionniste IA pour <strong>${data.businessName}</strong> répond maintenant aux appels 24 h/24.`),
        brandButton('Ouvrir mon tableau de bord', data.dashboardUrl),
        phone ? brandHighlight('Votre numéro IA', phone, 22) : '',
        brandText('Prochaine étape sur votre tableau de bord :'),
        brandList([
          ...(phone ? [`<strong>Testez-la.</strong> Appelez le ${phone} et écoutez votre IA en action.`] : []),
          `<strong>Personnalisez-la.</strong> Ouvrez le tableau de bord pour définir vos horaires, votre FAQ et vos tarifs.`,
          ...(phone ? [`<strong>Redirigez vos appels.</strong> Transférez votre ligne principale vers le ${phone} quand vous êtes prêt.`] : []),
        ]),
        brandSmall('Conseil : durant les 7 premiers jours, gardez votre système téléphonique actuel en parallèle pour une transition en douceur.'),
      ].join(''),
    });
  }
  if (lang === 'nl') {
    return brandWrap({
      lang,
      title: 'Welkom bij Qwillio',
      preheader: `Uw AI-receptionist voor ${data.businessName} staat klaar.`,
      body: [
        brandTitle('Uw AI-receptionist staat klaar'),
        brandText(`Dag ${data.contactName}, uw AI-receptionist voor <strong>${data.businessName}</strong> neemt vanaf nu de oproepen op, dag en nacht.`),
        brandButton('Mijn dashboard openen', data.dashboardUrl),
        phone ? brandHighlight('Uw AI-nummer', phone, 22) : '',
        brandText('Volgende stap in uw dashboard:'),
        brandList([
          ...(phone ? [`<strong>Test het.</strong> Bel naar ${phone} en hoor hoe uw receptionist opneemt.`] : []),
          `<strong>Stel het in.</strong> Open het dashboard om uw openingsuren, veelgestelde vragen en prijzen in te vullen.`,
          ...(phone ? [`<strong>Schakel uw oproepen door.</strong> Leid uw hoofdlijn om naar ${phone} wanneer u er klaar voor bent.`] : []),
        ]),
        brandSmall('Tip: laat uw huidige telefoonsysteem de eerste 7 dagen gewoon naast Qwillio draaien, dan verloopt de overstap rustig.'),
      ].join(''),
    });
  }
  return brandWrap({
    lang,
    title: 'Welcome to Qwillio',
    preheader: `Your AI receptionist for ${data.businessName} is live.`,
    body: [
      brandTitle('Your AI is live'),
      brandText(`Hi ${data.contactName}, your AI receptionist for <strong>${data.businessName}</strong> is now answering calls 24/7.`),
      brandButton('Open my dashboard', data.dashboardUrl),
      phone ? brandHighlight('Your AI phone number', phone, 22) : '',
      brandText('Next step on your dashboard:'),
      brandList([
        ...(phone ? [`<strong>Test it.</strong> Call ${phone} and hear your AI in action.`] : []),
        `<strong>Customize it.</strong> Open the dashboard to set hours, FAQ and pricing.`,
        ...(phone ? [`<strong>Forward your calls.</strong> Redirect your main line to ${phone} when you're ready.`] : []),
      ]),
      brandSmall('Tip: during the first 7 days, keep your current phone system running in parallel for a smooth transition.'),
    ].join(''),
  });
}

export function renderTrialWelcomeTemplate(data: {
  contactName: string;
  businessName: string;
  packageType: string;
  trialEndDate: Date;
  trialMinutes: number;
  lang?: Lang;
}): string {
  const lang = L(data.lang);
  /* La duree annoncee se CALCULE, elle ne s'ecrit pas.
     Ce courriel annoncait « 30 jours » alors que `PLANS` porte `trialDays: 7`
     aux quatre paliers, et que le SMS du closer promettait la meme chose. Un
     prospect qui s'inscrit apres avoir lu 30 jours decouvre 7: la promesse est
     fausse au moment precis ou il verifie. On derive donc du seul fait dont on
     dispose ici — la date de fin — pour qu'une prochaine modification de la
     duree ne laisse pas ce texte derriere elle. */
  const trialDays = Math.max(
    1,
    Math.round((data.trialEndDate.getTime() - Date.now()) / 86_400_000),
  );
  if (lang === 'fr') {
    return brandWrap({
      lang,
      title: 'Votre essai gratuit est actif',
      preheader: `${trialDays} jours pour tester Qwillio pour ${data.businessName}.`,
      body: [
        brandTitle('Votre essai gratuit est actif'),
        brandText(`Bonjour ${data.contactName}, votre <strong>essai gratuit de ${trialDays} jours</strong> pour <strong>${data.businessName}</strong> vient d'être activé. Rien n'est débité avant la fin, et vous annulez en un clic.`),
        brandText('Ce qui est inclus dans votre essai :'),
        brandList([
          'Réceptionniste IA disponible 24 h/24',
          `${data.trialMinutes} minutes d'appel durant la période d'essai`,
          'Réservations et rendez-vous automatiques',
          'Tableau de bord de suivi en temps réel',
          'Support technique par courriel',
        ]),
        brandHighlight('Fin de l\'essai le', formatDate(data.trialEndDate, 'fr'), 18),
        brandText("Prochaines étapes : notre équipe configure votre assistant IA dans les 24 à 48 h et vous envoie le numéro de téléphone IA. Ensuite, il ne reste qu'à tester."),
        brandSmall('Une question ? Répondez à ce courriel et Marie vous accompagne. L\'équipe Qwillio'),
      ].join(''),
    });
  }
  if (lang === 'nl') {
    return brandWrap({
      lang,
      title: 'Uw gratis proefperiode loopt',
      preheader: `${trialDays} dagen om Qwillio te testen voor ${data.businessName}.`,
      body: [
        brandTitle('Uw gratis proefperiode loopt'),
        brandText(`Dag ${data.contactName}, uw <strong>gratis proefperiode van ${trialDays} dagen</strong> voor <strong>${data.businessName}</strong> is net gestart. Er wordt niets aangerekend voor het einde en u zegt op met één klik.`),
        brandText('Wat inbegrepen is tijdens uw proefperiode:'),
        brandList([
          'AI-receptionist die dag en nacht opneemt',
          `${data.trialMinutes} belminuten tijdens de proefperiode`,
          'Automatische afspraken en reservaties',
          'Dashboard om alles live op te volgen',
          'Technische ondersteuning per e-mail',
        ]),
        brandHighlight('Einde proefperiode op', formatDate(data.trialEndDate, 'nl'), 18),
        brandText('Volgende stappen: ons team stelt uw AI-assistent binnen 24 tot 48 uur in en mailt u het AI-nummer. Daarna hoeft u alleen nog te testen.'),
        brandSmall('Een vraag? Antwoord op deze e-mail, we helpen u graag verder. Het Qwillio-team'),
      ].join(''),
    });
  }
  return brandWrap({
    lang,
    title: 'Your free trial is active',
    preheader: `${trialDays} days to test Qwillio for ${data.businessName}.`,
    body: [
      brandTitle('Your free trial is active'),
      brandText(`Hi ${data.contactName}, your <strong>${trialDays}-day free trial</strong> for <strong>${data.businessName}</strong> has just been activated. Nothing is charged before it ends, and you can cancel in one click.`),
      brandText("What's included in your trial:"),
      brandList([
        'AI receptionist available 24/7',
        `${data.trialMinutes} call minutes during the trial period`,
        'Automatic booking & reservations',
        'Real-time tracking dashboard',
        'Email technical support',
      ]),
      brandHighlight('Trial ends on', formatDate(data.trialEndDate, 'en'), 18),
      brandText('Next steps: our team will set up your AI assistant in the next 24–48 hours and email you the AI phone number. From there, just test and enjoy.'),
      brandSmall('Questions? Reply to this email and Ashley will jump in. The Qwillio Team'),
    ].join(''),
  });
}

export function renderTrialEndingTemplate(data: {
  contactName: string;
  businessName: string;
  packageType: string;
  daysLeft: number;
  trialEndDate: Date;
  paymentLink: string;
  monthlyPrice: number;
  lang?: Lang;
}): string {
  const lang = L(data.lang);
  if (lang === 'fr') {
    const dayWord = data.daysLeft > 1 ? 'jours' : 'jour';
    return brandWrap({
      lang,
      title: 'Votre essai se termine',
      preheader: `Votre essai gratuit pour ${data.businessName} se termine le ${formatDate(data.trialEndDate, 'fr')}.`,
      body: [
        brandTitle(`Plus que ${data.daysLeft} ${dayWord}`),
        brandText(`Bonjour ${data.contactName}, votre essai gratuit pour <strong>${data.businessName}</strong> se termine le <strong>${formatDate(data.trialEndDate, 'fr')}</strong>.`),
        brandText('Votre réceptionniste IA travaille déjà pour vous. Gardez-la active après l\'essai :'),
        brandHighlight(`Forfait ${data.packageType.toUpperCase()}`, `${data.monthlyPrice} €/mois`, 28),
        brandText('Sans engagement. Annulable à tout moment.'),
        brandButton('Continuer avec Qwillio', data.paymentLink),
        brandSmall("Sans abonnement, votre réceptionniste IA sera désactivée à la fin de l'essai. Marie, Qwillio"),
      ].join(''),
    });
  }
  if (lang === 'nl') {
    const dagWoord = data.daysLeft > 1 ? 'dagen' : 'dag';
    return brandWrap({
      lang,
      title: 'Uw proefperiode loopt af',
      preheader: `Uw gratis proefperiode voor ${data.businessName} eindigt op ${formatDate(data.trialEndDate, 'nl')}.`,
      body: [
        brandTitle(`Nog ${data.daysLeft} ${dagWoord}`),
        brandText(`Dag ${data.contactName}, uw gratis proefperiode voor <strong>${data.businessName}</strong> eindigt op <strong>${formatDate(data.trialEndDate, 'nl')}</strong>.`),
        brandText('Uw AI-receptionist werkt al voor u. Houd hem actief na de proefperiode:'),
        brandHighlight(`Formule ${data.packageType.toUpperCase()}`, `€ ${data.monthlyPrice}/maand`, 28),
        brandText('Geen verbintenis. Op elk moment opzegbaar.'),
        brandButton('Verder met Qwillio', data.paymentLink),
        brandSmall('Zonder abonnement wordt uw AI-receptionist aan het einde van de proefperiode uitgeschakeld. Het Qwillio-team'),
      ].join(''),
    });
  }
  const dayWord = data.daysLeft > 1 ? 'days' : 'day';
  return brandWrap({
    lang,
    title: 'Your trial is ending',
    preheader: `Your free trial for ${data.businessName} ends ${formatDate(data.trialEndDate, 'en')}.`,
    body: [
      brandTitle(`Only ${data.daysLeft} ${dayWord} left`),
      brandText(`Hi ${data.contactName}, your free trial for <strong>${data.businessName}</strong> ends on <strong>${formatDate(data.trialEndDate, 'en')}</strong>.`),
      brandText('Your AI receptionist has already been working for you. Keep it on after the trial:'),
      brandHighlight(`${data.packageType.toUpperCase()} package`, `€${data.monthlyPrice}/mo`, 28),
      brandText('No commitment. Cancel anytime.'),
      brandButton('Continue with Qwillio', data.paymentLink),
      brandSmall("Without a subscription, your AI receptionist will be deactivated at the end of the trial. Ashley, Qwillio"),
    ].join(''),
  });
}

export function renderTrialExpiredTemplate(data: {
  contactName: string;
  businessName: string;
  packageType: string;
  paymentLink: string;
  monthlyPrice: number;
  lang?: Lang;
}): string {
  const lang = L(data.lang);
  if (lang === 'fr') {
    return brandWrap({
      lang,
      title: 'Votre essai gratuit est terminé',
      preheader: `Réactivez votre réceptionniste IA pour ${data.businessName} en 2 minutes.`,
      body: [
        brandTitle('Votre essai est terminé'),
        brandText(`Bonjour ${data.contactName}, votre essai gratuit pour <strong>${data.businessName}</strong> vient de se terminer. Votre réceptionniste IA est maintenant en pause. Les appels entrants ne sont plus traités.`),
        brandText('Abonnez-vous pour la réactiver en deux minutes :'),
        brandHighlight(`Forfait ${data.packageType.toUpperCase()}`, `${data.monthlyPrice} €/mois`, 28),
        brandButton('Réactiver mon assistant IA', data.paymentLink),
        brandSmall('Votre configuration est conservée 30 jours, puis supprimée définitivement. Marie, Qwillio'),
      ].join(''),
    });
  }
  if (lang === 'nl') {
    return brandWrap({
      lang,
      title: 'Uw gratis proefperiode is afgelopen',
      preheader: `Activeer uw AI-receptionist voor ${data.businessName} opnieuw in 2 minuten.`,
      body: [
        brandTitle('Uw proefperiode is afgelopen'),
        brandText(`Dag ${data.contactName}, uw gratis proefperiode voor <strong>${data.businessName}</strong> is net afgelopen. Uw AI-receptionist staat nu op pauze: inkomende oproepen worden niet meer beantwoord.`),
        brandText('Neem een abonnement om hem in twee minuten opnieuw te activeren:'),
        brandHighlight(`Formule ${data.packageType.toUpperCase()}`, `€ ${data.monthlyPrice}/maand`, 28),
        brandButton('Mijn AI-assistent opnieuw activeren', data.paymentLink),
        brandSmall('We bewaren uw instellingen 30 dagen, daarna worden ze definitief verwijderd. Het Qwillio-team'),
      ].join(''),
    });
  }
  return brandWrap({
    lang,
    title: 'Your free trial has ended',
    preheader: `Reactivate your AI receptionist for ${data.businessName} in 2 minutes.`,
    body: [
      brandTitle('Your trial has ended'),
      brandText(`Hi ${data.contactName}, your free trial for <strong>${data.businessName}</strong> has just ended. Your AI receptionist is now paused. Incoming calls are no longer handled.`),
      brandText('Subscribe to bring it back in two minutes:'),
      brandHighlight(`${data.packageType.toUpperCase()} package`, `€${data.monthlyPrice}/mo`, 28),
      brandButton('Reactivate my AI assistant', data.paymentLink),
      brandSmall('Your configuration is saved for 30 days, then permanently deleted. Ashley, Qwillio'),
    ].join(''),
  });
}

export function renderCallback3MonthsTemplate(data: {
  contactName: string;
  businessName: string;
  lang?: Lang;
}): string {
  const lang = L(data.lang);
  if (lang === 'fr') {
    const replyMail = `mailto:${env.RESEND_REPLY_TO}?subject=Suivi%20${encodeURIComponent(data.businessName)}`;
    return brandWrap({
      lang,
      title: 'Des nouvelles de Qwillio',
      preheader: `Petit suivi pour ${data.businessName} : quelques nouveautés depuis notre dernier échange.`,
      body: [
        brandTitle('Des nouvelles de Qwillio'),
        brandText(`Bonjour ${data.contactName}, on s'est parlé il y a 3 mois au sujet d'une réceptionniste IA pour <strong>${data.businessName}</strong>. Votre situation a-t-elle changé ?`),
        brandText('Quelques nouveautés depuis :'),
        brandList([
          'Système de rappels SMS automatiques',
          'Intégration directe à Google Agenda',
          'Application mobile pour suivre vos appels en temps réel',
        ]),
        brandButton('Oui, ça m\'intéresse', replyMail),
        brandSmall("Sinon, aucun souci, écrivez-nous quand vous voulez. Marie, Qwillio"),
      ].join(''),
    });
  }
  if (lang === 'nl') {
    const replyMail = `mailto:${env.RESEND_REPLY_TO}?subject=Opvolging%20${encodeURIComponent(data.businessName)}`;
    return brandWrap({
      lang,
      title: 'Nieuws van Qwillio',
      preheader: `Even opvolgen voor ${data.businessName}: wat er nieuw is sinds ons laatste gesprek.`,
      body: [
        brandTitle('Nieuws van Qwillio'),
        brandText(`Dag ${data.contactName}, drie maanden geleden spraken we over een AI-receptionist voor <strong>${data.businessName}</strong>. Is er intussen iets veranderd?`),
        brandText('Wat er sindsdien bij kwam:'),
        brandList([
          'Automatische herinneringen per sms',
          'Rechtstreekse koppeling met Google Agenda',
        ]),
        brandButton('Ja, dat interesseert me', replyMail),
        brandSmall('Zo niet, geen probleem: u mag ons altijd mailen. Het Qwillio-team'),
      ].join(''),
    });
  }
  const replyMail = `mailto:${env.RESEND_REPLY_TO}?subject=Follow-up%20${encodeURIComponent(data.businessName)}`;
  return brandWrap({
    lang,
    title: 'News from Qwillio',
    preheader: `Quick check-in for ${data.businessName}: a few new things since we last spoke.`,
    body: [
      brandTitle('News from Qwillio'),
      brandText(`Hi ${data.contactName}, we spoke 3 months ago about an AI receptionist for <strong>${data.businessName}</strong>. Has your situation changed?`),
      brandText('A few updates since we last spoke:'),
      brandList([
        'Automatic SMS reminder system',
        'Direct Google Calendar integration',
        'Mobile app to track your calls in real time',
      ]),
      brandButton("Yes, I'm interested", replyMail),
      brandSmall("If not, no worries, feel free to reach out anytime. Ashley, Qwillio"),
    ].join(''),
  });
}

export function renderBookingReminderTemplate(data: {
  to: string;
  customerName: string;
  businessName: string;
  bookingDate: Date;
  bookingTime: string;
  serviceType: string;
  specialRequests: string | null;
  businessPhone: string;
  lang?: Lang;
}): string {
  const lang = L(data.lang);
  const dateStr = data.bookingDate.toLocaleDateString(DISPLAY_LOCALE[lang], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const whenValue = data.bookingTime ? `${dateStr} · ${data.bookingTime}` : dateStr;

  if (lang === 'fr') {
    const details: string[] = [
      `<strong>Où</strong> : ${data.businessName}`,
      `<strong>Service</strong> : ${data.serviceType}`,
    ];
    if (data.specialRequests) details.push(`<strong>Notes</strong> : ${data.specialRequests}`);
    return brandWrap({
      lang,
      title: 'Rappel de rendez-vous',
      preheader: `Rappel de votre rendez-vous chez ${data.businessName}.`,
      body: [
        brandTitle('Rappel de rendez-vous'),
        brandText(`Bonjour ${data.customerName}, petit rappel de votre prochain rendez-vous chez <strong>${data.businessName}</strong>.`),
        brandHighlight('Votre rendez-vous', whenValue, 18),
        brandList(details),
        data.businessPhone ? brandButton('Appeler pour reporter', `tel:${data.businessPhone}`) : '',
        data.businessPhone
          ? brandSmall(`Besoin de reporter ou d'annuler ? Appelez le <strong>${data.businessPhone}</strong>.`)
          : brandSmall('Pour reporter, contactez-nous directement.'),
      ].join(''),
    });
  }

  if (lang === 'nl') {
    const details: string[] = [
      `<strong>Waar</strong>: ${data.businessName}`,
      `<strong>Dienst</strong>: ${data.serviceType}`,
    ];
    if (data.specialRequests) details.push(`<strong>Opmerkingen</strong>: ${data.specialRequests}`);
    return brandWrap({
      lang,
      title: 'Herinnering aan uw afspraak',
      preheader: `Herinnering aan uw afspraak bij ${data.businessName}.`,
      body: [
        brandTitle('Herinnering aan uw afspraak'),
        brandText(`Dag ${data.customerName}, een korte herinnering aan uw volgende afspraak bij <strong>${data.businessName}</strong>.`),
        brandHighlight('Uw afspraak', whenValue, 18),
        brandList(details),
        data.businessPhone ? brandButton('Bellen om te verzetten', `tel:${data.businessPhone}`) : '',
        data.businessPhone
          ? brandSmall(`Wilt u uw afspraak verzetten of annuleren? Bel naar <strong>${data.businessPhone}</strong>.`)
          : brandSmall('Wilt u uw afspraak verzetten? Neem dan rechtstreeks contact met ons op.'),
      ].join(''),
    });
  }

  const details: string[] = [
    `<strong>Where</strong> : ${data.businessName}`,
    `<strong>Service</strong> : ${data.serviceType}`,
  ];
  if (data.specialRequests) details.push(`<strong>Notes</strong> : ${data.specialRequests}`);
  return brandWrap({
    lang,
    title: 'Appointment reminder',
    preheader: `Reminder of your appointment at ${data.businessName}.`,
    body: [
      brandTitle('Appointment reminder'),
      brandText(`Hi ${data.customerName}, this is a friendly reminder about your upcoming appointment at <strong>${data.businessName}</strong>.`),
      brandHighlight('Your appointment', whenValue, 18),
      brandList(details),
      data.businessPhone ? brandButton('Call to reschedule', `tel:${data.businessPhone}`) : '',
      data.businessPhone
        ? brandSmall(`Need to reschedule or cancel? Call <strong>${data.businessPhone}</strong>.`)
        : brandSmall('If you need to reschedule, please contact us directly.'),
    ].join(''),
  });
}

export function renderPasswordResetTemplate(data: {
  firstName: string;
  resetUrl: string;
  lang?: Lang;
}): string {
  const lang = L(data.lang);
  const name = data.firstName || (lang === 'fr' ? 'à vous' : lang === 'nl' ? '' : 'there');
  if (lang === 'fr') {
    return brandWrap({
      lang,
      title: 'Réinitialisez votre mot de passe',
      preheader: 'Lien valable 1 heure pour réinitialiser votre mot de passe Qwillio.',
      body: [
        brandTitle('Réinitialisez votre mot de passe'),
        brandText(`Bonjour ${name}, nous avons reçu une demande de réinitialisation de votre mot de passe Qwillio. Cliquez ci-dessous pour en choisir un nouveau.`),
        brandButton('Réinitialiser mon mot de passe', data.resetUrl),
        brandSmall(`Ou collez ce lien dans votre navigateur :<br><span style="word-break:break-all;color:#44403B;">${data.resetUrl}</span>`),
        brandSmall("Ce lien expire dans 1 heure. Si vous n'êtes pas à l'origine de cette demande, ignorez ce courriel : votre mot de passe reste inchangé."),
      ].join(''),
    });
  }
  if (lang === 'nl') {
    return brandWrap({
      lang,
      title: 'Stel uw wachtwoord opnieuw in',
      preheader: 'Een link die 1 uur geldig is om uw wachtwoord van Qwillio opnieuw in te stellen.',
      body: [
        brandTitle('Stel uw wachtwoord opnieuw in'),
        brandText(`Dag ${name}, we kregen een aanvraag om uw wachtwoord van Qwillio opnieuw in te stellen. Klik hieronder om een nieuw wachtwoord te kiezen.`.replace('Dag ,', 'Dag,')),
        brandButton('Nieuw wachtwoord kiezen', data.resetUrl),
        brandSmall(`Of plak deze link in uw browser:<br><span style="word-break:break-all;color:#44403B;">${data.resetUrl}</span>`),
        brandSmall('Deze link vervalt na 1 uur. Hebt u dit niet zelf aangevraagd? Dan mag u deze e-mail negeren: uw wachtwoord blijft ongewijzigd.'),
      ].join(''),
    });
  }
  return brandWrap({
    lang,
    title: 'Reset your password',
    preheader: 'A link valid for 1 hour to reset your Qwillio password.',
    body: [
      brandTitle('Reset your password'),
      brandText(`Hi ${name}, we received a request to reset your Qwillio password. Click below to choose a new one.`),
      brandButton('Reset my password', data.resetUrl),
      brandSmall(`Or paste this link into your browser:<br><span style="word-break:break-all;color:#44403B;">${data.resetUrl}</span>`),
      brandSmall("This link expires in 1 hour. If you didn't request this, ignore this email: your password stays unchanged."),
    ].join(''),
  });
}

/**
 * Confirmation d'un CHANGEMENT d'adresse de connexion.
 *
 * Le lien part à la NOUVELLE adresse, jamais à l'ancienne: c'est ce qui prouve
 * qu'elle existe et qu'elle appartient bien à la même personne. Tant qu'il n'est
 * pas cliqué, la connexion continue de se faire avec l'ancienne, si bien qu'une
 * faute de frappe ne ferme jamais le compte.
 */
export function renderEmailChangeTemplate(data: {
  firstName: string;
  newEmail: string;
  confirmUrl: string;
  lang?: Lang;
}): string {
  const lang = L(data.lang);
  const name = data.firstName || (lang === 'fr' ? 'à vous' : lang === 'nl' ? '' : 'there');
  if (lang === 'fr') {
    return brandWrap({
      lang,
      title: 'Confirmez votre nouvelle adresse',
      preheader: 'Lien valable 1 heure pour confirmer votre nouvelle adresse Qwillio.',
      body: [
        brandTitle('Confirmez votre nouvelle adresse'),
        brandText(`Bonjour ${name}, vous avez demandé à vous connecter désormais avec <strong>${data.newEmail}</strong>. Confirmez ci-dessous pour que le changement prenne effet.`),
        brandButton('Confirmer mon adresse', data.confirmUrl),
        brandSmall(`Ou collez ce lien dans votre navigateur :<br><span style="word-break:break-all;color:#44403B;">${data.confirmUrl}</span>`),
        brandSmall("Ce lien expire dans 1 heure. Tant qu'il n'est pas utilisé, votre ancienne adresse reste celle de votre compte. Si vous n'êtes pas à l'origine de cette demande, ignorez ce courriel."),
      ].join(''),
    });
  }
  if (lang === 'nl') {
    return brandWrap({
      lang,
      title: 'Bevestig uw nieuwe adres',
      preheader: 'Een link die 1 uur geldig is om uw nieuwe adres bij Qwillio te bevestigen.',
      body: [
        brandTitle('Bevestig uw nieuwe adres'),
        brandText(`Dag ${name}, u vroeg om voortaan in te loggen met <strong>${data.newEmail}</strong>. Bevestig hieronder om de wijziging door te voeren.`.replace('Dag ,', 'Dag,')),
        brandButton('Mijn adres bevestigen', data.confirmUrl),
        brandSmall(`Of plak deze link in uw browser:<br><span style="word-break:break-all;color:#44403B;">${data.confirmUrl}</span>`),
        brandSmall('Deze link vervalt na 1 uur. Zolang hij niet gebruikt is, blijft uw oude adres dat van uw account. Hebt u dit niet zelf aangevraagd? Dan mag u deze e-mail negeren.'),
      ].join(''),
    });
  }
  return brandWrap({
    lang,
    title: 'Confirm your new address',
    preheader: 'A link valid for 1 hour to confirm your new Qwillio address.',
    body: [
      brandTitle('Confirm your new address'),
      brandText(`Hi ${name}, you asked to sign in with <strong>${data.newEmail}</strong> from now on. Confirm below to make the change effective.`),
      brandButton('Confirm my address', data.confirmUrl),
      brandSmall(`Or paste this link into your browser:<br><span style="word-break:break-all;color:#44403B;">${data.confirmUrl}</span>`),
      brandSmall("This link expires in 1 hour. Until it is used, your old address remains the one on the account. If you didn't request this, ignore this email."),
    ].join(''),
  });
}

export function renderRescheduleTemplate(data: {
  to: string;
  customerName: string;
  businessName: string;
  originalDate: Date;
  businessPhone: string;
  lang?: Lang;
}): string {
  const lang = L(data.lang);
  const dateStr = data.originalDate.toLocaleDateString(DISPLAY_LOCALE[lang], { weekday: 'long', month: 'long', day: 'numeric' });

  if (lang === 'fr') {
    return brandWrap({
      lang,
      title: 'Reprenons rendez-vous',
      preheader: `On vous a manqué chez ${data.businessName} : trouvons un nouveau moment.`,
      body: [
        brandTitle('On vous a manqué'),
        brandText(`Bonjour ${data.customerName}, nous avons remarqué que vous n'avez pas pu vous présenter à votre rendez-vous du <strong>${dateStr}</strong>. Aucun souci, ça arrive.`),
        brandText('Nous serions ravis de reprendre rendez-vous à un moment qui vous convient mieux.'),
        brandButton('Appeler pour reporter', `tel:${data.businessPhone}`),
        brandSmall(`Ou appelez-nous au <strong>${data.businessPhone}</strong> quand vous voulez : notre réceptionniste IA est disponible 24 h/24.`),
      ].join(''),
    });
  }
  if (lang === 'nl') {
    return brandWrap({
      lang,
      title: 'Een nieuwe afspraak maken',
      preheader: `We hebben u gemist bij ${data.businessName}: laten we een nieuw moment zoeken.`,
      body: [
        brandTitle('We hebben u gemist'),
        brandText(`Dag ${data.customerName}, we merkten dat u niet naar uw afspraak van <strong>${dateStr}</strong> kon komen. Geen probleem, dat gebeurt.`),
        brandText('We plannen graag een nieuwe afspraak op een moment dat u beter past.'),
        brandButton('Bellen voor een nieuwe afspraak', `tel:${data.businessPhone}`),
        brandSmall(`Of bel ons wanneer het u past op <strong>${data.businessPhone}</strong>: onze AI-receptionist neemt dag en nacht op.`),
      ].join(''),
    });
  }
  return brandWrap({
    lang,
    title: "Let's reschedule",
    preheader: `We missed you at ${data.businessName}: let's find a new time.`,
    body: [
      brandTitle('We missed you'),
      brandText(`Hi ${data.customerName}, we noticed you weren't able to make your appointment on <strong>${dateStr}</strong>. No worries, things happen.`),
      brandText(`We'd love to reschedule at a time that works better for you.`),
      brandButton('Call to reschedule', `tel:${data.businessPhone}`),
      brandSmall(`Or call us at <strong>${data.businessPhone}</strong> anytime: our AI receptionist is available 24/7.`),
    ].join(''),
  });
}
