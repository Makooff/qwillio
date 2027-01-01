import { useEffect, useState, type FormEvent } from 'react';
import api from '../../../services/api';
import type { Lang } from '../../../utils/public-page';
import { ArrowLeft, Check } from '../../icons';
import { PillButton } from '../Button';
import DaySlotPicker, { longDay, type SlotsState } from './DaySlotPicker';

/**
 * Prendre rendez-vous avec Qwillio : un jour, une heure, trois champs.
 * Sert à `/rdv`, à la page personnelle d'un prospect, et au déplacement d'un
 * rendez-vous déjà pris.
 */

export type MeetingMode = 'phone' | 'visit' | 'video';
export interface MeetingCalendar {
  open: boolean;
  hostName: string | null;
  minutes?: number;
  modes?: MeetingMode[];
  days?: Array<{ day: string; open: boolean }>;
}

const T = {
  how: { fr: 'Où se parle-t-on ?', nl: 'Waar spreken we af?', en: 'Where do we talk?' },
  phone_: { fr: 'Par téléphone', nl: 'Telefonisch', en: 'By phone' },
  visit: { fr: 'Chez vous', nl: 'Bij u', en: 'At your place' },
  video: { fr: 'En visio', nl: 'Via video', en: 'On video' },
  name: { fr: 'Prénom et nom', nl: 'Voor- en achternaam', en: 'First and last name' },
  business: { fr: 'Votre commerce', nl: 'Uw zaak', en: 'Your business' },
  phone: { fr: 'Téléphone', nl: 'Telefoon', en: 'Phone' },
  email: { fr: 'E-mail (facultatif)', nl: 'E-mail (optioneel)', en: 'Email (optional)' },
  address: { fr: 'Adresse du rendez-vous', nl: 'Adres van de afspraak', en: 'Meeting address' },
  note: { fr: 'Un mot avant de se parler (facultatif)', nl: 'Een bericht vooraf (optioneel)', en: 'Anything to add (optional)' },
  confirm: { fr: 'Confirmer le rendez-vous', nl: 'Afspraak bevestigen', en: 'Confirm the meeting' },
  move: { fr: 'Déplacer le rendez-vous', nl: 'Afspraak verplaatsen', en: 'Move the meeting' },
  sending: { fr: 'Un instant…', nl: 'Een ogenblik…', en: 'One moment…' },
  change: { fr: 'Changer d’heure', nl: 'Ander uur', en: 'Change time' },
  done: { fr: 'C’est réservé.', nl: 'Het is geboekt.', en: 'You’re booked.' },
  doneD: { fr: 'La confirmation part par SMS, et par e-mail si vous l’avez donné.', nl: 'De bevestiging komt per sms, en per e-mail als u die gaf.', en: 'The confirmation is on its way by text, and by email if you gave one.' },
  manage: { fr: 'Déplacer ou annuler', nl: 'Verplaatsen of annuleren', en: 'Move or cancel' },
} as const;

export const MEETING_ERRORS: Record<string, Record<Lang, string>> = {
  bad_name: { fr: 'Indiquez votre nom.', nl: 'Vul uw naam in.', en: 'Enter your name.' },
  bad_phone: { fr: 'Ce numéro de téléphone n’est pas valide.', nl: 'Dit telefoonnummer is niet geldig.', en: 'This phone number is not valid.' },
  bad_email: { fr: 'Cette adresse e-mail n’est pas valide.', nl: 'Dit e-mailadres is niet geldig.', en: 'This email address is not valid.' },
  address_required: { fr: 'Indiquez l’adresse où vous retrouver.', nl: 'Vul het adres in waar we afspreken.', en: 'Enter the address where we meet.' },
  slot_taken: { fr: 'Cette heure vient d’être prise. Choisissez-en une autre.', nl: 'Dit uur is net genomen. Kies een ander.', en: 'That time was just taken. Pick another one.' },
  past: { fr: 'Ce rendez-vous est déjà passé.', nl: 'Deze afspraak is al voorbij.', en: 'This meeting is already past.' },
  closed: { fr: 'Les rendez-vous ne sont pas ouverts pour le moment.', nl: 'Afspraken zijn momenteel niet mogelijk.', en: 'Booking is not open right now.' },
  rate_limited: { fr: 'Trop d’essais. Réessayez dans une heure.', nl: 'Te veel pogingen. Probeer over een uur opnieuw.', en: 'Too many attempts. Try again in an hour.' },
  fallback: { fr: 'Ça n’a pas abouti. Réessayez dans un instant.', nl: 'Het is niet gelukt. Probeer zo opnieuw.', en: 'That did not go through. Try again in a moment.' },
};
const errorOf = (e: unknown, lang: Lang) => {
  const code = String((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? '');
  return { code, text: (MEETING_ERRORS[code] ?? MEETING_ERRORS.fallback)[lang] };
};

const fieldCls =
  'mt-1.5 w-full rounded-xl border border-q2-plate bg-q2-canvas px-3.5 py-2.5 text-[15px] font-normal text-q2-ink placeholder:text-q2-faint transition-colors hover:border-q2-graphite/40 focus-visible:outline-none';
const labelCls = 'block text-[14px] font-medium text-q2-graphite';

interface Props {
  lang: Lang;
  calendar: MeetingCalendar;
  /** Le code de la page personnelle : le rendez-vous se range sur la bonne fiche. */
  prospectToken?: string;
  businessName?: string;
  /** Un rendez-vous existant à déplacer : pas de formulaire, juste une heure. */
  moving?: string;
  onMoved?: () => void;
  onPickDay?: () => void;
}

export default function MeetingFlow({ lang, calendar, prospectToken, businessName = '', moving, onMoved, onPickDay }: Props) {
  const tr = (k: keyof typeof T) => T[k][lang];
  const days = calendar.days ?? [];
  const modes = calendar.modes ?? ['phone'];
  const [day, setDay] = useState<string | null>(() => days.find((d) => d.open)?.day ?? null);
  const [slots, setSlots] = useState<SlotsState>({ kind: 'idle' });
  const [reload, setReload] = useState(0);
  const [slot, setSlot] = useState<string | null>(null);
  const [mode, setMode] = useState<MeetingMode>(modes[0] ?? 'phone');
  const [form, setForm] = useState({ name: '', businessName, phone: '', email: '', address: '', note: '', website: '' });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<string | null>(null);

  useEffect(() => {
    if (!day) return;
    let alive = true;
    setSlots({ kind: 'loading' });
    setSlot(null);
    api.get<{ slots: string[] }>('/public/meeting/slots', { params: { day, moving } })
      .then(({ data }) => alive && setSlots({ kind: 'ok', free: data.slots }))
      .catch(() => alive && setSlots({ kind: 'error' }));
    return () => { alive = false; };
  }, [day, moving, reload]);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!day || !slot || sending) return;
    setSending(true);
    setError(null);
    try {
      if (moving) {
        await api.post(`/public/meeting/${encodeURIComponent(moving)}/move`, { day, slot });
        onMoved?.();
      } else {
        const { data } = await api.post<{ token?: string }>('/public/meeting', { ...form, token: prospectToken, day, slot, mode, lang });
        setBooked(data.token ?? '');
      }
    } catch (err) {
      const { code, text } = errorOf(err, lang);
      setError(text);
      if (code === 'slot_taken') setReload((n) => n + 1);
    } finally {
      setSending(false);
    }
  };

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const alert = error && <p role="alert" className="rounded-xl border border-q2-plate bg-q2-band px-4 py-3 text-[14px] text-q2-ink">{error}</p>;

  if (booked !== null && day && slot) {
    return (
      <div aria-live="polite">
        <span className="q2-brand flex h-12 w-12 items-center justify-center rounded-full"><Check className="h-6 w-6" aria-hidden="true" /></span>
        <h3 className="mt-5 text-[24px] font-medium tracking-tight text-q2-ink">{tr('done')}</h3>
        <p className="mt-2 text-[16px] text-q2-graphite"><span className="inline-block first-letter:uppercase">{longDay(day, lang)}</span>, {slot}</p>
        <p className="mt-3 text-[14px] text-q2-body">{tr('doneD')}</p>
        {booked && <a href={`/rdv/${booked}`} className="mt-5 inline-block text-[14px] font-medium text-q2-ink underline underline-offset-4">{tr('manage')}</a>}
      </div>
    );
  }

  if (!slot || !day) {
    return (
      <div>
        <DaySlotPicker
          lang={lang} days={days} day={day} slots={slots}
          onDay={(d) => { setDay(d); onPickDay?.(); }}
          onSlot={(s) => { setSlot(s); setError(null); onPickDay?.(); }}
          onRetry={() => setReload((n) => n + 1)}
        />
        {alert && <div className="mt-5">{alert}</div>}
      </div>
    );
  }

  const chosen = (
    <div>
      <button type="button" onClick={() => { setSlot(null); setError(null); }} className="-ml-1 inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-1 text-[14px] text-q2-body transition-colors hover:text-q2-ink">
        <ArrowLeft size={15} aria-hidden="true" /> {tr('change')}
      </button>
      <p className="mt-1 text-[19px] font-medium text-q2-ink"><span className="inline-block first-letter:uppercase">{longDay(day, lang)}</span>, {slot}</p>
    </div>
  );

  if (moving) {
    return (
      <div className="space-y-5">
        {chosen}
        {alert}
        <PillButton type="button" size="lg" disabled={sending} onClick={() => void submit()} className="disabled:opacity-60">{sending ? tr('sending') : tr('move')}</PillButton>
      </div>
    );
  }

  const modeLabel = { phone: tr('phone_'), visit: tr('visit'), video: tr('video') };
  return (
    <form onSubmit={(e) => void submit(e)} noValidate>
      {chosen}
      {modes.length > 1 && (
        <fieldset className="mt-6">
          <legend className={labelCls}>{tr('how')}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {modes.map((m) => (
              <button
                key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
                className={`min-h-[44px] rounded-full border px-5 text-[14px] font-medium transition-colors active:scale-[0.97] ${mode === m ? 'border-q2-ink bg-q2-ink text-q2-canvas' : 'border-q2-plate text-q2-ink hover:border-q2-faint'}`}
              >
                {modeLabel[m]}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className={labelCls}>{tr('name')}<input className={fieldCls} autoComplete="name" required value={form.name} onChange={set('name')} /></label>
        <label className={labelCls}>{tr('phone')}<input className={fieldCls} type="tel" inputMode="tel" autoComplete="tel" required value={form.phone} onChange={set('phone')} /></label>
        <label className={labelCls}>{tr('business')}<input className={fieldCls} autoComplete="organization" value={form.businessName} onChange={set('businessName')} /></label>
        <label className={labelCls}>{tr('email')}<input className={fieldCls} type="email" autoComplete="email" value={form.email} onChange={set('email')} /></label>
        {mode === 'visit' && <label className={`${labelCls} sm:col-span-2`}>{tr('address')}<input className={fieldCls} autoComplete="street-address" required value={form.address} onChange={set('address')} /></label>}
        <label className={`${labelCls} sm:col-span-2`}>{tr('note')}<textarea className={fieldCls} rows={2} maxLength={500} value={form.note} onChange={set('note')} /></label>
      </div>
      {/* Pot de miel: invisible pour un humain, rempli par les robots. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-px w-px opacity-0" value={form.website} onChange={set('website')} />
      {alert && <div className="mt-4">{alert}</div>}
      <PillButton type="submit" size="lg" disabled={sending} className="mt-6 w-full disabled:opacity-60 sm:w-auto">{sending ? tr('sending') : tr('confirm')}</PillButton>
    </form>
  );
}
