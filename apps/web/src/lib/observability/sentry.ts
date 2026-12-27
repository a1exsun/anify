// Sentry itself, a file of its own that reports.ts loads after the first page. It collects errors only and no data about the player.
// It shares no module with the page: the build would keep that one in the main file, and Sentry could not load when that file fails.
import {
  breadcrumbsIntegration, BrowserClient, dedupeIntegration, defaultStackParser, getCurrentScope, linkedErrorsIntegration, makeFetchTransport,
} from '@sentry/browser';

import { cleanBreadcrumb, cleanEvent } from './clean';

export { captureException, captureMessage } from '@sentry/browser';

// Not Sentry.init, which also counts visits and brings the code for it.
const client = new BrowserClient({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  environment: import.meta.env.VITE_ENVIRONMENT ?? import.meta.env.MODE,
  release: import.meta.env.VITE_RELEASE_SHA,
  transport: makeFetchTransport,
  stackParser: defaultStackParser,
  integrations: [breadcrumbsIntegration({ console: false, dom: false }), dedupeIntegration(), linkedErrorsIntegration()],
  sendClientReports: false,
  enableMetrics: false,
  beforeBreadcrumb: (crumb) => cleanBreadcrumb(crumb, window.location.origin),
  beforeSend: (event) => cleanEvent(event, window.location, navigator.userAgent),
});
getCurrentScope().setClient(client);
client.init();
