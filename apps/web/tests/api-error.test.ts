import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ApiRequestError,
  describeApiError,
  parseApiErrorPayload,
} from '../src/lib/api-error.ts';

test('structured API errors expose only their concise business message', () => {
  const payload = parseApiErrorPayload(JSON.stringify({
    success: false,
    message: 'Healing Potion has no effect in the current state.',
    data: { record: { save: 'large canonical payload' } },
  }));

  assert.equal(
    describeApiError(payload, 409),
    'Healing Potion has no effect in the current state.',
  );
  assert.doesNotMatch(describeApiError(payload, 409), /canonical payload/);
});

test('API request errors retain structured payloads for domain-level handling', () => {
  const payload = { success: false, message: 'Not usable.', stateChanged: false };
  const error = new ApiRequestError(describeApiError(payload, 409), 409, payload);

  assert.equal(error.status, 409);
  assert.equal(error.message, 'Not usable.');
  assert.deepEqual(error.payload, payload);
});

test('unstructured API details are bounded before reaching the global error UI', () => {
  const detail = describeApiError('x'.repeat(1_000), 502);
  assert.equal(detail.length, 240);
  assert.match(detail, /…$/u);
});
