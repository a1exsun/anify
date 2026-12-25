import assert from 'node:assert/strict';
import test from 'node:test';
import { createBaseSave, createBattleSave } from '../e2e/fixtures/save.ts';
import { createRemoteRecord, handleDispatch } from '../e2e/fixtures/gameApiMock.ts';

test('E2E fixture states use canonical adventure and checkpoint shapes', () => {
  const town = createBaseSave({ currentAreaId: 'town' });
  const adventure = createBaseSave();
  const battle = createBattleSave();
  assert.equal(town.adventure, null);
  assert.equal(town.resumeCheckpoint.stateNode, 'town');
  assert.equal(adventure.adventure?.sessionId, 'e2e-adventure');
  assert.equal(adventure.resumeCheckpoint.stateNode, 'adventure.await_choice');
  assert.equal(battle.resumeCheckpoint.stateNode, 'battle.await_action');
  assert.ok(battle.battleState);
  for (const save of [town, adventure, battle]) {
    for (const key of ['adventureState', 'sessionMeta', 'sessionEpoch', 'learnedSkillEntries']) assert.equal(key in save, false);
    assert.equal('adventure' in save.resumeCheckpoint, false);
    assert.equal('battleState' in save.resumeCheckpoint, false);
    assert.equal(save.inventorySlotLimit, 100);
  }
});

test('unsupported and retired commands cannot falsely pass UI tests', () => {
  const save = createBaseSave();
  const before = structuredClone(save);
  for (const command of ['battle.start training-wolf', 'map.travel town', 'state.visit-area town', 'inventroy.use healing-potion']) {
    assert.throws(() => handleDispatch(command, save), /Unsupported Engine command/);
    assert.deepEqual(save, before);
  }
});

test('a mock battle result preserves the active adventure without an extra session projection', () => {
  const save = createBattleSave();
  const result = handleDispatch('battle.attack training-wolf', save);
  assert.equal(result.success, true);
  assert.equal(save.battleState, null);
  assert.equal(save.adventure?.sessionId, 'e2e-adventure');
  assert.equal(save.resumeCheckpoint.stateNode, 'adventure.await_choice');
  const record = result.data?.record as Record<string, unknown>;
  assert.equal('adventure' in record, false);
  assert.equal(record.schema_version, 'anify-save-v2');
});


test('raw admin save data receives fresh derived fields in the mock response', () => {
  const { characterStats, questStatuses, inventorySlotLimit, mediaUnlocked, ...raw } = createBaseSave();
  assert.ok(characterStats && questStatuses && inventorySlotLimit && mediaUnlocked);
  raw.player.maxHp = 80;
  const game = createRemoteRecord(raw).game as ReturnType<typeof createBaseSave>;
  assert.equal(game.inventorySlotLimit, 100);
  assert.equal(game.characterStats.effectiveMaxHp, 80);
  assert.deepEqual(game.questStatuses, {});
  assert.deepEqual(game.mediaUnlocked, { image: true, video: true });
});
