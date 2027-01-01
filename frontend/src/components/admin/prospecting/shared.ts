import { format, formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import api from '../../../services/api';
import { pro } from '../../../styles/pro-theme';
import type { WeekHours } from '../../../utils/week-hours';

/** Ce que l'écran Prospection et ses feuilles partagent. */

export type MeetingMode = 'phone' | 'visit' | 'video';
export const MODES: Array<{ key: MeetingMode; label: string }> = [
  { key: 'phone', label: 'Par téléphone' }, { key: 'visit', label: 'Sur place' }, { key: 'video', label: 'En visio' },
];
export const MODE_LABEL = Object.fromEntries(MODES.map(m => [m.key, m.label])) as Record<MeetingMode, string>;

export type CallTest = 'missed' | 'voicemail' | 'answered' | 'called_back';
export const CALL_TESTS: Array<{ key: CallTest; label: string }> = [
  { key: 'missed', label: 'Pas répondu' }, { key: 'voicemail', label: 'Répondeur' }, { key: 'answered', label: 'A répondu' }, { key: 'called_back', label: 'A rappelé' },
];
export const CALL_TEST_LABEL = Object.fromEntries(CALL_TESTS.map(t => [t.key, t.label])) as Record<string, string>;

export const NICHE_LABEL: Record<string, string> = {
  home_services: 'Services à domicile', auto: 'Garage auto', dental: 'Dentaire', medical: 'Médical', salon: 'Coiffure et beauté',
  real_estate: 'Immobilier', financial: 'Comptable', law: 'Avocat, notaire', veterinary: 'Vétérinaire', restaurant: 'Restaurant', inconnu: 'Non classé',
};

export interface Appointment {
  id: string; prospectId: string | null; token: string; startsAt: string; durationMinutes: number; mode: MeetingMode;
  status: 'booked' | 'done' | 'no_show' | 'cancelled'; source: 'page' | 'site' | 'call' | 'manual';
  name: string; businessName: string | null; phone: string | null; email: string | null; address: string | null; note: string | null; notify: boolean;
}

export interface ProspectCard {
  id: string; businessName: string; niche: string | null; businessType: string | null; city: string | null; phone: string | null;
  email: string | null; website: string | null; googleRating: number | string | null; googleReviewsCount: number | null; status: string;
  heat: number; heatReasons: string[]; callTestResult: CallTest | null; callTestAt: string | null; lastVisitAt: string | null;
  pageVisits: number; lastContactDate: string | null; callAttempts: number; callListAt: string | null;
}

export interface ProspectingConfig {
  bookingOpen: boolean; weekHours: WeekHours; slotMinutes: number; bufferMinutes: number; minNoticeHours: number; horizonDays: number;
  modes: MeetingMode[]; blockedDays: string[]; hostName: string | null; hostPhone: string | null; visitAlerts: boolean;
}

export const fieldCls = 'w-full h-11 sm:h-10 px-3 rounded-xl text-[13.5px] outline-none transition-colors';
export const fieldStyle = { background: 'rgba(255,255,255,0.04)', border: `1px solid ${pro.border}`, color: pro.text, colorScheme: 'dark' } as const;
export const labelCls = 'block text-[12px] mb-1.5';
/** 40 px au doigt, 36 px à la souris : ces écrans servent surtout au téléphone, entre deux visites. */
export const iconBtn = 'h-10 w-10 sm:h-9 sm:w-9 flex-shrink-0 grid place-items-center rounded-full transition-colors hover:bg-portal-field';
export const iconBtnStyle = { background: pro.panel, border: `1px solid ${pro.border}`, color: pro.text } as const;

export function telHref(phone?: string | null): string | null {
  const clean = (phone ?? '').replace(/[^\d+]/g, '');
  return clean.length >= 6 ? `tel:${clean}` : null;
}

export const dateTime = (iso: string) => format(new Date(iso), "EEEE d MMM 'à' HH'h'mm", { locale: fr });
export const ago = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true, locale: fr });
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('fr-FR')} ${n > 1 ? many : one}`;

/** Ce que le serveur refuse, dit comme une chose à faire. */
const ERRORS: Record<string, string> = {
  slot_taken: 'Vous avez déjà un rendez-vous à cette heure-là.', past: 'Cette heure est passée.', bad_day: 'Choisissez un jour.', bad_slot: 'Choisissez une heure.',
  bad_name: 'Indiquez un nom.', bad_phone: 'Ce numéro n’est pas lisible.', bad_email: 'Cette adresse mail n’est pas valide.', address_required: 'Indiquez l’adresse où aller.',
  bad_hours: 'Une journée finit avant d’avoir commencé. Vérifiez les heures.', no_open_day: 'Ouvrez au moins un jour.',
};
export const explain = (e: unknown, fallback: string) => ERRORS[String((e as { response?: { data?: { error?: string } } })?.response?.data?.error)] ?? fallback;

/**
 * Copie le lien de la page d'un prospect. Safari refuse d'écrire dans le
 * presse-papiers après une attente : on lui donne la PROMESSE pendant le geste.
 */
export async function copyPageLink(prospectId: string): Promise<{ copied: boolean; url: string }> {
  const url = api.post<{ url: string }>(`/prospection/prospects/${prospectId}/link`).then(r => r.data.url);
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': url.then(u => new Blob([u], { type: 'text/plain' })) })]);
    } else await navigator.clipboard.writeText(await url);
    return { copied: true, url: await url };
  } catch {
    return { copied: false, url: await url };
  }
}
