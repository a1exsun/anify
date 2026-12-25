import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('settings reset clears Shell before Engine and then invalidates local save state', () => {
  const settings = readFileSync(new URL('../src/routes/_user/settings.tsx', import.meta.url), 'utf8');
  const handler = settings.slice(
    settings.indexOf('const handleResetWorld'),
    settings.indexOf('useEffect(() => {', settings.indexOf('const handleResetWorld')),
  );

  const shellDelete = handler.indexOf('await deleteCodexUserData()');
  const engineDelete = handler.indexOf("await api.request('/v1/player/save'");
  const recordClear = handler.indexOf('setRemoteSaveRecord(null)');
  const cacheClear = handler.indexOf('await mutateSave(null, false)');

  assert.ok(shellDelete >= 0);
  assert.ok(shellDelete < engineDelete);
  assert.ok(engineDelete < recordClear);
  assert.ok(recordClear < cacheClear);
  assert.match(handler, /resetWorldClientState\(\{ clearMessages \}\)/u);
  assert.match(handler, /settings\.account\.notAuthenticated/u);
  assert.match(settings, /disabled=\{!accountUser \|\| isResettingWorld\}/u);
});

test('reset client and gateway expose the single user-data deletion path', () => {
  const client = readFileSync(new URL('../src/lib/codex-shell/client.ts', import.meta.url), 'utf8');
  const resetClientState = readFileSync(new URL('../src/lib/resetWorldClientState.ts', import.meta.url), 'utf8');
  const worker = readFileSync(new URL('../worker/anify-worker.ts', import.meta.url), 'utf8');

  assert.match(client, /authorizedFetch\("\/v1\/user-data", \{ method: "DELETE" \}\)/u);
  assert.doesNotMatch(resetClientState, /clearSave/u);
  assert.match(worker, /"access-control-allow-methods": "GET, POST, DELETE, OPTIONS"/u);
});
