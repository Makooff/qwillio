import type * as SentryNS from '@sentry/react';
import { hasConsent, onConsentChange } from './consent';

/*
 * Le SDK est charge APRES le premier rendu, jamais dans le paquet d'entree.
 * Importe statiquement, `@sentry/react` voyageait dans `vendor-misc`, preload
 * depuis index.html: chaque visiteur du site payait le SDK de suivi d'erreurs
 * avant le premier pixel. Il part maintenant dans son propre morceau, tire
 * quand le navigateur est inactif (ou au premier signalement, s'il arrive
 * avant). Une erreur levee dans l'intervalle n'est pas perdue: la facade
 * `Sentry` ci-dessous la met en file et la rejoue des que le SDK est la.
 */
type SentryModule = typeof SentryNS;
let sdk: Promise<SentryModule> | null = null;
function loadSdk(): Promise<SentryModule> {
  if (!sdk) sdk = import('@sentry/react');
  return sdk;
}

/*
 * Error reporting runs for everyone: knowing that a page breaks is a
 * legitimate interest and does not follow the visitor around.
 *
 * Session replay is different. Even masked (no text, no input, no media), it
 * records how a visitor moved through the page, so it starts only after the
 * visitor accepts the `replay` category in the cookie banner, and stops when
 * they withdraw it.
 */

let replay: ReturnType<SentryModule['replayIntegration']> | null = null;
let Sentry: SentryModule | null = null;
let replayRunning = false;
let sentryReady = false;

function startReplay(): void {
  if (!sentryReady || !Sentry || replayRunning) return;
  if (!replay) {
    replay = Sentry.replayIntegration({
      maskAllText: true,
      maskAllInputs: true,
      blockAllMedia: true,
    });
    Sentry.addIntegration(replay);
  } else {
    // Buffer only: a replay is sent when an error happens (replaysOnErrorSampleRate).
    replay.startBuffering();
  }
  replayRunning = true;
}

function stopReplay(): void {
  if (!replay || !replayRunning) return;
  void replay.stop();
  replayRunning = false;
}

export function initSentry() {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  const env = (import.meta.env.MODE || 'development') as string;
  const release = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? '2.0.0';

  if (!dsn) {
    if (env !== 'development') {
      console.warn('[sentry] VITE_SENTRY_DSN not set: frontend errors will not be reported.');
    }
    return;
  }

  let started = false;
  let resolveReady: (mod: SentryModule) => void = () => undefined;
  ready = new Promise<SentryModule>((resolve) => { resolveReady = resolve; });
  boot = () => {
    if (started) return;
    started = true;
    loadSdk().then((mod) => {
      Sentry = mod;
      configure(mod, dsn, env, release);
      resolveReady(mod);
    }).catch(() => { /* reseau coupe: on ne signale rien, la page marche */ });
  };
  const w = typeof window !== 'undefined' ? (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }) : undefined;
  if (w?.requestIdleCallback) w.requestIdleCallback(boot, { timeout: 4000 });
  else setTimeout(boot, 2000);
}

/* Promesse du SDK INITIALISE; `null` sans DSN, et l'evenement est alors
   ignore comme avant (le SDK n'etait jamais initialise). */
let ready: Promise<SentryModule> | null = null;
let boot: () => void = () => undefined;
function whenReady(): Promise<SentryModule> | null {
  if (!ready) return null;
  boot(); // une erreur avant l'inactivite avance le chargement
  return ready;
}

function configure(Sentry: SentryModule, dsn: string, env: string, release: string) {
  Sentry.init({
    dsn,
    environment: env,
    release,
    integrations: [Sentry.browserTracingIntegration()],
    tracesSampleRate: env === 'production' ? 0.10 : 1.0,
    replaysSessionSampleRate: 0.0,
    replaysOnErrorSampleRate: 0.30,
    sendDefaultPii: false,
    beforeSend(event) {
      const msg = event.message || event.exception?.values?.[0]?.value || '';
      if (typeof msg === 'string' && /ResizeObserver loop/i.test(msg)) return null;
      return event;
    },
  });
  sentryReady = true;

  if (hasConsent('replay')) startReplay();
  onConsentChange((state) => (state.replay ? startReplay() : stopReplay()));
}

type Scope = SentryNS.Scope;

/* Facade synchrone pour les appelants (ErrorBoundary): l'appel attend le SDK
   initialise puis est rejoue. */
const facade = {
  withScope(cb: (scope: Scope) => void): void {
    void whenReady()?.then((mod) => mod.withScope(cb));
  },
  captureException(error: unknown): void {
    void whenReady()?.then((mod) => mod.captureException(error));
  },
};

export { facade as Sentry };
