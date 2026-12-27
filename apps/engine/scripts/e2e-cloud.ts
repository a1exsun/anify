// What only the deployed Engine can show: the new version answers, and its bindings, secrets and storage work.
// The rules of the game are covered by the tests that run before a deployment.
import assert from 'node:assert/strict';

import { ENGINE_MCP_CONTRACT_VERSION } from '../worker/contract.ts';

type Target = { baseUrl: string; token: string; versionTag: string };

export async function checkEngine({ baseUrl, token, versionTag }: Target): Promise<void> {
  const call = async (method: string, path: string, body?: unknown, status = 200): Promise<any> => {
    const response = await fetch(new URL(path, baseUrl), {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      // Without a limit one lost answer would use up the time of all retries.
      signal: AbortSignal.timeout(10_000),
    });
    const text = await response.text();
    assert.equal(response.status, status, `${method} ${path} answered ${response.status}: ${text.slice(0, 300)}`);
    return JSON.parse(text);
  };

  const health = await call('GET', '/health');
  assert.equal(health.version, versionTag, 'the deployed version does not answer yet');
  assert.equal(health.contract_version, ENGINE_MCP_CONTRACT_VERSION);

  await call('GET', '/api/v1/worlds/anthromyth/metadata'); // WORLD_DATA

  // Every tool call reads PROMPT_DB with its migrations and a published release.
  const status = await call('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anify_auth_status', arguments: {} } });
  assert.ok(status.result, `the first tool call failed: ${JSON.stringify(status.error)}`);
  // The rest deletes and creates a save. Never do that with the account of a person.
  assert.equal(status.result?.structuredContent?.uid, 'e2e-user', 'the token must belong to the synthetic player');

  await call('GET', '/api/v1/adventure-media?adventure_session_id=smoke'); // ADVENTURE_MEDIA and the signing key

  const readSave = async () => (await call('GET', '/api/v1/player/save')).record;
  await call('DELETE', '/api/v1/player/save');
  try {
    await call('POST', '/api/v1/player/save', { name: 'Smoke' });
    assert.equal((await readSave())?.profile.name, 'Smoke', 'USER_STATE lost the save');
  } finally {
    await call('DELETE', '/api/v1/player/save');
  }
  assert.equal(await readSave(), null, 'the smoke test left a save behind');
}

if (import.meta.main) {
  const setting = (name: string): string => {
    const value = process.env[name]?.trim();
    assert.ok(value, `${name} is required`);
    return value;
  };
  const target = { baseUrl: setting('E2E_BASE_URL'), token: setting('E2E_AUTH_TOKEN'), versionTag: setting('E2E_VERSION_TAG') };
  // A new version takes a moment to reach every location, and resets the Durable Objects on its way.
  for (const deadline = Date.now() + 120_000; ;) {
    try {
      await checkEngine(target);
      console.log(`[e2e-cloud] Engine ${target.versionTag} works at ${target.baseUrl}`);
      break;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      console.log(`[e2e-cloud] waiting: ${error instanceof Error ? error.message : error}`);
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
  }
}
