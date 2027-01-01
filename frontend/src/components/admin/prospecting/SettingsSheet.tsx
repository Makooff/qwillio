import { useEffect, useState } from 'react';
import api from '../../../services/api';
import { pro } from '../../../styles/pro-theme';
import { DAYS, type WeekDay } from '../../../utils/week-hours';
import SlideSheet from '../../ui/SlideSheet';
import { ChoicePill } from '../../pro/ProBlocks';
import { Loader2, X } from '../../icons';
import { explain, fieldCls, fieldStyle, labelCls, MODES, type ProspectingConfig } from './shared';

/** Quand on peut prendre rendez-vous avec le fondateur, et comment. */

const num = (v: string) => Math.max(0, Math.round(Number(v) || 0));

export default function SettingsSheet({ open, config, onClose, onSaved, onError }: {
  open: boolean; config: ProspectingConfig | null; onClose: () => void; onSaved: (c: ProspectingConfig) => void; onError: (m: string) => void;
}) {
  const [draft, setDraft] = useState<ProspectingConfig | null>(config);
  const [off, setOff] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setDraft(config); setOff(''); } }, [open, config]);

  const set = (patch: Partial<ProspectingConfig>) => setDraft(d => (d ? { ...d, ...patch } : d));
  const day = (k: WeekDay, patch: Partial<ProspectingConfig['weekHours'][WeekDay]>) => set({ weekHours: { ...draft!.weekHours, [k]: { ...draft!.weekHours[k], ...patch } } });

  const save = async () => {
    if (!draft || saving) return;
    setSaving(true);
    try { onSaved((await api.put<ProspectingConfig>('/prospection/settings', draft)).data); onClose(); } catch (e) { onError(explain(e, 'Les réglages n’ont pas pu être enregistrés.')); } finally { setSaving(false); }
  };

  const toggle = (label: string, hint: string, checked: boolean, onChange: (v: boolean) => void) => (
    <label className="flex items-start justify-between gap-5 cursor-pointer">
      <span>
        <span className="block text-[13.5px]" style={{ color: pro.text }}>{label}</span>
        <span className="block text-[12.5px] leading-relaxed mt-0.5" style={{ color: pro.textSec }}>{hint}</span>
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} className="mt-1 h-5 w-5 flex-shrink-0" style={{ accentColor: pro.accent }} />
    </label>
  );

  return (
    <SlideSheet
      open={open} onClose={onClose} title="Vos rendez-vous" subtitle="Les heures que vos prospects peuvent choisir" width="w-[520px]"
      footer={
        <button type="button" onClick={() => void save()} disabled={!draft || saving} className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-full text-[13.5px] font-medium w-full transition-[transform,opacity] duration-150 ease-out active:scale-[0.97] disabled:opacity-40" style={{ background: pro.accent, color: '#0A0A0A' }}>
          {saving && <Loader2 size={14} className="animate-spin" />} Enregistrer
        </button>
      }
    >
      {draft && (
        <div className="space-y-7">
          {toggle('Prise de rendez-vous ouverte', 'Vos heures libres s’affichent sur la page de chaque prospect, sur qwillio.com/rdv et sur la page Contact.', draft.bookingOpen, v => set({ bookingOpen: v }))}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ps-name" className={labelCls} style={{ color: pro.textSec }}>Votre prénom, affiché au prospect</label>
              <input id="ps-name" value={draft.hostName ?? ''} onChange={e => set({ hostName: e.target.value })} className={fieldCls} style={fieldStyle} autoComplete="given-name" />
            </div>
            <div>
              <label htmlFor="ps-phone" className={labelCls} style={{ color: pro.textSec }}>Votre numéro, dans la confirmation</label>
              <input id="ps-phone" type="tel" value={draft.hostPhone ?? ''} onChange={e => set({ hostPhone: e.target.value })} placeholder="+32 470 12 34 56" className={fieldCls} style={fieldStyle} autoComplete="tel" />
            </div>
          </div>

          <div>
            <p className={labelCls} style={{ color: pro.textSec }}>Le prospect peut choisir</p>
            <div className="flex flex-wrap gap-1.5">
              {MODES.map(m => {
                const on = draft.modes.includes(m.key);
                return <ChoicePill key={m.key} active={on} disabled={on && draft.modes.length === 1} onClick={() => set({ modes: on ? draft.modes.filter(x => x !== m.key) : [...draft.modes, m.key] })}>{m.label}</ChoicePill>;
              })}
            </div>
          </div>

          <div>
            <p className={labelCls} style={{ color: pro.textSec }}>Vos heures</p>
            <ul>
              {DAYS.map(({ k, l }) => {
                const h = draft.weekHours[k];
                return (
                  <li key={k} className="flex items-center gap-3 min-h-[52px] py-1.5" style={{ borderTop: `1px solid ${pro.border}` }}>
                    <label className="flex items-center gap-3 w-[112px] cursor-pointer text-[13.5px]" style={{ color: h.open ? pro.text : pro.textTer }}>
                      <input type="checkbox" checked={h.open} onChange={e => day(k, { open: e.target.checked })} className="h-4 w-4" style={{ accentColor: pro.accent }} /> {l}
                    </label>
                    {h.open ? (
                      <span className="flex items-center gap-2 text-[12.5px]" style={{ color: pro.textTer }}>
                        <input type="time" aria-label={`${l}, de`} value={h.from} onChange={e => day(k, { from: e.target.value })} className="h-10 w-[104px] sm:w-[124px] px-2.5 rounded-xl text-[13.5px] outline-none" style={fieldStyle} />
                        à
                        <input type="time" aria-label={`${l}, à`} value={h.to} onChange={e => day(k, { to: e.target.value })} className="h-10 w-[104px] sm:w-[124px] px-2.5 rounded-xl text-[13.5px] outline-none" style={fieldStyle} />
                      </span>
                    ) : <span className="text-[12.5px]" style={{ color: pro.textTer }}>Fermé</span>}
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {([
              ['slotMinutes', 'Durée (minutes)', 15, 120], ['bufferMinutes', 'Trajet ou pause entre deux', 0, 180],
              ['minNoticeHours', 'Prévenu au moins (heures)', 0, 168], ['horizonDays', 'Réservable jusqu’à (jours)', 3, 90],
            ] as const).map(([k, label, min, max]) => (
              <div key={k} className="flex flex-col justify-end">
                <label htmlFor={`ps-${k}`} className={labelCls} style={{ color: pro.textSec }}>{label}</label>
                <input id={`ps-${k}`} type="number" inputMode="numeric" min={min} max={max} value={draft[k]} onChange={e => set({ [k]: num(e.target.value) })} className={fieldCls} style={fieldStyle} />
              </div>
            ))}
          </div>

          <div>
            <label htmlFor="ps-off" className={labelCls} style={{ color: pro.textSec }}>Jours où vous n’êtes pas là</label>
            <input
              id="ps-off" type="date" value={off} className={fieldCls} style={fieldStyle}
              onChange={e => { const d = e.target.value; setOff(d); if (d && /^20\d\d-/.test(d) && !draft.blockedDays.includes(d)) { set({ blockedDays: [...draft.blockedDays, d].sort() }); setOff(''); } }}
            />
            {draft.blockedDays.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {draft.blockedDays.map(d => (
                  <button key={d} type="button" aria-label={`Retirer le ${d.split('-').reverse().join('/')}`} onClick={() => set({ blockedDays: draft.blockedDays.filter(x => x !== d) })} className="h-10 sm:h-8 px-3 inline-flex items-center gap-1.5 rounded-full text-[12.5px] tabular-nums" style={{ background: 'rgba(255,255,255,0.05)', color: pro.text }}>
                    {d.split('-').reverse().join('/')} <X size={12} style={{ color: pro.textTer }} />
                  </button>
                ))}
              </div>
            )}
          </div>

          {toggle('Me prévenir quand un prospect ouvre sa page', 'Un mail et un message Discord, au plus toutes les six heures par prospect.', draft.visitAlerts, v => set({ visitAlerts: v }))}
        </div>
      )}
    </SlideSheet>
  );
}
