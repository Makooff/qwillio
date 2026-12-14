import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import api from '../../services/api';
import { Check } from '../../components/icons';

/**
 * La page publique de réservation d'un commerce (`/reserver/:key`).
 *
 * Elle appartient au COMMERCE, pas à Qwillio: pas de navigation du site, son
 * nom en titre, sa couleur sur le bouton. Les créneaux et l'écriture passent
 * par `/api/public/booking-page/*`, qui lit le même agenda que la
 * réceptionniste au téléphone.
 */

type Lang = 'fr' | 'nl' | 'en';

interface PageConfig {
  businessName: string;
  color: string;
  timezone: string;
  services: string[];
  days: Array<{ day: string; open: boolean }>;
}

type SlotsState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ok'; free: string[] }
  | { kind: 'closed' }
  | { kind: 'error' };

const T = {
  title: { fr: 'Prendre rendez-vous', nl: 'Een afspraak maken', en: 'Book an appointment' },
  day: { fr: 'Choisissez un jour', nl: 'Kies een dag', en: 'Pick a day' },
  slot: { fr: 'Choisissez une heure', nl: 'Kies een uur', en: 'Pick a time' },
  noSlot: { fr: 'Plus aucun créneau libre ce jour-là. Essayez un autre jour.', nl: 'Geen vrij moment meer op die dag. Probeer een andere dag.', en: 'No free slot left that day. Try another day.' },
  closed: { fr: 'Fermé ce jour-là.', nl: 'Gesloten op die dag.', en: 'Closed that day.' },
  details: { fr: 'Vos coordonnées', nl: 'Uw gegevens', en: 'Your details' },
  firstName: { fr: 'Prénom', nl: 'Voornaam', en: 'First name' },
  lastName: { fr: 'Nom de famille', nl: 'Achternaam', en: 'Last name' },
  phone: { fr: 'Téléphone', nl: 'Telefoon', en: 'Phone' },
  phoneHint: { fr: 'Pour la confirmation et le rappel par SMS.', nl: 'Voor de bevestiging en de herinnering per sms.', en: 'For the confirmation and the text reminder.' },
  email: { fr: 'E-mail (facultatif)', nl: 'E-mail (optioneel)', en: 'Email (optional)' },
  service: { fr: 'Prestation', nl: 'Dienst', en: 'Service' },
  anyService: { fr: 'Je ne sais pas encore', nl: 'Weet ik nog niet', en: 'Not sure yet' },
  notes: { fr: 'Un mot pour le commerce (facultatif)', nl: 'Een bericht (optioneel)', en: 'A note (optional)' },
  confirm: { fr: 'Confirmer le rendez-vous', nl: 'Afspraak bevestigen', en: 'Confirm the appointment' },
  sending: { fr: 'Réservation…', nl: 'Bezig…', en: 'Booking…' },
  done: { fr: 'C’est réservé.', nl: 'Het is geboekt.', en: 'You’re booked.' },
  doneD: { fr: 'Vous recevrez une confirmation par SMS.', nl: 'U ontvangt een bevestiging per sms.', en: 'You will receive a confirmation by text.' },
  unavailable: { fr: 'Cette page de réservation n’est pas disponible.', nl: 'Deze boekingspagina is niet beschikbaar.', en: 'This booking page is not available.' },
  loadError: { fr: 'La page n’a pas pu être chargée. Réessayez dans un instant.', nl: 'De pagina kon niet worden geladen. Probeer het zo opnieuw.', en: 'The page could not be loaded. Try again in a moment.' },
  change: { fr: 'Changer', nl: 'Wijzigen', en: 'Change' },
  powered: { fr: 'Réservation par Qwillio', nl: 'Boeking via Qwillio', en: 'Booking by Qwillio' },
} as const;

const ERRORS: Record<string, { fr: string; nl: string; en: string }> = {
  bad_name: { fr: 'Indiquez votre prénom et votre nom de famille.', nl: 'Vul uw voornaam en achternaam in.', en: 'Enter your first and last name.' },
  bad_phone: { fr: 'Ce numéro de téléphone n’est pas valide.', nl: 'Dit telefoonnummer is niet geldig.', en: 'This phone number is not valid.' },
  bad_email: { fr: 'Cette adresse e-mail n’est pas valide.', nl: 'Dit e-mailadres is niet geldig.', en: 'This email address is not valid.' },
  slot_taken: { fr: 'Ce créneau vient d’être pris. Choisissez-en un autre.', nl: 'Dit moment is net genomen. Kies een ander.', en: 'This slot was just taken. Pick another one.' },
  rate_limited: { fr: 'Trop de tentatives. Réessayez plus tard ou appelez le commerce.', nl: 'Te veel pogingen. Probeer later opnieuw of bel de zaak.', en: 'Too many attempts. Try later or call the business.' },
  fallback: { fr: 'La réservation n’a pas abouti. Réessayez ou appelez le commerce.', nl: 'De boeking is niet gelukt. Probeer opnieuw of bel de zaak.', en: 'The booking did not go through. Try again or call the business.' },
};

export function pickLang(param: string | null, browser: string | undefined): Lang {
  const s = (param || browser || '').toLowerCase().slice(0, 2);
  return s === 'nl' ? 'nl' : s === 'en' ? 'en' : 'fr';
}

/** Texte lisible sur la couleur du commerce: noir sur une couleur claire, blanc sinon. */
export function inkOn(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return l > 0.4 ? '#1D1D1F' : '#ffffff';
}

const LOCALE: Record<Lang, string> = { fr: 'fr-BE', nl: 'nl-BE', en: 'en-GB' };

function dayLabel(day: string, lang: Lang, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { ...opts, timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
}

const fieldCls =
  'mt-1 w-full rounded-xl border border-q2-plate bg-q2-canvas px-3 py-2.5 text-[15px] text-q2-ink placeholder:text-q2-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo';

export default function BookingPage() {
  const { key = '' } = useParams();
  const [params] = useSearchParams();
  const lang = useMemo(() => pickLang(params.get('lang'), typeof navigator !== 'undefined' ? navigator.language : undefined), [params]);
  const tr = (k: keyof typeof T) => T[k][lang];

  const [config, setConfig] = useState<PageConfig | null>(null);
  const [load, setLoad] = useState<'loading' | 'ok' | 'unavailable' | 'error'>('loading');
  const [day, setDay] = useState<string | null>(null);
  const [slots, setSlots] = useState<SlotsState>({ kind: 'idle' });
  const [slot, setSlot] = useState<string | null>(null);
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', email: '', service: '', notes: '', website: '' });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    api.get<PageConfig>(`/public/booking-page/${encodeURIComponent(key)}`, { params: { lang } })
      .then(({ data }) => {
        if (!alive) return;
        setConfig(data);
        setLoad('ok');
        const first = data.days.find((d) => d.open);
        if (first) setDay(first.day);
      })
      .catch((err) => alive && setLoad(err?.response?.status === 404 ? 'unavailable' : 'error'));
    return () => { alive = false; };
  }, [key, lang]);

  useEffect(() => {
    if (!day) return;
    let alive = true;
    setSlots({ kind: 'loading' });
    setSlot(null);
    api.get<{ ok: boolean; free?: string[]; reason?: string }>(`/public/booking-page/${encodeURIComponent(key)}/slots`, { params: { day } })
      .then(({ data }) => {
        if (!alive) return;
        if (data.ok && data.free) setSlots({ kind: 'ok', free: data.free });
        else setSlots({ kind: 'closed' });
      })
      .catch(() => alive && setSlots({ kind: 'error' }));
    return () => { alive = false; };
  }, [key, day]);

  useEffect(() => {
    if (config) document.title = `${tr('title')} · ${config.businessName}`;
  }, [config]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!day || !slot || sending) return;
    setSending(true);
    setError(null);
    try {
      await api.post(`/public/booking-page/${encodeURIComponent(key)}/bookings`, { ...form, day, slot });
      setDone(true);
    } catch (err: any) {
      const reason = String(err?.response?.data?.error || '');
      setError((ERRORS[reason] ?? ERRORS.fallback)[lang]);
      if (reason === 'slot_taken') {
        setSlots((s) => (s.kind === 'ok' ? { kind: 'ok', free: s.free.filter((x) => x !== slot) } : s));
        setSlot(null);
      }
    } finally {
      setSending(false);
    }
  };

  const shell = (children: React.ReactNode) => (
    <main className="min-h-[100dvh] bg-q2-band px-4 py-10 font-sans text-q2-ink sm:py-16">
      <div className="mx-auto w-full max-w-[560px]">{children}</div>
    </main>
  );

  if (load === 'loading') return shell(<div className="h-64 animate-pulse rounded-3xl bg-q2-plate/60" aria-hidden="true" />);
  if (load !== 'ok' || !config) {
    return shell(<p className="rounded-3xl bg-q2-canvas p-8 text-center text-[15px] text-q2-body">{load === 'unavailable' ? tr('unavailable') : tr('loadError')}</p>);
  }

  const accent = config.color;
  const onAccent = inkOn(accent);

  if (done && day && slot) {
    return shell(
      <section className="rounded-3xl bg-q2-canvas p-8 text-center" aria-live="polite">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full" style={{ background: accent, color: onAccent }}>
          <Check className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-[24px] font-semibold tracking-tight">{tr('done')}</h1>
        <p className="mt-2 text-[16px] text-q2-graphite">
          {config.businessName}, {dayLabel(day, lang, { weekday: 'long', day: 'numeric', month: 'long' })}, {slot}
        </p>
        <p className="mt-1 text-[14px] text-q2-body">{tr('doneD')}</p>
      </section>,
    );
  }

  return shell(
    <>
      <header className="px-1">
        <p className="text-[14px] text-q2-body">{tr('title')}</p>
        <h1 className="mt-1 text-[28px] font-semibold leading-tight tracking-tight">{config.businessName}</h1>
      </header>

      <section className="mt-6 rounded-3xl bg-q2-canvas p-5 sm:p-6" aria-labelledby="bp-day">
        <h2 id="bp-day" className="text-[15px] font-medium">{tr('day')}</h2>
        <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1" role="listbox" aria-labelledby="bp-day">
          {config.days.map((d) => {
            const active = d.day === day;
            return (
              <button
                key={d.day}
                type="button"
                role="option"
                aria-selected={active}
                disabled={!d.open}
                onClick={() => setDay(d.day)}
                className="flex min-w-[64px] shrink-0 flex-col items-center rounded-2xl border border-q2-plate px-2 py-2.5 text-[13px] transition-colors active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo"
                style={active ? { background: accent, borderColor: accent, color: onAccent } : undefined}
              >
                <span className="capitalize">{dayLabel(d.day, lang, { weekday: 'short' })}</span>
                <span className="text-[18px] font-semibold tabular-nums">{dayLabel(d.day, lang, { day: 'numeric' })}</span>
                <span className="text-[11px] opacity-80">{dayLabel(d.day, lang, { month: 'short' })}</span>
              </button>
            );
          })}
        </div>

        <h2 className="mt-6 text-[15px] font-medium" id="bp-slot">{tr('slot')}</h2>
        <div className="mt-3" aria-live="polite">
          {slots.kind === 'loading' && <div className="h-12 animate-pulse rounded-xl bg-q2-plate/60" aria-hidden="true" />}
          {slots.kind === 'closed' && <p className="text-[14px] text-q2-body">{tr('closed')}</p>}
          {slots.kind === 'error' && <p className="text-[14px] text-q2-body">{tr('loadError')}</p>}
          {slots.kind === 'ok' && slots.free.length === 0 && <p className="text-[14px] text-q2-body">{tr('noSlot')}</p>}
          {slots.kind === 'ok' && slots.free.length > 0 && (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-5" role="listbox" aria-labelledby="bp-slot">
              {slots.free.map((s) => {
                const active = s === slot;
                return (
                  <button
                    key={s}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => setSlot(s)}
                    className="rounded-xl border border-q2-plate py-2.5 text-[14px] tabular-nums transition-colors hover:border-q2-graphite active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo"
                    style={active ? { background: accent, borderColor: accent, color: onAccent } : undefined}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {slot && day && (
        <form className="mt-4 rounded-3xl bg-q2-canvas p-5 sm:p-6" onSubmit={(e) => void submit(e)} noValidate>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[15px] font-medium">{tr('details')}</h2>
            <p className="text-[13px] text-q2-graphite">
              {dayLabel(day, lang, { weekday: 'long', day: 'numeric', month: 'long' })}, {slot}
            </p>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block text-[13px] text-q2-graphite">
              {tr('firstName')}
              <input className={fieldCls} autoComplete="given-name" required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
            </label>
            <label className="block text-[13px] text-q2-graphite">
              {tr('lastName')}
              <input className={fieldCls} autoComplete="family-name" required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            </label>
          </div>
          <label className="mt-3 block text-[13px] text-q2-graphite">
            {tr('phone')}
            <input className={fieldCls} type="tel" inputMode="tel" autoComplete="tel" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <span className="mt-1 block text-[12px] text-q2-body">{tr('phoneHint')}</span>
          </label>
          <label className="mt-3 block text-[13px] text-q2-graphite">
            {tr('email')}
            <input className={fieldCls} type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          {config.services.length > 0 && (
            <label className="mt-3 block text-[13px] text-q2-graphite">
              {tr('service')}
              <select className={fieldCls} value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })}>
                <option value="">{tr('anyService')}</option>
                {config.services.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          )}
          <label className="mt-3 block text-[13px] text-q2-graphite">
            {tr('notes')}
            <textarea className={fieldCls} rows={2} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
          {/* Pot de miel: invisible pour un humain, rempli par les robots. */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="absolute -left-[9999px] h-px w-px opacity-0"
            value={form.website}
            onChange={(e) => setForm({ ...form, website: e.target.value })}
          />
          {error && <p role="alert" className="mt-4 text-[14px] text-[#B3261E]">{error}</p>}
          <button
            type="submit"
            disabled={sending}
            className="mt-5 w-full rounded-xl py-3 text-[15px] font-medium transition-opacity active:scale-[0.97] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo focus-visible:ring-offset-2"
            style={{ background: accent, color: onAccent }}
          >
            {sending ? tr('sending') : tr('confirm')}
          </button>
        </form>
      )}

      <p className="mt-6 text-center text-[12px] text-q2-faint">{tr('powered')}</p>
    </>,
  );
}
