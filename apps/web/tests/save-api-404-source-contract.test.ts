import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function read(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

const apiSource = read('../src/lib/api.ts');
const useSaveSource = read('../src/hooks/useSave.ts');

test('save lookup keeps expected 404s out of the global request error bubble', () => {
  assert.match(apiSource, /suppressGlobalError\?: boolean;/);
  assert.match(
    apiSource,
    /const \{ idempotencyKey, suppressGlobalError, \.{3}requestOptions \} = options;\s*[\s\S]*?if \(!suppressGlobalError\) \{\s*useGlobalRequestErrorStore\.getState\(\)\.report\(/,
  );
  assert.match(
    useSaveSource,
    /api\.request\('\/v1\/player\/save', \{ method: 'GET', suppressGlobalError: true \}\)/,
  );
});
