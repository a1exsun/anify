import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const repoRoot = resolve(import.meta.dirname, '..');
const deployWorkflow = readFileSync(resolve(repoRoot, '../../.github/workflows/deploy-web.yml'), 'utf8');
const appHtml = readFileSync(resolve(repoRoot, 'index.html'), 'utf8');

test('deployed HTML does not install the retired local console forwarding runtime', () => {
  assert.doesNotMatch(appHtml, /localhost:9999|_logServer|console\.(?:log|error|warn)\s*=/u);
});

test('preview deploys a version without mutating production route triggers', () => {
  assert.match(deployWorkflow, /wrangler versions upload --env preview/);
  assert.match(deployWorkflow, /wrangler versions deploy --env preview/);
  assert.doesNotMatch(deployWorkflow, /wrangler deploy/u);
});

test('the deploy workflow keeps browser Engine traffic on the same-origin Worker gateway', () => {
  assert.doesNotMatch(deployWorkflow, /VITE_GAME_SERVER_URL/);
  assert.doesNotMatch(deployWorkflow, /VITE_API_URL/);
  assert.doesNotMatch(deployWorkflow, /vars\.VITE_GAME_SERVER_URL/);
  assert.doesNotMatch(deployWorkflow, /vars\.VITE_API_URL/);
});
