import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MailCheck } from '../../../components/icons';
import api from '../../../services/api';
import { useSEO } from '../../../hooks/useSEO';
import { useTr } from '../../../hooks/useTr';
import { useLang } from '../../../stores/langStore';
import AuthShell, {
  AUTH_FIELD,
  AUTH_ICON_PLATE,
  AUTH_LABEL,
  AUTH_LINK,
  AUTH_SUBMIT,
} from './AuthShell';

/* Mot de passe oublié V2, registre clair. Logique portée de
   pages/ForgotPassword.tsx: réponse volontairement générique, jamais
   d'indication sur l'existence du compte. */

export default function ForgotPassword() {
  const tr = useTr();
  const lang = useLang((s) => s.lang);
  useSEO({ title: tr('Mot de passe oublié · Qwillio', 'Forgot password · Qwillio', 'Wachtwoord vergeten · Qwillio'), noindex: true });

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      // The endpoint only accepts fr/en for now (validators.ts): a Dutch
      // reader gets the French email until the backend sends Dutch ones.
      const language = lang === 'en' ? 'en' : 'fr';
      await api.post('/auth/forgot-password', { email: email.trim(), language });
    } catch {
      // Intentionally ignore, the endpoint always responds generically so we
      // never reveal whether the address exists.
    } finally {
      setLoading(false);
      setSent(true);
    }
  }

  if (sent) {
    return (
      <AuthShell
        title={tr('Vérifiez vos courriels', 'Check your email', 'Controleer uw mailbox')}
        subtitle={tr(
          <>
            Si un compte existe pour <strong className="font-medium text-q2-ink">{email.trim()}</strong>, un lien de
            réinitialisation vient d'être envoyé. Le lien expire dans 1 heure.
          </>,
          <>
            If an account exists for <strong className="font-medium text-q2-ink">{email.trim()}</strong>, a reset
            link has just been sent. The link expires in 1 hour.
          </>,
          <>
            Als er een account bestaat voor <strong className="font-medium text-q2-ink">{email.trim()}</strong>, hebben
            we net een link gestuurd om uw wachtwoord opnieuw in te stellen. De link verloopt na 1 uur.
          </>,
        )}
      >
        <div className="flex flex-col gap-6">
          <span className={AUTH_ICON_PLATE}>
            <MailCheck size={20} className="text-q2-indigo" aria-hidden="true" />
          </span>
          <Link to="/login" className={`${AUTH_LINK} inline-flex items-center gap-1.5 text-[14px] font-medium`}>
            {tr('Retour à la connexion', 'Back to log in', 'Terug naar inloggen')} <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={tr('Mot de passe oublié ?', 'Forgot your password?', 'Wachtwoord vergeten?')}
      subtitle={tr(
        'Entrez votre adresse courriel et nous vous enverrons un lien pour réinitialiser votre mot de passe.',
        'Enter your email address and we will send you a link to reset your password.',
        'Vul uw e-mailadres in, dan sturen we u een link om uw wachtwoord opnieuw in te stellen.',
      )}
      footer={
        <Link to="/login" className={AUTH_LINK}>
          {tr('Retour à la connexion', 'Back to log in', 'Terug naar inloggen')}
        </Link>
      }
    >
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="email" className={AUTH_LABEL}>{tr('Adresse courriel', 'Email address', 'E-mailadres')}</label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={tr('vous@entreprise.be', 'you@company.com', 'u@bedrijf.be')}
          className={AUTH_FIELD}
        />
        <button type="submit" disabled={loading || !email.trim()} className={`${AUTH_SUBMIT} mt-5`}>
          {loading ? tr('Envoi…', 'Sending…', 'Bezig met verzenden…') : tr('Envoyer le lien', 'Send the link', 'Link versturen')}
          {!loading && <ArrowRight size={16} aria-hidden="true" />}
        </button>
      </form>
    </AuthShell>
  );
}
