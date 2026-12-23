import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, ShieldCheck } from '../../../components/icons';
import { useAuthStore } from '../../../stores/authStore';
import { useSEO } from '../../../hooks/useSEO';
import { useTr } from '../../../hooks/useTr';
import AuthShell, {
  AuthDivider,
  GoogleAuthV2,
  AUTH_ALERT,
  AUTH_FIELD,
  AUTH_LABEL,
  AUTH_LINK,
  AUTH_SUBMIT,
} from './AuthShell';

/* Connexion V2, registre clair (DA/v2-direction.md).
   La logique (authStore.login, Google, redirections par rôle) est celle de
   pages/Login.tsx, portée sans modification. */

export default function Login() {
  const tr = useTr();
  useSEO({ title: tr('Connexion · Qwillio', 'Log in · Qwillio', 'Inloggen · Qwillio'), noindex: true });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  /* Étape 2 de la double authentification: le jeton d'étape rendu par le
     serveur après le mot de passe (ou Google), puis le code. */
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);

  const { login, completeMfa } = useAuthStore();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Retour après connexion (une invitation à accepter, par exemple). Un
  // chemin interne seulement: jamais une adresse d'un autre site.
  const next = params.get('next');
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;

  function goHome() {
    const { user } = useAuthStore.getState();
    if (safeNext) { navigate(safeNext); return; }
    /* Un affilié sans commerce va dans SON espace, pas dans l'inscription
       d'un commerce qu'il n'a pas. */
    const affiliateOnly = (user as { isAffiliate?: boolean; clientId?: string | null } | null)?.isAffiliate
      && !(user as { clientId?: string | null } | null)?.clientId;
    if (user?.role !== 'admin' && affiliateOnly) { navigate('/affiliate/dashboard'); return; }
    navigate(user?.role === 'admin' ? '/admin' : (user?.onboardingCompleted ? '/dashboard' : '/onboard'));
  }

  async function handleMfa(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaToken) return;
    setError('');
    setLoading(true);
    try {
      await completeMfa(mfaToken, code.trim());
      goHome();
    } catch (err: any) {
      const reason = err?.response?.data?.reason;
      if (reason === 'mfa_token_invalid') {
        setMfaToken(null);
        setCode('');
      }
      setError(err?.response?.data?.error || 'Code incorrect.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const outcome = await login(email.trim(), password);
      if (outcome.mfaRequired) {
        setMfaToken(outcome.mfaToken);
        setPassword('');
        return;
      }
      goHome();
    } catch (err: any) {
      if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
        setError(tr(
          'Le serveur met du temps à répondre. Veuillez réessayer dans quelques secondes.',
          'The server is slow to respond. Please try again in a few seconds.',
          'De server reageert traag. Probeer het over enkele seconden opnieuw.',
        ));
      } else {
        const errData = err?.response?.data?.error;
        setError(typeof errData === 'string' ? errData : (errData?.message || err?.message || tr('Identifiants incorrects.', 'Incorrect email or password.', 'Onjuist e-mailadres of wachtwoord.')));
      }
    } finally {
      setLoading(false);
    }
  }

  if (mfaToken) {
    return (
      <AuthShell
        title="Vérification en deux étapes"
        subtitle={useRecovery
          ? 'Saisissez un de vos codes de secours. Chaque code ne sert qu’une fois.'
          : 'Saisissez le code à six chiffres affiché par votre application d’authentification.'}
      >
        <div className="flex flex-col gap-6">
          {error && (
            <div className={AUTH_ALERT} role="alert">
              {error}
            </div>
          )}
          <form onSubmit={handleMfa} className="space-y-5">
            <div>
              <label htmlFor="login-mfa-code" className={AUTH_LABEL}>
                {useRecovery ? 'Code de secours' : 'Code de vérification'}
              </label>
              <input
                id="login-mfa-code"
                name="code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={useRecovery ? 'XXXXX-XXXXX' : '123456'}
                inputMode={useRecovery ? 'text' : 'numeric'}
                autoComplete="one-time-code"
                autoFocus
                required
                className={`${AUTH_FIELD} tracking-[0.2em]`}
              />
            </div>
            <button type="submit" disabled={loading || !code.trim()} className={AUTH_SUBMIT}>
              {loading ? 'Vérification…' : 'Valider'}
              {!loading && <ShieldCheck size={16} aria-hidden="true" />}
            </button>
          </form>
          <div className="flex items-center justify-between gap-4 text-[13px]">
            <button type="button" className={AUTH_LINK} onClick={() => { setUseRecovery(!useRecovery); setCode(''); setError(''); }}>
              {useRecovery ? 'Utiliser l’application' : 'Utiliser un code de secours'}
            </button>
            <button type="button" className={AUTH_LINK} onClick={() => { setMfaToken(null); setCode(''); setError(''); }}>
              Retour
            </button>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={tr('Bienvenue', 'Welcome back', 'Welkom')}
      subtitle={tr('Connectez-vous à votre espace Qwillio.', 'Log in to your Qwillio account.', 'Log in op uw Qwillio-account.')}
      footer={
        <>
          {tr('Pas encore de compte ?', 'No account yet?', 'Nog geen account?')}{' '}
          <Link to="/register" className={AUTH_LINK}>
            {tr('Créer un compte', 'Create an account', 'Account aanmaken')}
          </Link>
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
            <label htmlFor="login-email" className={AUTH_LABEL}>{tr('Adresse email', 'Email address', 'E-mailadres')}</label>
            <input
              id="login-email"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={tr('vous@entreprise.be', 'you@company.com', 'u@bedrijf.be')}
              required
              autoComplete="email"
              className={AUTH_FIELD}
            />
          </div>

          <div>
            <label htmlFor="login-password" className={AUTH_LABEL}>{tr('Mot de passe', 'Password', 'Wachtwoord')}</label>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                autoComplete="current-password"
                className={`${AUTH_FIELD} pr-12`}
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                aria-label={showPw
                  ? tr('Masquer le mot de passe', 'Hide password', 'Wachtwoord verbergen')
                  : tr('Afficher le mot de passe', 'Show password', 'Wachtwoord tonen')}
                className="absolute inset-y-0 right-2 my-auto flex h-9 w-9 items-center justify-center rounded-full text-q2-body hover:text-q2-graphite transition-colors duration-150 focus:outline-none focus-visible:text-q2-ink focus-visible:ring-2 focus-visible:ring-q2-indigo/50"
              >
                {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 text-[13px]">
            <label className="flex items-center gap-2.5 cursor-pointer text-q2-body">
              <input
                type="checkbox"
                name="rememberMe"
                defaultChecked
                className="w-4 h-4 rounded border-q2-plate accent-[#1d1d1f]"
              />
              {tr('Rester connecté', 'Stay signed in', 'Ingelogd blijven')}
            </label>
            <Link to="/forgot-password" className={AUTH_LINK}>
              {tr('Mot de passe oublié ?', 'Forgot your password?', 'Wachtwoord vergeten?')}
            </Link>
          </div>

          <button type="submit" disabled={loading} className={AUTH_SUBMIT}>
            {loading ? tr('Connexion…', 'Logging in…', 'Bezig met inloggen…') : tr('Se connecter', 'Log in', 'Inloggen')}
            {!loading && <ArrowRight size={16} aria-hidden="true" />}
          </button>
        </form>

        <AuthDivider label={tr('ou', 'or', 'of')} />

        <GoogleAuthV2 mode="login" onError={setError} disabled={loading} onMfaRequired={setMfaToken} />
      </div>
    </AuthShell>
  );
}
