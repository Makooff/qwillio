import { dayWindow, parseWeekHours, minutesOf } from '../../utils/opening-hours';
import { parseClosureRules } from '../../utils/closures';
import { prisma } from '../../config/database';
import { ymdOf, businessTimezone, zonedInstant } from '../../utils/zoned-time';
import { logger } from '../../config/logger';
import { googleCalendarService } from '../google-calendar.service';
import { outlookCalendarService } from '../outlook-calendar.service';
import { resolveCalendar } from '../calendar-provider.service';
import { normalizeUtterance } from './intent-router';
import type { VoiceLanguage } from './speech-plans';

/**
 * Speculative availability lookup (chantier 9).
 *
 * The most common turn in a booking call is the caller naming a day. What
 * follows is always the same: the model asks for `checkAvailability`, the
 * server calls Google, and the caller waits through a filler line for
 * 400-900 ms.
 *
 * Almost all of that is knowable early. The day appears in the transcript
 * before the model has finished reading it, so the calendar read can start
 * immediately and be sitting in cache by the time the tool call arrives.
 *
 * Three rules keep this honest:
 *  - **Never writes.** A speculation only ever reads free/busy. A wrong guess
 *    must cost one wasted API call, never a booking.
 *  - **Bounded.** A hard cap per call, so a caller listing every day of the
 *    week cannot turn one conversation into thirty Google requests.
 *  - **Best-effort.** A failed speculation is silent; the real tool call runs
 *    the normal path and the caller notices nothing.
 */

interface CachedSlots {
  slots: string[];
  expiresAt: number;
}

/**
 * Short by design. Availability is exactly the kind of data that goes stale
 * while you hold it — long enough to cover the gap between speculation and
 * tool call, not long enough to promise a slot someone else just took.
 */
const CACHE_TTL_MS = 30_000;

/**
 * La clé comparable d'un créneau : « 19:30 », « 9:30 » et « 09:30 » sont le
 * même instant, et DOIVENT se comparer égaux.
 *
 * La forme n'est pas garantie identique des deux côtés de la comparaison :
 *
 *   - les créneaux de Google sortent de `googleCalendarService.getAvailability`
 *     et sont rendus en `HH:MM` par le fuseau de l'entreprise ;
 *   - `bookingTime` en base est écrit depuis `args.time`, c'est-à-dire la
 *     chaîne que le MODÈLE a produite (`parseTime` la valide en `\d{1,2}:\d{2}`
 *     mais accepte une heure sans zéro devant).
 *
 * Comparer ces deux formes en texte brut ferait échouer silencieusement le
 * rapprochement sur « 9:30 » contre « 09:30 » — c'est-à-dire exactement sur les
 * créneaux du matin, et seulement eux. Une comparaison textuelle naïve aurait
 * donc l'air de marcher : elle filtrerait les rendez-vous de l'après-midi et
 * laisserait passer ceux du matin. On normalise en minutes.
 *
 * Rend une chaîne vide pour tout ce qui n'est pas une heure lisible, et
 * l'appelant écarte ces valeurs : un `bookingTime` illisible ne doit pas
 * pouvoir entrer dans l'ensemble des créneaux pris, sinon il n'en retirerait
 * aucun et donnerait le sentiment d'avoir filtré.
 */
export function normalizeSlotKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '';
  const heures = Number(m[1]);
  const minutes = Number(m[2]);
  if (heures > 23 || minutes > 59) return '';
  return `${String(heures).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

const MAX_SPECULATIONS_PER_CALL = 4;

/** Weekday names to a JS day index, per language. */
const WEEKDAYS: Record<VoiceLanguage, Record<string, number>> = {
  fr: { dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6 },
  en: { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 },
  nl: { zondag: 0, maandag: 1, dinsdag: 2, woensdag: 3, donderdag: 4, vrijdag: 5, zaterdag: 6 },
};

const TODAY_WORDS: Record<VoiceLanguage, string[]> = {
  fr: ["aujourd hui", 'ce soir', 'ce midi'],
  en: ['today', 'this evening', 'tonight'],
  nl: ['vandaag', 'vanavond', 'vanmiddag'],
};
const TOMORROW_WORDS: Record<VoiceLanguage, string[]> = {
  fr: ['demain'],
  en: ['tomorrow'],
  nl: ['morgen'],
};

function atNoon(date: Date): Date {
  const d = new Date(date);
  d.setHours(12, 0, 0, 0);
  return d;
}

/**
 * Find the date a caller just referred to, if any.
 *
 * Deliberately conservative: it recognises the handful of forms that carry an
 * unambiguous day and returns null for everything else. A missed detection
 * costs the speculation; a wrong one costs a pointless API call, so there is no
 * reason to guess at "the week after next".
 */
export function detectDate(utterance: string, lang: VoiceLanguage, now = new Date()): Date | null {
  const text = normalizeUtterance(utterance);
  if (!text) return null;

  if (TODAY_WORDS[lang].some(w => text.includes(w))) return atNoon(now);
  if (TOMORROW_WORDS[lang].some(w => text.includes(w))) {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    return atNoon(d);
  }

  // "lundi", "lundi prochain", "next monday" — always the NEXT occurrence,
  // because a caller naming a weekday never means one in the past.
  for (const [name, index] of Object.entries(WEEKDAYS[lang])) {
    if (!new RegExp(`\\b${name}\\b`).test(text)) continue;
    const d = new Date(now);
    const delta = (index - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + delta);
    return atNoon(d);
  }

  // "le 14", "on the 14th" — a bare day number within the coming month.
  const dayMatch = text.match(/\b(?:le|on the|the)\s+(\d{1,2})\b/);
  if (dayMatch) {
    const day = Number(dayMatch[1]);
    if (day >= 1 && day <= 31) {
      const d = new Date(now);
      d.setDate(day);
      // A day already past this month means the caller means next month.
      if (d < now) d.setMonth(d.getMonth() + 1);
      return atNoon(d);
    }
  }

  return null;
}

class AvailabilitySpeculator {
  private cache = new Map<string, CachedSlots>();
  private counts = new Map<string, number>();
  /**
   * Lectures EN VOL, par clé de jour.
   *
   * Le cache ne se remplit qu'au RETOUR de Google, 400 à 900 ms plus tard.
   * Pendant cette fenêtre, deux demandes pour le même jour ne se voient pas
   * l'une l'autre: elles partent toutes les deux. C'était supportable tant que
   * la spéculation ne partait qu'à la transcription finale, une fois par tour;
   * ça ne l'est plus depuis qu'elle part aussi sur les partielles, qui
   * arrivent plusieurs fois par seconde et répètent le même mot. Sans ce
   * registre, « mardi » dit une fois épuiserait le budget de l'appel et
   * enverrait quatre requêtes identiques en moins d'une seconde.
   *
   * Il sert deux fois: le VRAI appel d'outil rejoint lui aussi la lecture en
   * cours au lieu d'en lancer une seconde. C'est exactement le cas que ce
   * module existe pour optimiser, et il le manquait.
   */
  private pending = new Map<string, Promise<string[]>>();

  private key(clientId: string, date: Date): string {
    return `${clientId}:${date.toISOString().slice(0, 10)}`;
  }

  /**
   * Read free slots for a day, from cache when warm.
   *
   * This is the single read path: the tool runtime calls it too, so a
   * speculation that landed is transparently reused and one that did not simply
   * costs the normal lookup.
   */
  async freeSlots(clientId: string, date: Date): Promise<string[]> {
    const key = this.key(clientId, date);
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.slots;

    /* Une lecture déjà partie pour ce jour: on l'attend plutôt que d'en lancer
       une seconde. Un échec partagé est le même échec que celui qu'un second
       appel aurait rencontré seul. */
    const inFlight = this.pending.get(key);
    if (inFlight) return inFlight;

    const lookup = this.lookup(clientId, date, key);
    this.pending.set(key, lookup);
    /* Le retrait est attaché ici et non dans `lookup`, pour qu'il ait lieu que
       la lecture réussisse ou non: une clé restée coincée en vol bloquerait
       toute lecture de ce jour pour le reste de la vie du process. */
    void lookup.catch(() => {}).finally(() => this.pending.delete(key));
    return lookup;
  }

  private async lookup(clientId: string, date: Date, key: string): Promise<string[]> {
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      /* `calendarProvider` et les colonnes Outlook sont lus aussi : sans eux,
         `resolveCalendar` ne peut pas savoir vers quel agenda aller, et le
         garde ci-dessous fermerait la porte à tout client Outlook. */
      select: {
        googleCalendarRefreshToken: true, googleCalendarId: true,
        outlookRefreshToken: true, outlookCalendarId: true, calendarProvider: true,
        onboardingData: true, country: true, city: true, agentLanguage: true, vapiConfig: true,
      },
    });
    /* Plus d'agenda du tout, et la lecture n'a rien à lire. Le message reste
       le même: l'appelant au-dessus l'interprète comme « pas d'agenda », ce qui
       est exactement le cas. */
    if (!client || !resolveCalendar(client)) throw new Error('calendar not connected');

    /* Un jour FERMÉ n'a aucun créneau, et ne coûte pas une lecture d'agenda. */
    const timezone = businessTimezone(client);
    const window = dayWindow(parseWeekHours((client.onboardingData as Record<string, unknown> | null)?.hours), ymdOf(date), timezone,
      parseClosureRules(client.vapiConfig));
    if (!window.open) {
      this.cache.set(key, { slots: [], expiresAt: Date.now() + CACHE_TTL_MS });
      return [];
    }

    /* L'agenda ACTIF. Lire Google en direct faisait lire un agenda vide à un
       client dont le calendrier est Outlook : l'agent proposait des créneaux
       déjà pris chez lui, et il n'y voyait jamais les rendez-vous confirmés.
       `resolveCalendar` porte le repli Google des comptes créés avant Outlook. */
    const target = resolveCalendar(client);
    const slots = target
      ? await this.readProviderAvailability(target, date, timezone, { from: window.from, to: window.to })
      : [];

    /* ── LA BASE AUSSI, ET C'ÉTAIT LE DÉFAUT ──────────────────────────────
     *
     * `freeSlots` ne lisait QUE Google. Une réservation écrite en base dont la
     * synchronisation calendrier n'était pas encore passée — ou l'avait ratée —
     * restait donc annoncée « libre » à l'appel suivant. L'agent proposait le
     * créneau, l'appelant l'acceptait, et l'écriture échouait :
     *
     *     Unique constraint failed: (client_id, booking_date, booking_time)
     *
     * L'appelant, lui, avait entendu « c'est noté ». C'est le pire scénario de
     * cette application : une promesse ferme sur un rendez-vous qui n'existe
     * pas, et personne ne découvre l'erreur avant que le client se présente.
     *
     * L'écriture Google est en `void` (fire-and-forget) et le cache d'agenda vit
     * trente secondes : la fenêtre de divergence est réelle, pas théorique.
     *
     * ── ON LIT LA CONTRAINTE, PAS UNE IDÉE DE LA CONTRAINTE ──────────────
     *
     * L'index qui produit cette erreur est PARTIEL, et il est déclaré à la main
     * dans une migration parce que Prisma ne sait pas l'exprimer :
     *
     *     CREATE UNIQUE INDEX "client_bookings_slot_site_unique"
     *       ON "client_bookings" ("client_id", COALESCE("location_id", …),
     *                             "booking_date", "booking_time")
     *       WHERE "status" = 'confirmed' AND "booking_time" IS NOT NULL;
     *
     * (Le site y entre le 13/12/2026. Ce chemin, celui de Vapi, ne connaît pas
     * le site de l'appel et lit donc tout le client: plus large que l'index,
     * il propose moins de créneaux, jamais un créneau que la base refuserait.)
     *
     * Notre requête doit donc filtrer sur EXACTEMENT ces deux conditions. Un
     * `status: { notIn: [...] }` raterait les lignes `pending`, `cancelled` et
     * tout autre statut, et retirerait des créneaux que la base accepte encore :
     * l'agent refuserait une heure parfaitement libre. À l'inverse, ne pas
     * filtrer `booking_time` ferait entrer des rendez-vous sans heure, qui ne
     * bloquent rien.
     */
    /* ── LE JOUR, PAR BORNE ET NON PAR ÉGALITÉ ─────────────────────────────
     *
     * `booking_date` est un TIMESTAMP(3), pas un type DATE : la colonne porte
     * une heure. Aujourd'hui les deux côtés écrivent la même valeur
     * (`parseDate('2026-10-05')` rend `2026-10-05T12:00:00Z`, et
     * `bookAppointment` enregistre exactement ce `date`), donc une égalité
     * marcherait. Mais elle ne marcherait QUE par coïncidence, et la première
     * ligne écrite par un autre chemin — un import, un rattrapage, un script —
     * avec un minuit ou une heure locale échapperait au filtre en silence.
     *
     * La borne couvre le jour entier quel que soit l'instant enregistré, et
     * l'index `client_bookings_booking_date_idx` la sert comme l'égalité.
     */
    const debutJour = new Date(date);
    debutJour.setUTCHours(0, 0, 0, 0);
    const finJour = new Date(debutJour);
    finJour.setUTCDate(finJour.getUTCDate() + 1);

    const occupe = await prisma.clientBooking.findMany({
      where: {
        clientId,
        bookingDate: { gte: debutJour, lt: finJour },
        // La contrainte dit `WHERE status = 'confirmed'`, pas « sauf annulé ».
        status: 'confirmed',
        bookingTime: { not: null },
      },
      select: { bookingTime: true },
    });
    const pris = new Set(
      occupe.map(b => normalizeSlotKey(b.bookingTime as string)).filter(Boolean),
    );
    const libres = pris.size ? slots.filter(s => !pris.has(normalizeSlotKey(s))) : slots;
    if (libres.length !== slots.length) {
      logger.info(
        `[Disponibilité] ${slots.length - libres.length} créneau(x) retiré(s) car réservé(s) en base (${key})`,
      );
    }

    this.cache.set(key, { slots: libres, expiresAt: Date.now() + CACHE_TTL_MS });
    return libres;
  }

  /**
   * Les créneaux libres chez le fournisseur résolu, au format commun.
   *
   * Google est lu par `getAvailability`, qui rend déjà la liste des « HH:MM »
   * ouverts du jour. Outlook n'a pas d'équivalent, alors on lit `calendarView`
   * et on applique EXACTEMENT le même découpage : une heure par créneau, entre
   * l'ouverture et la fermeture lues des horaires du portail, dans le fuseau de
   * l'ENTREPRISE.
   *
   * Le format de sortie (`"09:00"`, `"10:00"`, …) n'est pas un détail : tout ce
   * qui suit — la comparaison avec la base, le filtrage des créneaux déjà pris,
   * ce que l'agent annonce à voix haute — lit cette liste. Rendre autre chose
   * pour Outlook ferait diverger les deux agendas à l'oral, exactement là où
   * l'appelant ne peut pas vérifier.
   */
  private async readProviderAvailability(
    target: { provider: 'google' | 'outlook'; refreshToken: string; calendarId: string | null },
    date: Date,
    timezone: string,
    window: { from: string; to: string },
  ): Promise<string[]> {
    if (target.provider === 'google') {
      const accessToken = await googleCalendarService.getAccessTokenFromRefresh(target.refreshToken);
      return googleCalendarService.getAvailability(
        accessToken,
        target.calendarId || 'primary',
        date,
        timezone,
        window,
      );
    }

    const busy = await outlookCalendarService.getBusySlots(
      target.refreshToken,
      target.calendarId || 'primary',
      date,
      timezone,
    );

    const openAt = minutesOf(window.from) ?? 9 * 60;
    const closeAt = minutesOf(window.to) ?? 17 * 60;
    const ymd = ymdOf(date);
    const libres: string[] = [];
    for (let start = openAt; start + 60 <= closeAt; start += 60) {
      const hhmm = `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`;
      const slotStart = zonedInstant(ymd, hhmm, timezone);
      const slotEnd = new Date(slotStart.getTime() + 60 * 60 * 1000);
      const isBusy = busy.some(b => slotStart < b.end && slotEnd > b.start);
      if (!isBusy) libres.push(hhmm);
    }
    return libres;
  }

  /**
   * Kick off a lookup for a day mentioned in the transcript. Returns
   * immediately; the result lands in the cache.
   */
  speculate(clientId: string, vapiCallId: string | null, date: Date): void {
    const key = this.key(clientId, date);
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > Date.now()) return;
    /* En vol: ni requête, ni budget. L'ordre compte — dépenser le budget avant
       de regarder rendrait la répétition d'une partielle coûteuse alors qu'elle
       ne demande rien de neuf. */
    if (this.pending.has(key)) return;

    const budgetKey = vapiCallId ?? clientId;
    const used = this.counts.get(budgetKey) ?? 0;
    if (used >= MAX_SPECULATIONS_PER_CALL) return;

    this.counts.set(budgetKey, used + 1);
    void this.freeSlots(clientId, date)
      .then(slots => logger.debug(`[Speculation] ${slots.length} slot(s) pre-loaded for ${key}`))
      .catch(err => logger.debug(`[Speculation] failed for ${key}: ${err.message}`));
  }

  /**
   * Oublier ce qu'on sait d'un jour: son agenda vient de changer sous nos pieds.
   *
   * Le cache tient 30 s, ce qui est exactement la durée d'une fin de
   * conversation. Sans ce retrait, un appelant qui annule son rendez-vous de
   * mardi 14 h puis demande « finalement, mardi 14 h, c'est possible ? »
   * s'entend répondre que ce n'est pas libre — par une lecture d'agenda faite
   * avant sa propre annulation. Un créneau libre annoncé pris est la même
   * famille de faute qu'une fermeture inventée (6duoquinquagesies): c'est un
   * fait FAUX sur l'entreprise, dit à un client qui voulait venir.
   *
   * Le retrait porte sur le JOUR, pas sur le client: les autres jours n'ont
   * pas bougé, et les relire coûterait deux allers-retours vers Google chacun.
   */
  invalidate(clientId: string, date: Date): void {
    this.cache.delete(this.key(clientId, date));
  }

  /** Called at end of call so a long-running process does not leak budgets. */
  release(vapiCallId: string | null): void {
    if (vapiCallId) this.counts.delete(vapiCallId);
  }

  /** Test seam. */
  reset(): void {
    this.cache.clear();
    this.counts.clear();
    this.pending.clear();
  }
}

export const availabilitySpeculator = new AvailabilitySpeculator();
