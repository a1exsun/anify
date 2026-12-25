import test from 'node:test';
import assert from 'node:assert/strict';

import { expectWorldMetadataResponse } from '../src/lib/worldApiResponse.ts';
import { e2eWorld } from '../e2e/fixtures/world.ts';

const endpoint = '/api/v1/worlds/e2e-world/metadata';

test('world response preserves Engine projections even when local derivation would differ', () => {
  const payload = {
    ...e2eWorld,
    defaultAreaId: 'forest',
    characterAffection: { lynn: { level: 42, progress: 73 }, lyra: { level: 3, progress: 21 } },
  };
  assert.equal(expectWorldMetadataResponse(payload, endpoint), payload);
});

test('world responses require valid Engine projections without local fallback', () => {
  assert.throws(() => expectWorldMetadataResponse([], endpoint), /world object/);
  for (const defaultAreaId of [undefined, '', 'missing']) {
    assert.throws(() => expectWorldMetadataResponse({ ...e2eWorld, defaultAreaId }, endpoint), /canonical default area/);
  }
  for (const characterAffection of [undefined, {}, { lynn: { level: NaN, progress: 0 } }]) {
    assert.throws(() => expectWorldMetadataResponse({ ...e2eWorld, characterAffection }, endpoint), /canonical character affection/);
  }
});
