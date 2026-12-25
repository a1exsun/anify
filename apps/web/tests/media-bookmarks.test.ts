import assert from 'node:assert/strict';
import test from 'node:test';

import { errorCode } from '../src/adventure-entry/refusals.ts';
import { en } from '../src/i18n/resources/en.ts';
import { zh } from '../src/i18n/resources/zh.ts';
import { ApiRequestError } from '../src/lib/api-error.ts';
import { parseMediaBookmarks, retainBookmarkUrls, type MediaBookmark } from '../src/lib/media-bookmarks.ts';

const link = (expires: number) => `https://engine.test/asset?expires=${expires}`;
const item: MediaBookmark = {
  taskId: 'ce5002e5-cda2-4aed-ad63-dc1c62f228bf', sourceSessionId: 'session', createdAt: '2026-12-18T00:00:00.000Z',
  kind: 'image', summary: 'A quiet clearing.', url: link(2000),
};

test('a bookmark list names its save, keeps lost media and rejects anything malformed', () => {
  const active = { worldId: 'sky', companionId: 'one' };
  const lost = { ...item, summary: '', url: null };
  assert.deepEqual(parseMediaBookmarks({ active, items: [item, lost] }), { active, items: [item, lost] });
  assert.deepEqual(parseMediaBookmarks({ active: null, items: [] }), { active: null, items: [] });
  for (const invalid of [
    null, [], { items: [] }, { active: {}, items: [] }, { active: null }, { active: null, items: [{ ...item, url: undefined }] },
    { active: null, items: [{ ...item, url: 'javascript:alert(1)' }] }, { active: null, items: [{ ...item, createdAt: 'today' }] },
    { active: null, items: [{ ...item, kind: 'audio' }] }, { active: null, items: [{ ...item, taskId: '' }] },
  ]) assert.throws(() => parseMediaBookmarks(invalid), /invalid media bookmarks/u);
});

test('links are kept while they outlive the next refresh, then renewed, and never resurrect a lost file', () => {
  const renewed = [{ ...item, url: link(9000) }];
  assert.equal(retainBookmarkUrls([item], renewed, 1_000_000)[0].url, link(2000));
  assert.equal(retainBookmarkUrls([item], renewed, 1_700_000)[0].url, link(9000));
  assert.equal(retainBookmarkUrls([item], [{ ...item, url: null }], 1_000_000)[0].url, null);
  assert.deepEqual(retainBookmarkUrls([item], [], 1_000_000), []);
});

test('every bookmark refusal has a localized reason', () => {
  const refusals = { adventure_session_changed: 409, media_not_ready: 409, media_not_found: 404, media_unavailable: 503, active_slot_mismatch: 409, slot_changed: 409 };
  for (const [error, status] of Object.entries(refusals)) {
    const code = errorCode(new ApiRequestError(error, status, { error }));
    assert.ok(code && en.adventureEntry.error[code] && zh.adventureEntry.error[code], error);
  }
});
