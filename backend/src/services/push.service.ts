import { createECDH, hkdfSync } from 'node:crypto';
import webpush from 'web-push';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { logger } from '../config/logger';
import type { NotifyEvent } from './notification-prefs';

/**
 * Les notifications sur le téléphone du gérant (Web Push, sans application à
 * publier dans un store). Elles suivent la cloche du portail : même événement,
 * mêmes personnes. S'abonner se fait appareil par appareil, dans Notifications.
 */

export type PushLang = 'fr' | 'nl' | 'en';

/**
 * L'adresse d'abonnement vient du navigateur, donc de l'extérieur, et le serveur
 * lui écrit. Sans cette liste, un compte pourrait nous faire appeler n'importe
 * quelle machine, y compris interne.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^(?:[a-z0-9-]+\.)*push\.apple\.com$/,
  /^(?:[a-z0-9-]+\.)*notify\.windows\.com$/,
];

export function isPushEndpoint(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 2000) return false;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.port && !url.username && PUSH_HOSTS.some(h => h.test(url.hostname));
  } catch {
    return false;
  }
}

/**
 * La paire de clés qui signe nos envois. Sans variable posée, elle se déduit de
 * JWT_SECRET : stable d'un déploiement à l'autre, rien à régler. Changer ce
 * secret change la clé, et le portail réabonne l'appareil à la visite suivante.
 */
export function deriveVapidKeys(secret: string): { publicKey: string; privateKey: string } {
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(Buffer.from(hkdfSync('sha256', secret, 'qwillio', 'web-push-vapid-v1', 32)));
  return {
    publicKey: ecdh.getPublicKey().toString('base64url'),
    privateKey: ecdh.getPrivateKey().toString('base64url').padStart(43, 'A'),
  };
}

let keys: { publicKey: string; privateKey: string } | null = null;
function vapid() {
  keys ??= env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
    ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY }
    : deriveVapidKeys(env.JWT_SECRET);
  return keys;
}

const tr = (l: PushLang, fr: string, nl: string, en: string) => (l === 'nl' ? nl : l === 'en' ? en : fr);
const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, 160) : '');

/** Un titre et une ligne, dans la langue de l'appareil. Null : rien à dire. */
export function pushMessage(event: NotifyEvent, data: Record<string, unknown>, l: PushLang): { title: string; body: string } | null {
  /* La cloche range les conversations écrites sous « lead » : le premier message
     d'un fil se dit tel qu'il est, et un STOP n'est pas une bonne nouvelle. */
  if (event === 'lead' && data.channel) {
    if (data.kind !== 'thread') return null;
    return {
      title: `${tr(l, 'Nouveau message', 'Nieuw bericht', 'New message')} (${data.channel === 'whatsapp' ? 'WhatsApp' : 'SMS'})`,
      body: [text(data.phone), text(data.excerpt)].filter(Boolean).join(' : '),
    };
  }
  const who = text(data.caller) || text(data.customerName) || text(data.name) || text(data.phone) || tr(l, 'Appelant inconnu', 'Onbekende beller', 'Unknown caller');
  switch (event) {
    case 'lead': return { title: tr(l, 'Nouveau contact à rappeler', 'Nieuw contact om terug te bellen', 'New contact to call back'), body: who };
    case 'booking': return { title: tr(l, 'Rendez-vous pris', 'Afspraak gemaakt', 'Appointment booked'), body: who };
    case 'cancellation': return {
      title: tr(l, 'Rendez-vous annulé', 'Afspraak geannuleerd', 'Appointment cancelled'),
      body: [who, text(data.date), text(data.time)].filter(Boolean).join(', '),
    };
    case 'callbackPromise': return {
      title: tr(l, 'Un appelant attend votre rappel', 'Een beller wacht op uw oproep', 'A caller is waiting for your call'),
      body: [who, text(data.reason)].filter(Boolean).join(' : '),
    };
    case 'quota80':
    case 'quota100': return {
      title: event === 'quota100'
        ? tr(l, 'Forfait épuisé', 'Formule opgebruikt', 'Plan used up')
        : tr(l, 'Forfait utilisé à 80 %', 'Formule voor 80 % gebruikt', 'Plan 80% used'),
      body: `${text(data.used)} / ${text(data.quota)} min`,
    };
    case 'weeklySummary':
    case 'monthlyReport': return {
      title: event === 'weeklySummary' ? tr(l, 'Votre semaine', 'Uw week', 'Your week') : tr(l, 'Votre mois', 'Uw maand', 'Your month'),
      body: tr(l,
        `${text(data.calls) || 0} appels, ${text(data.bookings) || 0} rendez-vous`,
        `${text(data.calls) || 0} oproepen, ${text(data.bookings) || 0} afspraken`,
        `${text(data.calls) || 0} calls, ${text(data.bookings) || 0} appointments`),
    };
    default: return null;
  }
}

const URGENT: ReadonlySet<NotifyEvent> = new Set(['lead', 'booking', 'cancellation', 'callbackPromise']);

type Row = { id: string; endpoint: string; p256dh: string; auth: string; lang: string };

class PushService {
  publicKey(): string {
    return vapid().publicKey;
  }

  async subscribe(clientId: string, userId: string, body: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown }; lang?: unknown }): Promise<void> {
    const { endpoint } = body;
    const p256dh = body.keys?.p256dh;
    const auth = body.keys?.auth;
    const b64 = /^[A-Za-z0-9_-]+={0,2}$/;
    if (!isPushEndpoint(endpoint) || typeof p256dh !== 'string' || typeof auth !== 'string'
      || p256dh.length > 200 || auth.length > 100 || !b64.test(p256dh) || !b64.test(auth)) {
      throw Object.assign(new Error('invalid_subscription'), { status: 400 });
    }
    const lang = body.lang === 'nl' || body.lang === 'en' ? body.lang : 'fr';
    /* Un appareil n'a qu'un titulaire : se connecter à un autre compte sur le
       même téléphone fait suivre l'abonnement, sinon l'ancien compte
       continuerait à y afficher ses appelants. */
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { clientId, userId, endpoint, p256dh, auth, lang },
      update: { clientId, userId, p256dh, auth, lang },
    });
  }

  async unsubscribe(clientId: string, userId: string, endpoint: string): Promise<void> {
    await prisma.pushSubscription.deleteMany({ where: { clientId, userId, endpoint } });
  }

  /** Ne lève jamais : une notification perdue ne doit rien casser d'autre. */
  async send(clientId: string, userIds: string[], event: NotifyEvent, data: Record<string, unknown>, link: string | null): Promise<number> {
    return this.push(clientId, userIds, l => pushMessage(event, data, l), link, URGENT.has(event));
  }

  async sendTest(clientId: string, userId: string): Promise<number> {
    return this.push(clientId, [userId], l => ({
      title: 'Qwillio',
      body: tr(l, 'Les notifications arrivent bien sur cet appareil.', 'De meldingen komen goed aan op dit toestel.', 'Notifications reach this device.'),
    }), '/dashboard/notifications', true);
  }

  private async push(
    clientId: string, userIds: string[], say: (l: PushLang) => { title: string; body: string } | null, link: string | null, urgent: boolean,
  ): Promise<number> {
    try {
      const rows: Row[] = await prisma.pushSubscription.findMany({
        where: { clientId, userId: { in: userIds } },
        select: { id: true, endpoint: true, p256dh: true, auth: true, lang: true },
      });
      const sent = await Promise.all(rows.map(row => this.one(clientId, row, say(row.lang as PushLang), link, urgent)));
      return sent.filter(Boolean).length;
    } catch (err) {
      logger.warn(`[Push] envoi impossible: ${(err as Error).message}`);
      return 0;
    }
  }

  private async one(clientId: string, row: Row, message: { title: string; body: string } | null, link: string | null, urgent: boolean): Promise<boolean> {
    if (!message) return false;
    try {
      await webpush.sendNotification(
        { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        JSON.stringify({ ...message, url: link ?? '/dashboard' }),
        {
          vapidDetails: { subject: 'https://qwillio.com', ...vapid() },
          TTL: 24 * 3600,
          urgency: urgent ? 'high' : 'normal',
          timeout: 10_000,
        },
      );
      return true;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      /* 404 et 410 : l'appareil s'est désabonné. 403 : la clé a changé, le
         portail refera l'abonnement. Dans les trois cas la ligne ne sert plus. */
      if (status === 404 || status === 410 || status === 403) {
        await prisma.pushSubscription.deleteMany({ where: { clientId, id: row.id } }).catch(() => undefined);
      } else {
        logger.warn(`[Push] refus ${status ?? 'réseau'}: ${(err as Error).message}`);
      }
      return false;
    }
  }
}

export const pushService = new PushService();
