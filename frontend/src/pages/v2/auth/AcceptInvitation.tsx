import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight } from '../../../components/icons';
import { useAuthStore } from '../../../stores/authStore';
import { useSEO } from '../../../hooks/useSEO';
import api from '../../../services/api';
import { usePortalT } from '../../../locales/portal';
import { NEW_PASSWORD_MIN } from '../../../lib/passwordRule';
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

export default function AcceptInvitation() {
  const { t } = usePortalT();
  useSEO({ title: t('inv.seoTitle'), description: t('inv.seoDesc'), noindex: true });
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const { user, token: session, setSession, checkAuth } = useAuthStore();
  const [info, setInfo] = useState<InvitationInfo | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const mismatch = password2.length > 0 && password2 !== password;
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get(`/team/invitations/${encodeURIComponent(token)}`)
      .then(({ data }) => setInfo(data))
      .catch((err) => setLoadError(err?.response?.data?.error || t('inv.notFound')));
  }, [token, t]);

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
      setError(err?.response?.data?.error || t('inv.acceptError'));
    } finally {
      setLoading(false);
    }
  }

  const loginLink = `/login?next=${encodeURIComponent(`/invitation/${token}`)}`;

  if (loadError) {
    return (
      <AuthShell title={t('inv.unavailable')} subtitle={loadError}>
        <Link to="/login" className={AUTH_LINK}>{t('inv.goLogin')}</Link>
      </AuthShell>
    );
  }

  if (!info) {
    return <AuthShell title={t('inv.seoTitle')} subtitle={t('inv.loading')}><div /></AuthShell>;
  }

  const subtitle = t('inv.subtitle', { business: info.businessName || t('inv.aTeam'), role: t(info.role === 'admin' ? 'inv.role.admin' : 'inv.role.member') });

  return (
    <AuthShell title={t('inv.title')} subtitle={subtitle}>
      <div className="flex flex-col gap-6">
        {error && <div className={AUTH_ALERT} role="alert">{error}</div>}

        {sameAccount ? (
          <button type="button" onClick={() => accept()} disabled={loading} className={AUTH_SUBMIT}>
            {loading ? t('inv.wait') : t('inv.accept')}
            {!loading && <ArrowRight size={16} aria-hidden="true" />}
          </button>
        ) : loggedInAs ? (
          <p className="text-[14px] leading-relaxed text-q2-body">
            {t('inv.otherAccount.a')} <strong className="text-q2-ink">{info.email}</strong>{t('inv.otherAccount.b', { email: loggedInAs })}
          </p>
        ) : info.accountExists ? (
          <div className="space-y-4">
            <p className="text-[14px] leading-relaxed text-q2-body">
              {t('inv.exists.a')} <strong className="text-q2-ink">{info.email}</strong>{t('inv.exists.b')}
            </p>
            <Link to={loginLink} className={AUTH_SUBMIT}>
              {t('inv.login')} <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <form onSubmit={accept} className="space-y-5">
            <div>
              <label htmlFor="invite-email" className={AUTH_LABEL}>{t('inv.email')}</label>
              <input id="invite-email" value={info.email} readOnly className={`${AUTH_FIELD} opacity-70`} />
            </div>
            <div>
              <label htmlFor="invite-name" className={AUTH_LABEL}>{t('inv.name')}</label>
              <input id="invite-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required className={AUTH_FIELD} />
            </div>
            <div>
              <label htmlFor="invite-password" className={AUTH_LABEL}>{t('inv.password')}</label>
              <input
                id="invite-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={NEW_PASSWORD_MIN}
                required
                className={AUTH_FIELD}
              />
              <p className="mt-1.5 text-[12px] text-q2-faint">{t('inv.pwHint', { n: NEW_PASSWORD_MIN })}</p>
            </div>
            {/* Répéter le mot de passe: une faute de frappe ici, c'est un
                compte qu'on ne rouvre qu'en passant par « mot de passe
                oublié ». */}
            <div>
              <label htmlFor="invite-password2" className={AUTH_LABEL}>{t('inv.password2')}</label>
              <input
                id="invite-password2"
                type="password"
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
                autoComplete="new-password"
                required
                aria-invalid={mismatch || undefined}
                aria-describedby={mismatch ? 'invite-password2-err' : undefined}
                className={AUTH_FIELD}
              />
              {mismatch && <p id="invite-password2-err" role="alert" className="mt-1.5 text-[12px] text-red-400">{t('inv.pwMismatch')}</p>}
            </div>
            <button type="submit" disabled={loading || !name.trim() || password.length < NEW_PASSWORD_MIN || password !== password2} className={AUTH_SUBMIT}>
              {loading ? t('inv.creating') : t('inv.create')}
              {!loading && <ArrowRight size={16} aria-hidden="true" />}
            </button>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
