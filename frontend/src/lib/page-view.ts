import { apiBaseUrl } from '../services/api';
import { PREFIXED_LOCALES } from './locale';

/**
 * Le compteur de vues du site : une page et une provenance, rien d'autre.
 * Aucun identifiant, aucun cookie, rien d'écrit sur l'appareil du visiteur. Le
 * serveur additionne des lignes « jour, page, provenance », sans garder qui.
 */

const PRIVATE = new Set(['admin', 'dashboard', 'closer', 'login', 'register', 'forgot-password', 'reset-password', 'auth', 'onboarding', 'invitation', 'reserver', 'chat', 'unsubscribe']);

export function countsAsView(pathname: string): boolean {
  const parts = pathname.split('/').filter(Boolean);
  const root = (PREFIXED_LOCALES as readonly string[]).includes(parts[0]) ? parts[1] : parts[0];
  return !PRIVATE.has(root ?? '');
}

/** La campagne écrite dans le lien (`utm_source`), ou le canal d'une page personnelle (`s`). */
export function tagOf(pathname: string, search: string): string | null {
  const q = new URLSearchParams(search);
  return q.get('utm_source') || (/^\/p\//.test(pathname) ? q.get('s') : null);
}

const arrival = typeof window === 'undefined' ? null : { ref: document.referrer, tag: tagOf(window.location.pathname, window.location.search) };

export function reportView(pathname: string): void {
  if (!import.meta.env.PROD || !countsAsView(pathname)) return;
  try {
    // Le fondateur connecté ne gonfle pas ses propres chiffres ; `apercu` non plus.
    if (localStorage.getItem('token') || new URLSearchParams(window.location.search).has('apercu')) return;
    void fetch(`${apiBaseUrl}/public/view`, {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: pathname, ref: arrival?.ref ?? '', tag: arrival?.tag ?? null }),
    }).catch(() => undefined);
  } catch { /* un compteur ne gêne jamais une page */ }
}
