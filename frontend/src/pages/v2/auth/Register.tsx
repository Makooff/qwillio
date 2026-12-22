import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Eye, EyeOff, Mail } from '../../../components/icons';
import { useAuthStore } from '../../../stores/authStore';
import { useSEO } from '../../../hooks/useSEO';
import { useTr } from '../../../hooks/useTr';
import { useLang } from '../../../stores/langStore';
import { localizedPath } from '../../../lib/locale-routing';
import api from '../../../services/api';
import { captureBillingPeriod } from '../../../lib/billingPeriod';
import { captureSignupPlan } from '../../../lib/signupSelection';
import AuthShell, {
  AuthDivider,
  GoogleAuthV2,
  AUTH_ALERT,
  AUTH_FIELD,
  AUTH_ICON_PLATE,
  AUTH_LABEL,
  AUTH_LINK,
  AUTH_NOTICE,
  AUTH_OUTLINE,
  AUTH_SUBMIT,
} from './AuthShell';

/* Création de compte V2, registre clair (DA/v2-direction.md).
   Logique portée de pages/Register.tsx: authStore.register, écran d'activation,
   renvoi d'email, Google. La capture du parrainage reste globale. */

type Step = 'form' | 'activation';

export default function Register() {
  const tr = useTr();
  const lang = useLang((s) => s.lang);
  useSEO({ title: tr('Créer un compte · Qwillio', 'Create an account · Qwillio', 'Account aanmaken · Qwillio'), noindex: true });

  /* La page tarifs arrive ici avec ?billing=annual&plan=starter. On range
     tout de suite les deux: la confirmation d'adresse passe entre cet écran
     et le paiement, et l'URL ne survit pas au trajet. Le `sessionStorage`
     survit, lui, y compris au retour du flux Google dans le même onglet. */
  useEffect(() => {
    captureBillingPeriod(window.location.search);
    captureSignupPlan(window.location.search);
  }, []);

  const [step, setStep] = useState<Step>('form');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendOk, setResendOk] = useState(false);
  const [resendError, setResendError] = useState('');
  /* Vrai quand le serveur dit que l'email n'est PAS parti. Sans ce signal,
     l'écran promettait un message qui n'existait pas et l'inscrit attendait
     indéfiniment. */
  const [emailFailed, setEmailFailed] = useState(false);

  const { register } = useAuthStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextParam = searchParams.get('next');
  const safeNext = nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password !== confirmPw) { setError(tr('Les mots de passe ne correspondent pas.', 'The passwords do not match.', 'De wachtwoorden komen niet overeen.')); return; }
    if (password.length < 10) { setError(tr('Le mot de passe doit contenir au moins 10 caractères.', 'The password must be at least 10 characters long.', 'Het wachtwoord moet minstens 10 tekens bevatten.')); return; }
    setLoading(true);
    try {
      const { confirmationEmailSent } = await register(email.trim(), password, '');
      setEmailFailed(!confirmationEmailSent);
      const { user } = useAuthStore.getState();
      // Registration already handed out a JWT, so an unconfirmed account is
      // "logged in". Sending it to /subscribe would only get it bounced; the
      // guards own the routing from here.
      /* `?next=` (espace affilié): le compte est déjà connecté par le jeton
         de l'inscription, on y va directement, confirmé ou non: s'inscrire au
         programme ne demande pas d'abonnement. */
      if (safeNext) { navigate(safeNext); return; }
      if (user?.emailConfirmed) { navigate('/subscribe'); } else { setStep('activation'); }
    } catch (err: any) {
      const errData = err?.response?.data?.error;
      setError(typeof errData === 'string' ? errData : (errData?.message || err?.message || tr('Une erreur est survenue. Réessayez.', 'Something went wrong. Please try again.', 'Er ging iets mis. Probeer het opnieuw.')));
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setResending(true);
    setResendOk(false);
    setResendError('');
    try {
      await api.post('/auth/resend-confirmation');
      setResendOk(true);
      setEmailFailed(false);
      setTimeout(() => setResendOk(false), 5000);
    } catch {
      // L'échec était silencieux: on cliquait, rien ne bougeait, rien ne le
      // disait. Un renvoi qui échoue doit se voir.
      setResendError(tr(
        "L'envoi a échoué. Réessayez dans un instant, ou écrivez-nous à support@qwillio.com.",
        'Sending failed. Try again in a moment, or write to us at support@qwillio.com.',
        'Het verzenden is mislukt. Probeer het zo meteen opnieuw, of mail ons op support@qwillio.com.',
      ));
    } finally { setResending(false); }
  }

  if (step === 'activation') {
    return (
      <AuthShell
        title={tr('Vérifiez votre email', 'Check your email', 'Controleer uw mailbox')}
        subtitle={
          emailFailed
            ? tr("L'email n'a pas pu partir. Utilisez le bouton ci-dessous pour réessayer.", 'The email could not be sent. Use the button below to try again.', 'De e-mail kon niet worden verstuurd. Gebruik de knop hieronder om het opnieuw te proberen.')
            : tr("Un lien d'activation a été envoyé à votre adresse.", 'An activation link has been sent to your address.', 'We hebben een activeringslink naar uw adres gestuurd.')
        }
        footer={
          <Link to="/login" className={AUTH_LINK}>
            {tr('Retour à la connexion', 'Back to log in', 'Terug naar inloggen')}
          </Link>
        }
      >
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-3">
            <span className={AUTH_ICON_PLATE}>
              <Mail size={20} className="text-q2-indigo" aria-hidden="true" />
            </span>
            <p className="text-[15px] font-medium text-q2-ink break-all">{email}</p>
          </div>

          {emailFailed && !resendOk && (
            <p className={AUTH_ALERT} role="alert">
              {tr("Nous n'avons pas réussi à envoyer l'email d'activation. Réessayez ci-dessous.", 'We could not send the activation email. Try again below.', 'We konden de activeringsmail niet versturen. Probeer het hieronder opnieuw.')}
            </p>
          )}

          {resendError && (
            <p className={AUTH_ALERT} role="alert">{resendError}</p>
          )}

          {resendOk && (
            <p className={`${AUTH_NOTICE} flex items-center gap-1.5`} role="status">
              <Check size={14} aria-hidden="true" /> {tr('Email renvoyé avec succès', 'Email sent again', 'E-mail opnieuw verstuurd')}
            </p>
          )}

          <button onClick={handleResend} disabled={resending} className={`${AUTH_OUTLINE} w-full`}>
            {resending ? tr('Renvoi…', 'Sending…', 'Bezig met verzenden…') : tr("Renvoyer l'email", 'Resend the email', 'E-mail opnieuw versturen')}
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={tr('Créer votre compte', 'Create your account', 'Maak uw account aan')}
      subtitle={tr('Premiers appels en 10 minutes.', 'First calls in 10 minutes.', 'De eerste oproepen binnen 10 minuten.')}
      footer={
        <>
          <p>
            {tr('Déjà un compte ?', 'Already have an account?', 'Al een account?')}{' '}
            <Link to="/login" className={AUTH_LINK}>
              {tr('Se connecter', 'Log in', 'Inloggen')}
            </Link>
          </p>
          <p className="mt-4 text-[12px] text-q2-body">
            {tr('En créant un compte, vous acceptez nos', 'By creating an account, you accept our', 'Door een account aan te maken, aanvaardt u onze')}{' '}
            <a href={localizedPath('/terms', lang)} target="_blank" rel="noopener noreferrer" className={AUTH_LINK}>{tr('CGU', 'terms of use', 'gebruiksvoorwaarden')}</a>
            {' '}{tr('et notre', 'and our', 'en ons')}{' '}
            <a href={localizedPath('/privacy', lang)} target="_blank" rel="noopener noreferrer" className={AUTH_LINK}>{tr('politique de confidentialité', 'privacy policy', 'privacybeleid')}</a>.
          </p>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        {error && (
          <div className={AUTH_ALERT} role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="reg-email" className={AUTH_LABEL}>{tr('Adresse email', 'Email address', 'E-mailadres')}</label>
            <input
              id="reg-email" name="email" type="email" value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder={tr('vous@entreprise.be', 'you@company.com', 'u@bedrijf.be')}
              required autoComplete="email" className={AUTH_FIELD}
            />
          </div>

          <div>
            <label htmlFor="reg-password" className={AUTH_LABEL}>{tr('Mot de passe', 'Password', 'Wachtwoord')}</label>
            <div className="relative">
              <input
                id="reg-password" name="password" type={showPw ? 'text' : 'password'} value={password}
                onChange={(e) => setPassword(e.target.value)} placeholder={tr('10 caractères minimum', 'At least 10 characters', 'Minstens 10 tekens')}
                required autoComplete="new-password" className={`${AUTH_FIELD} pr-12`}
              />
              <button
                type="button" onClick={() => setShowPw(!showPw)}
                aria-label={showPw
                  ? tr('Masquer le mot de passe', 'Hide password', 'Wachtwoord verbergen')
                  : tr('Afficher le mot de passe', 'Show password', 'Wachtwoord tonen')}
                className="absolute inset-y-0 right-2 my-auto flex h-9 w-9 items-center justify-center rounded-full text-q2-body hover:text-q2-graphite transition-colors duration-150 focus:outline-none focus-visible:text-q2-ink focus-visible:ring-2 focus-visible:ring-q2-indigo/50"
              >
                {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="reg-confirm-password" className={AUTH_LABEL}>{tr('Confirmer le mot de passe', 'Confirm password', 'Bevestig het wachtwoord')}</label>
            <input
              id="reg-confirm-password" type={showPw ? 'text' : 'password'} value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)} placeholder="••••••••"
              required autoComplete="new-password" className={AUTH_FIELD}
            />
          </div>

          <button type="submit" disabled={loading} className={AUTH_SUBMIT}>
            {loading ? tr('Création…', 'Creating…', 'Bezig met aanmaken…') : tr('Créer mon compte', 'Create my account', 'Mijn account aanmaken')}
            {!loading && <ArrowRight size={16} aria-hidden="true" />}
          </button>
        </form>

        <AuthDivider label={tr('ou', 'or', 'of')} />

        <GoogleAuthV2 mode="register" onError={setError} disabled={loading} />
      </div>
    </AuthShell>
  );
}
