// What may leave the phone. Everything is copied from a list of what is allowed, so a field nobody thought of stays here.
import type { Breadcrumb, ErrorEvent } from '@sentry/browser';

/** The path segments of our own pages and APIs. Every other one may be an ID or a name that somebody made up. */
const SEGMENTS = new Set([
  'login', 'register', 'authorize', 'create', 'intro', 'landing', 'me', 'cg', 'memories', 'adventure', 'battle', 'explore',
  'settings', 'subscription-plans', 'token-usage', 'save', 'threads', 'assets', 'sw.js', 'registerSW.js',
  'api', 'codex', 'v1', 'r2', 'ready', 'session', 'player', 'action', 'enter', 'leave', 'companions', 'media-bookmarks', 'prologue', 'rooms',
  'worlds', 'metadata', 'runs', 'events', 'cancel', 'model', 'messages', 'user-data', 'adventure-media',
  'studio', 'drafts', 'submit',
]);

/** Texts that browsers and React write themselves and that quote only code. Any other text may hold words of the player or of the story. */
const PUBLIC_TEXTS = [
  /^Cannot (?:read|set) properties of (?:undefined|null)/u,
  /^[\w$.]+ is not (?:a function|defined|a constructor|iterable)/u,
  /^(?:undefined|null) is not (?:an object|a function)/u,
  /^Can't find variable: [\w$]+$/u,
  /^Cannot access '[\w$]+' before initialization$/u,
  /^Maximum call stack size exceeded/u,
  /^(?:Load failed|Failed to fetch|Out of memory)$/u,
  /^Minified React error #\d+/u,
  // Our own two, of reports.ts.
  /^(?:Scene failed|Page interrupted in the scene): [\w-]+$/u,
];

const cleanText = (text = '') => PUBLIC_TEXTS.map((pattern) => pattern.exec(text)?.[0]).find(Boolean) ?? 'Text left out, see the line in the code';

// Not URL.canParse, which iOS 16 does not have.
function parse(address: unknown, origin: string): URL | undefined {
  try { return new URL(address as string, origin); } catch { return undefined; }
}

/** Another site has no name here, because it can be the server at home that a player connected. Breadcrumbs are cleaned twice, and as an address this stays the same. */
const EXTERNAL = 'external:';

/** Our own address as its path. */
function cleanUrl(address: unknown, origin: string): string {
  const url = parse(address, origin);
  if (!url) return '';
  if (url.origin !== origin) return EXTERNAL;
  return url.pathname.split('/').map((part) => (!part || SEGMENTS.has(part) ? part : ':id')).join('/');
}

export function cleanBreadcrumb({ category, data = {}, level, timestamp }: Breadcrumb, origin: string): Breadcrumb | null {
  if (category === 'navigation') return { category, timestamp, data: { from: cleanUrl(data.from, origin), to: cleanUrl(data.to, origin) } };
  if (category !== 'fetch' && category !== 'xhr') return null;
  return { category, level, timestamp, type: 'http', data: { method: data.method, status_code: data.status_code, url: cleanUrl(data.url, origin) } };
}

/** Sentry fetches the source map by the address of the script, which holds nothing but the name of the file. */
function cleanScript(address: string | undefined, origin: string) {
  const script = parse(address, origin);
  if (script?.origin === origin && /^\/assets\/[\w.-]+$/u.test(script.pathname)) return origin + script.pathname;
  return cleanUrl(address, origin);
}

export function cleanEvent(event: ErrorEvent, { href, origin }: { href: string; origin: string }, userAgent: string): ErrorEvent {
  const { breadcrumbs, environment, event_id, exception, level, message, platform, release, tags, timestamp } = event;
  return {
    type: undefined, environment, event_id, level, platform, release, timestamp,
    ...(message !== undefined && { message: cleanText(message) }),
    ...(exception && { exception: { values: exception.values?.map(({ mechanism, stacktrace, type, value }) => ({
      type: type && /^\w*(?:Error|Exception)$/u.test(type) ? type : 'Error',
      value: cleanText(value),
      ...(mechanism && { mechanism: { type: mechanism.type, handled: mechanism.handled } }),
      ...(stacktrace && { stacktrace: { frames: stacktrace.frames?.map(({ colno, filename, function: name, in_app, lineno }) => ({
        colno, filename: cleanScript(filename, origin), function: name, in_app, lineno,
      })) } }),
    })) } }),
    // The browser and the version of the system. Sentry reads both from here.
    request: { url: cleanUrl(href, origin), headers: { 'User-Agent': userAgent } },
    tags: Object.fromEntries(['stage', 'seconds', 'screen', 'device'].filter((name) => tags?.[name] !== undefined).map((name) => [name, tags![name]])),
    breadcrumbs: breadcrumbs?.map((crumb) => cleanBreadcrumb(crumb, origin)).filter((crumb) => crumb !== null),
  };
}
