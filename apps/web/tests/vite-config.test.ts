import assert from 'node:assert/strict';
import test from 'node:test';

// By address, because the types of this file belong to Node and not to the tests.
const { default: load } = await import(new URL('../vite.config.ts', import.meta.url).href);

test('a server without the addresses of Engine and Shell stops and names them, while a build does not need them', () => {
  for (const name of ['API_KEY', 'APP_ID', 'AUTH_DOMAIN', 'MESSAGING_SENDER_ID', 'PROJECT_ID', 'STORAGE_BUCKET']) process.env[`VITE_FIREBASE_${name}`] = 'placeholder';
  for (const name of ['VITE_WEB_ORIGIN', 'VITE_STUDIO_ORIGIN', 'VITE_ADVENTURE_MEDIA_ORIGIN']) process.env[name] = 'https://web.test';
  Object.assign(process.env, { VITE_DEV_PROXY_TARGET: '', VITE_CODEX_SHELL_PROXY_TARGET: '' });
  assert.throws(() => load({ command: 'serve', mode: 'test' }), /: VITE_DEV_PROXY_TARGET, VITE_CODEX_SHELL_PROXY_TARGET\. README/u);
  assert.doesNotThrow(() => load({ command: 'build', mode: 'test' }));
  Object.assign(process.env, { VITE_DEV_PROXY_TARGET: 'http://127.0.0.1:1', VITE_CODEX_SHELL_PROXY_TARGET: 'http://127.0.0.1:2' });
  assert.doesNotThrow(() => load({ command: 'serve', mode: 'test' }));
});
