import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

type DeploymentConfig = {
  migrations: unknown;
  env: { preview: { migrations: unknown; workers_dev: boolean } };
};

const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')) as DeploymentConfig;

test('Codex Shell can reach the preview Engine at its workers.dev address', () => {
  assert.equal(config.env.preview.workers_dev, true);
});

// Rewriting an applied migration, or deleting one of its classes, loses every player's save.
test('the Durable Object migrations keep both player-state classes', () => {
  for (const migrations of [config.migrations, config.env.preview.migrations]) {
    assert.deepEqual(migrations, [
      { tag: 'v5-delete-comfyui', new_sqlite_classes: ['UserStateDO', 'AdventureMedia'] },
    ]);
  }
});

test('the cloud smoke test proves its synthetic identity before it overwrites a save', () => {
  const smoke = readFileSync('scripts/e2e-cloud.ts', 'utf8');
  const identity = smoke.indexOf("assert.ok(authStatusContent.uid === 'e2e-user'");
  assert.ok(identity >= 0 && identity < smoke.indexOf('force: true'));
});
