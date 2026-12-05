import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';
import { UserPlus, ShieldCheck, Trash2, RefreshCw, Mail, X } from '../../components/icons';
import { useAuthStore } from '../../stores/authStore';
import api from '../../services/api';

/* Équipe: le propriétaire et les administrateurs invitent des collègues,
   changent leur rôle ou les retirent. Même langage visuel que Compte. */

const C = {
  panel:   'rgba(255,255,255,0.03)',
  border:  'rgba(255,255,255,0.07)',
  text:    '#F5F5F7',
  textSec: '#A1A1A8',
  textTer: '#6B6B75',
  ok:      '#22C55E',
  bad:     '#EF4444',
};

const inputCls =
  'w-full px-3.5 py-2.5 text-[13px] rounded-xl border bg-q2-carbon text-[#F5F5F7] placeholder-[#6B6B75] focus:outline-none focus:border-q2-smoke-d transition-colors disabled:opacity-50';
const primaryBtn =
  'px-4 h-9 text-[12.5px] font-medium rounded-full transition-opacity disabled:opacity-40 active:scale-[0.97]';
const iconBtn =
  'h-8 w-8 inline-flex items-center justify-center rounded-full border transition-colors hover:bg-white/[0.04] disabled:opacity-40';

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
  return (
    <div className="min-w-0 flex-1">
      <p className="text-[13px] font-medium truncate" style={{ color: C.text }}>
        {p.name || p.email}
        {p.mfaEnabled && (
          <ShieldCheck size={13} className="inline ml-1.5 -mt-0.5" style={{ color: C.ok }} aria-label="Double authentification activée" />
        )}
      </p>
      {p.name && <p className="text-[12px] truncate" style={{ color: C.textTer }}>{p.email}</p>}
    </div>
  );
}

export default function ClientTeam() {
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
    if (data?.emailSent === false) addToast('Invitation créée, mais l’email n’est pas parti. Réessayez plus tard.', 'error');
    else addToast(`Invitation envoyée à ${data?.email ?? targetEmail}`, 'success');
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await sendInvite(email.trim(), role);
      setEmail('');
      void load();
    } catch (err) {
      addToast(errMsg(err, 'Invitation impossible'), 'error');
    } finally { setBusy(false); }
  }

  async function resend(inv: Invitation) {
    try {
      await sendInvite(inv.email, inv.role);
      void load();
    } catch (err) {
      addToast(errMsg(err, 'Envoi impossible'), 'error');
    }
  }

  async function revoke(inv: Invitation) {
    try {
      await api.delete(`/team/invitations/${inv.id}`);
      addToast('Invitation annulée', 'success');
      void load();
    } catch (err) {
      addToast(errMsg(err, 'Annulation impossible'), 'error');
    }
  }

  async function changeRole(m: Member, next: 'admin' | 'member') {
    try {
      await api.patch(`/team/members/${m.id}`, { role: next });
      addToast('Rôle modifié', 'success');
      void load();
    } catch (err) {
      addToast(errMsg(err, 'Modification impossible'), 'error');
    }
  }

  async function removeMember(m: Member, self: boolean) {
    const question = self
      ? 'Quitter cette équipe ? Vous perdrez l’accès au compte.'
      : `Retirer ${m.name || m.email} de l’équipe ? Ses sessions seront fermées.`;
    if (!window.confirm(question)) return;
    try {
      await api.delete(`/team/members/${m.id}`);
      if (self) { logout(); navigate('/login'); return; }
      addToast('Membre retiré', 'success');
      void load();
    } catch (err) {
      addToast(errMsg(err, 'Retrait impossible'), 'error');
    }
  }

  const me = team?.me;

  return (
    <div className="max-w-[720px] space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight" style={{ color: C.text }}>Équipe</h1>
        <p className="text-[13px] mt-1" style={{ color: C.textSec }}>
          Donnez accès au portail à vos collègues, chacun avec son propre identifiant.
        </p>
      </div>

      {loadError && (
        <Card><p className="px-5 py-4 text-[12.5px]" style={{ color: C.textTer }}>L’équipe n’a pas pu être chargée.</p></Card>
      )}

      {me?.canManage && (
        <section>
          <SectionHead title="Inviter un collègue" />
          <Card>
            <form onSubmit={invite} className="px-5 py-4 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <label htmlFor="team-invite-email" className="sr-only">Adresse email</label>
                <input
                  id="team-invite-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="prenom@entreprise.be"
                  className={inputCls}
                  style={{ borderColor: C.border }}
                  required
                />
                <label htmlFor="team-invite-role" className="sr-only">Rôle</label>
                <select
                  id="team-invite-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'admin' | 'member')}
                  className={`${inputCls} sm:w-[180px]`}
                  style={{ borderColor: C.border }}
                  disabled={me.role !== 'owner'}
                >
                  <option value="member">{ROLE_LABELS.member}</option>
                  {me.role === 'owner' && <option value="admin">{ROLE_LABELS.admin}</option>}
                </select>
                <button type="submit" disabled={busy || !email.trim()} className={`${primaryBtn} shrink-0 inline-flex items-center justify-center gap-1.5`} style={{ background: C.text, color: '#0B0B0D' }}>
                  <UserPlus size={14} aria-hidden="true" /> Inviter
                </button>
              </div>
              <p className="text-[12px]" style={{ color: C.textTer }}>{ROLE_HINTS[role]} Le lien reçu par email est valable 7 jours.</p>
            </form>
          </Card>
        </section>
      )}

      {team && (
        <section>
          <SectionHead title="Membres" />
          <Card>
            <ul>
              {team.owner && (
                <li className="flex items-center gap-3 px-5 py-3.5">
                  <PersonLine p={team.owner} />
                  <span className="text-[12px]" style={{ color: C.textSec }}>{ROLE_LABELS.owner}</span>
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
                        <label htmlFor={`role-${m.id}`} className="sr-only">Rôle de {m.name || m.email}</label>
                        <select
                          id={`role-${m.id}`}
                          value={m.role}
                          onChange={(e) => changeRole(m, e.target.value as 'admin' | 'member')}
                          className="px-2.5 py-1.5 text-[12px] rounded-lg border bg-q2-carbon text-[#F5F5F7] focus:outline-none transition-colors"
                          style={{ borderColor: C.border }}
                        >
                          <option value="member">{ROLE_LABELS.member}</option>
                          <option value="admin">{ROLE_LABELS.admin}</option>
                        </select>
                      </>
                    ) : (
                      <span className="text-[12px]" style={{ color: C.textSec }}>{ROLE_LABELS[m.role]}{self ? ' (vous)' : ''}</span>
                    )}
                    {(manageable || self) && (
                      <button
                        type="button"
                        aria-label={self ? 'Quitter l’équipe' : `Retirer ${m.name || m.email}`}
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
              <p className="px-5 pb-4 text-[12.5px]" style={{ color: C.textTer }}>Personne d’autre n’a encore accès au compte.</p>
            )}
          </Card>
        </section>
      )}

      {team && me?.canManage && team.invitations.length > 0 && (
        <section>
          <SectionHead title="Invitations en attente" />
          <Card>
            <ul>
              {team.invitations.map((inv, i) => (
                <li key={inv.id} className={`flex items-center gap-3 px-5 py-3.5 ${i > 0 ? 'border-t' : ''}`} style={{ borderColor: C.border }}>
                  <Mail size={15} style={{ color: C.textTer }} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] truncate" style={{ color: C.text }}>{inv.email}</p>
                    <p className="text-[12px]" style={{ color: C.textTer }}>
                      {ROLE_LABELS[inv.role]}, expire le {new Date(inv.expiresAt).toLocaleDateString('fr-BE')}
                    </p>
                  </div>
                  <button type="button" aria-label={`Renvoyer l’invitation à ${inv.email}`} className={iconBtn} style={{ borderColor: C.border, color: C.textSec }} onClick={() => resend(inv)}>
                    <RefreshCw size={13} aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={`Annuler l’invitation de ${inv.email}`} className={iconBtn} style={{ borderColor: C.border, color: C.textSec }} onClick={() => revoke(inv)}>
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
