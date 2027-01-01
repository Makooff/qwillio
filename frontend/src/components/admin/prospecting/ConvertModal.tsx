import { useEffect, useState } from 'react';
import api from '../../../services/api';
import { pro } from '../../../styles/pro-theme';
import Modal from '../../ui/Modal';
import { GhostBtn, PrimaryBtn } from '../../pro/ProBlocks';
import { Loader2 } from '../../icons';
import { fieldCls, fieldStyle, labelCls } from './shared';

/** Le prospect a dit oui : on crée son compte client. */

const PLANS = [
  { key: 'solo', label: 'Solo, 99 €/mois' },
  { key: 'starter', label: 'Starter, 249 €/mois' },
  { key: 'pro', label: 'Pro, 599 €/mois' },
  { key: 'enterprise', label: 'Enterprise, 1 290 €/mois' },
];

export default function ConvertModal({ target, onClose, onConverted }: {
  target: { id: string; businessName: string; email: string | null } | null; onClose: () => void; onConverted: () => void;
}) {
  const [email, setEmail] = useState('');
  const [plan, setPlan] = useState('solo');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (target) { setEmail(target.email ?? ''); setError(''); } }, [target]);

  const submit = async () => {
    if (!target || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/prospects/${target.id}/convert`, { contactEmail: email.trim(), planType: plan });
      onConverted();
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      setError(status === 409 ? 'Ce prospect est déjà client.' : status === 400 ? 'Une adresse mail est nécessaire.' : 'La conversion a échoué.');
    } finally { setBusy(false); }
  };

  return (
    <Modal
      open={!!target} onClose={onClose} title="Convertir en client" subtitle={target?.businessName}
      footer={
        <div className="flex items-center justify-end gap-2">
          <GhostBtn onClick={onClose}>Annuler</GhostBtn>
          <PrimaryBtn onClick={() => void submit()} disabled={busy}>{busy && <Loader2 size={13} className="animate-spin" />} Créer le client</PrimaryBtn>
        </div>
      }
    >
      <div className="space-y-3">
        {error && <p role="alert" className="text-[13px]" style={{ color: pro.bad }}>{error}</p>}
        <div>
          <label htmlFor="convert-email" className={labelCls} style={{ color: pro.textSec }}>Mail du contact</label>
          <input id="convert-email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="contact@exemple.be" className={fieldCls} style={fieldStyle} />
        </div>
        <div>
          <label htmlFor="convert-plan" className={labelCls} style={{ color: pro.textSec }}>Forfait</label>
          <select id="convert-plan" value={plan} onChange={e => setPlan(e.target.value)} className={fieldCls} style={fieldStyle}>
            {PLANS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
        </div>
      </div>
    </Modal>
  );
}
