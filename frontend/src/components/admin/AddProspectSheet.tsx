import { useEffect, useRef, useState } from 'react';
import api from '../../services/api';
import { pro } from '../../styles/pro-theme';
import SlideSheet from '../ui/SlideSheet';
import { GhostBtn, PrimaryBtn } from '../pro/ProBlocks';
import { Loader2, Plus } from '../icons';

/**
 * Ajouter un prospect à la main : un mail reçu, une carte de visite, un
 * commerce croisé dans la rue. Le serveur passe par le même chemin que
 * l'agent : un doublon (mail, numéro, site ou nom connu) complète la fiche
 * existante au lieu d'en créer une seconde, et le formulaire le dit.
 */

export interface AddProspectResult {
  prospectId: string;
  commerce: string;
  dejaExistant: boolean;
  champsCompletes?: string[];
}

interface Props {
  open: boolean;
  onClose: () => void;
  onAdded: (result: AddProspectResult, researching: boolean) => void;
}

const EMPTY = { businessName: '', contactName: '', email: '', phone: '', website: '', city: '', niche: '', country: 'BE', note: '' };

const inputCls = 'w-full h-10 px-3 rounded-xl text-[13.5px] outline-none transition-colors focus:border-portal-focus';
const inputStyle = { background: 'rgba(255,255,255,0.03)', color: pro.text, border: `1px solid ${pro.border}` };

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-2 mb-1.5">
        <span className="text-[12px] font-medium" style={{ color: pro.textSec }}>{label}</span>
        {hint && <span className="text-[11.5px]" style={{ color: pro.textTer }}>{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export default function AddProspectSheet({ open, onClose, onAdded }: Props) {
  const [form, setForm] = useState(EMPTY);
  const [research, setResearch] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setForm(EMPTY);
    setError('');
    setSaving(false);
    const id = window.setTimeout(() => first.current?.focus(), 250);
    return () => window.clearTimeout(id);
  }, [open]);

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!form.businessName.trim()) { setError('Le nom du commerce est obligatoire.'); return; }
    setSaving(true);
    setError('');
    try {
      const payload: Record<string, unknown> = { research };
      for (const [k, v] of Object.entries(form)) if (v.trim()) payload[k] = v.trim();
      const { data } = await api.post('/prospects', payload);
      onAdded(data, research);
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Ajout impossible pour le moment.');
      setSaving(false);
    }
  };

  return (
    <SlideSheet
      open={open}
      onClose={onClose}
      title="Ajouter un prospect"
      subtitle="Si la fiche existe déjà, elle est complétée, pas recopiée."
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <GhostBtn onClick={onClose}>Annuler</GhostBtn>
          <PrimaryBtn onClick={() => submit()} disabled={saving}>
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Ajouter
          </PrimaryBtn>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Commerce" hint="obligatoire">
          <input ref={first} value={form.businessName} onChange={set('businessName')} placeholder="Cabinet Kiné Lemaire" className={inputCls} style={inputStyle} autoComplete="off" />
        </Field>
        <Field label="Contact">
          <input value={form.contactName} onChange={set('contactName')} placeholder="Julie Lemaire" className={inputCls} style={inputStyle} autoComplete="off" />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="E-mail">
            <input type="email" inputMode="email" value={form.email} onChange={set('email')} placeholder="julie@kine-lemaire.be" className={inputCls} style={inputStyle} autoComplete="off" />
          </Field>
          <Field label="Téléphone">
            <input type="tel" inputMode="tel" value={form.phone} onChange={set('phone')} placeholder="0475 12 34 56" className={inputCls} style={inputStyle} autoComplete="off" />
          </Field>
        </div>
        <Field label="Site" hint="deviné du mail pro s'il est vide">
          <input value={form.website} onChange={set('website')} placeholder="kine-lemaire.be" className={inputCls} style={inputStyle} autoComplete="off" />
        </Field>
        <div className="grid grid-cols-[1fr_1fr_88px] gap-3">
          <Field label="Ville">
            <input value={form.city} onChange={set('city')} placeholder="Wavre" className={inputCls} style={inputStyle} autoComplete="off" />
          </Field>
          <Field label="Métier">
            <input value={form.niche} onChange={set('niche')} placeholder="kiné" className={inputCls} style={inputStyle} autoComplete="off" />
          </Field>
          <Field label="Pays">
            <select value={form.country} onChange={set('country')} className={inputCls} style={inputStyle}>
              {['BE', 'FR', 'LU', 'CH'].map(c => <option key={c} value={c} style={{ background: pro.bg }}>{c}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Note" hint="ce qu'il demande, d'où il vient">
          <textarea value={form.note} onChange={set('note')} rows={3} placeholder="M'a écrit pour un essai, rappeler mardi." className={`${inputCls} h-auto py-2.5 resize-none`} style={inputStyle} />
        </Field>

        <label className="flex items-start gap-3 rounded-xl p-3 cursor-pointer" style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${pro.border}` }}>
          <input type="checkbox" checked={research} onChange={e => setResearch(e.target.checked)} className="mt-0.5 w-4 h-4 accent-white" />
          <span>
            <span className="block text-[13px] font-medium" style={{ color: pro.text }}>Faire les recherches</span>
            <span className="block text-[12px] mt-0.5 leading-relaxed" style={{ color: pro.textSec }}>
              Son site et sa fiche Google : les champs vides se remplissent tout seuls, en quelques secondes.
            </span>
          </span>
        </label>

        {error && <p role="alert" className="text-[13px]" style={{ color: pro.bad }}>{error}</p>}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </SlideSheet>
  );
}
