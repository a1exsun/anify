import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Only these two files say how and where Preview is deployed, and nothing before a deployment would notice a mistake in them.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Preview deploys a version, which leaves the routes alone', () => {
  const workflow = read('../../../.github/workflows/deploy-web.yml');
  assert.match(workflow, /wrangler versions upload --env preview/);
  assert.match(workflow, /wrangler versions deploy --env preview/);
  assert.doesNotMatch(workflow, /wrangler deploy/);
});

test('Preview binds only the services of Preview', () => {
  const services = [...read('../wrangler.jsonc').matchAll(/"service":\s*"([^"]+)"/g)].map(([, name]) => name);
  assert.deepEqual(services, ['anify-codex-shell-preview', 'anify-engine-mcp-preview', 'anify-studio-preview']);
});
