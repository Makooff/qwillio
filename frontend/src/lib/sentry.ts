import * as Sentry from '@sentry/react';
import { hasConsent, onConsentChange } from './consent';

/*
 * Error reporting runs for everyone: knowing that a page breaks is a
 * legitimate interest and does not follow the visitor around.
 *
 * Session replay is different. Even masked (no text, no input, no media), it
 * records how a visitor moved through the page, so it starts only after the
 * visitor accepts the `replay` category in the cookie banner, and stops when
 * they withdraw it.
 */

let replay: ReturnType<typeof Sentry.replayIntegration> | null = null;
let replayRunning = false;
let sentryReady = false;

function startReplay(): void {
  if (!sentryReady || replayRunning) return;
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

export { Sentry };
