export type Lang = 'fr' | 'en' | 'nl';

const translations = {

  // ── Client Portal ──
  'portal.error.title': { fr: 'Accès impossible', en: 'Access denied' },
  'portal.error.link': { fr: 'Lien invalide : ID client ou token manquant.', en: 'Invalid link: client ID or token missing.' },
  'portal.error.load': { fr: 'Impossible de charger les données.', en: 'Unable to load data.' },
  'portal.loading': { fr: 'Chargement de votre tableau de bord...', en: 'Loading your dashboard...' },
  'portal.business.default': { fr: 'Mon entreprise', en: 'My business' },
  'portal.refresh': { fr: 'Actualiser', en: 'Refresh' },
  'portal.tab.overview': { fr: "Vue d'ensemble", en: 'Overview' },
  'portal.tab.calls': { fr: 'Appels', en: 'Calls' },
  'portal.tab.bookings': { fr: 'Rendez-vous', en: 'Appointments' },
  'portal.tab.leads': { fr: 'Prospects', en: 'Leads' },
  'portal.tab.analytics': { fr: 'Analytiques', en: 'Analytics' },
  'portal.kpi.today': { fr: "Appels aujourd'hui", en: 'Calls today' },
  'portal.kpi.month': { fr: 'Appels ce mois', en: 'Calls this month' },
  'portal.kpi.bookings': { fr: 'RDV pris', en: 'Bookings made' },
  'portal.kpi.leads': { fr: 'Leads générés', en: 'Leads generated' },
  'portal.kpi.avgDuration': { fr: 'Durée moy.', en: 'Avg. duration' },
  'portal.kpi.positiveRate': { fr: 'Taux positif', en: 'Positive rate' },
  'portal.trial.text': { fr: "Période d'essai :", en: 'Trial period:' },
  'portal.trial.days': { fr: 'jours restants', en: 'days remaining' },
  'portal.trial.upgrade': { fr: 'Passer au plan payant', en: 'Upgrade to paid plan' },
  'portal.calls.title': { fr: 'Historique des appels', en: 'Call history' },
  'portal.calls.unknown': { fr: 'Inconnu', en: 'Unknown' },
  'portal.calls.neutral': { fr: 'Neutre', en: 'Neutral' },
  'portal.calls.summary': { fr: 'Résumé', en: 'Summary' },
  'portal.calls.outcome': { fr: 'Issue', en: 'Outcome' },
  'portal.calls.bookingReq': { fr: 'RDV demandé', en: 'Booking requested' },
  'portal.calls.empty': { fr: 'Aucun appel enregistré pour le moment.', en: 'No calls recorded yet.' },
  'portal.bookings.title': { fr: 'Rendez-vous', en: 'Appointments' },
  'portal.bookings.client': { fr: 'Client', en: 'Client' },
  'portal.bookings.confirmed': { fr: 'Confirmé', en: 'Confirmed' },
  'portal.bookings.cancelled': { fr: 'Annulé', en: 'Cancelled' },
  'portal.bookings.pending': { fr: 'En attente', en: 'Pending' },
  'portal.bookings.empty': { fr: 'Aucun rendez-vous pour le moment.', en: 'No appointments yet.' },
  'portal.leads.title': { fr: 'Prospects qualifiés', en: 'Qualified leads' },
  'portal.leads.prospect': { fr: 'Prospect', en: 'Lead' },
  'portal.leads.score': { fr: 'Score', en: 'Score' },
  'portal.leads.empty': { fr: 'Aucun prospect qualifié pour le moment.', en: 'No qualified leads yet.' },
  'portal.analytics.title': { fr: 'Analytiques, 30 derniers jours', en: 'Analytics, last 30 days' },
  'portal.analytics.daily': { fr: 'Appels par jour', en: 'Calls per day' },
  'portal.analytics.calls': { fr: 'Appels', en: 'Calls' },
  'portal.analytics.sentiment': { fr: 'Répartition des sentiments', en: 'Sentiment breakdown' },

  // ── Onboarding ──
  'onboard.error.title': { fr: 'Erreur', en: 'Error' },
  'onboard.error.link': { fr: 'Lien invalide : ID client ou token manquant.', en: 'Invalid link: client ID or token missing.' },
  'onboard.error.load': { fr: 'Impossible de charger le formulaire.', en: 'Unable to load form.' },
  'onboard.error.submit': { fr: "Erreur lors de l'envoi.", en: 'Error submitting form.' },
  'onboard.loading': { fr: 'Chargement du formulaire...', en: 'Loading form...' },
  'onboard.step': { fr: 'Étape', en: 'Step' },
  'onboard.select': { fr: 'Sélectionner...', en: 'Select...' },
  'onboard.prev': { fr: 'Précédent', en: 'Previous' },
  'onboard.next': { fr: 'Suivant', en: 'Next' },
  'onboard.finish': { fr: 'Terminer', en: 'Finish' },
  'onboard.submitting': { fr: 'Envoi...', en: 'Submitting...' },
  'onboard.done.title': { fr: 'Onboarding terminé !', en: 'Onboarding complete!' },
  'onboard.done.text': { fr: "Merci d'avoir complété votre formulaire. Notre équipe configure maintenant votre agent Qwillio. Vous serez redirigé vers votre tableau de bord.", en: 'Thank you for completing the form. Our team is now configuring your Qwillio agent. You will be redirected to your dashboard.' },
  'onboard.done.agent': { fr: 'Votre agent vocal sera opérationnel sous 24h', en: 'Your voice agent will be live within 24h' },

  // ── Self Onboarding ──
  'selfOnboard.step1.title': { fr: 'Votre entreprise', en: 'Your business' },
  'selfOnboard.step1.subtitle': { fr: 'Dites-nous en plus sur votre activité.', en: 'Tell us more about your business.' },
  'selfOnboard.businessName': { fr: "Nom de l'entreprise", en: 'Business name' },
  'selfOnboard.industry': { fr: 'Secteur', en: 'Industry' },
  'selfOnboard.selectIndustry': { fr: 'Choisir un secteur...', en: 'Select industry...' },
  'selfOnboard.website': { fr: 'Site web', en: 'Website' },
  'selfOnboard.step2.title': { fr: 'Votre numéro', en: 'Your phone number' },
  'selfOnboard.step2.subtitle': { fr: 'Le numéro sur lequel Qwillio prendra vos appels.', en: 'The number where Qwillio will answer your calls.' },
  'selfOnboard.phone': { fr: 'Numéro de téléphone', en: 'Phone number' },
  'selfOnboard.phoneHint': { fr: 'Vous pourrez configurer le transfert plus tard.', en: 'You can configure call forwarding later.' },

  // ── Confirm Email ──
  'confirm.loading': { fr: 'Confirmation en cours...', en: 'Confirming your email...', nl: 'Bevestiging bezig...' },
  'confirm.wait': { fr: 'Veuillez patienter.', en: 'Please wait a moment.', nl: 'Even geduld.' },
  'confirm.success': { fr: 'Email confirmé !', en: 'Email confirmed!', nl: 'E-mailadres bevestigd!' },
  'confirm.redirect': { fr: 'Redirection vers la configuration de votre compte...', en: 'Redirecting you to setup your account...', nl: 'U wordt doorgestuurd naar de instelling van uw account...' },
  'confirm.failed': { fr: 'Confirmation échouée', en: 'Confirmation failed', nl: 'Bevestiging mislukt' },
  'confirm.missingToken': { fr: 'Jeton de confirmation manquant.', en: 'Missing confirmation token.', nl: 'Bevestigingscode ontbreekt.' },
  'confirm.errorFallback': { fr: 'Impossible de confirmer l\'email.', en: 'Failed to confirm email.', nl: 'Het e-mailadres kon niet bevestigd worden.' },
  'confirm.goLogin': { fr: 'Aller à la connexion', en: 'Go to login', nl: 'Naar aanmelden' },

  // ── Back link ──

  // ══════════════════════════════════════════════════════════
  // CLIENT DASHBOARD (cdash.*)
  // ══════════════════════════════════════════════════════════

} as const;

export type TranslationKey = keyof typeof translations;

export function t(key: TranslationKey, lang: Lang): string {
  const entry = translations[key] as Partial<Record<Lang, string>> | undefined;
  return entry?.[lang] || entry?.fr || key;
}

export default translations;
