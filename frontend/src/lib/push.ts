import api from '../services/api';

/* S'abonner aux notifications, sur CET appareil. */

export type PushState = 'on' | 'off' | 'blocked' | 'install' | 'unsupported';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Sur iPhone et iPad, Apple n'ouvre les notifications qu'au site posé sur l'écran d'accueil. */
export function needsHomeScreen(): boolean {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = !!window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  return apple && !installed;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
};

async function current(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

const register = (sub: PushSubscription, lang: string) => api.post('/my-dashboard/push/subscribe', { ...sub.toJSON(), lang });

/**
 * L'état de cet appareil. Un abonnement encore valide est renvoyé au serveur à
 * chaque visite : c'est ce qui répare une ligne perdue, et ce qui suit un
 * changement de langue. Signé par une ancienne clé, il est refait.
 */
export async function pushState(lang: string): Promise<PushState> {
  if (needsHomeScreen()) return 'install';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const sub = await current();
  if (!sub || Notification.permission !== 'granted') return 'off';
  const { data } = await api.get<{ publicKey: string }>('/my-dashboard/push/key');
  if (!sameKey(sub.options.applicationServerKey, keyBytes(data.publicKey))) {
    await sub.unsubscribe();
    return enablePush(lang);
  }
  await register(sub, lang);
  return 'on';
}

export async function enablePush(lang: string): Promise<PushState> {
  /* La demande d'autorisation d'abord : Safari la refuse si elle n'arrive pas
     dans la foulée du clic. */
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready;
  const { data } = await api.get<{ publicKey: string }>('/my-dashboard/push/key');
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.publicKey) });
  await register(sub, lang);
  return 'on';
}

export async function disablePush(): Promise<PushState> {
  const sub = await current();
  if (sub) {
    /* L'appareil d'abord : même si le serveur ne répond pas, il ne sonne plus. */
    await sub.unsubscribe();
    await api.post('/my-dashboard/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined);
  }
  return 'off';
}

/** À la déconnexion : un appareil rendu ne doit plus afficher les appelants. */
export async function forgetPushOnLogout(): Promise<void> {
  try {
    if (supported()) await (await current())?.unsubscribe();
  } catch { /* sans abonnement, rien à oublier */ }
}
