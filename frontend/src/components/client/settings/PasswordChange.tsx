import { useState } from 'react';
import api from '../../../services/api';
import { Check, Eye, EyeOff } from '../../icons';
import { usePortalT } from '../../../locales/portal';
import { NEW_PASSWORD_MIN } from '../../../lib/passwordRule';

/* Le changement de mot de passe. Il vit dans Sécurité, et nulle part ailleurs:
   deux formulaires pour la même chose finissent par ne plus dire la même règle. */

const C = { text: '#F5F5F7', textSec: '#A1A1A8', textTer: '#A1A1A8', border: 'rgba(255,255,255,0.07)', ok: '#22C55E', bad: '#EF4444' };
const inputCls =
  'w-full px-3.5 py-2.5 text-[13px] rounded-xl border bg-portal-field text-portal-ink placeholder:text-portal-ter focus:outline-none focus:border-portal-focus transition-colors disabled:opacity-50';

export default function PasswordChange() {
  const { t } = usePortalT();
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    if (newPw !== confirmPw) { setError(t('acc.pw.mismatch')); return; }
    if (newPw.length < NEW_PASSWORD_MIN) { setError(t('acc.pw.tooShort', { n: NEW_PASSWORD_MIN })); return; }
    setSaving(true);
    try {
      await api.put('/my-dashboard/password', { currentPassword: currentPw, newPassword: newPw });
      setSaved(true);
      setCurrentPw(''); setNewPw(''); setConfirmPw('');
      setTimeout(() => setSaved(false), 2000);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg ?? t('acc.pw.error'));
    } finally { setSaving(false); }
  };

  return (
    <div className="p-5 space-y-3">
      <div>
        <label htmlFor="pw-current" className="text-[12px] font-medium" style={{ color: C.textTer }}>{t('acc.currentPw')}</label>
        <div className="relative mt-1.5">
          <input id="pw-current" type={showPw ? 'text' : 'password'} value={currentPw} onChange={e => setCurrentPw(e.target.value)}
            autoComplete="current-password" className={inputCls + ' pr-10'} style={{ borderColor: C.border }} />
          <button type="button" aria-label={showPw ? t('acc.hidePw') : t('acc.showPw')} onClick={() => setShowPw(s => !s)}
            className="absolute right-3 top-1/2 -translate-y-1/2" style={{ color: C.textSec }}>
            {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="pw-new" className="text-[12px] font-medium" style={{ color: C.textTer }}>{t('acc.newPw')}</label>
          <input id="pw-new" type={showPw ? 'text' : 'password'} value={newPw} onChange={e => setNewPw(e.target.value)}
            autoComplete="new-password" className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
        </div>
        <div>
          <label htmlFor="pw-confirm" className="text-[12px] font-medium" style={{ color: C.textTer }}>{t('acc.confirmPw')}</label>
          <input id="pw-confirm" type={showPw ? 'text' : 'password'} value={confirmPw} onChange={e => setConfirmPw(e.target.value)}
            autoComplete="new-password" className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
        </div>
      </div>
      <p className="text-[11px]" style={{ color: C.textTer }}>{t('acc.pwRule', { n: NEW_PASSWORD_MIN })}</p>
      {error && <p className="text-[12px]" style={{ color: C.bad }}>{error}</p>}
      <div className="flex items-center gap-3 pt-2">
        <button type="button" onClick={() => void submit()} disabled={saving || !currentPw || !newPw}
          className="px-4 h-9 text-[12.5px] font-medium rounded-full disabled:opacity-50 transition-colors active:scale-[0.97]"
          style={{ background: C.text, color: '#0A0A0A' }}>
          {saving ? t('acc.changing') : t('acc.changePw')}
        </button>
        {saved && <span className="text-[12px] flex items-center gap-1" style={{ color: C.ok }}><Check size={13} /> {t('acc.changed')}</span>}
      </div>
    </div>
  );
}
