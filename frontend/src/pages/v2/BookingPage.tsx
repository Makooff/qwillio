import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import api from '../../services/api';
import { Check, ChevronLeft, ChevronRight, Phone } from '../../components/icons';
import { WEEKDAYS, addMonths, monthGrid, monthLabel } from '../../utils/month-grid';

/**
 * La page publique de réservation d'un commerce (`/reserver/:key`).
 *
 * Elle appartient au COMMERCE, pas à Qwillio: pas de navigation du site, son
 * nom en titre, sa couleur sur ce qui est choisi. Les créneaux et l'écriture
 * passent par `/api/public/booking-page/*`, qui lit le même agenda que la
 * réceptionniste au téléphone.
 *
 * Mise en page du 21/12/2026, sur le modèle de l'agenda du portail: un vrai
 * calendrier du mois (semaine du lundi, `month-grid`), puis les heures
 * groupées par moment de la journée, puis les coordonnées. Sombre comme le
 * portail, quel que soit le thème de l'appareil: c'est l'identité demandée.
 */

type Lang = 'fr' | 'nl' | 'en';

interface PageConfig {
  businessName: string;
  color: string;
  timezone: string;
  services: string[];
  days: Array<{ day: string; open: boolean }>;
  phone?: string | null;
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
  pickDayFirst: { fr: 'Choisissez d’abord un jour dans le calendrier.', nl: 'Kies eerst een dag in de kalender.', en: 'Pick a day in the calendar first.' },
  morning: { fr: 'Matin', nl: 'Ochtend', en: 'Morning' },
  afternoon: { fr: 'Après-midi', nl: 'Namiddag', en: 'Afternoon' },
  evening: { fr: 'Soir', nl: 'Avond', en: 'Evening' },
  noSlot: { fr: 'Plus aucun créneau libre ce jour-là. Essayez un autre jour.', nl: 'Geen vrij moment meer op die dag. Probeer een andere dag.', en: 'No free slot left that day. Try another day.' },
  closed: { fr: 'Fermé ce jour-là.', nl: 'Gesloten op die dag.', en: 'Closed that day.' },
  slotsDown: { fr: 'Les disponibilités ne peuvent pas être lues pour le moment.', nl: 'De beschikbaarheid kan momenteel niet worden gelezen.', en: 'Availability cannot be read right now.' },
  callUs: { fr: 'Appelez-nous', nl: 'Bel ons', en: 'Call us' },
  retry: { fr: 'Réessayer', nl: 'Opnieuw', en: 'Try again' },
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
  prevMonth: { fr: 'Mois précédent', nl: 'Vorige maand', en: 'Previous month' },
  nextMonth: { fr: 'Mois suivant', nl: 'Volgende maand', en: 'Next month' },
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

/** Les heures par moment de la journée: avant midi, avant 17 h, le reste. */
export function groupSlots(free: string[]): Array<{ part: 'morning' | 'afternoon' | 'evening'; slots: string[] }> {
  const parts = { morning: [] as string[], afternoon: [] as string[], evening: [] as string[] };
  for (const s of free) {
    const h = Number(s.slice(0, 2));
    (h < 12 ? parts.morning : h < 17 ? parts.afternoon : parts.evening).push(s);
  }
  return (['morning', 'afternoon', 'evening'] as const)
    .filter((p) => parts[p].length > 0)
    .map((part) => ({ part, slots: parts[part] }));
}

const LOCALE: Record<Lang, string> = { fr: 'fr-BE', nl: 'nl-BE', en: 'en-GB' };

function dayLabel(day: string, lang: Lang, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { ...opts, timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
}

function monthOf(day: string): Date {
  const [y, m] = day.split('-').map(Number);
  return new Date(y, m - 1, 1);
}

const card = 'rounded-2xl border border-white/[0.07] bg-white/[0.02]';
const fieldCls =
  'mt-1.5 w-full rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-[15px] text-[#F5F5F7] placeholder:text-white/35 transition-colors focus:border-white/[0.28] focus:bg-white/[0.06] focus-visible:outline-none';
const labelCls = 'block text-[13px] text-white/60';

export default function BookingPage() {
  const { key = '' } = useParams();
  const [params] = useSearchParams();
  const lang = useMemo(() => pickLang(params.get('lang'), typeof navigator !== 'undefined' ? navigator.language : undefined), [params]);
  const tr = (k: keyof typeof T) => T[k][lang];

  const [config, setConfig] = useState<PageConfig | null>(null);
  const [load, setLoad] = useState<'loading' | 'ok' | 'unavailable' | 'error'>('loading');
  const [month, setMonth] = useState<Date | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slots, setSlots] = useState<SlotsState>({ kind: 'idle' });
  const [reload, setReload] = useState(0);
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
        setMonth(monthOf((first ?? data.days[0])?.day ?? new Date().toISOString().slice(0, 10)));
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
  }, [key, day, reload]);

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

  const shell = (children: ReactNode) => (
    <main className="min-h-[100dvh] bg-[#0B0B0D] px-4 py-8 font-sans text-[#F5F5F7] antialiased sm:py-14">
      <div className="mx-auto w-full max-w-[960px]">{children}</div>
    </main>
  );

  if (load === 'loading') {
    return shell(
      <div className="space-y-4" aria-hidden="true">
        <div className="h-12 w-64 animate-pulse rounded-xl bg-white/[0.05]" />
        <div className="h-80 animate-pulse rounded-2xl bg-white/[0.04]" />
      </div>,
    );
  }
  if (load !== 'ok' || !config || !month) {
    return shell(
      <p className={`${card} mx-auto max-w-[480px] p-8 text-center text-[15px] text-white/70`}>
        {load === 'unavailable' ? tr('unavailable') : tr('loadError')}
      </p>,
    );
  }

  const accent = config.color;
  const onAccent = inkOn(accent);
  const byDay = new Map(config.days.map((d) => [d.day, d.open]));
  const firstMonth = monthOf(config.days[0].day);
  const lastMonth = monthOf(config.days[config.days.length - 1].day);
  const canPrev = month > firstMonth;
  const canNext = month < lastMonth;
  const cells = monthGrid(month);
  const initial = config.businessName.trim().charAt(0).toUpperCase() || 'Q';
  const tel = config.phone ? `tel:${config.phone.replace(/[^\d+]/g, '')}` : null;
  const when = day && slot ? `${dayLabel(day, lang, { weekday: 'long', day: 'numeric', month: 'long' })}, ${slot}` : '';

  const header = (
    <header className="flex items-center gap-4">
      <span
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-[20px] font-semibold"
        style={{ background: accent, color: onAccent }}
        aria-hidden="true"
      >
        {initial}
      </span>
      <div className="min-w-0">
        <p className="text-[13px] text-white/55">{tr('title')}</p>
        <h1 className="truncate text-[24px] font-semibold leading-tight tracking-tight sm:text-[28px]">{config.businessName}</h1>
      </div>
    </header>
  );

  if (done && day && slot) {
    return shell(
      <div className="mx-auto max-w-[480px]">
        {header}
        <section className={`${card} mt-6 p-8 text-center`} aria-live="polite">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full" style={{ background: accent, color: onAccent }}>
            <Check className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="mt-5 text-[24px] font-semibold tracking-tight">{tr('done')}</h2>
          <p className="mt-2 text-[16px] text-white/80 first-letter:uppercase">{when}</p>
          <p className="mt-1 text-[14px] text-white/55">{tr('doneD')}</p>
        </section>
      </div>,
    );
  }

  return shell(
    <>
      {header}

      <div className="mt-7 grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section className={`${card} p-4 sm:p-5`} aria-labelledby="bp-day">
          <div className="flex items-center justify-between gap-3">
            <h2 id="bp-day" className="whitespace-nowrap text-[15px] font-medium">{tr('day')}</h2>
            <div className="flex items-center rounded-full border border-white/[0.08] bg-white/[0.03]">
              <button
                type="button"
                onClick={() => setMonth(addMonths(month, -1))}
                disabled={!canPrev}
                aria-label={tr('prevMonth')}
                className="flex h-9 w-9 items-center justify-center rounded-full text-white/70 transition-colors hover:text-white active:scale-[0.97] disabled:opacity-30"
              >
                <ChevronLeft size={15} aria-hidden="true" />
              </button>
              <span className="min-w-[104px] text-center text-[13px] font-medium" aria-live="polite">{monthLabel(month, LOCALE[lang])}</span>
              <button
                type="button"
                onClick={() => setMonth(addMonths(month, 1))}
                disabled={!canNext}
                aria-label={tr('nextMonth')}
                className="flex h-9 w-9 items-center justify-center rounded-full text-white/70 transition-colors hover:text-white active:scale-[0.97] disabled:opacity-30"
              >
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-7 gap-1.5">
            {WEEKDAYS[lang].map((d) => (
              <div key={d} className="py-1 text-center text-[12px] text-white/45">{d}</div>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1.5" role="listbox" aria-labelledby="bp-day">
            {cells.map((cell) => {
              const open = byDay.get(cell.iso);
              if (!cell.inMonth || open === undefined) {
                return (
                  <span key={cell.iso} className={`flex h-11 items-center justify-center rounded-xl text-[14px] tabular-nums sm:h-12 ${cell.inMonth ? 'text-white/20' : 'text-transparent'}`} aria-hidden="true">
                    {cell.day}
                  </span>
                );
              }
              const active = cell.iso === day;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  role="option"
                  aria-selected={active}
                  aria-label={dayLabel(cell.iso, lang, { weekday: 'long', day: 'numeric', month: 'long' })}
                  disabled={!open}
                  onClick={() => setDay(cell.iso)}
                  className={`relative flex h-11 items-center justify-center rounded-xl text-[14px] tabular-nums transition-colors active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 sm:h-12
                    ${open ? 'bg-white/[0.05] text-white/90 hover:bg-white/[0.09]' : 'cursor-not-allowed text-white/25 line-through decoration-white/15'}`}
                  style={active ? { background: accent, color: onAccent } : undefined}
                >
                  {cell.day}
                  {cell.isToday && !active && <span className="absolute bottom-1.5 h-1 w-1 rounded-full bg-white/60" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </section>

        <section className={`${card} p-4 sm:p-5`} aria-labelledby="bp-slot">
          <h2 className="text-[15px] font-medium" id="bp-slot">{tr('slot')}</h2>
          {day && (
            <p className="mt-0.5 text-[13px] text-white/55 first-letter:uppercase">
              {dayLabel(day, lang, { weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
          )}
          <div className="mt-4" aria-live="polite">
            {!day && <p className="text-[14px] text-white/55">{tr('pickDayFirst')}</p>}
            {slots.kind === 'loading' && (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-hidden="true">
                {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-white/[0.05]" />)}
              </div>
            )}
            {slots.kind === 'closed' && <p className="text-[14px] text-white/60">{tr('closed')}</p>}
            {slots.kind === 'error' && (
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-4">
                <p className="text-[14px] text-white/75">{tr('slotsDown')}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {tel && (
                    <a
                      href={tel}
                      className="inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium transition-opacity hover:opacity-90 active:scale-[0.97]"
                      style={{ background: accent, color: onAccent }}
                    >
                      <Phone size={14} aria-hidden="true" /> {tr('callUs')} · {config.phone}
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setReload((n) => n + 1)}
                    className="h-10 rounded-full bg-white/[0.06] px-4 text-[13px] text-white transition-colors hover:bg-white/[0.1] active:scale-[0.97]"
                  >
                    {tr('retry')}
                  </button>
                </div>
              </div>
            )}
            {slots.kind === 'ok' && slots.free.length === 0 && <p className="text-[14px] text-white/60">{tr('noSlot')}</p>}
            {slots.kind === 'ok' && slots.free.length > 0 && (
              <div className="space-y-4" role="listbox" aria-labelledby="bp-slot">
                {groupSlots(slots.free).map((g) => (
                  <div key={g.part}>
                    <p className="mb-2 text-[12px] uppercase tracking-[0.06em] text-white/45">{tr(g.part)}</p>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {g.slots.map((s) => {
                        const active = s === slot;
                        return (
                          <button
                            key={s}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onClick={() => setSlot(s)}
                            className="h-11 rounded-xl border border-white/[0.08] bg-white/[0.03] text-[14px] tabular-nums text-white/90 transition-colors hover:border-white/[0.2] hover:bg-white/[0.07] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                            style={active ? { background: accent, borderColor: accent, color: onAccent } : undefined}
                          >
                            {s}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {slot && day && (
        <form className={`${card} mt-4 p-4 sm:p-6`} onSubmit={(e) => void submit(e)} noValidate>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[15px] font-medium">{tr('details')}</h2>
            <p className="flex items-center gap-2 text-[13px] text-white/70">
              <span className="first-letter:uppercase">{when}</span>
              <button type="button" onClick={() => setSlot(null)} className="text-white/45 underline-offset-2 hover:text-white hover:underline">
                {tr('change')}
              </button>
            </p>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className={labelCls}>
              {tr('firstName')}
              <input className={fieldCls} autoComplete="given-name" required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
            </label>
            <label className={labelCls}>
              {tr('lastName')}
              <input className={fieldCls} autoComplete="family-name" required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            </label>
            <label className={labelCls}>
              {tr('phone')}
              <input className={fieldCls} type="tel" inputMode="tel" autoComplete="tel" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <span className="mt-1 block text-[12px] text-white/45">{tr('phoneHint')}</span>
            </label>
            <label className={labelCls}>
              {tr('email')}
              <input className={fieldCls} type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </label>
            {config.services.length > 0 && (
              <label className={`${labelCls} sm:col-span-2`}>
                {tr('service')}
                <select className={fieldCls} value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })}>
                  <option value="">{tr('anyService')}</option>
                  {config.services.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            )}
            <label className={`${labelCls} sm:col-span-2`}>
              {tr('notes')}
              <textarea className={fieldCls} rows={2} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </label>
          </div>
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
          {error && <p role="alert" className="mt-4 text-[14px] text-[#F2A7A7]">{error}</p>}
          <button
            type="submit"
            disabled={sending}
            className="mt-5 h-12 w-full rounded-xl text-[15px] font-medium transition-opacity hover:opacity-90 active:scale-[0.97] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0B0D] sm:w-auto sm:px-8"
            style={{ background: accent, color: onAccent }}
          >
            {sending ? tr('sending') : tr('confirm')}
          </button>
        </form>
      )}

      <p className="mt-8 text-center text-[12px] text-white/35">{tr('powered')}</p>
    </>,
  );
}

