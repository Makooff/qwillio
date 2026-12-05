import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight } from '../../../components/icons';
import { useAuthStore } from '../../../stores/authStore';
import { useSEO } from '../../../hooks/useSEO';
import api from '../../../services/api';
import AuthShell, { AUTH_ALERT, AUTH_FIELD, AUTH_LABEL, AUTH_LINK, AUTH_SUBMIT } from './AuthShell';

/* Acceptation d'une invitation d'équipe (/invitation/:token).
   Compte existant: on se connecte puis on revient ici. Compte neuf: nom et
   mot de passe, la session est ouverte tout de suite. */

interface InvitationInfo {
  email: string;
  role: 'admin' | 'member';
  businessName: string;
  accountExists: boolean;
  expiresAt: string;
}

const ROLE_FR: Record<InvitationInfo['role'], string> = { admin: 'administrateur', member: 'membre' };

export default function AcceptInvitation() {
  useSEO({ title: 'Invitation', description: 'Rejoindre une équipe sur Qwillio.', noindex: true });
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const { user, token: session, setSession, checkAuth } = useAuthStore();
  const [info, setInfo] = useState<InvitationInfo | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get(`/team/invitations/${encodeURIComponent(token)}`)
      .then(({ data }) => setInfo(data))
      .catch((err) => setLoadError(err?.response?.data?.error || 'Cette invitation est introuvable ou n’est plus valable.'));
  }, [token]);

  const loggedInAs = session && user ? user.email : null;
  const sameAccount = !!(info && loggedInAs && loggedInAs.toLowerCase() === info.email.toLowerCase());

  async function accept(e?: React.FormEvent) {
    e?.preventDefault();
    setError('');
    setLoading(true);
    try {
      const body = sameAccount ? {} : { name: name.trim(), password };
      const { data } = await api.post(`/team/invitations/${encodeURIComponent(token)}/accept`, body);
      if (data.token && data.user) setSession(data.token, data.user);
      else await checkAuth();
      navigate('/dashboard');
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Acceptation impossible pour le moment.');
    } finally {
      setLoading(false);
    }
  }

  const loginLink = `/login?next=${encodeURIComponent(`/invitation/${token}`)}`;

  if (loadError) {
    return (
      <AuthShell title="Invitation indisponible" subtitle={loadError}>
        <Link to="/login" className={AUTH_LINK}>Aller à la connexion</Link>
      </AuthShell>
    );
  }

  if (!info) {
    return <AuthShell title="Invitation" subtitle="Chargement…"><div /></AuthShell>;
  }

  const subtitle = `Vous êtes invité à rejoindre ${info.businessName || 'une équipe'} en tant que ${ROLE_FR[info.role]}.`;

  return (
    <AuthShell title="Rejoindre l’équipe" subtitle={subtitle}>
      <div className="flex flex-col gap-6">
        {error && <div className={AUTH_ALERT} role="alert">{error}</div>}

        {sameAccount ? (
          <button type="button" onClick={() => accept()} disabled={loading} className={AUTH_SUBMIT}>
            {loading ? 'Un instant…' : 'Accepter l’invitation'}
            {!loading && <ArrowRight size={16} aria-hidden="true" />}
          </button>
        ) : loggedInAs ? (
          <p className="text-[14px] leading-relaxed text-q2-body">
            Cette invitation est adressée à <strong className="text-q2-ink">{info.email}</strong>, et vous êtes connecté
            en tant que {loggedInAs}. Déconnectez-vous puis rouvrez ce lien.
          </p>
        ) : info.accountExists ? (
          <div className="space-y-4">
            <p className="text-[14px] leading-relaxed text-q2-body">
              Un compte existe déjà pour <strong className="text-q2-ink">{info.email}</strong>. Connectez-vous pour accepter.
            </p>
            <Link to={loginLink} className={AUTH_SUBMIT}>
              Se connecter <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <form onSubmit={accept} className="space-y-5">
            <div>
              <label htmlFor="invite-email" className={AUTH_LABEL}>Email</label>
              <input id="invite-email" value={info.email} readOnly className={`${AUTH_FIELD} opacity-70`} />
            </div>
            <div>
              <label htmlFor="invite-name" className={AUTH_LABEL}>Votre nom</label>
              <input id="invite-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required className={AUTH_FIELD} />
            </div>
            <div>
              <label htmlFor="invite-password" className={AUTH_LABEL}>Mot de passe</label>
              <input
                id="invite-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={10}
                required
                className={AUTH_FIELD}
              />
              <p className="mt-1.5 text-[12px] text-q2-faint">10 caractères minimum.</p>
            </div>
            <button type="submit" disabled={loading || !name.trim() || password.length < 10} className={AUTH_SUBMIT}>
              {loading ? 'Création…' : 'Créer mon accès'}
              {!loading && <ArrowRight size={16} aria-hidden="true" />}
            </button>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
