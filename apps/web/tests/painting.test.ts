import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdventureSession, createBaseSave, createBattleSave } from '../e2e/fixtures/save.ts';
import { allowOpening, canShowOpening, clearOpening, freshOpening, paintingActions } from '../src/adventure-entry/painting.ts';
import { servePrologueImage } from '../server/prologue-media.ts';

const town = createBaseSave({ currentAreaId: 'old-town', adventure: null });
const opening = createBaseSave({ adventure: createAdventureSession({ campaignZero: true, gmThreadId: null }) });
const previous = createBaseSave({ adventure: createAdventureSession({ campaignZero: true }) });

test('the painting offers a start only on an explicit available save, never on old progress or a battle', () => {
  assert.equal(paintingActions(town, { prologue: 'available' }).canStart, true);
  for (const prologue of ['completed', 'unavailable', undefined] as const) {
    assert.equal(paintingActions(town, { prologue }).canStart, false);
  }
  assert.deepEqual(paintingActions(previous, { prologue: 'available' }), {
    destination: '/adventure', canStart: false, canSwitch: true, canLeave: false,
  });
  for (const save of [previous, { ...town, pendingAdventureOriginAreaId: 'old-town' }]) {
    assert.deepEqual(paintingActions(save, { prologue: 'resume', pending: true }), {
      destination: '/adventure', canStart: false, canSwitch: false, canLeave: false,
    });
  }
  const companion = { ...town, companion: { id: 'c', name: 'C', description: 'C' } };
  assert.deepEqual(paintingActions(companion, { prologue: 'unavailable' }), {
    destination: '/adventure', canStart: false, canSwitch: false, canLeave: true,
  });
  assert.deepEqual(paintingActions({ ...createBattleSave(), companion: companion.companion }, { prologue: 'available' }), {
    destination: '/battle', canStart: false, canSwitch: false, canLeave: false,
  });
});

test('only a confirmed fresh session and an explicit grant for the same account can show the intro', () => {
  const id = opening.adventure!.sessionId;
  assert.equal(freshOpening(opening, id, { prologue: 'resume' }), true);
  assert.equal(freshOpening(previous, id, { prologue: 'resume' }), false);
  assert.equal(freshOpening(opening, 'different', { prologue: 'resume' }), false);
  assert.equal(freshOpening(opening, id, { prologue: 'completed' }), false);
  assert.equal(canShowOpening('a', opening), false);
  allowOpening('a', id);
  assert.equal(canShowOpening('a', opening), true);
  assert.equal(canShowOpening('b', opening), false);
  assert.equal(canShowOpening('a', createBattleSave()), false);
  clearOpening();
  assert.equal(canShowOpening('a', opening), false);
});

test('the nine published images use a fixed same-origin gateway without credential forwarding', async () => {
  let calls = 0;
  for (let n = 0; n <= 10; n++) {
    const req = new Request(`https://preview.anify.ai/assets/prologue/${n}.png?ignore=1`, { headers: { authorization: 'fixture' } });
    const response = await servePrologueImage(req, async (url, init) => {
      calls++;
      assert.equal(url, `https://cdn.jsdelivr.net/gh/oiy-ai/anify-assets@dev/intro/${n}.png`);
      assert.deepEqual(init, { method: 'GET', redirect: 'manual' });
      return new Response('fixture', { headers: { 'content-type': 'image/png' } });
    });
    assert.equal(response.status, n === 0 || n === 10 ? 404 : 200);
    if (response.ok) assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin');
  }
  assert.equal(calls, 9);
});

test('the prologue gateway rejects CDN redirects without following them', async () => {
  const request = new Request('https://preview.anify.ai/assets/prologue/1.png');
  const response = await servePrologueImage(request, async (_, init) => {
    assert.equal(init?.redirect, 'manual');
    return Response.redirect('https://example.invalid/other');
  });
  assert.equal(response.status, 502);
  assert.equal(response.headers.has('location'), false);
});
