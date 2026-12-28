import assert from 'node:assert/strict';
import test from 'node:test';

import type { ErrorEvent } from '@sentry/browser';

import { cleanBreadcrumb, cleanEvent } from '../src/lib/observability/clean.ts';

const origin = 'https://web.test';
const SECRET = 'Alicia';

test('an event keeps the line of the code and nothing about the player', () => {
  const address = `${origin}/explore/${SECRET}?room=${SECRET}#${SECRET}`;
  const dirty = {
    type: undefined, event_id: 'e', timestamp: 1, platform: 'javascript', level: 'error', environment: 'preview', release: 'sha',
    message: `${SECRET} said hello`, transaction: SECRET, server_name: SECRET, logentry: { message: SECRET }, fingerprint: [SECRET], modules: { [SECRET]: '1' },
    user: { id: SECRET, email: `${SECRET}@example.test`, ip_address: '192.0.2.1' }, extra: { save: SECRET }, contexts: { state: { chat: SECRET } },
    request: { url: address, headers: { Referer: address, Cookie: SECRET }, query_string: SECRET, cookies: { a: SECRET }, data: SECRET },
    tags: { stage: 'table', seconds: 3, name: SECRET },
    exception: { values: [
      { type: SECRET, value: `${SECRET} is angry`, mechanism: { type: 'generic', handled: false, data: { text: SECRET } }, stacktrace: { frames: [
        { filename: `${origin}/assets/index-a_B1.js?${SECRET}#${SECRET}`, function: 'open', lineno: 1, colno: 2, in_app: true, vars: { SECRET }, context_line: SECRET, pre_context: [SECRET] },
        { filename: address, function: 'open' },
      ] } },
      { type: 'TypeError', value: `Cannot read properties of undefined (reading '${SECRET}')` },
      { type: 'Error', value: `Minified React error #418; visit https://react.dev/errors/418?args[]=${SECRET}` },
    ] },
    breadcrumbs: [
      { category: 'fetch', message: SECRET, data: { method: 'POST', status_code: 500, url: `/api/v1/worlds/${SECRET}/metadata?signature=${SECRET}`, body: SECRET } },
      { category: 'xhr', data: { method: 'GET', url: `https://storage.test/users/${SECRET}` } },
      { category: 'fetch', data: { method: 'GET', url: '/api/codex/v1/runs/7f3a/events?after=3' } },
      { category: 'navigation', data: { from: address, to: '/settings' } },
      { category: 'console', message: SECRET }, { category: 'ui.click', message: SECRET },
    ],
  } as unknown as ErrorEvent;
  const clean = cleanEvent(dirty, { href: address, origin }, 'Browser/1');
  assert.doesNotMatch(JSON.stringify(clean), /Alicia|192\.0\.2\.1|\?/u);
  assert.deepEqual(clean.exception!.values![0], {
    type: 'Error', value: 'Text left out, see the line in the code', mechanism: { type: 'generic', handled: false },
    stacktrace: { frames: [
      { filename: `${origin}/assets/index-a_B1.js`, function: 'open', lineno: 1, colno: 2, in_app: true },
      { filename: '/explore/:id', function: 'open', lineno: undefined, colno: undefined, in_app: undefined },
    ] },
  });
  assert.deepEqual(clean.exception!.values!.slice(1).map(({ value }) => value), ['Cannot read properties of undefined', 'Minified React error #418']);
  assert.deepEqual(clean.request, { url: '/explore/:id', headers: { 'User-Agent': 'Browser/1' } });
  assert.deepEqual(clean.tags, { stage: 'table', seconds: 3 });
  assert.deepEqual(clean.breadcrumbs!.map(({ data }) => data), [
    { method: 'POST', status_code: 500, url: '/api/v1/worlds/:id/metadata' },
    { method: 'GET', status_code: undefined, url: 'external:' },
    { method: 'GET', status_code: undefined, url: '/api/codex/v1/runs/:id/events' },
    { from: '/explore/:id', to: '/settings' },
  ]);
  // The page cleans each request when it happens and again with the event.
  const home = { category: 'fetch', data: { method: 'POST', url: `https://${SECRET}.home.test:8443/v1/images/generations` } };
  const once = cleanBreadcrumb(home, origin)!;
  assert.equal(once.data!.url, 'external:');
  assert.deepEqual(cleanBreadcrumb(once, origin), once);
  assert.deepEqual([clean.environment, clean.release, clean.level], ['preview', 'sha', 'error']);
});
