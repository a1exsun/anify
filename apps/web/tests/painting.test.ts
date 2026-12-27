import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdventureSession, createBaseSave, createBattleSave } from '../e2e/fixtures/save.ts';
import { allowOpening, canShowOpening, clearOpening, freshOpening, paintingActions } from '../src/adventure-entry/painting.ts';

const town = createBaseSave({ currentAreaId: 'old-town', adventure: null });
const opening = createBaseSave({ adventure: createAdventureSession({ campaignZero: true, gmThreadId: null }) });
const previous = createBaseSave({ adventure: createAdventureSession({ campaignZero: true }) });

test('the painting offers a start only on an explicit available save, never on old progress or a battle', () => {
  assert.equal(paintingActions(town, { prologue: 'available' }).canStart, true);
  for (const prologue of ['completed', 'unavailable', undefined] as const) {
    assert.equal(paintingActions(town, { prologue }).canStart, false);
  }
  assert.equal(paintingActions(town, { prologue: 'completed' }).canContinue, true);
  assert.equal(paintingActions(town, { prologue: 'available' }).canContinue, false);
  assert.equal(paintingActions(town, { prologue: 'completed', pending: true }).canContinue, false);
  assert.deepEqual(paintingActions(previous, { prologue: 'available' }), {
    destination: '/adventure', canStart: false, canContinue: false, canSwitch: true, canLeave: false,
  });
  for (const save of [previous, { ...town, pendingAdventureOriginAreaId: 'old-town' }]) {
    assert.deepEqual(paintingActions(save, { prologue: 'resume', pending: true }), {
      destination: '/adventure', canStart: false, canContinue: false, canSwitch: false, canLeave: false,
    });
  }
  const companion = { ...town, companion: { id: 'c', name: 'C', description: 'C' } };
  assert.deepEqual(paintingActions(companion, { prologue: 'unavailable' }), {
    destination: '/adventure', canStart: false, canContinue: false, canSwitch: false, canLeave: true,
  });
  assert.deepEqual(paintingActions({ ...createBattleSave(), companion: companion.companion }, { prologue: 'available' }), {
    destination: '/battle', canStart: false, canContinue: false, canSwitch: false, canLeave: false,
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
