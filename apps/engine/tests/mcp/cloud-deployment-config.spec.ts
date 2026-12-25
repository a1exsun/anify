import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

type Migration = {
  tag: string;
  deleted_classes?: string[];
  new_sqlite_classes?: string[];
};

type DeploymentConfig = {
  kv_namespaces: KvNamespaceBinding[];
  migrations: Migration[];
  env: {
    local: {
      vars: { ANIFY_MEDIA_ORIGIN: string };
      kv_namespaces: KvNamespaceBinding[];
      r2_buckets: Array<{ binding: string; bucket_name: string; remote: boolean }>;
      services: Array<{ binding: string; service: string; entrypoint: string; remote: boolean }>;
      durable_objects: { bindings: Array<{ name: string }> };
    };
    preview: {
      kv_namespaces: KvNamespaceBinding[];
      migrations: Migration[];
      routes: Array<{ pattern: string; custom_domain?: boolean }>;
      workers_dev: boolean;
    };
  };
};

type KvNamespaceBinding = {
  binding: string;
  id: string;
  remote?: boolean;
};

test('preview deploys the Engine Worker on its canonical custom domain', () => {
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')) as DeploymentConfig;
  const previewWorkflow = readFileSync('../../.github/workflows/deploy-engine.yml', 'utf8');

  assert.deepEqual(config.env.preview.routes, [
    { pattern: 'api.preview.anify.ai', custom_domain: true },
  ]);
  assert.equal(config.env.preview.workers_dev, true);
  assert.match(previewWorkflow, /E2E_BASE_URL: https:\/\/api\.preview\.anify\.ai/u);
});

test('local dev reads canonical world content from the preview KV namespace', () => {
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')) as DeploymentConfig;
  const devWorldData = config.env.local.kv_namespaces.find(({ binding }) => binding === 'WORLD_DATA');
  const previewWorldData = config.env.preview.kv_namespaces.find(({ binding }) => binding === 'WORLD_DATA');

  assert.ok(devWorldData);
  assert.ok(previewWorldData);
  assert.equal(devWorldData.remote, true);
  assert.equal(previewWorldData.remote, true);
  assert.equal(devWorldData.id, previewWorldData.id);
});

test('local development binds player state to the preview DO through its native service entrypoint', () => {
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')) as DeploymentConfig;
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.match(scripts.dev, /--env local/u);
  assert.deepEqual(config.env.local.services?.filter(({ binding }) => binding === 'USER_STATE'), [{
    binding: 'USER_STATE', service: 'anify-engine-mcp-preview', entrypoint: 'UserStateBinding', remote: true,
  }]);
  assert.equal(config.env.local.durable_objects.bindings.some(({ name }) => name === 'USER_STATE'), false);
  assert.equal(config.env.local.r2_buckets.find(({ binding }) => binding === 'GS_ASSETS')?.remote, true);
});

test('local media uses preview tasks, private assets and the HTTPS asset origin', () => {
  const { env: { local } } = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')) as DeploymentConfig;
  assert.deepEqual(local.services.filter(({ binding }) => binding === 'ADVENTURE_MEDIA'), [{
    binding: 'ADVENTURE_MEDIA', service: 'anify-engine-mcp-preview', entrypoint: 'AdventureMediaBinding', remote: true,
  }]);
  assert.equal(local.durable_objects.bindings.some(({ name }) => name === 'ADVENTURE_MEDIA'), false);
  assert.equal(local.vars.ANIFY_MEDIA_ORIGIN, 'https://api.preview.anify.ai');
  assert.deepEqual(local.r2_buckets.find(({ binding }) => binding === 'ANIFY_MEDIA_ASSETS'), {
    binding: 'ANIFY_MEDIA_ASSETS', bucket_name: 'oiy-ai-anify-media-preview', remote: true,
  });
});

test('Cloudflare environments delete the retired PlayerStateDO after creating UserStateDO', () => {
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')) as DeploymentConfig;

  for (const migrations of [
    config.migrations,
    config.env.preview.migrations,
  ]) {
    assert.deepEqual(migrations?.slice(0, 3), [
      { tag: 'v1-player-state-sqlite', new_sqlite_classes: ['PlayerStateDO'] },
      { tag: 'v2-user-state-sqlite', new_sqlite_classes: ['UserStateDO'] },
      { tag: 'v3-delete-retired-player-state', deleted_classes: ['PlayerStateDO'] },
    ]);
  }
  assert.deepEqual(config.migrations?.slice(3), [{ tag: 'v4-adventure-media', new_sqlite_classes: ['AdventureMedia'] }]);
  assert.deepEqual(config.env.preview.migrations?.slice(3), [{ tag: 'v4-adventure-media', new_sqlite_classes: ['AdventureMedia'] }]);
});

test('cloud smoke follows the transactional MCP turn contract without legacy save updates', () => {
  const smoke = readFileSync('scripts/e2e-cloud.ts', 'utf8');
  const previewWorkflow = readFileSync('../../.github/workflows/deploy-engine.yml', 'utf8');

  for (const tool of [
    'anify_begin_operation',
    'anify_pending_turn_get',
    'anify_apply_gm_resolution',
    'anify_game_action',
  ]) {
    assert.match(smoke, new RegExp(`'${tool}'`, 'u'));
  }
  assert.doesNotMatch(smoke, /anify_save_update/u);
  assert.match(smoke, /operation_id: setupOperationId/u);
  assert.ok(smoke.indexOf("authStatusContent.uid === 'e2e-user'") >= 0);
  assert.ok(smoke.indexOf('Synthetic Preview identity required') < smoke.indexOf('force: true'));
  assert.ok(smoke.includes("fetchJson('/api/v1/player/prologue'"));
  assert.match(smoke, /painting must start Campaign 0/u);
  assert.match(smoke, /assert\.equal\(campaignZero\.campaignZero, true\);/u);
  assert.match(smoke, /the Campaign 0 opening must be the first committed turn/u);
  assert.match(smoke, /\.\.\.checkContext\(loadedContent\.save\)/u);
  assert.match(smoke, /'GM_FEATURE_REQUIRED'/u);
  assert.match(smoke, /operation_id: turnOperationId/u);
  assert.match(smoke, /Engine resolution state must remain server-owned/u);
  assert.match(smoke, /Engine-owned rule delta must be committed atomically/u);
  assert.match(smoke, /healing-potion/u);
  assert.match(smoke, /quest\.offer-accept e2e-restore-sigil/u);
  assert.doesNotMatch(smoke, /state\.set-flag/u);
  assert.match(smoke, /flags: \['e2e-sigil-restored'\],\n\s*items: \[\{ itemId: 'healing-potion', quantity: 1 \}\],/u);
  assert.match(smoke, /battle: \{ enemyId: 'corrupted-forest-wolf' \}/u);
  assert.match(smoke, /MCP canonical battle commit succeeded/u);
  assert.match(
    smoke,
    /DURABLE_OBJECT_DEPLOYMENT_RESET_MESSAGE = 'Durable Object reset because its code was updated\.'/u,
  );
  assert.match(smoke, /for \(let attempt = 0; attempt <= 1; attempt \+= 1\)/u);
  assert.match(
    smoke,
    /attempt === 0[\s\S]*payload\.method === 'tools\/call'[\s\S]*error\.message === DURABLE_OBJECT_DEPLOYMENT_RESET_MESSAGE/u,
  );
  assert.match(previewWorkflow, /E2E_WORLD_ID: anthromyth/u);
  assert.doesNotMatch(previewWorkflow, /official-intro/u);
  assert.doesNotMatch(previewWorkflow, /E2E_FIREBASE_/u);
});
