import { buildCsv, csvDate, csvDateTime, type CsvColumn } from '../utils/csv-export';

/**
 * Les trois exports CSV du portail (Appels, Leads, Rendez-vous), en-têtes en
 * français. Pures: elles reçoivent des lignes déjà lues sous le `clientId` du
 * jeton et ne touchent pas la base, donc elles se testent sans elle.
 */

const SENTIMENT: Record<string, string> = { positive: 'Positif', neutral: 'Neutre', negative: 'Négatif' };
const CALL_STATUS: Record<string, string> = {
  completed: 'Terminé', 'in-progress': 'En cours', missed: 'Manqué', failed: 'Échoué', voicemail: 'Messagerie',
};
const LEAD_STATUS: Record<string, string> = { new: 'Nouveau', contacted: 'Contacté', converted: 'Converti', lost: 'Perdu' };
const BOOKING_STATUS: Record<string, string> = { confirmed: 'Confirmé', cancelled: 'Annulé', completed: 'Honoré', pending: 'En attente', no_show: 'Absent' };

/** Une valeur connue traduite, une inconnue rendue telle quelle plutôt qu'effacée. */
function label(map: Record<string, string>, v: string | null | undefined): string {
  if (!v) return '';
  return map[v] ?? v;
}

/** « 2 min 05 », lisible sans calcul. */
export function csvDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds < 0) return '';
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m} min ${String(s).padStart(2, '0')}` : `${s} s`;
}

export interface CallCsvRow {
  createdAt: Date | string;
  callerNumber?: string | null;
  callerName?: string | null;
  nameCollected?: string | null;
  durationSeconds?: number | null;
  status?: string | null;
  sentiment?: string | null;
  outcome?: string | null;
  isLead?: boolean | null;
  leadScore?: number | null;
  bookingRequested?: boolean | null;
  summary?: string | null;
}

export function callsCsv(rows: CallCsvRow[], timeZone?: string): string {
  const columns: CsvColumn<CallCsvRow>[] = [
    { label: 'Date', value: r => csvDateTime(r.createdAt, timeZone) },
    { label: 'Numéro', value: r => r.callerNumber },
    { label: 'Nom', value: r => r.nameCollected || r.callerName },
    { label: 'Durée', value: r => csvDuration(r.durationSeconds) },
    { label: 'Statut', value: r => label(CALL_STATUS, r.status) },
    { label: 'Sentiment', value: r => label(SENTIMENT, r.sentiment) },
    { label: 'Résultat', value: r => r.outcome },
    { label: 'Lead', value: r => !!r.isLead },
    { label: 'Score lead', value: r => r.leadScore },
    { label: 'Rendez-vous demandé', value: r => !!r.bookingRequested },
    { label: 'Résumé', value: r => r.summary },
  ];
  return buildCsv(columns, rows);
}

export interface LeadCsvRow {
  name?: string | null;
  phone?: string | null;
  phoneCollected?: string | null;
  email?: string | null;
  status?: string | null;
  leadScore?: number | null;
  callCount?: number | null;
  firstInteractionAt?: Date | string | null;
  lastInteractionAt?: Date | string | null;
  bookingRequested?: boolean | null;
  summary?: string | null;
  notes?: string | null;
}

export function leadsCsv(rows: LeadCsvRow[], timeZone?: string): string {
  const columns: CsvColumn<LeadCsvRow>[] = [
    { label: 'Nom', value: r => r.name },
    { label: 'Numéro', value: r => r.phone || r.phoneCollected },
    { label: 'Email', value: r => r.email },
    { label: 'Statut', value: r => label(LEAD_STATUS, r.status) },
    { label: 'Score', value: r => r.leadScore },
    { label: "Nombre d'appels", value: r => r.callCount },
    { label: 'Premier contact', value: r => csvDateTime(r.firstInteractionAt, timeZone) },
    { label: 'Dernier contact', value: r => csvDateTime(r.lastInteractionAt, timeZone) },
    { label: 'Rendez-vous demandé', value: r => !!r.bookingRequested },
    { label: 'Résumé', value: r => r.summary },
    { label: 'Notes', value: r => r.notes },
  ];
  return buildCsv(columns, rows);
}

export interface BookingCsvRow {
  bookingDate: Date | string;
  bookingTime?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  serviceType?: string | null;
  status?: string | null;
  notes?: string | null;
  createdAt?: Date | string | null;
}

export function bookingsCsv(rows: BookingCsvRow[], timeZone?: string): string {
  const columns: CsvColumn<BookingCsvRow>[] = [
    /* `bookingDate` est stocké à midi UTC pour désigner un JOUR: lu dans le
       fuseau du commerce, il reste ce jour-là. */
    { label: 'Date', value: r => csvDate(r.bookingDate, timeZone) },
    { label: 'Heure', value: r => r.bookingTime },
    { label: 'Client', value: r => r.customerName },
    { label: 'Numéro', value: r => r.customerPhone },
    { label: 'Email', value: r => r.customerEmail },
    { label: 'Prestation', value: r => r.serviceType },
    { label: 'Statut', value: r => label(BOOKING_STATUS, r.status) },
    { label: 'Notes', value: r => r.notes },
    { label: 'Pris le', value: r => csvDateTime(r.createdAt, timeZone) },
  ];
  return buildCsv(columns, rows);
}
