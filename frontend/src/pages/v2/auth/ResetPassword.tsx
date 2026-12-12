import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Eye, EyeOff } from '../../../components/icons';
import api from '../../../services/api';
import { useSEO } from '../../../hooks/useSEO';
import { useTr } from '../../../hooks/useTr';
import AuthShell, {
  AUTH_FIELD,
  AUTH_ICON_PLATE,
  AUTH_LABEL,
  AUTH_LINK,
  AUTH_SUBMIT,
} from './AuthShell';

/* Réinitialisation V2, registre clair. Logique portée de
   pages/ResetPassword.tsx: jeton lu dans l'URL, redirection après 2,2 s. */

export default function ResetPassword() {
  const tr = useTr();
  useSEO({ title: tr('Réinitialiser le mot de passe · Qwillio', 'Reset password · Qwillio', 'Wachtwoord opnieuw instellen · Qwillio'), noindex: true });

  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 10) {
      setError(tr('Le mot de passe doit contenir au moins 10 caractères.', 'The password must be at least 10 characters long.', 'Het wachtwoord moet minstens 10 tekens bevatten.'));
      return;
    }
    if (password !== confirm) {
      setError(tr('Les mots de passe ne correspondent pas.', 'The passwords do not match.', 'De wachtwoorden komen niet overeen.'));
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, password });
      setDone(true);
      setTimeout(() => navigate('/login'), 2200);
    } catch (err: any) {
      const errData = err?.response?.data?.error;
      setError(typeof errData === 'string' ? errData : tr('Lien invalide ou expiré. Veuillez en demander un nouveau.', 'Invalid or expired link. Please request a new one.', 'Ongeldige of verlopen link. Vraag een nieuwe aan.'));
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <AuthShell
        title={tr('Mot de passe mis à jour', 'Password updated', 'Wachtwoord bijgewerkt')}
        subtitle={tr('Vous allez être redirigé vers la connexion…', 'Taking you to the login page…', 'U wordt doorgestuurd naar de inlogpagina…')}
      >
        <span className={AUTH_ICON_PLATE}>
          <CheckCircle2 size={20} className="text-q2-indigo" aria-hidden="true" />
        </span>
      </AuthShell>
    );
  }

  if (!token) {
    return (
      <AuthShell
        title={tr('Lien invalide', 'Invalid link', 'Ongeldige link')}
        subtitle={tr('Ce lien de réinitialisation est incomplet ou expiré.', 'This reset link is incomplete or has expired.', 'Deze link is onvolledig of verlopen.')}
      >
        <Link to="/forgot-password" className={`${AUTH_LINK} inline-flex items-center gap-1.5 text-[14px] font-medium`}>
          {tr('Demander un nouveau lien', 'Request a new link', 'Nieuwe link aanvragen')} <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={tr('Nouveau mot de passe', 'New password', 'Nieuw wachtwoord')}
      subtitle={tr('Choisissez un nouveau mot de passe (10 caractères minimum).', 'Choose a new password (at least 10 characters).', 'Kies een nieuw wachtwoord (minstens 10 tekens).')}
      footer={
        <Link to="/login" className={AUTH_LINK}>
          {tr('Retour à la connexion', 'Back to log in', 'Terug naar inloggen')}
        </Link>
      }
    >
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="password" className={AUTH_LABEL}>{tr('Nouveau mot de passe', 'New password', 'Nieuw wachtwoord')}</label>
        <div className="relative">
          <input
            id="password"
            type={showPw ? 'text' : 'password'}
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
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
            {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        <label htmlFor="confirm" className={`${AUTH_LABEL} mt-4`}>{tr('Confirmer le mot de passe', 'Confirm password', 'Bevestig het wachtwoord')}</label>
        <input
          id="confirm"
          type={showPw ? 'text' : 'password'}
          required
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="••••••••"
          className={AUTH_FIELD}
        />

        {error && (
          <p className="mt-3 text-[13px] leading-relaxed text-[color:var(--q2-bad-ink)]" role="alert">{error}</p>
        )}

        <button type="submit" disabled={loading || !password || !confirm} className={`${AUTH_SUBMIT} mt-5`}>
          {loading ? tr('Mise à jour…', 'Updating…', 'Bezig met bijwerken…') : tr('Réinitialiser le mot de passe', 'Reset password', 'Wachtwoord opnieuw instellen')}
          {!loading && <ArrowRight size={16} aria-hidden="true" />}
        </button>
      </form>
    </AuthShell>
  );
}
