import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { isolatedDocumentsPlugin } from '../scripts/explore-ue-vite.ts';

const NAMES = ['Cross-Origin-Opener-Policy', 'Cross-Origin-Embedder-Policy', 'Content-Security-Policy'];
const plugin = isolatedDocumentsPlugin('https://ue.example/', undefined);

function headersFile(sceneUrl?: string) {
  let source = '';
  (isolatedDocumentsPlugin(sceneUrl, undefined).generateBundle as () => void).call({ emitFile: (file: { source: string }) => { source = file.source; } } as never);
  return source.trim().split(/\n(?=\/)/).map((rule) => rule.split('\n  '));
}

test('the build frees every login page from isolation, as signing in opens a window of another site', () => {
  assert.deepEqual(headersFile('https://ue.example/').slice(1),
    ['/login', '/login/*', '/register', '/register/*'].map((path) => [path, ...NAMES.map((name) => `! ${name}`), "Content-Security-Policy: frame-ancestors 'none'"]));
});

test('no site may embed a page, with and without a scene', () => {
  assert.ok(headersFile('https://ue.example/')[0].includes("Content-Security-Policy: frame-src https://ue.example; frame-ancestors 'none'"));
  assert.deepEqual(headersFile()[0], ['/*', "Content-Security-Policy: frame-ancestors 'none'"]);
});

test('the local servers isolate the same pages as the build, and only the development server lets the app frame itself', () => {
  for (const [configure, frames, ancestors] of [['configureServer', "frame-src 'self' https://ue.example", "'self'"], ['configurePreviewServer', 'frame-src https://ue.example', "'none'"]] as const) {
    let handle!: (request: object, response: object, next: () => void) => void;
    (plugin[configure] as (server: object) => void)({ middlewares: { use: (handler: typeof handle) => { handle = handler; } } });
    const headersOf = (url: string) => {
      const headers = new Map<string, string>();
      handle({ url }, { setHeader: (name: string, value: string) => headers.set(name, value) }, () => undefined);
      return headers;
    };
    assert.deepEqual([...headersOf('/explore?x=1').keys()], NAMES);
    assert.equal(headersOf('/explore').get(NAMES[2]), `${frames}; frame-ancestors ${ancestors}`);
    assert.deepEqual([...headersOf('/login?next=1')], [[NAMES[2], `frame-ancestors ${ancestors}`]]);
  }
});

test('every request reaches the Worker before the static files, and an unknown path opens the app', () => {
  const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  assert.match(config, /"run_worker_first": true/);
  assert.match(config, /"not_found_handling": "single-page-application"/);
});
