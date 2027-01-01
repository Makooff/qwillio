import { useId, useState } from 'react';
import { ChevronLeft, ChevronRight, Phone } from '../../icons';
import { WEEKDAYS, addMonths, monthGrid, monthLabel } from '../../../utils/month-grid';
import type { Lang } from '../../../utils/public-page';

/**
 * Choisir un jour, puis une heure. Partagé par la page de réservation d'un
 * commerce et par la prise de rendez-vous avec Qwillio : deux calendriers
 * écrits à la main finiraient par ne plus se comporter pareil.
 */

export type SlotsState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ok'; free: string[] }
  | { kind: 'closed' }
  | { kind: 'error' };

const T = {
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
  prevMonth: { fr: 'Mois précédent', nl: 'Vorige maand', en: 'Previous month' },
  nextMonth: { fr: 'Mois suivant', nl: 'Volgende maand', en: 'Next month' },
} as const;

export const LOCALE: Record<Lang, string> = { fr: 'fr-BE', nl: 'nl-BE', en: 'en-GB' };

export function longDay(day: string, lang: Lang): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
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

function monthOf(day: string): Date {
  const [y, m] = day.split('-').map(Number);
  return new Date(y, m - 1, 1);
}

const callBtn =
  'inline-flex h-12 items-center justify-center rounded-full bg-q2-plate px-7 text-[15px] font-medium text-q2-ink transition-colors hover:bg-q2-plate/70 active:scale-[0.97] disabled:opacity-50';

interface Props {
  lang: Lang;
  days: Array<{ day: string; open: boolean }>;
  day: string | null;
  onDay: (day: string) => void;
  slots: SlotsState;
  onSlot: (slot: string) => void;
  onRetry: () => void;
  /** Le numéro à appeler quand l'agenda ne répond pas. */
  phone?: string | null;
  className?: string;
}

export default function DaySlotPicker({ lang, days, day, onDay, slots, onSlot, onRetry, phone = null, className = '' }: Props) {
  const id = useId();
  const tr = (k: keyof typeof T) => T[k][lang];
  const [month, setMonth] = useState(() => monthOf(day ?? days.find((d) => d.open)?.day ?? days[0]?.day ?? new Date().toISOString().slice(0, 10)));
  const byDay = new Map(days.map((d) => [d.day, d.open]));
  const canPrev = days.length > 0 && month > monthOf(days[0].day);
  const canNext = days.length > 0 && month < monthOf(days[days.length - 1].day);
  const cells = monthGrid(month);
  const tel = phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : null;

  return (
    <div className={`grid gap-8 lg:grid-cols-[minmax(0,1fr)_220px] ${className}`}>
      <section aria-labelledby={`${id}-day`}>
        {/* Sur téléphone, le titre puis le mois sur une ligne pleine largeur:
            côte à côte, ils se serraient et décentraient la grille. */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id={`${id}-day`} className="whitespace-nowrap text-[17px] font-semibold">{tr('day')}</h2>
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
        <div className="grid grid-cols-7 gap-1" role="listbox" aria-labelledby={`${id}-day`}>
          {cells.map((cell) => {
            const open = byDay.get(cell.iso);
            if (!cell.inMonth || open === undefined) {
              return (
                <span key={cell.iso} className={`flex h-11 items-center justify-center text-[15px] tabular-nums sm:h-12 ${cell.inMonth ? 'text-q2-faint/85' : 'text-transparent'}`} aria-hidden="true">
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
                aria-label={longDay(cell.iso, lang)}
                disabled={!open}
                onClick={() => onDay(cell.iso)}
                className={`relative mx-auto flex h-11 w-11 items-center justify-center rounded-full text-[15px] tabular-nums transition-colors active:scale-[0.97] sm:h-12 sm:w-12 ${
                  active
                    ? 'bg-q2-ink font-semibold text-q2-canvas'
                    : open
                      ? 'font-semibold text-q2-ink hover:bg-q2-band'
                      : 'cursor-not-allowed text-q2-faint/85'
                }`}
              >
                {cell.day}
                {cell.isToday && !active && <span className="absolute bottom-1.5 h-1 w-1 rounded-full bg-q2-ink/60" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby={`${id}-slot`} className="lg:border-l lg:border-q2-plate lg:pl-8">
        <h2 className="whitespace-nowrap text-[17px] font-semibold" id={`${id}-slot`}>{tr('slot')}</h2>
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
                  <a href={tel} className={`${callBtn} !h-11 gap-2 px-4 text-[14px]`}>
                    <Phone size={14} aria-hidden="true" /> {tr('callUs')}
                  </a>
                )}
                <button
                  type="button"
                  onClick={onRetry}
                  className="h-11 rounded-full px-4 text-[14px] font-medium text-q2-body transition-colors hover:bg-q2-band hover:text-q2-ink active:scale-[0.97]"
                >
                  {tr('retry')}
                </button>
              </div>
            </div>
          )}
          {slots.kind === 'ok' && slots.free.length === 0 && <p className="text-[14px] text-q2-body">{tr('noSlot')}</p>}
          {slots.kind === 'ok' && slots.free.length > 0 && (
            <div className="space-y-5 lg:max-h-[420px] lg:overflow-y-auto lg:pr-1" role="listbox" aria-labelledby={`${id}-slot`}>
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
                        onClick={() => onSlot(s)}
                        className="h-11 rounded-xl border border-q2-plate text-[15px] font-medium tabular-nums text-q2-ink transition-colors hover:border-q2-ink active:scale-[0.97]"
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
}
