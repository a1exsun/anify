import assert from 'node:assert/strict';
import test from 'node:test';
import { ENGINE_MCP_CONTRACT_VERSION } from '../../worker/contract.ts';

test('local startup requires the exact remote Preview storage contract', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://anify-engine-mcp-preview.xsun.workers.dev/health');
    assert.ok(options?.signal instanceof AbortSignal);
    return Response.json({ contract_version: ENGINE_MCP_CONTRACT_VERSION });
  });
  await import('../../scripts/check-preview-contract.ts?matching');
  assert.equal(request.mock.callCount(), 1);
});

test('local startup refuses an older or missing Preview contract before gameplay can start', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ contract_version: 'old-storage-contract' }));
  await assert.rejects(import('../../scripts/check-preview-contract.ts?old'), /Deploy the matching Preview Engine/);
  t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  await assert.rejects(import('../../scripts/check-preview-contract.ts?missing'), /does not match local/);
});

test('local startup fails closed when Preview cannot be verified', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(import('../../scripts/check-preview-contract.ts?unavailable'), /HTTP 503/);
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('network unavailable'); });
  await assert.rejects(import('../../scripts/check-preview-contract.ts?network'), /network unavailable/);
});
