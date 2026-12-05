import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';
import {
  ShieldCheck, Lock, LogOut, Copy, Clock, KeyRound, ChevronRight, AlertTriangle,
} from '../../components/icons';
import { useAuthStore } from '../../stores/authStore';
import api from '../../services/api';
import { pt, portalStrings, usePortalT, type PortalKey, type PortalLang } from '../../locales/portal';

/* Sécurité du compte: double authentification, sessions, fuseau horaire et
   journal d'activité. Même langage visuel que Compte (ClientAccount.tsx). */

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
const ghostBtn =
  'px-4 h-9 text-[12.5px] font-medium rounded-full border transition-colors hover:bg-white/[0.04] disabled:opacity-40 active:scale-[0.97]';

/** Libellés français des actions du journal. Une action inconnue s'affiche telle quelle. */
export const AUDIT_LABELS: Record<string, string> = {
  'auth.login_succeeded': 'Connexion',
  'auth.login_failed': 'Connexion refusée',
  'auth.mfa_enabled': 'Double authentification activée',
  'auth.mfa_disabled': 'Double authentification désactivée',
  'auth.mfa_recovery_regenerated': 'Codes de secours régénérés',
  'auth.sessions_revoked': 'Toutes les sessions déconnectées',
  'password.changed': 'Mot de passe modifié',
  'password.reset': 'Mot de passe réinitialisé',
  'account.deleted': 'Compte supprimé',
  'api_key.created': 'Clé API créée',
  'api_key.revoked': 'Clé API révoquée',
  'webhook.endpoint_created': 'Webhook ajouté',
  'webhook.endpoint_updated': 'Webhook modifié',
  'webhook.endpoint_deleted': 'Webhook supprimé',
  'webhook.endpoint_disabled': 'Webhook désactivé après des échecs',
  'webhook.secret_rotated': 'Secret de webhook renouvelé',
  'data.exported': 'Données exportées',
  'profile.updated': 'Profil modifié',
  'settings.updated': 'Réglages modifiés',
  'team.member_invited': 'Membre invité',
  'team.invitation_accepted': 'Invitation acceptée',
  'team.invitation_revoked': 'Invitation annulée',
  'team.member_removed': 'Membre retiré',
  'team.member_role_changed': 'Rôle modifié',
};

export function auditLabel(action: string, lang: PortalLang = 'fr'): string {
  const key = `audit.${action}`;
  return key in portalStrings ? pt(key as PortalKey, lang) : AUDIT_LABELS[action] ?? action;
}

/** Fuseaux proposés. Celui déjà enregistré est ajouté s'il n'y figure pas. */
const TIMEZONES = [
  'Europe/Brussels', 'Europe/Paris', 'Europe/Amsterdam', 'Europe/Luxembourg',
  'Europe/London', 'Europe/Lisbon', 'Europe/Madrid', 'Europe/Berlin', 'Europe/Zurich',
  'America/Montreal', 'America/New_York', 'Africa/Casablanca',
];

interface MfaStatus { enabled: boolean; enabledAt: string | null; recoveryCodesLeft: number; hasPassword: boolean }
interface AuditEntry {
  id: string; action: string; target: string | null; ip: string | null;
  createdAt: string; actor: { name: string | null; email: string } | null;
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

function RecoveryCodes({ codes, onDone, onCopy }: { codes: string[]; onDone: () => void; onCopy: () => void }) {
  const { t } = usePortalT();
  return (
    <div className="space-y-3">
      <p className="text-[12.5px] leading-relaxed" style={{ color: C.textSec }}>
        {t('sec.recovery.intro')}
      </p>
      <ul className="grid grid-cols-2 gap-2 font-mono text-[13px]" style={{ color: C.text }}>
        {codes.map((c) => (
          <li key={c} className="px-3 py-2 rounded-lg border" style={{ borderColor: C.border }}>{c}</li>
        ))}
      </ul>
      <div className="flex gap-2">
        <button type="button" className={ghostBtn} style={{ borderColor: C.border, color: C.text }} onClick={onCopy}>
          <span className="inline-flex items-center gap-1.5"><Copy size={13} aria-hidden="true" /> {t('sec.copy')}</span>
        </button>
        <button type="button" className={primaryBtn} style={{ background: C.text, color: '#0B0B0D' }} onClick={onDone}>
          {t('sec.recovery.done')}
        </button>
      </div>
    </div>
  );
}

export default function ClientSecurity() {
  const { t, lang, locale } = usePortalT();
  const { toasts, add: addToast, remove: removeToast } = useToast();
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const memberRole = (user as unknown as Record<string, unknown> | null)?.memberRole as string | undefined;
  const canManage = memberRole !== 'member';

  // ── Double authentification ──
  const [mfa, setMfa] = useState<MfaStatus | null>(null);
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'idle' | 'disable' | 'regenerate'>('idle');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  const loadMfa = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/mfa');
      setMfa(data);
    } catch {
      addToast(t('sec.err.mfaState'), 'error');
    }
  }, [addToast, t]);

  // ── Fuseau ──
  const [timezone, setTimezone] = useState<string>('');
  const [savedTimezone, setSavedTimezone] = useState<string>('');

  // ── Journal ──
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [logError, setLogError] = useState(false);
  const limit = 20;

  useEffect(() => { void loadMfa(); }, [loadMfa]);

  useEffect(() => {
    api.get('/auth/me').then(({ data }) => {
      const tz = data?.user?.timezone ?? data?.timezone ?? 'Europe/Brussels';
      setTimezone(tz);
      setSavedTimezone(tz);
    }).catch(() => { setTimezone('Europe/Brussels'); setSavedTimezone('Europe/Brussels'); });
  }, []);

  useEffect(() => {
    if (!canManage) return;
    api.get('/my-dashboard/audit-log', { params: { page, limit } })
      .then(({ data }) => { setEntries(data.entries ?? []); setTotal(data.total ?? 0); setLogError(false); })
      .catch(() => setLogError(true));
  }, [page, canManage]);

  const tzOptions = useMemo(
    () => (savedTimezone && !TIMEZONES.includes(savedTimezone) ? [savedTimezone, ...TIMEZONES] : TIMEZONES),
    [savedTimezone],
  );

  async function startSetup() {
    setBusy(true);
    try {
      const { data } = await api.post('/auth/mfa/setup');
      setSetup(data);
      setCode('');
    } catch (err) {
      addToast(errMsg(err, t('sec.err.setup')), 'error');
    } finally { setBusy(false); }
  }

  async function enable(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/auth/mfa/enable', { code: code.trim() });
      setSetup(null);
      setCode('');
      setCodes(data.recoveryCodes ?? []);
      addToast(t('sec.toast.enabled'), 'success');
      void loadMfa();
    } catch (err) {
      addToast(errMsg(err, t('sec.err.badCode')), 'error');
    } finally { setBusy(false); }
  }

  async function disable(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/auth/mfa/disable', { password, code: code.trim() });
      setMode('idle'); setCode(''); setPassword('');
      addToast(t('sec.toast.disabled'), 'success');
      void loadMfa();
    } catch (err) {
      addToast(errMsg(err, t('sec.err.disable')), 'error');
    } finally { setBusy(false); }
  }

  async function regenerate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/auth/mfa/recovery-codes', { code: code.trim() });
      setMode('idle'); setCode('');
      setCodes(data.recoveryCodes ?? []);
      void loadMfa();
    } catch (err) {
      addToast(errMsg(err, t('sec.err.generate')), 'error');
    } finally { setBusy(false); }
  }

  async function copyCodes() {
    if (!codes) return;
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      addToast(t('sec.toast.codesCopied'), 'success');
    } catch {
      addToast(t('sec.err.copy'), 'error');
    }
  }

  async function logoutAll() {
    if (!window.confirm(t('sec.confirm.logoutAll'))) return;
    try {
      await api.post('/auth/logout-all');
      logout();
      navigate('/login');
    } catch (err) {
      addToast(errMsg(err, t('sec.err.logoutAll')), 'error');
    }
  }

  async function saveTimezone() {
    try {
      await api.put('/my-dashboard/profile', { timezone });
      setSavedTimezone(timezone);
      addToast(t('sec.toast.tzSaved'), 'success');
    } catch (err) {
      addToast(errMsg(err, t('sec.err.save')), 'error');
    }
  }

  const pages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="max-w-[720px] space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight" style={{ color: C.text }}>{t('sec.title')}</h1>
        <p className="text-[13px] mt-1" style={{ color: C.textSec }}>
          {t('sec.subtitle')}
        </p>
      </div>

      {/* Mot de passe: le formulaire vit dans Compte, on n'en garde pas deux. */}
      <section>
        <SectionHead title={t('sec.password')} />
        <Card>
          <Link to="/dashboard/account" className="flex items-center gap-3 px-5 py-4 transition-colors hover:bg-white/[0.02]">
            <Lock size={16} style={{ color: C.textSec }} aria-hidden="true" />
            <span className="flex-1 text-[13px]" style={{ color: C.text }}>{t('sec.passwordLink')}</span>
            <ChevronRight size={14} style={{ color: C.textTer }} aria-hidden="true" />
          </Link>
        </Card>
      </section>

      <section>
        <SectionHead title={t('sec.mfa')} />
        <Card>
          <div className="px-5 py-5 space-y-4">
            {codes ? (
              <RecoveryCodes codes={codes} onCopy={copyCodes} onDone={() => setCodes(null)} />
            ) : !mfa ? (
              <p className="text-[13px]" style={{ color: C.textTer }}>{t('sec.loading')}</p>
            ) : mfa.enabled ? (
              <>
                <div className="flex items-start gap-3">
                  <ShieldCheck size={18} style={{ color: C.ok }} aria-hidden="true" />
                  <div className="flex-1">
                    <p className="text-[13.5px] font-medium" style={{ color: C.text }}>{t('sec.on')}</p>
                    <p className="text-[12.5px] mt-0.5" style={{ color: C.textSec }}>
                      {t('sec.onHint')}
                      {' '}{t(mfa.recoveryCodesLeft === 1 ? 'sec.codesLeft.one' : 'sec.codesLeft.many', { n: mfa.recoveryCodesLeft })}
                    </p>
                    {mfa.recoveryCodesLeft <= 2 && (
                      <p className="text-[12.5px] mt-2 inline-flex items-center gap-1.5" style={{ color: C.bad }}>
                        <AlertTriangle size={13} aria-hidden="true" /> {t('sec.regenWarn')}
                      </p>
                    )}
                  </div>
                </div>
                {mode === 'idle' ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={ghostBtn} style={{ borderColor: C.border, color: C.text }} onClick={() => { setMode('regenerate'); setCode(''); }}>
                      {t('sec.newCodes')}
                    </button>
                    <button type="button" className={ghostBtn} style={{ borderColor: C.border, color: C.bad }} onClick={() => { setMode('disable'); setCode(''); setPassword(''); }}>
                      {t('sec.disable')}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={mode === 'disable' ? disable : regenerate} className="space-y-3">
                    {mode === 'disable' && mfa.hasPassword && (
                      <div>
                        <label htmlFor="mfa-disable-password" className="block text-[12px] mb-1.5" style={{ color: C.textSec }}>{t('sec.password')}</label>
                        <input id="mfa-disable-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} style={{ borderColor: C.border }} required />
                      </div>
                    )}
                    <div>
                      <label htmlFor="mfa-action-code" className="block text-[12px] mb-1.5" style={{ color: C.textSec }}>
                        {mode === 'disable' ? t('sec.appOrRecovery') : t('sec.appCode')}
                      </label>
                      <input id="mfa-action-code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" className={inputCls} style={{ borderColor: C.border }} required />
                    </div>
                    <div className="flex gap-2">
                      <button type="submit" disabled={busy || !code.trim()} className={primaryBtn} style={{ background: C.text, color: '#0B0B0D' }}>
                        {mode === 'disable' ? t('sec.disable') : t('sec.generate')}
                      </button>
                      <button type="button" className={ghostBtn} style={{ borderColor: C.border, color: C.textSec }} onClick={() => setMode('idle')}>
                        {t('sec.cancel')}
                      </button>
                    </div>
                  </form>
                )}
              </>
            ) : setup ? (
              <form onSubmit={enable} className="space-y-4">
                <ol className="space-y-2 text-[12.5px] leading-relaxed list-decimal pl-4" style={{ color: C.textSec }}>
                  <li>
                    {t('sec.setup.step1a')} <a href={setup.otpauthUri} className="underline" style={{ color: C.text }}>{t('sec.setup.step1link')}</a> {t('sec.setup.step1b')}
                  </li>
                  <li>{t('sec.setup.step2')}</li>
                </ol>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 rounded-lg border font-mono text-[13px] break-all" style={{ borderColor: C.border, color: C.text }}>
                    {setup.secret.replace(/(.{4})/g, '$1 ').trim()}
                  </code>
                  <button
                    type="button"
                    aria-label={t('sec.copyKey')}
                    className="h-9 w-9 inline-flex items-center justify-center rounded-full border transition-colors hover:bg-white/[0.04]"
                    style={{ borderColor: C.border, color: C.textSec }}
                    onClick={() => navigator.clipboard?.writeText(setup.secret).then(() => addToast(t('sec.toast.keyCopied'), 'success')).catch(() => undefined)}
                  >
                    <Copy size={14} aria-hidden="true" />
                  </button>
                </div>
                <div>
                  <label htmlFor="mfa-enable-code" className="block text-[12px] mb-1.5" style={{ color: C.textSec }}>{t('sec.verifyCode')}</label>
                  <input id="mfa-enable-code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" className={inputCls} style={{ borderColor: C.border }} required />
                </div>
                <div className="flex gap-2">
                  <button type="submit" disabled={busy || !code.trim()} className={primaryBtn} style={{ background: C.text, color: '#0B0B0D' }}>{t('sec.enable')}</button>
                  <button type="button" className={ghostBtn} style={{ borderColor: C.border, color: C.textSec }} onClick={() => setSetup(null)}>{t('sec.cancel')}</button>
                </div>
              </form>
            ) : (
              <div className="flex items-start gap-3">
                <KeyRound size={18} style={{ color: C.textSec }} aria-hidden="true" />
                <div className="flex-1">
                  <p className="text-[13.5px] font-medium" style={{ color: C.text }}>{t('sec.off')}</p>
                  <p className="text-[12.5px] mt-0.5 mb-3" style={{ color: C.textSec }}>
                    {t('sec.offHint')}
                  </p>
                  <button type="button" disabled={busy} className={primaryBtn} style={{ background: C.text, color: '#0B0B0D' }} onClick={startSetup}>
                    {t('sec.enableMfa')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </Card>
      </section>

      <section>
        <SectionHead title={t('sec.sessions')} />
        <Card>
          <div className="px-5 py-4 flex items-center gap-3">
            <LogOut size={16} style={{ color: C.textSec }} aria-hidden="true" />
            <p className="flex-1 text-[12.5px]" style={{ color: C.textSec }}>
              {t('sec.sessionsHint')}
            </p>
            <button type="button" className={ghostBtn} style={{ borderColor: C.border, color: C.text }} onClick={logoutAll}>
              {t('sec.logoutAll')}
            </button>
          </div>
        </Card>
      </section>

      {canManage && (
        <section>
          <SectionHead title={t('sec.timezone')} />
          <Card>
            <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3">
              <Clock size={16} style={{ color: C.textSec }} aria-hidden="true" className="hidden sm:block" />
              <label htmlFor="client-timezone" className="sr-only">{t('sec.timezone')}</label>
              <select id="client-timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)} className={inputCls} style={{ borderColor: C.border }}>
                {tzOptions.map((tz) => <option key={tz} value={tz}>{tz.replace('_', ' ')}</option>)}
              </select>
              <button type="button" disabled={!timezone || timezone === savedTimezone} className={`${primaryBtn} shrink-0`} style={{ background: C.text, color: '#0B0B0D' }} onClick={saveTimezone}>
                {t('sec.save')}
              </button>
            </div>
            <p className="px-5 pb-4 text-[12px]" style={{ color: C.textTer }}>
              {t('sec.tzHint')}
            </p>
          </Card>
        </section>
      )}

      {canManage && (
        <section>
          <SectionHead title={t('sec.log')} />
          <Card>
            {logError ? (
              <p className="px-5 py-4 text-[12.5px]" style={{ color: C.textTer }}>{t('sec.logError')}</p>
            ) : entries.length === 0 ? (
              <p className="px-5 py-4 text-[12.5px]" style={{ color: C.textTer }}>{t('sec.logEmpty')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr style={{ color: C.textTer }}>
                      <th className="text-left font-medium px-5 py-2.5">{t('sec.col.action')}</th>
                      <th className="text-left font-medium px-3 py-2.5">{t('sec.col.by')}</th>
                      <th className="text-left font-medium px-3 py-2.5">{t('sec.col.date')}</th>
                      <th className="text-left font-medium px-5 py-2.5">IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((e) => (
                      <tr key={e.id} className="border-t" style={{ borderColor: C.border }}>
                        <td className="px-5 py-2.5" style={{ color: C.text }}>
                          {auditLabel(e.action, lang)}
                          {e.target && <span style={{ color: C.textTer }}> · {e.target}</span>}
                        </td>
                        <td className="px-3 py-2.5" style={{ color: C.textSec }}>{e.actor?.name || e.actor?.email || t('sec.unknown')}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: C.textSec }}>
                          {new Date(e.createdAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}
                        </td>
                        <td className="px-5 py-2.5 font-mono" style={{ color: C.textTer }}>{e.ip || ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {pages > 1 && (
              <div className="flex items-center justify-between px-5 py-3 border-t text-[12px]" style={{ borderColor: C.border, color: C.textSec }}>
                <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="disabled:opacity-40">{t('sec.prev')}</button>
                <span>{t('sec.pageOf', { page, pages })}</span>
                <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className="disabled:opacity-40">{t('sec.next')}</button>
              </div>
            )}
          </Card>
        </section>
      )}

      <ToastContainer toasts={toasts} remove={removeToast} />
    </div>
  );
}
