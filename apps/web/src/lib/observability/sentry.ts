// Browser Sentry init for the consumer Web app.
// Replays are captured only when an error happens to limit cost and PII exposure.

import * as Sentry from "@sentry/react";

export function initSentry(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: import.meta.env.VITE_ENVIRONMENT ?? import.meta.env.MODE,
    release: import.meta.env.VITE_RELEASE_SHA,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration({ maskAllText: true, blockAllMedia: true }),
    ],
    tracesSampleRate: import.meta.env.VITE_ENVIRONMENT === "production" ? 0.1 : 1.0,
    replaysOnErrorSampleRate: 1.0,
    replaysSessionSampleRate: 0,
  });
}

export const SentryErrorBoundary = Sentry.ErrorBoundary;
