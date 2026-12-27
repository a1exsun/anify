// Error reports of the page. main.tsx imports this file first, so that it also hears what the files after it throw.
type Sentry = typeof import('./sentry');

let sentry: Promise<Sentry> | undefined;

function send(report: (sentry: Sentry) => unknown): void {
  // A build without an address drops the import, and with it the file of Sentry.
  if (import.meta.env.VITE_SENTRY_DSN) {
    sentry ??= import('./sentry');
    sentry.then(report, () => {
      sentry = undefined;
      window.setTimeout(send, 30_000, report);
    });
  }
}

export function reportError(error: unknown, handled = true): void {
  send(({ captureException }) => captureException(error, { mechanism: { type: 'generic', handled } }));
}

if (import.meta.env.VITE_SENTRY_DSN) {
  window.addEventListener('error', ({ error }) => { if (error != null) reportError(error, false); });
  window.addEventListener('unhandledrejection', ({ reason }) => { if (reason != null) reportError(reason, false); });
  // Later than the first page, which it would delay. An error loads it at once.
  window.addEventListener('load', () => window.setTimeout(send, 3000, () => {}));
}
