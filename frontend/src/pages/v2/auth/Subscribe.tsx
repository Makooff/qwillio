import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check, Loader2, LogOut, ShieldCheck } from '../../../components/icons';
import LangToggle from '../../../components/LangToggle';
import { useLang } from '../../../stores/langStore';
import { useAuthStore } from '../../../stores/authStore';
import api from '../../../services/api';
import { captureBillingPeriod, clearBillingPeriod, readBillingPeriod } from '../../../lib/billingPeriod';
import type { BillingPeriod } from '../../../lib/billingPeriod';
import { captureSignupPlan, clearSignupPlan, readSignupPlan } from '../../../lib/signupSelection';
import { annualTotalEur, annualMonthlyEquivalentEur } from '../../../lib/pricing';
import { PLAN_MINUTES, PLAN_MONTHLY_EUR, PLAN_TRIAL_MINUTES, SETUP_SERVICE_PRICE_EUR, TRIAL_DAYS, TRIAL_NO_CARD_UI, formatMinutes } from '../pricing-plans';
import type { PlanId } from '../pricing-plans';
import AuthShell, { AUTH_ALERT, AUTH_FIELD, AUTH_LABEL, AUTH_SELECT, AUTH_SUBMIT } from './AuthShell';
import { formatEuro, formatNumber, pick } from '../../../lib/locale';

/* Chevron du sélecteur pilule (AuthShell). Ne intercepte pas les clics:
   tout le contrôle reste le <select> natif, accessible clavier. */
function SelectChevron() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-q2-faint"
      width="14" height="14" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/**
 * Second gate of sign-up: pick a plan and register a card.
 *
 * Nothing is charged here. The card opens the free trial and is what the
 * subscription bills against once the trial ends. The Client record is created
 * by the Stripe webhook, not by this page, so an abandoned checkout leaves no
 * half-made customer behind.
 */

/* Prix et minutes lus dans `pricing-plans.ts`, jamais recopiés: cette liste
   affichait encore 250 / 750 / 2 000 / 5 000 minutes après le passage à la
   grille du 24/11/2026. */
const PLAN_NAMES: Record<PlanId, string> = { solo: 'Solo', starter: 'Starter', pro: 'Pro', enterprise: 'Enterprise' };
const PLANS = (['solo', 'starter', 'pro', 'enterprise'] as const).map((key) => ({
  key,
  name: PLAN_NAMES[key],
  price: PLAN_MONTHLY_EUR[key],
  minutes: PLAN_MINUTES[key],
  trialMinutes: PLAN_TRIAL_MINUTES[key],
  popular: key === 'pro',
}));

const INDUSTRIES: { key: string; fr: string; en: string; nl: string }[] = [
  { key: 'restaurant', fr: 'Restaurant', en: 'Restaurant', nl: 'Restaurant' },
  { key: 'medical', fr: 'Médical', en: 'Medical', nl: 'Medisch' },
  { key: 'legal', fr: 'Juridique', en: 'Legal', nl: 'Juridisch' },
  { key: 'real-estate', fr: 'Immobilier', en: 'Real estate', nl: 'Vastgoed' },
  { key: 'salon', fr: 'Salon de coiffure ou de beauté', en: 'Hair or beauty salon', nl: 'Kapsalon of schoonheidssalon' },
  { key: 'automotive', fr: 'Garage', en: 'Automotive', nl: 'Garage' },
  { key: 'dental', fr: 'Dentaire', en: 'Dental', nl: 'Tandarts' },
  { key: 'hvac', fr: 'Chauffage et plomberie', en: 'Heating and plumbing', nl: 'Verwarming en sanitair' },
  { key: 'retail', fr: 'Commerce', en: 'Retail', nl: 'Handel' },
  { key: 'other', fr: 'Autre', en: 'Other', nl: 'Andere' },
];


export default function Subscribe() {
  const navigate = useNavigate();
  const { logout } = useAuthStore();
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const [searchParams] = useSearchParams();

  const [businessName, setBusinessName] = useState('');
  const [industry, setIndustry] = useState('');
  const [selectedPlan, setSelectedPlan] = useState<string>('pro');
  /* Le pays de facturation du client: posé sur le Client par le webhook et
     utilisé par tout ce qui dépend du marché (destinations, présomptions).
     Choix EXPLICITE Belgique/France — l'offre ne vend que ces deux marchés,
     et deviner le pays depuis la langue du site a déjà créé des comptes
     français enregistrés en Belgique (A5). */
  const [country, setCountry] = useState<'BE' | 'FR'>('BE');
  /* Le choix fait sur la page tarifs sert de DÉFAUT, pas de verdict: on arrive
     aussi ici par « Essayer » dans la nav, sans être passé par les tarifs. Sans
     ce sélecteur, cette page affichait des prix mensuels tout en pouvant
     facturer douze mois d'un coup — le même écart entre l'annoncé et le
     prélevé que la caisse a produit le 09/09. */
  const [billing, setBilling] = useState<BillingPeriod>('monthly');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  /* L'installation par nos soins, cochée à la caisse. Proposée seulement si
     le propriétaire en a fixé le prix (`SETUP_SERVICE_PRICE_EUR`). */
  const [withSetup, setWithSetup] = useState(false);
  /* Deux signaux pour l'anti-abus de l'essai sans carte: le temps passé sur
     le formulaire et un champ piège que seuls les robots remplissent. */
  const [openedAt] = useState(() => Date.now());
  const [honeypot, setHoneypot] = useState('');

  /* On peut aussi atterrir directement ici depuis un lien tarifaire. La
     capture d'abord, la lecture ensuite: l'ordre décide si `?billing=annual`
     et `?plan=starter` sont vus ou perdus. Un plan inconnu dans l'URL est
     rejeté par la capture: le défaut Pro reste une décision de l'écran. */
  useEffect(() => {
    captureBillingPeriod(window.location.search);
    captureSignupPlan(window.location.search);
    setBilling(readBillingPeriod());
    const planFromPricing = readSignupPlan();
    if (planFromPricing) setSelectedPlan(planFromPricing);
  }, []);

  useEffect(() => {
    if (searchParams.get('payment') === 'cancelled') {
      setError(tr('Paiement annulé. Vous pouvez réessayer quand vous êtes prêt.', 'Payment cancelled. You can try again whenever you are ready.', 'Betaling geannuleerd. U kunt het opnieuw proberen wanneer u er klaar voor bent.'));
    }
  }, [searchParams, lang]);

  const submit = async (noCard = false) => {
    if (!businessName.trim()) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/checkout', {
        ...(noCard
          ? {
              noCard: true,
              signals: { formSubmitTime: Math.round((Date.now() - openedAt) / 1000), honeypotFilled: honeypot !== '' },
            }
          : { withSetup: withSetup && SETUP_SERVICE_PRICE_EUR > 0 }),
        businessName: businessName.trim(),
        industry: industry || null,
        planType: selectedPlan,
        /* Ce que l'écran AFFICHE, pas ce que le stockage retient: les deux
           coïncident tant que personne ne touche au sélecteur, et c'est le
           sélecteur qui a raison. Le back refait le contrôle: seul « annual »
           vaut annuel. */
        billingPeriod: billing,
        /* La langue du site à la caisse: c'est elle que l'agent parlera au
           premier appel. Le client peut la changer ensuite dans Paramètres. */
        language: lang,
        /* Le pays choisi ci-dessous, porté jusqu'au webhook: c'est la
           métadonnée de session qui décide du `country` posé sur le Client,
           pas une supposition faite après coup. Le serveur refait le
           contrôle (BE/FR uniquement). */
        country,
      });
      if (data?.trialStarted) {
        /* Essai sans carte: le client existe déjà, on relit l'utilisateur
           pour que le garde du routeur le laisse entrer. */
        clearBillingPeriod();
        clearSignupPlan();
        await useAuthStore.getState().checkAuth();
        navigate('/onboard');
        return;
      }
      if (data?.checkoutUrl) {
        /* Le choix a servi: le laisser traîner ferait basculer en annuel une
           seconde souscription faite dans le même onglet. Le forfait aussi. */
        clearBillingPeriod();
        clearSignupPlan();
        window.location.href = data.checkoutUrl;
        return;
      }
      setError(tr('Le paiement est indisponible pour le moment.', 'Checkout is unavailable right now.', 'Betalen is momenteel niet mogelijk.'));
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 403) {
        setError(tr(
          "L'essai sans carte n'est pas disponible pour ce compte. Vous pouvez démarrer l'essai avec une carte, rien n'est débité avant la fin.",
          'The no-card trial is not available for this account. You can start the trial with a card, nothing is charged before it ends.',
          'De proefperiode zonder kaart is niet beschikbaar voor dit account. U kunt starten met een kaart, er wordt niets aangerekend voor het einde.',
        ));
        return;
      }
      if (status === 409) {
        /* ON RELIT L'UTILISATEUR AVANT DE ROUTER.
           Le commentaire promettait « the refreshed user », mais rien ne le
           rafraîchissait: on naviguait sur un `user` périmé, le garde de
           /onboard renvoyait ici, et la page se rechargeait vide sans un
           mot. Une boucle silencieuse sur l'écran de paiement.
           Si l'abonnement existe vraiment, on entre. Sinon on le DIT. */
        await useAuthStore.getState().checkAuth();
        const frais = useAuthStore.getState().user as { hasSubscription?: boolean } | null;
        if (frais?.hasSubscription) {
          navigate('/onboard');
          return;
        }
        setError(tr("Un abonnement est déjà enregistré sur ce compte. Écrivez-nous si ce n'est pas le cas.", 'A subscription is already recorded on this account. Contact us if that is wrong.', "Op dit account staat al een abonnement. Mail ons als dat niet klopt."));
        return;
      }
      setError(tr("Impossible d'ouvrir le paiement. Réessayez.", 'Could not open checkout. Please try again.', "De betaalpagina kon niet worden geopend. Probeer het opnieuw."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      wide
      title={tr('Votre forfait', 'Your plan', 'Uw formule')}
      subtitle={tr(
        `${TRIAL_DAYS} jours d'essai. Carte requise, rien n'est débité avant la fin de l'essai.`
          + (billing === 'annual' ? ' Ensuite, douze mois prélevés en une fois.' : ''),
        `${TRIAL_DAYS}-day trial. Card required, nothing is charged until the trial ends.`
          + (billing === 'annual' ? ' After that, twelve months are charged at once.' : ''),
        `${TRIAL_DAYS} dagen gratis proberen. Een kaart is vereist, er wordt niets aangerekend voor het einde van de proefperiode.`
          + (billing === 'annual' ? ' Daarna worden twaalf maanden in één keer aangerekend.' : ''),
      )}
      headerRight={
        <>
          <span className="text-sm text-q2-body">{tr('Étape 1 / 2', 'Step 1 / 2', 'Stap 1 / 2')}</span>
          <LangToggle />
          <button
            onClick={() => { logout(); navigate('/'); }}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-2 -mx-2 rounded-full text-sm text-q2-body hover:text-[color:var(--q2-bad-ink)] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo/40"
            title={tr('Se déconnecter', 'Log out', 'Uitloggen')}
          >
            <LogOut size={16} />
          </button>
        </>
      }
    >
      {error && (
        <p role="alert" className={`${AUTH_ALERT} mb-6`}>
          {error}
        </p>
      )}

      <label className="block mb-4">
        <span className={AUTH_LABEL}>{tr('Nom de votre entreprise', 'Business name', 'Naam van uw bedrijf')}</span>
        <input
          type="text"
          required
          value={businessName}
          onChange={e => setBusinessName(e.target.value)}
          placeholder="Acme Inc."
          className={AUTH_FIELD}
        />
      </label>

      <label className="block mb-8">
        <span className={AUTH_LABEL}>{tr('Secteur', 'Industry', 'Sector')}</span>
        <div className="relative">
          <select
            value={industry}
            onChange={e => setIndustry(e.target.value)}
            className={AUTH_SELECT}
          >
            <option value="">{tr('Choisir…', 'Select…', 'Kiezen…')}</option>
            {INDUSTRIES.map(ind => (
              <option key={ind.key} value={ind.key}>{tr(ind.fr, ind.en, ind.nl)}</option>
            ))}
          </select>
          <SelectChevron />
        </div>
      </label>

      <label className="block mb-8">
        <span className={AUTH_LABEL}>{tr('Pays', 'Country', 'Land')}</span>
        <div className="relative">
          <select
            aria-label={tr('Pays', 'Country', 'Land')}
            value={country}
            onChange={e => setCountry(e.target.value as 'BE' | 'FR')}
            className={AUTH_SELECT}
          >
            <option value="BE">{tr('Belgique', 'Belgium', 'België')}</option>
            <option value="FR">{tr('France', 'France', 'Frankrijk')}</option>
          </select>
          <SelectChevron />
        </div>
      </label>

      {/* Même vocabulaire que le sélecteur de la page tarifs, et comme lui il ne
          s'anime PAS: un choix qu'on bascule pour comparer doit répondre à
          l'instant, pas jouer une transition à chaque aller-retour. */}
      <div
        role="group"
        aria-label={tr('Fréquence de facturation', 'Billing frequency', 'Facturatiefrequentie')}
        className="inline-flex items-center gap-1 p-1 mb-4 rounded-full border border-q2-plate bg-q2-canvas"
      >
        {(['monthly', 'annual'] as const).map(période => (
          <button
            key={période}
            type="button"
            onClick={() => setBilling(période)}
            aria-pressed={billing === période}
            className={`inline-flex items-center gap-2 px-5 py-2 rounded-full text-[13px] font-medium transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo/40 active:scale-[0.97] ${
              billing === période
                ? 'bg-q2-ink text-q2-canvas'
                : 'text-q2-body hover:bg-q2-plate'
            }`}
          >
            {période === 'monthly'
              ? (tr('Mensuel', 'Monthly', 'Maandelijks'))
              : (tr('Annuel', 'Annual', 'Jaarlijks'))}
            {période === 'annual' && (
              <span
                className={`text-[11px] font-medium px-1.5 py-0.5 rounded-full ${
                  billing === 'annual' ? 'bg-white/15 text-q2-canvas' : 'bg-q2-plate text-q2-graphite'
                }`}
              >
                −20&nbsp;%
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {PLANS.map(plan => (
          <button
            key={plan.key}
            type="button"
            onClick={() => setSelectedPlan(plan.key)}
            aria-pressed={selectedPlan === plan.key}
            className={`w-full flex items-start gap-3 sm:gap-4 p-4 sm:p-5 rounded-[20px] border text-left transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo/40 ${
              selectedPlan === plan.key
                ? 'border-q2-ink bg-q2-canvas'
                : 'border-q2-plate bg-q2-canvas hover:border-q2-faint'
            }`}
          >
            <span className={`mt-1 w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 ${
              selectedPlan === plan.key ? 'border-q2-ink bg-q2-ink' : 'border-q2-plate'
            }`}>
              {selectedPlan === plan.key && <Check size={12} className="text-q2-canvas" />}
            </span>

            <span className="flex-1 min-w-0">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-base font-medium text-q2-ink">{plan.name}</span>
                {plan.popular && (
                  <span className="q2-eyebrow text-[color:var(--q2-indigo-ink)] rounded-full border border-q2-indigo/30 px-2.5 py-1">
                    {tr('Populaire', 'Popular', 'Populair')}
                  </span>
                )}
              </span>
              <span className="block text-sm text-q2-body mt-0.5 tabular-nums">
                {tr(`${formatMinutes(plan.minutes, 'fr')} minutes incluses par mois`, `${formatMinutes(plan.minutes, 'en')} minutes included per month`, `${formatNumber(plan.minutes, 'nl')} minuten inbegrepen per maand`)}
              </span>
              <span className="block text-[11px] font-medium text-q2-graphite mt-1.5">
                {tr(
                  `${TRIAL_DAYS} jours d'essai, ${formatMinutes(plan.trialMinutes, 'fr')} minutes offertes`,
                  `${TRIAL_DAYS}-day trial, ${formatMinutes(plan.trialMinutes, 'en')} minutes included`,
                  `${TRIAL_DAYS} dagen proberen, ${formatNumber(plan.trialMinutes, 'nl')} minuten inbegrepen`,
                )}
              </span>
            </span>

            <span className="flex-shrink-0 text-right leading-tight whitespace-nowrap">
              <span className="text-lg font-medium text-q2-ink tabular-nums">
                {formatEuro(billing === 'annual' ? annualMonthlyEquivalentEur(plan.price) : plan.price, lang).replace(' ', '\u00a0')}
              </span>
              <span className="text-sm text-q2-body">{tr('/mois', '/mo', '/maand')}</span>
              {billing === 'annual' && (
                /* Le montant réellement prélevé, en une fois. L'équivalent
                   mensuel au-dessus aide à comparer, celui-ci engage. */
                <span className="block text-[11px] text-q2-body mt-1 tabular-nums">
                  {tr(`Facturé ${formatEuro(annualTotalEur(plan.price), 'fr')}/an`, `Billed ${formatEuro(annualTotalEur(plan.price), 'en')}/yr`, `${formatEuro(annualTotalEur(plan.price), 'nl')} per jaar gefactureerd`)}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>

      {SETUP_SERVICE_PRICE_EUR > 0 && (
        <label className="mt-8 flex items-start gap-3 text-[14px] leading-relaxed text-q2-graphite q2-body-text">
          <input
            type="checkbox"
            checked={withSetup}
            onChange={(e) => setWithSetup(e.target.checked)}
            className="mt-1 h-4 w-4 accent-q2-indigo"
          />
          <span>
            {tr(
              `Installation par nos soins (${formatEuro(SETUP_SERVICE_PRICE_EUR, 'fr')}, une fois) : nous configurons votre réceptionniste avec vous. Prélevée à la caisse, hors essai.`,
              `Done-for-you setup (${formatEuro(SETUP_SERVICE_PRICE_EUR, 'en')}, one time): we configure your receptionist with you. Charged at checkout, outside the trial.`,
              `Installatie door ons (${formatEuro(SETUP_SERVICE_PRICE_EUR, 'nl')}, eenmalig): wij stellen uw receptionist samen met u in. Aangerekend bij het afrekenen, buiten de proefperiode.`,
            )}
          </span>
        </label>
      )}

      {/* Champ piège pour l'anti-abus: invisible et hors tabulation. */}
      <input
        type="text"
        name="website_url"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        className="absolute left-[-9999px] h-0 w-0 opacity-0"
      />

      <button
        type="button"
        onClick={() => submit(false)}
        disabled={loading || !businessName.trim()}
        className={`${AUTH_SUBMIT} mt-8`}
      >
        {loading && <Loader2 size={16} />}
        {loading
          ? (tr('Redirection…', 'Redirecting…', 'Bezig met doorsturen…'))
          : (tr('Enregistrer ma carte', 'Add my card', 'Mijn kaart registreren'))}
      </button>

      {TRIAL_NO_CARD_UI && billing === 'monthly' && (
        <button
          type="button"
          onClick={() => submit(true)}
          disabled={loading || !businessName.trim()}
          className="mt-3 w-full rounded-full border border-q2-plate px-5 py-3 text-[15px] font-medium text-q2-ink transition-colors hover:bg-q2-canvas disabled:opacity-50"
        >
          {tr(
            `Essayer ${TRIAL_DAYS} jours sans carte (${PLAN_TRIAL_MINUTES[selectedPlan as PlanId]} minutes d'appel)`,
            `Try ${TRIAL_DAYS} days without a card (${PLAN_TRIAL_MINUTES[selectedPlan as PlanId]} call minutes)`,
            `${TRIAL_DAYS} dagen proberen zonder kaart (${PLAN_TRIAL_MINUTES[selectedPlan as PlanId]} belminuten)`,
          )}
        </button>
      )}

      <p className="mt-4 flex items-start gap-2 text-[13px] leading-relaxed text-q2-body q2-body-text">
        <ShieldCheck size={15} className="mt-0.5 flex-shrink-0 text-q2-indigo" aria-hidden="true" />
        {tr(`Paiement sécurisé par Stripe. Aucun débit pendant ${TRIAL_DAYS} jours, annulable à tout moment avant la fin de l'essai.`, `Secured by Stripe. Nothing is charged for ${TRIAL_DAYS} days, cancel any time before the trial ends.`, `Veilig betalen via Stripe. ${TRIAL_DAYS} dagen lang wordt er niets aangerekend, en u kunt op elk moment opzeggen voor het einde van de proefperiode.`)}
      </p>
    </AuthShell>
  );
}
