import { useEffect, useId, useState } from 'react';
import api from '../../../services/api';
import { pro } from '../../../styles/pro-theme';
import { ChoicePill } from '../../pro/ProBlocks';
import { fieldCls, fieldStyle, labelCls, MODES, type MeetingMode } from './shared';

/** Le jour, l'heure et le lieu d'un rendez-vous. Sert pendant l'appel et depuis l'agenda. */

export interface MeetingDraft { day: string; slot: string; mode: MeetingMode; name: string; email: string; address: string; notify: boolean }
export const emptyMeeting = (from?: { contactName?: string | null; email?: string | null; address?: string | null }): MeetingDraft => ({
  day: '', slot: '', mode: 'visit', name: from?.contactName ?? '', email: from?.email ?? '', address: from?.address ?? '', notify: true,
});

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function AppointmentFields({ value, onChange }: { value: MeetingDraft; onChange: (next: MeetingDraft) => void }) {
  const id = useId();
  const [free, setFree] = useState<string[] | null>(null);
  const set = (patch: Partial<MeetingDraft>) => onChange({ ...value, ...patch });

  useEffect(() => {
    if (!value.day) { setFree(null); return; }
    let alive = true;
    api.get<{ slots: string[] }>('/prospection/slots', { params: { day: value.day } })
      .then(({ data }) => alive && setFree(data.slots ?? []))
      .catch(() => alive && setFree([])); // l'heure reste à taper
    return () => { alive = false; };
  }, [value.day]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${id}-day`} className={labelCls} style={{ color: pro.textSec }}>Jour</label>
          <input id={`${id}-day`} type="date" min={today()} value={value.day} onChange={e => set({ day: e.target.value, slot: '' })} className={fieldCls} style={fieldStyle} />
        </div>
        <div>
          <label htmlFor={`${id}-slot`} className={labelCls} style={{ color: pro.textSec }}>Heure</label>
          <input id={`${id}-slot`} type="time" step={300} value={value.slot} onChange={e => set({ slot: e.target.value })} className={fieldCls} style={fieldStyle} />
        </div>
      </div>
      {free && free.length > 0 && (
        <div>
          <p className={labelCls} style={{ color: pro.textSec }}>Vos heures libres ce jour-là</p>
          <div className="flex flex-wrap gap-1.5">
            {free.map(s => <ChoicePill key={s} active={value.slot === s} onClick={() => set({ slot: s })}>{s}</ChoicePill>)}
          </div>
        </div>
      )}
      {free && free.length === 0 && <p className="text-[12.5px]" style={{ color: pro.textTer }}>Hors de vos heures ou déjà plein. Vous pouvez quand même taper une heure.</p>}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Où">
        {MODES.map(m => <ChoicePill key={m.key} active={value.mode === m.key} onClick={() => set({ mode: m.key })}>{m.label}</ChoicePill>)}
      </div>
      {value.mode === 'visit' && (
        <div>
          <label htmlFor={`${id}-address`} className={labelCls} style={{ color: pro.textSec }}>Adresse</label>
          <input id={`${id}-address`} value={value.address} onChange={e => set({ address: e.target.value })} autoComplete="off" className={fieldCls} style={fieldStyle} />
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${id}-name`} className={labelCls} style={{ color: pro.textSec }}>Son nom</label>
          <input id={`${id}-name`} value={value.name} onChange={e => set({ name: e.target.value })} autoComplete="off" className={fieldCls} style={fieldStyle} />
        </div>
        <div>
          <label htmlFor={`${id}-email`} className={labelCls} style={{ color: pro.textSec }}>Son mail</label>
          <input id={`${id}-email`} type="email" value={value.email} onChange={e => set({ email: e.target.value })} autoComplete="off" className={fieldCls} style={fieldStyle} />
        </div>
      </div>
      <label className="flex items-start gap-3 cursor-pointer py-1">
        <input type="checkbox" checked={value.notify} onChange={e => set({ notify: e.target.checked })} className="mt-0.5 h-4 w-4 flex-shrink-0" style={{ accentColor: pro.accent }} />
        <span className="text-[12.5px] leading-relaxed" style={{ color: pro.textSec }}>Lui envoyer la confirmation et le rappel, par SMS et par mail.</span>
      </label>
    </div>
  );
}
