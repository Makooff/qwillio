import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';
import { UserPlus, ShieldCheck, Trash2, RefreshCw, Mail, X } from '../../components/icons';
import { useAuthStore } from '../../stores/authStore';
import api from '../../services/api';
import { usePortalT, type PortalI18n } from '../../locales/portal';

/* Équipe: le propriétaire et les administrateurs invitent des collègues,
   changent leur rôle ou les retirent. Même langage visuel que Compte. */

const C = {
  panel:   'rgba(255,255,255,0.03)',
  border:  'rgba(255,255,255,0.07)',
  text:    '#F5F5F7',
  textSec: '#A1A1A8',
  textTer: '#8E8E93',
  ok:      '#22C55E',
  bad:     '#EF4444',
};

const inputCls =
  'w-full px-3.5 py-2.5 text-[13px] rounded-xl border bg-portal-field text-portal-ink placeholder:text-portal-ter focus:outline-none focus:border-portal-focus transition-colors disabled:opacity-50';
const primaryBtn =
  'px-4 h-9 text-[12.5px] font-medium rounded-full transition-opacity disabled:opacity-40 active:scale-[0.97]';
const iconBtn =
  'h-8 w-8 inline-flex items-center justify-center rounded-full border transition-colors hover:bg-portal-field disabled:opacity-40';

export type TeamRole = 'owner' | 'admin' | 'member';

export const ROLE_LABELS: Record<TeamRole, string> = {
  owner: 'Propriétaire',
  admin: 'Administrateur',
  member: 'Membre',
};

export const ROLE_HINTS: Record<'admin' | 'member', string> = {
  admin: 'Gère l’équipe, la facturation et les réglages.',
  member: 'Consulte les appels, les leads et les rendez-vous, sans accès à la facturation.',
};

/** Même règle que le serveur: le propriétaire agit sur tous, un administrateur sur les membres. */
export function canActOn(actor: TeamRole | undefined, target: TeamRole): boolean {
  if (target === 'owner') return false;
  if (actor === 'owner') return true;
  if (actor === 'admin') return target === 'member';
  return false;
}

interface Person { userId: string; name: string | null; email: string; role: TeamRole; mfaEnabled: boolean; since: string }
interface Member extends Person { id: string }
interface Invitation { id: string; email: string; role: 'admin' | 'member'; expiresAt: string }
interface TeamData {
  owner: Person | null;
  members: Member[];
  invitations: Invitation[];
  me: { userId: string; role: TeamRole; canManage: boolean };
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border overflow-hidden" style={{ background: C.panel, borderColor: C.border }}>
      {children}
    </div>
  );
}

function SectionHead({ title }: { title: string }) {
  return <h2 className="text-[12px] font-medium mb-3 px-1" style={{ color: C.textSec }}>{title}</h2>;
}

function errMsg(err: any, fallback: string): string {
  return err?.response?.data?.error || fallback;
}

function PersonLine({ p }: { p: Person }) {
  const { t } = usePortalT();
  return (
    <div className="min-w-0 flex-1">
      <p className="text-[13px] font-medium truncate" style={{ color: C.text }}>
        {p.name || p.email}
        {p.mfaEnabled && (
          <ShieldCheck size={13} className="inline ml-1.5 -mt-0.5" style={{ color: C.ok }} aria-label={t('team.mfaOn')} />
        )}
      </p>
      {p.name && <p className="text-[12px] truncate" style={{ color: C.textTer }}>{p.email}</p>}
    </div>
  );
}

/** Les libellés de rôle dans la langue du portail. */
export function roleLabel(t: PortalI18n['t'], role: TeamRole): string {
  return t(role === 'owner' ? 'team.role.owner' : role === 'admin' ? 'team.role.admin' : 'team.role.member');
}

export default function ClientTeam() {
  const { t, date } = usePortalT();
  const { toasts, add: addToast, remove: removeToast } = useToast();
  const { logout } = useAuthStore();
  const navigate = useNavigate();
  const [team, setTeam] = useState<TeamData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/team');
      setTeam(data);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function sendInvite(targetEmail: string, targetRole: 'admin' | 'member') {
    const { data } = await api.post('/team/invitations', { email: targetEmail, role: targetRole });
    if (data?.emailSent === false) addToast(t('team.toast.emailNotSent'), 'error');
    else addToast(t('team.toast.sent', { email: data?.email ?? targetEmail }), 'success');
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await sendInvite(email.trim(), role);
      setEmail('');
      void load();
    } catch (err) {
      addToast(errMsg(err, t('team.err.invite')), 'error');
    } finally { setBusy(false); }
  }

  async function resend(inv: Invitation) {
    try {
      await sendInvite(inv.email, inv.role);
      void load();
    } catch (err) {
      addToast(errMsg(err, t('team.err.send')), 'error');
    }
  }

  async function revoke(inv: Invitation) {
    try {
      await api.delete(`/team/invitations/${inv.id}`);
      addToast(t('team.toast.revoked'), 'success');
      void load();
    } catch (err) {
      addToast(errMsg(err, t('team.err.revoke')), 'error');
    }
  }

  async function changeRole(m: Member, next: 'admin' | 'member') {
    try {
      await api.patch(`/team/members/${m.id}`, { role: next });
      addToast(t('team.toast.roleChanged'), 'success');
      void load();
    } catch (err) {
      addToast(errMsg(err, t('team.err.change')), 'error');
    }
  }

  async function removeMember(m: Member, self: boolean) {
    const question = self
      ? t('team.confirm.leave')
      : t('team.confirm.remove', { name: m.name || m.email });
    if (!window.confirm(question)) return;
    try {
      await api.delete(`/team/members/${m.id}`);
      if (self) { logout(); navigate('/login'); return; }
      addToast(t('team.toast.removed'), 'success');
      void load();
    } catch (err) {
      addToast(errMsg(err, t('team.err.remove')), 'error');
    }
  }

  const me = team?.me;

  return (
    <div className="max-w-[720px] space-y-6">
      <div>
        <h1 className="max-md:sr-only text-[22px] font-semibold tracking-tight" style={{ color: C.text }}>{t('team.title')}</h1>
        <p className="text-[13px] mt-1" style={{ color: C.textSec }}>
          {t('team.subtitle')}
        </p>
      </div>

      {loadError && (
        <Card><p className="px-5 py-4 text-[12.5px]" style={{ color: C.textTer }}>{t('team.loadError')}</p></Card>
      )}

      {me?.canManage && (
        <section>
          <SectionHead title={t('team.inviteTitle')} />
          <Card>
            <form onSubmit={invite} className="px-5 py-4 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <label htmlFor="team-invite-email" className="sr-only">{t('team.emailLabel')}</label>
                <input
                  id="team-invite-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('team.emailPlaceholder')}
                  className={inputCls}
                  style={{ borderColor: C.border }}
                  required
                />
                <label htmlFor="team-invite-role" className="sr-only">{t('team.roleLabel')}</label>
                <select
                  id="team-invite-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'admin' | 'member')}
                  className={`${inputCls} sm:w-[180px]`}
                  style={{ borderColor: C.border }}
                  disabled={me.role !== 'owner'}
                >
                  <option value="member">{t('team.role.member')}</option>
                  {me.role === 'owner' && <option value="admin">{t('team.role.admin')}</option>}
                </select>
                <button type="submit" disabled={busy || !email.trim()} className={`${primaryBtn} shrink-0 inline-flex items-center justify-center gap-1.5`} style={{ background: C.text, color: '#0B0B0D' }}>
                  <UserPlus size={14} aria-hidden="true" /> {t('team.inviteBtn')}
                </button>
              </div>
              <p className="text-[12px]" style={{ color: C.textTer }}>{t(role === 'admin' ? 'team.hint.admin' : 'team.hint.member')} {t('team.linkValid')}</p>
            </form>
          </Card>
        </section>
      )}

      {team && (
        <section>
          <SectionHead title={t('team.members')} />
          <Card>
            <ul>
              {team.owner && (
                <li className="flex items-center gap-3 px-5 py-3.5">
                  <PersonLine p={team.owner} />
                  <span className="text-[12px]" style={{ color: C.textSec }}>{t('team.role.owner')}</span>
                </li>
              )}
              {team.members.map((m) => {
                const self = m.userId === me?.userId;
                const manageable = canActOn(me?.role, m.role);
                return (
                  <li key={m.id} className="flex items-center gap-3 px-5 py-3.5 border-t" style={{ borderColor: C.border }}>
                    <PersonLine p={m} />
                    {manageable && me?.role === 'owner' ? (
                      <>
                        <label htmlFor={`role-${m.id}`} className="sr-only">{t('team.roleOf', { name: m.name || m.email })}</label>
                        <select
                          id={`role-${m.id}`}
                          value={m.role}
                          onChange={(e) => changeRole(m, e.target.value as 'admin' | 'member')}
                          className="px-2.5 py-1.5 text-[12px] rounded-lg border bg-portal-field text-portal-ink focus:outline-none transition-colors"
                          style={{ borderColor: C.border }}
                        >
                          <option value="member">{t('team.role.member')}</option>
                          <option value="admin">{t('team.role.admin')}</option>
                        </select>
                      </>
                    ) : (
                      <span className="text-[12px]" style={{ color: C.textSec }}>{roleLabel(t, m.role)}{self ? t('team.you') : ''}</span>
                    )}
                    {(manageable || self) && (
                      <button
                        type="button"
                        aria-label={self ? t('team.leave') : t('team.removeName', { name: m.name || m.email })}
                        className={iconBtn}
                        style={{ borderColor: C.border, color: C.bad }}
                        onClick={() => removeMember(m, self)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {team.members.length === 0 && (
              <p className="px-5 pb-4 text-[12.5px]" style={{ color: C.textTer }}>{t('team.empty')}</p>
            )}
          </Card>
        </section>
      )}

      {team && me?.canManage && team.invitations.length > 0 && (
        <section>
          <SectionHead title={t('team.pending')} />
          <Card>
            <ul>
              {team.invitations.map((inv, i) => (
                <li key={inv.id} className={`flex items-center gap-3 px-5 py-3.5 ${i > 0 ? 'border-t' : ''}`} style={{ borderColor: C.border }}>
                  <Mail size={15} style={{ color: C.textTer }} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] truncate" style={{ color: C.text }}>{inv.email}</p>
                    <p className="text-[12px]" style={{ color: C.textTer }}>
                      {t('team.expires', { role: roleLabel(t, inv.role), date: date(inv.expiresAt, { day: 'numeric', month: 'numeric', year: 'numeric' }) })}
                    </p>
                  </div>
                  <button type="button" aria-label={t('team.resendTo', { email: inv.email })} className={iconBtn} style={{ borderColor: C.border, color: C.textSec }} onClick={() => resend(inv)}>
                    <RefreshCw size={13} aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={t('team.revokeFor', { email: inv.email })} className={iconBtn} style={{ borderColor: C.border, color: C.textSec }} onClick={() => revoke(inv)}>
                    <X size={13} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      <ToastContainer toasts={toasts} remove={removeToast} />
    </div>
  );
}
