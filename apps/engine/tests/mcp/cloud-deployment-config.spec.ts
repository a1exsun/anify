import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';

import { checkEngine } from '../../scripts/e2e-cloud.ts';
import { handleRequest } from '../../worker/index.ts';
import { createEnv, createSave, MemoryKV, state, TOKEN } from '../helpers/engine-env.ts';
import { promptValues } from '../helpers/prompt-fixture.ts';

type DeploymentConfig = {
  migrations: unknown;
  env: { preview: { migrations: unknown; workers_dev: boolean; vars: Record<string, string> } };
};

const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')) as DeploymentConfig;

test('Codex Shell can reach the preview Engine at its workers.dev address', () => {
  assert.equal(config.env.preview.workers_dev, true);
});

// Studio marks this world as the default one and refuses to delete it.
test('Studio protects the world that new players enter', () => {
  const [, studioHome] = /"HOME_WORLD_ID": "([^"]+)"/.exec(readFileSync('../studio/wrangler.jsonc', 'utf8'))!;
  assert.equal(studioHome, config.env.preview.vars.HOME_WORLD_ID);
});

// Rewriting an applied migration, or deleting one of its classes, loses every player's save.
test('the Durable Object migrations keep both player-state classes', () => {
  for (const migrations of [config.migrations, config.env.preview.migrations]) {
    assert.deepEqual(migrations, [
      { tag: 'v5-delete-comfyui', new_sqlite_classes: ['UserStateDO', 'AdventureMedia'] },
    ]);
  }
});

const PREVIEW = { baseUrl: 'https://engine.test', token: TOKEN, versionTag: 'abc-1' };
/** Runs the check of a deployment against this Worker instead of the cloud. */
const checkDeployment = (t: TestContext, change: Partial<Env> = {}) => {
  const env = { ...createEnv(), CF_VERSION_METADATA: { id: '1', tag: 'abc-1', timestamp: '' }, ...change } as Env;
  t.mock.method(globalThis, 'fetch', (url: URL, init: RequestInit) => handleRequest(new Request(url, init), env));
  return { env, done: checkEngine(PREVIEW) };
};

test('the check of a deployment passes on a working Engine and leaves no save behind', async (t) => {
  const { env, done } = checkDeployment(t);
  await done;
  assert.equal((await state(env)).save, null);
});

for (const [fault, change, message] of [
  ['the old version still answers', { CF_VERSION_METADATA: { id: '0', tag: 'abc-0', timestamp: '' } }, /deployed version/],
  ['the worlds are missing', { WORLD_DATA: new MemoryKV(promptValues) }, /worlds\/home\/metadata answered 404/],
  ['the prompt migrations are missing', { PROMPT_DB: { withSession: () => { throw new Error('no such table: prompt_registry'); } } }, /first tool call failed: .*prompt_registry/],
  ['the token is not the one of this Worker', { ANIFY_E2E_AUTH_TOKEN: 'other' }, /answered 401/],
  ['the signing key is missing', { ANIFY_MEDIA_SIGNING_KEY: undefined }, /adventure-media.* answered 503/],
  ['the media storage is missing', { ADVENTURE_MEDIA: undefined }, /adventure-media.* answered 503/],
  ['the player storage is missing', { USER_STATE: undefined }, /player\/save answered 500/],
] as const) {
  test(`the check of a deployment fails when ${fault}`, async (t) => {
    t.mock.method(console, 'error', () => {});
    await assert.rejects(checkDeployment(t, change as unknown as Partial<Env>).done, message);
  });
}

// While two versions answer, the old one could name the synthetic player and the new one delete the save of a person.
test('the test sign-in of Preview belongs to the synthetic player', () => {
  assert.equal(config.env.preview.vars.ANIFY_E2E_AUTH_UID, 'e2e-user');
});

test('the check of a deployment never touches the save of a person', async (t) => {
  const env = createEnv();
  await createSave(env);
  await assert.rejects(checkDeployment(t, { USER_STATE: env.USER_STATE, ANIFY_E2E_AUTH_UID: 'person' }).done, /synthetic player/);
  assert.ok((await state(env)).save);
});
