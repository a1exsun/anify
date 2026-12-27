import assert from 'node:assert/strict';
import test from 'node:test';

import { createBaseSave } from '../e2e/fixtures/save.ts';
import { e2eWorld } from '../e2e/fixtures/world.ts';
import type { ActionResult, BattleState } from '../src/types/engine.ts';
import {
  deriveBattleFeedback,
  mapBattleStateToCombatants,
  parseBattleShowData,
  shouldDisableBattleActionGrid,
} from '../src/lib/engine-battle.ts';

const option = (id: string, fields = {}) => ({ id, name: 'Forged Name', target: 'enemy_single', available: true, errorCode: null, failureReason: null, ...fields });

test('the options of a battle take name and icon from the world, and a skill the world does not know is dropped', () => {
  const result: ActionResult = { success: true, message: 'Battle options', stateChanged: false, data: {
    skills: [option('basic-strike'), option('moonlight-dance')],
    items: [option('healing-potion', { target: 'none', quantity: 2 })],
  } };
  const { skills, items, skillOptions } = parseBattleShowData(result, e2eWorld);
  assert.deepEqual(skills.map(({ id, name, icon, target }) => [id, name, icon, target]), [['basic-strike', 'Basic Strike', '⚔️', 'enemy_single']]);
  assert.deepEqual(items.map(({ name, icon, quantity }) => [name, icon, quantity]), [['Healing Potion', '🧪', 2]]);
  assert.deepEqual(Object.keys(skillOptions), ['basic-strike']);
  assert.equal(skillOptions['basic-strike']!.available, true);
});

test('loading the options closes the actions only while there are none from before', () => {
  for (const hasCachedOptions of [true, false]) {
    assert.equal(shouldDisableBattleActionGrid({
      phase: 'active', enemyResponseDelayActive: false, requestPending: false, optionsLoading: true, hasCachedOptions,
    }), !hasCachedOptions);
  }
});

test('the mana of the player in a battle is shown out of what the equipment allows', () => {
  const save = createBaseSave({ battleState: { playerCombatant: { id: 'player' }, enemies: [] } as unknown as BattleState });
  save.characterStats.effectiveMaxMp = 52;
  const [player] = mapBattleStateToCombatants(save.battleState!, save).party;
  assert.deepEqual([player!.mp, player!.maxMp], [12, 52]);
});

test('battle feedback uses actor IDs and structured damage independently of prose', () => {
  const feedback = deriveBattleFeedback([
    {type:'damage',actorId:'player',targetId:'wolf',actionId:'attack',amount:10,critical:false,text:'wolf attacks you for 999 damage'},
    {type:'damage',actorId:'wolf',targetId:'player',actionId:'attack',amount:3,critical:false,text:'狼攻击你。'},
    {type:'damage',actorId:'wisp',targetId:'player',actionId:'spark',amount:4,critical:true,text:'Totally different localized wording'},
  ], ['wolf','wisp'], 'player');
  assert.equal(feedback.partyDamageAmount, 7);
  assert.equal(feedback.enemyDialogueLine, 'Totally different localized wording');
});

test('healing and evasion never produce damage flashes', () => {
  const feedback = deriveBattleFeedback([
    {type:'heal',actorId:'wolf',targetId:'wolf',actionId:'heal',amount:9,resource:'hp',text:'恢复了生命'},
    {type:'evade',actorId:'wolf',targetId:'player',actionId:'attack',text:'你闪避了攻击'},
  ], ['wolf'], 'player');
  assert.equal(feedback.partyDamageAmount, null);
  assert.equal(feedback.enemyDialogueLine, '你闪避了攻击');
  assert.equal(deriveBattleFeedback([], ['wolf'], 'player').enemyDialogueLine, null);
});
