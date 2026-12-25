import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const mainSource = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const registrationSource = readFileSync(new URL('../src/lib/registerServiceWorker.ts', import.meta.url), 'utf8');
const viteConfigSource = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');

test('the app owns one service worker registration and reloads an existing client for a new deployment', () => {
  assert.match(viteConfigSource, /injectRegister:\s*false/u);
  assert.match(viteConfigSource, /skipWaiting:\s*true/u);
  assert.match(viteConfigSource, /clientsClaim:\s*true/u);
  assert.match(mainSource, /registerServiceWorker\(\);/u);
  assert.match(registrationSource, /if \(!import\.meta\.env\.PROD \|\| !\('serviceWorker' in navigator\)\) return;/u);
  assert.match(registrationSource, /navigator\.serviceWorker\.register\(SERVICE_WORKER_URL, \{ scope: '\/' \}\)/u);
  assert.match(registrationSource, /window\.setInterval\([\s\S]*?registration\.update\(\)/u);
  assert.match(registrationSource, /addEventListener\('controllerchange'/u);
  assert.match(registrationSource, /if \(!controllerSeen\)[\s\S]*?controllerSeen = true;[\s\S]*?return;/u);
  assert.match(registrationSource, /if \(reloadStarted\) return;[\s\S]*?window\.location\.reload\(\);/u);
});
