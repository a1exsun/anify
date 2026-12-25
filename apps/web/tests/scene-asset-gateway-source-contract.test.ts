import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('scene assets use only the same-origin canonical R2 gateway', () => {
  const assetUrl = read('../src/lib/sceneAssetUrl.ts');
  const worker = read('../worker/anify-worker.ts');
  const vite = read('../vite.config.ts');

  assert.match(assetUrl, /const SCENE_ASSET_BASE_URL = '\/r2\/gs';/u);
  assert.doesNotMatch(assetUrl, /import\.meta\.env|oss\.anify\.ai/u);
  assert.match(worker, /url\.pathname\.startsWith\("\/r2\/"\)/u);
  assert.doesNotMatch(worker, /url\.pathname\.startsWith\("\/assets\/"\)/u);
  assert.doesNotMatch(worker, /url\.pathname\.startsWith\("\/gs\/"\)/u);
  assert.match(vite, /"\/r2": \{\s*target: engineProxyTarget,/u);
  assert.doesNotMatch(vite, /"\/assets":/u);
  assert.doesNotMatch(vite, /"\/gs":/u);
});
