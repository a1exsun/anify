import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const repoRoot = resolve(import.meta.dirname, '..');
const smokeScript = readFileSync(resolve(repoRoot, 'scripts/e2e-cloud-smoke.mjs'), 'utf8');
const appHtml = readFileSync(resolve(repoRoot, 'index.html'), 'utf8');

test('cloud smoke does not hide Cloudflare Access redirects', () => {
  assert.match(smokeScript, /redirect:\s*"manual"/);
  assert.match(smokeScript, /status\s*>=\s*300\s*&&\s*response\.status\s*<\s*400/);
});

test('cloud smoke verifies both hosted authentication pages', () => {
  assert.match(smokeScript, /configuredRoutePath[\s\S]*"\/login"/);
  assert.match(smokeScript, /new Set\(\[configuredRoutePath, "\/login", "\/register"\]\)/);
});

test('cloud smoke waits for the app shell, hashed assets, and matching service worker as one deployment unit', () => {
  assert.match(smokeScript, /async function verifyAppShellAssetsAndServiceWorker\(\)/u);
  assert.match(smokeScript, /const assetUrls = \[\.\.\.root\.text\.matchAll/u);
  assert.match(smokeScript, /const serviceWorker = await fetchText\(serviceWorkerUrl, \[200\]\);/u);
  assert.match(smokeScript, /serviceWorker\.text\.includes\(assetPath\)/u);
  assert.match(smokeScript, /await withReadinessRetry\([\s\S]*verifyAppShellAssetsAndServiceWorker,/u);
});

test('deployed HTML does not install the retired local console forwarding runtime', () => {
  assert.doesNotMatch(appHtml, /localhost:9999|_logServer|console\.(?:log|error|warn)\s*=/u);
});

test('cloud smoke explains Cloudflare Access redirects with credential env names', () => {
  assert.match(smokeScript, /Cloudflare Access redirect/);
  assert.match(smokeScript, /configure E2E_CF_ACCESS_CLIENT_ID/);
  assert.match(smokeScript, /E2E_CF_ACCESS_CLIENT_SECRET/);
});

test('cloud smoke can send Cloudflare Access service token headers', () => {
  assert.match(smokeScript, /E2E_CF_ACCESS_CLIENT_ID/);
  assert.match(smokeScript, /E2E_CF_ACCESS_CLIENT_SECRET/);
  assert.match(smokeScript, /CF-Access-Client-Id/);
  assert.match(smokeScript, /CF-Access-Client-Secret/);
});

test('cloud smoke can send a Cloudflare Access application token header', () => {
  assert.match(smokeScript, /E2E_CF_ACCESS_TOKEN/);
  assert.match(smokeScript, /CF_ACCESS_TOKEN/);
  assert.match(smokeScript, /cf-access-token/);
  assert.match(smokeScript, /Set either Cloudflare Access service-token headers or a Cloudflare Access JWT/);
});
