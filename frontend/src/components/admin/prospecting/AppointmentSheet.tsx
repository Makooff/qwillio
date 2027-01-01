import { useEffect, useState } from 'react';
import api from '../../../services/api';
import { pro } from '../../../styles/pro-theme';
import SlideSheet from '../../ui/SlideSheet';
import { Loader2 } from '../../icons';
import AppointmentFields, { emptyMeeting, type MeetingDraft } from './AppointmentFields';
import { explain, fieldCls, fieldStyle, labelCls, type Appointment } from './shared';

/** Ajouter un rendez-vous à la main, ou en déplacer un. */

export default function AppointmentSheet({ open, moving, onClose, onSaved, onError }: {
  open: boolean; moving: Appointment | null; onClose: () => void; onSaved: (message: string) => void; onError: (m: string) => void;
}) {
  const [draft, setDraft] = useState<MeetingDraft>(emptyMeeting());
  const [businessName, setBusinessName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setDraft(emptyMeeting()); setBusinessName(''); setPhone(''); } }, [open]);

  const save = async () => {
    if (saving) return;
    if (!draft.day || !draft.slot) { onError('Choisissez un jour et une heure.'); return; }
    setSaving(true);
    try {
      if (moving) await api.patch(`/prospection/appointments/${moving.id}`, { day: draft.day, slot: draft.slot });
      else await api.post('/prospection/appointments', { ...draft, name: draft.name || businessName, businessName, phone });
      onSaved(moving ? 'Rendez-vous déplacé.' : 'Rendez-vous ajouté.');
      onClose();
    } catch (e) { onError(explain(e, 'Le rendez-vous n’a pas pu être enregistré.')); } finally { setSaving(false); }
  };

  return (
    <SlideSheet
      open={open} onClose={onClose} title={moving ? 'Déplacer le rendez-vous' : 'Nouveau rendez-vous'} subtitle={moving ? moving.businessName ?? moving.name : undefined} width="w-[480px]"
      footer={
        <button type="button" onClick={() => void save()} disabled={saving} className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-full text-[13.5px] font-medium w-full transition-[transform,opacity] duration-150 ease-out active:scale-[0.97] disabled:opacity-40" style={{ background: pro.accent, color: '#0A0A0A' }}>
          {saving && <Loader2 size={14} className="animate-spin" />} {moving ? 'Déplacer' : 'Ajouter'}
        </button>
      }
    >
      {moving ? (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="mv-day" className={labelCls} style={{ color: pro.textSec }}>Jour</label>
            <input id="mv-day" type="date" value={draft.day} onChange={e => setDraft({ ...draft, day: e.target.value })} className={fieldCls} style={fieldStyle} />
          </div>
          <div>
            <label htmlFor="mv-slot" className={labelCls} style={{ color: pro.textSec }}>Heure</label>
            <input id="mv-slot" type="time" value={draft.slot} onChange={e => setDraft({ ...draft, slot: e.target.value })} className={fieldCls} style={fieldStyle} />
          </div>
          <p className="col-span-2 text-[12.5px] leading-relaxed" style={{ color: pro.textSec }}>{moving.notify ? 'Il reçoit la nouvelle heure par SMS et par mail.' : 'Il n’est pas prévenu : dites-lui la nouvelle heure.'}</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <label htmlFor="ap-business" className={labelCls} style={{ color: pro.textSec }}>Commerce</label>
            <input id="ap-business" value={businessName} onChange={e => setBusinessName(e.target.value)} className={fieldCls} style={fieldStyle} autoComplete="off" />
          </div>
          <div>
            <label htmlFor="ap-phone" className={labelCls} style={{ color: pro.textSec }}>Son téléphone</label>
            <input id="ap-phone" type="tel" value={phone} onChange={e => setPhone(e.target.value)} className={fieldCls} style={fieldStyle} autoComplete="off" />
          </div>
          <AppointmentFields value={draft} onChange={setDraft} />
        </div>
      )}
    </SlideSheet>
  );
}
