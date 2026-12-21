import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import api from '../../services/api';
import { ArrowLeft, Calendar, Check, ChevronLeft, ChevronRight, Clock, Phone } from '../../components/icons';
import QwillioLogo from '../../components/QwillioLogo';
import { WEEKDAYS, addMonths, monthGrid, monthLabel } from '../../utils/month-grid';

/**
 * La page publique de réservation d'un commerce (`/reserver/:key`).
 *
 * Le nom du COMMERCE en titre, l'habillage de QWILLIO autour (demande du
 * 21/12/2026: « le design doit être Qwillio, reprends le logo et le design »):
 * jetons q2 du site (clair ou sombre selon l'appareil), Outfit, logo en tête
 * et en pied. La couleur choisie par le commerce n'est plus peinte ici.
 *
 * Un seul panneau, deux colonnes: à gauche le commerce et ce qui est déjà
 * choisi, à droite une étape à la fois (le jour et l'heure, puis les
 * coordonnées). Les créneaux et l'écriture passent par
 * `/api/public/booking-page/*`, qui lit le même agenda que la réceptionniste
 * au téléphone.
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
  change: { fr: 'Changer d’heure', nl: 'Ander uur', en: 'Change time' },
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

export { pickLang, inkOn } from '../../utils/public-page';
import { pickLang } from '../../utils/public-page';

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

const fieldCls =
  'mt-1.5 w-full rounded-lg border border-q2-plate bg-q2-canvas px-3.5 py-2.5 text-[15px] font-normal text-q2-ink placeholder:text-q2-faint transition-colors hover:border-q2-graphite/40 focus:border-q2-ink focus-visible:outline-none';
const labelCls = 'block text-[14px] font-medium text-q2-graphite';
/* Bouton du portail, pas un aplat blanc: fond gris foncé, texte clair
   (retour du propriétaire, « comme sur le dashboard »). La plaque et l'encre
   sont des jetons q2, donc le bouton reste juste dans les deux thèmes. */
const primaryBtn =
  'inline-flex h-12 items-center justify-center rounded-full bg-q2-plate px-7 text-[15px] font-medium text-q2-ink transition-colors hover:bg-q2-plate/70 active:scale-[0.97] disabled:opacity-50';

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
    <div className="flex min-h-[100dvh] flex-col bg-q2-band/60 font-outfit text-q2-ink antialiased">
      <header className="mx-auto flex w-full max-w-[1040px] items-center px-5 pt-6 sm:px-8">
        <a href="https://qwillio.com" className="inline-flex items-center gap-2 text-[15px] font-semibold tracking-tight text-q2-ink">
          <QwillioLogo size={26} />
          Qwillio
        </a>
      </header>
      <main className="mx-auto w-full max-w-[1040px] flex-1 px-4 py-6 sm:px-8 sm:py-10">{children}</main>
      <footer className="pb-8 text-center text-[13px] text-q2-faint">
        <a href="https://qwillio.com" className="inline-flex items-center gap-1.5 transition-colors hover:text-q2-ink">
          <QwillioLogo size={16} />
          {tr('powered')}
        </a>
      </footer>
    </div>
  );

  const panel = 'rounded-2xl border border-q2-plate bg-q2-canvas shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_rgba(0,0,0,0.05)]';

  if (load === 'loading') {
    return shell(<div className={`${panel} h-[520px] animate-pulse`} aria-hidden="true" />);
  }
  if (load !== 'ok' || !config || !month) {
    return shell(
      <p className={`${panel} mx-auto max-w-[480px] p-8 text-center text-[15px] text-q2-body`}>
        {load === 'unavailable' ? tr('unavailable') : tr('loadError')}
      </p>,
    );
  }

  const byDay = new Map(config.days.map((d) => [d.day, d.open]));
  const firstMonth = monthOf(config.days[0].day);
  const lastMonth = monthOf(config.days[config.days.length - 1].day);
  const canPrev = month > firstMonth;
  const canNext = month < lastMonth;
  const cells = monthGrid(month);
  const tel = config.phone ? `tel:${config.phone.replace(/[^\d+]/g, '')}` : null;
  const longDay = (d: string) => dayLabel(d, lang, { weekday: 'long', day: 'numeric', month: 'long' });

  /* La colonne de gauche: le commerce, puis ce qui est déjà choisi. */
  const aside = (
    <aside className="border-b border-q2-plate p-6 sm:p-8 md:border-b-0 md:border-r">
      <p className="text-[14px] text-q2-body">{tr('title')}</p>
      <h1 className="mt-1 text-[28px] font-semibold leading-[1.15] tracking-tight sm:text-[32px]">{config.businessName}</h1>
      {day && (
        <dl className="mt-6 space-y-2.5 text-[15px]">
          <div className="flex items-start gap-2.5">
            <dt className="sr-only">{tr('day')}</dt>
            <Calendar size={17} className="mt-0.5 shrink-0 text-q2-faint" aria-hidden="true" />
            <dd className="first-letter:uppercase">{longDay(day)}</dd>
          </div>
          {slot && (
            <div className="flex items-start gap-2.5">
              <dt className="sr-only">{tr('slot')}</dt>
              <Clock size={17} className="mt-0.5 shrink-0 text-q2-faint" aria-hidden="true" />
              <dd className="tabular-nums">{slot}</dd>
            </div>
          )}
        </dl>
      )}
      {tel && (
        <a href={tel} className="mt-6 inline-flex items-center gap-2 text-[14px] text-q2-body transition-colors hover:text-q2-ink">
          <Phone size={15} aria-hidden="true" /> {config.phone}
        </a>
      )}
    </aside>
  );

  if (done && day && slot) {
    return shell(
      <section className={`${panel} mx-auto max-w-[520px] px-6 py-10 text-center sm:px-10`} aria-live="polite">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-q2-ink text-q2-canvas">
          <Check className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-[28px] font-semibold tracking-tight">{tr('done')}</h1>
        <p className="mt-3 text-[16px] text-q2-graphite">
          {config.businessName}
          <br />
          <span className="first-letter:uppercase inline-block">{longDay(day)}</span>, {slot}
        </p>
        <p className="mt-4 text-[14px] text-q2-body">{tr('doneD')}</p>
      </section>,
    );
  }

  /* Étape 1: le jour et l'heure, côte à côte sur un grand écran. */
  const pickStep = (
    <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_220px]">
      <section aria-labelledby="bp-day">
        {/* Sur téléphone, le titre puis le mois sur une ligne pleine largeur:
            côte à côte, ils se serraient et décentraient la grille. */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="bp-day" className="whitespace-nowrap text-[17px] font-semibold">{tr('day')}</h2>
          <div className="flex items-center justify-between gap-1 rounded-full bg-q2-band/70 p-1 sm:bg-transparent sm:p-0">
            <button
              type="button"
              onClick={() => setMonth(addMonths(month, -1))}
              disabled={!canPrev}
              aria-label={tr('prevMonth')}
              className="flex h-9 w-9 items-center justify-center rounded-full text-q2-graphite transition-colors hover:bg-q2-band active:scale-[0.97] disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="min-w-[120px] flex-1 text-center text-[14px] font-medium first-letter:uppercase sm:flex-none" aria-live="polite">{monthLabel(month, LOCALE[lang])}</span>
            <button
              type="button"
              onClick={() => setMonth(addMonths(month, 1))}
              disabled={!canNext}
              aria-label={tr('nextMonth')}
              className="flex h-9 w-9 items-center justify-center rounded-full text-q2-graphite transition-colors hover:bg-q2-band active:scale-[0.97] disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-7 gap-1">
          {WEEKDAYS[lang].map((d) => (
            <div key={d} className="pb-2 text-center text-[12px] font-medium text-q2-faint">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1" role="listbox" aria-labelledby="bp-day">
          {cells.map((cell) => {
            const open = byDay.get(cell.iso);
            if (!cell.inMonth || open === undefined) {
              return (
                <span key={cell.iso} className={`flex h-11 items-center justify-center text-[15px] tabular-nums sm:h-12 ${cell.inMonth ? 'text-q2-faint/50' : 'text-transparent'}`} aria-hidden="true">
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
                aria-label={longDay(cell.iso)}
                disabled={!open}
                onClick={() => setDay(cell.iso)}
                className={`relative mx-auto flex h-11 w-11 items-center justify-center rounded-full text-[15px] tabular-nums transition-colors active:scale-[0.97] sm:h-12 sm:w-12 ${
                  active
                    ? 'bg-q2-ink font-semibold text-q2-canvas'
                    : open
                      ? 'font-semibold text-q2-ink hover:bg-q2-band'
                      : 'cursor-not-allowed text-q2-faint/50'
                }`}
              >
                {cell.day}
                {cell.isToday && !active && <span className="absolute bottom-1.5 h-1 w-1 rounded-full bg-q2-ink/60" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="bp-slot" className="lg:border-l lg:border-q2-plate lg:pl-8">
        <h2 className="whitespace-nowrap text-[17px] font-semibold" id="bp-slot">{tr('slot')}</h2>
        <div className="mt-5" aria-live="polite">
          {!day && <p className="text-[14px] text-q2-body">{tr('pickDayFirst')}</p>}
          {slots.kind === 'loading' && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-1" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-11 animate-pulse rounded-lg bg-q2-band" />)}
            </div>
          )}
          {slots.kind === 'closed' && <p className="text-[14px] text-q2-body">{tr('closed')}</p>}
          {slots.kind === 'error' && (
            <div>
              <p className="text-[14px] text-q2-graphite">{tr('slotsDown')}</p>
              <div className="mt-4 flex flex-col gap-2">
                {tel && (
                  <a href={tel} className={`${primaryBtn} !h-11 gap-2 px-4 text-[14px]`}>
                    <Phone size={14} aria-hidden="true" /> {tr('callUs')}
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setReload((n) => n + 1)}
                  className="h-11 rounded-full px-4 text-[14px] font-medium text-q2-body transition-colors hover:bg-q2-band hover:text-q2-ink active:scale-[0.97]"
                >
                  {tr('retry')}
                </button>
              </div>
            </div>
          )}
          {slots.kind === 'ok' && slots.free.length === 0 && <p className="text-[14px] text-q2-body">{tr('noSlot')}</p>}
          {slots.kind === 'ok' && slots.free.length > 0 && (
            <div className="space-y-5 lg:max-h-[420px] lg:overflow-y-auto lg:pr-1" role="listbox" aria-labelledby="bp-slot">
              {groupSlots(slots.free).map((g) => (
                <div key={g.part}>
                  <p className="mb-2 text-[13px] text-q2-body">{tr(g.part)}</p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-1">
                    {g.slots.map((s) => (
                      <button
                        key={s}
                        type="button"
                        role="option"
                        aria-selected={false}
                        onClick={() => setSlot(s)}
                        className="h-11 rounded-lg border border-q2-plate text-[15px] font-medium tabular-nums text-q2-ink transition-colors hover:border-q2-ink active:scale-[0.97]"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );

  /* Étape 2: les coordonnées, une fois l'heure choisie. */
  const detailsStep = (
    <form className="p-6 sm:p-8" onSubmit={(e) => void submit(e)} noValidate>
      <button
        type="button"
        onClick={() => { setSlot(null); setError(null); }}
        className="-ml-1 inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-[14px] text-q2-body transition-colors hover:text-q2-ink"
      >
        <ArrowLeft size={15} aria-hidden="true" /> {tr('change')}
      </button>
      <h2 className="mt-3 text-[17px] font-semibold">{tr('details')}</h2>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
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
          <span className="mt-1.5 block text-[13px] font-normal text-q2-body">{tr('phoneHint')}</span>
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
          <textarea className={fieldCls} rows={3} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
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
      {error && <p role="alert" className="mt-4 text-[14px] text-[#B42318]">{error}</p>}
      <button type="submit" disabled={sending} className={`${primaryBtn} mt-6 w-full sm:w-auto`}>
        {sending ? tr('sending') : tr('confirm')}
      </button>
    </form>
  );

  return shell(
    <div className={`${panel} grid overflow-hidden md:grid-cols-[300px_minmax(0,1fr)]`}>
      {aside}
      {slot && day ? detailsStep : pickStep}
    </div>,
  );
}
