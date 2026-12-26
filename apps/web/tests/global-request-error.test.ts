import assert from 'node:assert/strict';
import { test } from 'node:test';

import { reportGlobalRequestError } from '../src/lib/reportGlobalRequestError.ts';
import { useGlobalRequestErrorStore } from '../src/stores/globalRequestErrorStore.ts';

test('HTTP failures preserve their status instead of appearing as network failures', () => {
  for (const status of [401, 409, 429, 503]) {
    useGlobalRequestErrorStore.getState().dismiss();
    const error = Object.assign(new Error('Request rejected'), { status });
    assert.equal(reportGlobalRequestError(error, { endpoint: '/api/codex/v1/runs' }), error.message);
    const notice = useGlobalRequestErrorStore.getState().notice;
    assert.equal(notice?.status, status);
    assert.equal(notice?.endpoint, '/api/codex/v1/runs');
    assert.equal(notice?.detail, error.message);
  }
});

test('explicit HTTP status takes precedence over the error status', () => {
  useGlobalRequestErrorStore.getState().dismiss();
  reportGlobalRequestError(Object.assign(new Error('Rejected'), { status: 429 }), { status: 409 });
  assert.equal(useGlobalRequestErrorStore.getState().notice?.status, 409);
});

test('network failures and invalid status properties do not fabricate HTTP responses', () => {
  for (const error of [new TypeError('Failed to fetch'), 'Disconnected', ...[undefined, '429', 0, 200, 600, NaN, 429.5].map(status => Object.assign(new Error('Failed'), { status }))]) {
    useGlobalRequestErrorStore.getState().dismiss();
    reportGlobalRequestError(error);
    assert.equal(useGlobalRequestErrorStore.getState().notice?.status, undefined);
  }
});

test('a later failure without a retry does not take the retry away', () => {
  const { dismiss, report } = useGlobalRequestErrorStore.getState();
  dismiss();
  const retry = () => undefined;
  report({ endpoint: '/a', retry });
  report({ endpoint: '/b' });
  assert.equal(useGlobalRequestErrorStore.getState().notice?.retry, retry);
  dismiss();
  report({ endpoint: '/b' });
  assert.equal(useGlobalRequestErrorStore.getState().notice?.endpoint, '/b');
});
